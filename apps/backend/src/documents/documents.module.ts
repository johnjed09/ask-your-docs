import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChunksModule } from '../chunks/chunks.module.js';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [AuthModule, IngestionModule, ChunksModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}