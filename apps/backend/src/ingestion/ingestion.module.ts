import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module.js';
import { TextExtractorService } from './text-extractor.service.js';
import { EmbeddingService } from './embedding.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [],
  providers: [TextExtractorService, EmbeddingService],
  exports: [TextExtractorService, EmbeddingService],
})
export class IngestionModule {}