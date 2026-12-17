import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface ChunkWithEmbedding {
  chunkIndex: number;
  content: string;
  embedding: number[];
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
}