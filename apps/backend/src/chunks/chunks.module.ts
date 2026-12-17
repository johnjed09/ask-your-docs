import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module.js';
import { ChunksRepository } from './chunks.repository.js';

@Module({
  imports: [PrismaModule],
  providers: [ChunksRepository],
  exports: [ChunksRepository],
})
export class ChunksModule {}