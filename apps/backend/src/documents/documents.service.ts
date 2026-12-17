import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { ChunksRepository } from '../chunks/chunks.repository.js';
import { chunkText } from '../ingestion/chunker.js';
import { EmbeddingService } from '../ingestion/embedding.service.js';
import { TextExtractorService } from '../ingestion/text-extractor.service.js';

export interface DocumentUploadResult {
  id: string;
  filename: string;
  status: string;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';
  errorMessage: string | null;
  createdAt: Date;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly textExtractor: TextExtractorService,
    private readonly embeddingService: EmbeddingService,
    private readonly chunksRepository: ChunksRepository,
  ) {}

  async createDocument(
    file: { filename: string; buffer: Buffer; mimeType: string; size: number },
    userId: string,
  ): Promise<DocumentUploadResult> {
    // Validate file size and extract text
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('File exceeds 5 MB limit');
    }
    if (
      file.mimeType !== 'application/pdf' &&
      file.mimeType !== 'text/plain' &&
      file.mimeType !== 'text/markdown'
    ) {
      throw new Error('Unsupported file type');
    }

    const text = await this.textExtractor.extractText(file.buffer, file.mimeType);
    if (!text || text.trim().length === 0) {
      throw new Error('No extractable text');
    }

    const chunks = chunkText(text);
    if (chunks.length > 200) {
      throw new Error('Too many chunks');
    }

    const document = await this.prisma.document.create({
      data: {
        filename: file.filename,
        mimeType: file.mimeType,
        sizeBytes: file.size,
        status: 'PROCESSING',
        userId,
      },
    });

    try {
      const embeddings = await this.embeddingService.embedBatch(chunks);
      await this.chunksRepository.insertMany(
        document.id,
        userId,
        chunks.map((content, index) => ({
          chunkIndex: index,
          content,
          embedding: embeddings[index],
        })),
      );

      await this.prisma.document.update({
        where: { id: document.id },
        data: { status: 'READY' },
      });
    } catch (error) {
      await this.prisma.document.update({
        where: { id: document.id },
        data: {
          status: 'FAILED',
          errorMessage: (error as Error).message?.slice(0, 200),
        },
      });
    }

    return {
      id: document.id,
      filename: document.filename,
      status: document.status,
    };
  }

  async findDocuments(userId: string): Promise<DocumentSummary[]> {
    return this.prisma.document.findMany({
      where: { userId },
      select: {
        id: true,
        filename: true,
        status: true,
        errorMessage: true,
        createdAt: true,
      },
    });
  }

  async findDocumentById(
    userId: string,
    documentId: string,
  ): Promise<DocumentSummary | null> {
    return this.prisma.document.findFirst({
      where: { id: documentId, userId },
      select: {
        id: true,
        filename: true,
        status: true,
        errorMessage: true,
        createdAt: true,
      },
    });
  }

  async deleteDocument(userId: string, documentId: string): Promise<boolean> {
    const result = await this.prisma.document.deleteMany({
      where: { id: documentId, userId },
    });
    return result.count > 0;
  }
}