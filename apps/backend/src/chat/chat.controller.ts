import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Body } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ChatService } from './chat.service.js';
import { AskDto } from './dto/ask.dto.js';
import { ChatHistoryDto } from './dto/history.dto.js';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  ask(@Body() dto: AskDto, @CurrentUser() user: AuthenticatedUser) {
    return this.chatService.ask(user.id, dto);
  }

  @Post('stream')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async stream(
    @Body() dto: AskDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Connection', 'keep-alive');
    response.flushHeaders();

    let disconnected = false;
    const onClose = () => {
      if (request.aborted || request.socket.destroyed) disconnected = true;
    };
    request.on('close', onClose);

    try {
      const events = this.chatService.streamAsk(user.id, dto);
      for await (const event of events) {
        const data =
          event.type === 'sources'
            ? event.sources
            : event.type === 'token'
              ? { text: event.text }
              : { done: event.done };
        if (
          disconnected ||
          response.destroyed ||
          response.writableEnded ||
          !writeSse(response, event.type, data)
        ) {
          break;
        }
        if (event.type === 'done') break;
      }
    } catch {
      if (
        !disconnected &&
        !response.destroyed &&
        !response.writableEnded
      ) {
        writeSse(response, 'error', {
          message: 'The chat service is temporarily unavailable',
        });
      }
    } finally {
      request.off('close', onClose);
      if (!response.destroyed && !response.writableEnded) {
        response.end();
      }
    }
  }

  @Get('history')
  history(
    @Query() query: ChatHistoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getHistory(user.id, query.limit);
  }
}

function writeSse(
  response: Response,
  type: string,
  data: unknown,
): boolean {
  if (response.destroyed || response.writableEnded) return false;
  response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  return true;
}
