import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

@Injectable()
export class EmbeddingService {
  constructor() {}

  private readonly client = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
  });

  /**
   * Embed chunks for one or more documents.
   * Batches up to 100 items per batch, requests gemini-embedding-001 with outputDimensionality 768,
   * uses RETRIEVAL_DOCUMENT by default and supports RETRIEVAL_QUERY for search,
   * and L2-normalizes the resulting vectors before storing.
   */
  async embedBatch(
    texts: string[],
    maxPerBatch = 100,
    taskType: EmbeddingTaskType = 'RETRIEVAL_DOCUMENT',
  ): Promise<number[][]> {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      throw new Error('GEMINI_API_KEY is not set');
    }

    const results: number[][] = [];
    for (let offset = 0; offset < texts.length; offset += maxPerBatch) {
      const batch = texts.slice(offset, offset + maxPerBatch);
      const response = await this.embedWithRetry(batch, taskType);
      if (!response.embeddings || response.embeddings.length !== batch.length) {
        throw new Error('Embedding provider returned an unexpected result');
      }
      for (const embedding of response.embeddings) {
        if (!embedding.values || embedding.values.length !== 768) {
          throw new Error(
            'Embedding provider did not return a 768-dimensional vector',
          );
        }
        results.push(this.normalizeVector(embedding.values));
      }
    }
    return results;
  }

  private async embedWithRetry(texts: string[], taskType: EmbeddingTaskType) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.client.models.embedContent({
          model: 'gemini-embedding-001',
          contents: texts,
          config: {
            outputDimensionality: 768,
            taskType,
          },
        });
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (
          status !== 429 &&
          status !== 500 &&
          status !== 502 &&
          status !== 503 &&
          status !== 504
        ) {
          throw error;
        }
        if (attempt === 4) throw error;
        await new Promise((resolve) =>
          setTimeout(resolve, 1000 * 2 ** attempt),
        );
      }
    }
    throw new Error('Embedding request failed');
  }

  private normalizeVector(raw: number[]): number[] {
    const magnitude = Math.sqrt(
      raw.reduce((sum, value) => sum + value * value, 0),
    );
    if (magnitude === 0) return raw;
    return raw.map((value) => value / magnitude);
  }
}
