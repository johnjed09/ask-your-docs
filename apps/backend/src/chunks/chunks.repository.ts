import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface ChunkWithEmbedding {
  chunkIndex: number;
  content: string;
  embedding: number[];
}

export interface SimilarChunk {
  documentId: string;
  filename: string;
  documentTitle: string;
  pageNumber: number | null;
  chunkId: string;
  chunkIndex: number;
  content: string;
  score: number;
}

@Injectable()
export class ChunksRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Inserts chunk rows using raw SQL (the ONLY place allowed to do this).
   * All values are parameterized; embedding values are cast with ::vector(768).
   * One transaction per document, so partial inserts don't remain if it fails.
   */
  async insertMany(
    documentId: string,
    userId: string,
    chunksWithEmbeddings: ChunkWithEmbedding[],
  ): Promise<void> {
    if (chunksWithEmbeddings.length === 0) return;

    await this.prisma.$transaction(async (tx) => {
      for (const chunk of chunksWithEmbeddings) {
        const embedding = `[${chunk.embedding.join(',')}]`;
        await tx.$executeRaw`
          INSERT INTO chunks (
            id, document_id, user_id, chunk_index, content, embedding, created_at
          )
          VALUES (
            gen_random_uuid(), ${documentId}::uuid, ${userId}::uuid,
            ${chunk.chunkIndex}, ${chunk.content}, ${embedding}::vector(768), CURRENT_TIMESTAMP
          )
        `;
      }
    });
  }

  async searchSimilar(
    userId: string,
    embedding: number[],
    topK = 5,
    documentId?: string,
  ): Promise<SimilarChunk[]> {
    const embeddingVector = `[${embedding.join(',')}]`;
    const documentFilter = documentId ?? null;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SET LOCAL hnsw.iterative_scan = 'relaxed_order'
      `;

      return tx.$queryRaw<SimilarChunk[]>`
        WITH candidates AS (
          SELECT
            c.document_id AS "documentId",
            d.filename,
            d.filename AS "documentTitle",
            NULL::integer AS "pageNumber",
            c.id AS "chunkId",
            c.chunk_index AS "chunkIndex",
            c.content,
            c.embedding <=> ${embeddingVector}::vector(768) AS distance
          FROM chunks c
          JOIN documents d ON d.id = c.document_id
          WHERE c.user_id = ${userId}::uuid
            AND d.status = 'READY'
            AND (
              ${documentFilter}::uuid IS NULL
              OR c.document_id = ${documentFilter}::uuid
            )
        )
        SELECT
          "documentId",
          filename,
          "documentTitle",
          "pageNumber",
          "chunkId",
          "chunkIndex",
          content,
          1 - distance AS score
        FROM candidates
        ORDER BY distance
        LIMIT ${topK}
      `;
    });
  }
}
