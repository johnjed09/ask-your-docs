import { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { THROTTLER_OPTIONS } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AppModule } from '../src/app.module.js';
import { GEMINI_CLIENT } from '../src/chat/chat.service.js';
import { ChunksRepository } from '../src/chunks/chunks.repository.js';
import { setupApp } from '../src/common/setup-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { EmbeddingService } from '../src/ingestion/embedding.service.js';

type FakeUser = {
  id: string;
  email: string;
  passwordHash: string;
};

type FakeMessage = {
  id: string;
  userId: string;
  question: string;
  answer: string;
  sources: unknown;
  createdAt: Date;
};

function createFakePrisma() {
  const usersByEmail = new Map<string, FakeUser>();
  const usersById = new Map<string, FakeUser>();
  const messages: FakeMessage[] = [];
  const otherUsersDocumentId = '00000000-0000-4000-8000-000000000099';
  let userCounter = 0;
  let messageCounter = 0;

  const user = {
    findUnique: vi.fn(
      async (args: {
        where: { email?: string; id?: string };
        select?: Record<string, boolean>;
      }) => {
        const found = args.where.email
          ? usersByEmail.get(args.where.email)
          : args.where.id
            ? usersById.get(args.where.id)
            : undefined;
        if (!found) return null;
        const selected: Record<string, unknown> = {};
        if (args.select?.id) selected.id = found.id;
        if (args.select?.email) selected.email = found.email;
        if (args.select?.passwordHash) {
          selected.passwordHash = found.passwordHash;
        }
        return selected;
      },
    ),
    create: vi.fn(
      async (args: { data: { email: string; passwordHash: string } }) => {
        userCounter += 1;
        const created: FakeUser = {
          id: `00000000-0000-4000-8000-${String(userCounter).padStart(12, '0')}`,
          email: args.data.email,
          passwordHash: args.data.passwordHash,
        };
        usersByEmail.set(created.email, created);
        usersById.set(created.id, created);
        return { id: created.id, email: created.email };
      },
    ),
  };

  const document = {
    findFirst: vi.fn(
      async (args: {
        where: { id: string; userId: string; status: string };
      }) => {
        if (
          args.where.id === otherUsersDocumentId &&
          args.where.userId !== '00000000-0000-4000-8000-000000000002'
        ) {
          return null;
        }
        return { id: args.where.id };
      },
    ),
  };

  const message = {
    create: vi.fn(
      async (args: {
        data: {
          userId: string;
          question: string;
          answer: string;
          sources: unknown;
        };
      }) => {
        messageCounter += 1;
        const created: FakeMessage = {
          id: `10000000-0000-4000-8000-${String(messageCounter).padStart(12, '0')}`,
          ...args.data,
          createdAt: new Date(messageCounter * 1000),
        };
        messages.push(created);
        return created;
      },
    ),
    findMany: vi.fn(async (args: { where: { userId: string }; take: number }) =>
      messages
        .filter((message) => message.userId === args.where.userId)
        .reverse()
        .slice(0, args.take),
    ),
  };

  return {
    user,
    document,
    message,
    ping: vi.fn().mockResolvedValue(undefined),
    otherUsersDocumentId,
  };
}

describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let fake: ReturnType<typeof createFakePrisma>;
  let embeddingService: { embedBatch: ReturnType<typeof vi.fn> };
  let chunksRepository: { searchSimilar: ReturnType<typeof vi.fn> };
  let geminiClient: {
    generateContent: ReturnType<typeof vi.fn>;
    generateContentStream: ReturnType<typeof vi.fn>;
  };
  let aliceToken: string;
  let aliceId: string;
  let bobToken: string;
  const previousJwtSecret = process.env.JWT_SECRET;
  const previousSimilarity = process.env.RAG_MIN_SIMILARITY;

  beforeAll(() => {
    process.env.JWT_SECRET = 'e2e-fake-jwt-secret-32-bytes-long!!';
    process.env.RAG_MIN_SIMILARITY = '0.5';
  });

  afterAll(() => {
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
    if (previousSimilarity === undefined) {
      delete process.env.RAG_MIN_SIMILARITY;
    } else {
      process.env.RAG_MIN_SIMILARITY = previousSimilarity;
    }
  });

  beforeEach(async () => {
    fake = createFakePrisma();
    embeddingService = {
      embedBatch: vi.fn().mockResolvedValue([[0.1, 0.2]]),
    };
    chunksRepository = {
      searchSimilar: vi.fn().mockResolvedValue([
        {
          documentId: '00000000-0000-4000-8000-000000000010',
          filename: 'doc.txt',
          documentTitle: 'doc.txt',
          pageNumber: null,
          chunkId: '00000000-0000-4000-8000-000000000020',
          chunkIndex: 0,
          content: 'The answer is in the document.',
          score: 0.9,
        },
      ]),
    };
    geminiClient = {
      generateContent: vi.fn().mockResolvedValue({ text: 'The answer.' }),
      generateContentStream: vi.fn().mockImplementation(async () => {
        async function* stream() {
          yield { text: 'The ' };
          yield { text: 'answer.' };
        }
        return stream();
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .overrideProvider(EmbeddingService)
      .useValue(embeddingService)
      .overrideProvider(ChunksRepository)
      .useValue(chunksRepository)
      .overrideProvider(GEMINI_CLIENT)
      .useValue(geminiClient)
      .overrideProvider(THROTTLER_OPTIONS)
      .useValue([
        { ttl: 60000, limit: 10000, name: 'default', skipIf: () => false },
      ])
      .compile();

    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();

    const alice = await signup('alice@chat.test');
    aliceToken = alice.accessToken;
    aliceId = alice.id;
    const bob = await signup('bob@chat.test');
    bobToken = bob.accessToken;
  });

  afterEach(async () => {
    await app.close();
  });

  async function signup(email: string): Promise<{
    id: string;
    accessToken: string;
  }> {
    const response = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email, password: 'password123' })
      .expect(201);
    return response.body as { id: string; accessToken: string };
  }

  it('returns an answer with sources', async () => {
    const response = await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'What is the answer?' })
      .expect(200);

    expect(response.body).toEqual({
      answer: 'The answer.',
      sources: [
        {
          documentId: '00000000-0000-4000-8000-000000000010',
          filename: 'doc.txt',
          chunkIndex: 0,
          score: 0.9,
        },
      ],
    });
    expect(chunksRepository.searchSimilar).toHaveBeenCalledWith(
      aliceId,
      [0.1, 0.2],
      5,
      undefined,
    );
  });

  it('returns 401 without a token', async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .send({ question: 'Question?' })
      .expect(401);
  });

  it('streams sources, tokens, and done over SSE', async () => {
    const response = await request(app.getHttpServer())
      .post('/chat/stream')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'What is the answer?' })
      .expect(200);

    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.headers['connection']).toBe('keep-alive');
    expect(response.text).toContain('event: sources\n');
    expect(response.text).toContain(
      '"index":1,"documentId":"00000000-0000-4000-8000-000000000010"',
    );
    expect(response.text).toContain('event: token\ndata: {"text":"The "}');
    expect(response.text).toContain(
      'event: token\ndata: {"text":"answer."}',
    );
    expect(response.text).toContain('event: done\ndata: {"done":true}');
  });

  it('streams a safe error event when Gemini fails', async () => {
    geminiClient.generateContentStream.mockRejectedValue(
      new Error('provider secret'),
    );

    const response = await request(app.getHttpServer())
      .post('/chat/stream')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'What is the answer?' })
      .expect(200);

    expect(response.text).toContain(
      'event: error\ndata: {"message":"The chat service is temporarily unavailable"}',
    );
    expect(response.text).not.toContain('provider secret');
  });

  it('returns 400 for empty, overlong, or non-uuid input', async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: '   ' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'x'.repeat(501) })
      .expect(400);
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'Question?', documentId: 'not-a-uuid' })
      .expect(400);
  });

  it("returns 404 for another user's document", async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        question: 'Question?',
        documentId: fake.otherUsersDocumentId,
      })
      .expect(404);
  });

  it("history shows only the caller's messages", async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'Alice question?' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ question: 'Bob question?' })
      .expect(200);

    const response = await request(app.getHttpServer())
      .get('/chat/history')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(response.body).toHaveLength(1);
    expect(response.body[0].question).toBe('Alice question?');
  });
});
