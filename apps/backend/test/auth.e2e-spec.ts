import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { THROTTLER_OPTIONS } from '@nestjs/throttler';
import { AppModule } from './../src/app.module.js';
import { setupApp } from '../src/common/setup-app.js';
import { PrismaService } from '../src/database/prisma.service.js';

type FakeUser = { id: string; email: string; passwordHash: string };

function createFakePrisma() {
  const byEmail = new Map<string, FakeUser>();
  const byId = new Map<string, FakeUser>();
  let counter = 0;
  const user = {
    findUnique: vi.fn(
      async (args: {
        where: { email?: string; id?: string };
        select?: Record<string, boolean>;
      }) => {
        const found = args.where.email
          ? byEmail.get(args.where.email)
          : args.where.id
            ? byId.get(args.where.id)
            : undefined;
        if (!found) return null;
        const select = args.select ?? {};
        const out: Record<string, unknown> = {};
        if (select.id) out.id = found.id;
        if (select.email) out.email = found.email;
        if (select.passwordHash) out.passwordHash = found.passwordHash;
        return out;
      },
    ),
    create: vi.fn(
      async (args: {
        data: { email: string; passwordHash: string };
      }) => {
        if (byEmail.has(args.data.email)) {
          const err = new Error('Unique constraint failed') as Error & {
            code?: string;
          };
          err.code = 'P2002';
          throw err;
        }
        counter += 1;
        const record: FakeUser = {
          id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
          email: args.data.email,
          passwordHash: args.data.passwordHash,
        };
        byEmail.set(record.email, record);
        byId.set(record.id, record);
        return { id: record.id, email: record.email };
      },
    ),
  };
  return { user, ping: vi.fn().mockResolvedValue(undefined) };
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let fake: ReturnType<typeof createFakePrisma>;
  const prevJwtSecret = process.env.JWT_SECRET;
  const prevJwtExpires = process.env.JWT_EXPIRES_IN;

  beforeAll(() => {
    process.env.JWT_SECRET = 'e2e-fake-jwt-secret-32-bytes-long!!';
    delete process.env.JWT_EXPIRES_IN;
  });

  afterAll(() => {
    if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwtSecret;
    if (prevJwtExpires === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = prevJwtExpires;
  });

  beforeEach(async () => {
    fake = createFakePrisma();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .overrideProvider(THROTTLER_OPTIONS)
      .useValue([
        { ttl: 60000, limit: 10000, name: 'default', skipIf: () => false },
      ])
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const signupBody = { email: 'alice@test.com', password: 'password123' };

  it('signup returns token, no passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    expect(res.body.email).toBe('alice@test.com');
    expect(typeof res.body.id).toBe('string');
    expect(typeof res.body.accessToken).toBe('string');
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('password123');
  });

  it('signup duplicate returns 409', async () => {
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(409);
  });

  it('login success returns token', async () => {
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send(signupBody)
      .expect(200);
    expect(typeof res.body.accessToken).toBe('string');
    expect(res.body).not.toHaveProperty('passwordHash');
  });

  it('login wrong password returns generic 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'alice@test.com', password: 'wrong-password' })
      .expect(401);
    expect(res.body.message).toBe('Invalid credentials');
  });

  it('login unknown email returns same generic 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'ghost@test.com', password: 'password123' })
      .expect(401);
    expect(res.body.message).toBe('Invalid credentials');
  });

  it('GET /auth/me with valid token returns id/email only', async () => {
    const signup = await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${signup.body.accessToken}`)
      .expect(200);
    expect(res.body).toEqual({ id: signup.body.id, email: 'alice@test.com' });
    expect(res.body).not.toHaveProperty('passwordHash');
  });

  it('GET /auth/me without token returns 401', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('GET /auth/me with tampered token returns 401', async () => {
    const signup = await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);
    const token = signup.body.accessToken as string;
    const tampered = token.slice(0, -3) + 'xyz';
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tampered}`)
      .expect(401);
  });
});

