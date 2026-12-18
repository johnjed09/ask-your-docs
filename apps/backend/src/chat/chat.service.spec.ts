import { BadGatewayException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChunksRepository } from '../chunks/chunks.repository.js';
import { PrismaService } from '../database/prisma.service.js';
import { EmbeddingService } from '../ingestion/embedding.service.js';
import {
  ChatService,
  GEMINI_CLIENT,
  type GeminiGenerateContentClient,
} from './chat.service.js';

describe('ChatService', () => {
  let module: TestingModule;
  let chatService: ChatService;
  let prisma: {
    document: { findFirst: ReturnType<typeof vi.fn> };
    message: {
      create: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let embeddingService: { embedBatch: ReturnType<typeof vi.fn> };
  let chunksRepository: { searchSimilar: ReturnType<typeof vi.fn> };
  let geminiClient: GeminiGenerateContentClient & {
    generateContent: ReturnType<typeof vi.fn>;
    generateContentStream: ReturnType<typeof vi.fn>;
  };
  const previousSimilarity = process.env.RAG_MIN_SIMILARITY;

  beforeEach(async () => {
    process.env.RAG_MIN_SIMILARITY = '0.5';
    prisma = {
      document: { findFirst: vi.fn() },
      message: { create: vi.fn(), findMany: vi.fn() },
    };
    embeddingService = { embedBatch: vi.fn() };
    chunksRepository = { searchSimilar: vi.fn() };
    geminiClient = {
      generateContent: vi.fn(),
      generateContentStream: vi.fn(),
    };

    module = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmbeddingService, useValue: embeddingService },
        { provide: ChunksRepository, useValue: chunksRepository },
        { provide: GEMINI_CLIENT, useValue: geminiClient },
      ],
    }).compile();
    chatService = module.get(ChatService);
  });

  afterEach(async () => {
    await module.close();
    if (previousSimilarity === undefined) {
      delete process.env.RAG_MIN_SIMILARITY;
    } else {
      process.env.RAG_MIN_SIMILARITY = previousSimilarity;
    }
  });

  it('skips Gemini and saves the fallback when no chunks remain', async () => {
    embeddingService.embedBatch.mockResolvedValue([[0.1, 0.2]]);
    chunksRepository.searchSimilar.mockResolvedValue([]);

    await expect(
      chatService.ask('caller-user', { question: 'Where is it?' }),
    ).resolves.toEqual({
      answer: "I couldn't find that in your documents.",
      sources: [],
    });

    expect(chunksRepository.searchSimilar).toHaveBeenCalledWith(
      'caller-user',
      [0.1, 0.2],
      5,
      undefined,
    );
    expect(geminiClient.generateContent).not.toHaveBeenCalled();
    expect(prisma.message.create).toHaveBeenCalledWith({
      data: {
        userId: 'caller-user',
        question: 'Where is it?',
        answer: "I couldn't find that in your documents.",
        sources: [],
      },
    });
  });

  it('drops chunks below the similarity threshold', async () => {
    embeddingService.embedBatch.mockResolvedValue([[0.1]]);
    chunksRepository.searchSimilar.mockResolvedValue([
      {
        documentId: 'doc-1',
        filename: 'low.txt',
        chunkIndex: 0,
        content: 'low score excerpt',
        score: 0.4,
      },
      {
        documentId: 'doc-1',
        filename: 'kept.txt',
        chunkIndex: 1,
        content: 'kept excerpt',
        score: 0.6,
      },
    ]);
    geminiClient.generateContent.mockResolvedValue({ text: 'The answer' });

    const result = await chatService.ask('caller-user', {
      question: 'What is it?',
    });

    expect(result.sources).toEqual([
      {
        documentId: 'doc-1',
        filename: 'kept.txt',
        chunkIndex: 1,
        score: 0.6,
      },
    ]);
    const call = geminiClient.generateContent.mock.calls[0]?.[0];
    expect(call?.contents).toContain('[1] kept excerpt');
    expect(call?.contents).not.toContain('low score excerpt');
  });

  it('streams sources, tokens, and done in order', async () => {
    embeddingService.embedBatch.mockResolvedValue([[0.1]]);
    chunksRepository.searchSimilar.mockResolvedValue([
      {
        documentId: 'doc-1',
        filename: 'doc.txt',
        documentTitle: 'doc.txt',
        pageNumber: null,
        chunkId: 'chunk-1',
        chunkIndex: 0,
        content: 'kept excerpt',
        score: 0.9,
      },
    ]);
    async function* responseStream() {
      yield { text: 'Hello' };
      yield { text: ' world' };
    }
    geminiClient.generateContentStream.mockResolvedValue(responseStream());

    const events = [];
    for await (const event of chatService.streamAsk('caller-user', {
      question: 'What is it?',
    })) {
      events.push(event);
    }

    expect(events).toEqual([
      {
        type: 'sources',
        sources: [
          {
            index: 1,
            documentId: 'doc-1',
            documentTitle: 'doc.txt',
            pageNumber: null,
            chunkId: 'chunk-1',
            snippet: 'kept excerpt',
          },
        ],
      },
      { type: 'token', text: 'Hello' },
      { type: 'token', text: ' world' },
      { type: 'done', done: true },
    ]);
    expect(prisma.message.create).toHaveBeenCalledWith({
      data: {
        userId: 'caller-user',
        question: 'What is it?',
        answer: 'Hello world',
        sources: events[0]?.type === 'sources' ? events[0].sources : [],
      },
    });
  });

  it('returns a friendly 502 for a Gemini error', async () => {
    embeddingService.embedBatch.mockResolvedValue([[0.1]]);
    chunksRepository.searchSimilar.mockResolvedValue([
      {
        documentId: 'doc-1',
        filename: 'doc.txt',
        chunkIndex: 0,
        content: 'excerpt',
        score: 0.9,
      },
    ]);
    geminiClient.generateContent.mockRejectedValue({ status: 400 });

    await expect(
      chatService.ask('caller-user', { question: 'Question?' }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('returns a friendly 502 for a blocked Gemini response', async () => {
    embeddingService.embedBatch.mockResolvedValue([[0.1]]);
    chunksRepository.searchSimilar.mockResolvedValue([
      {
        documentId: 'doc-1',
        filename: 'doc.txt',
        chunkIndex: 0,
        content: 'excerpt',
        score: 0.9,
      },
    ]);
    geminiClient.generateContent.mockResolvedValue({
      promptFeedback: { blockReason: 'SAFETY' },
      text: undefined,
    });

    await expect(
      chatService.ask('caller-user', { question: 'Question?' }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });
});
