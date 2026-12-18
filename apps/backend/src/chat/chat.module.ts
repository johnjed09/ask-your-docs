import { Module } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { AuthModule } from '../auth/auth.module.js';
import { ChunksModule } from '../chunks/chunks.module.js';
import { PrismaModule } from '../database/prisma.module.js';
import { IngestionModule } from '../ingestion/ingestion.module.js';
import { ChatController } from './chat.controller.js';
import {
  ChatService,
  GEMINI_CLIENT,
  type GeminiGenerateContentClient,
} from './chat.service.js';

@Module({
  imports: [AuthModule, ChunksModule, IngestionModule, PrismaModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    {
      provide: GEMINI_CLIENT,
      useFactory: (): GeminiGenerateContentClient => {
        const client = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
        });
        return {
          generateContent: (params) => client.models.generateContent(params),
          generateContentStream: (params) =>
            client.models.generateContentStream(params),
        };
      },
    },
  ],
})
export class ChatModule {}
