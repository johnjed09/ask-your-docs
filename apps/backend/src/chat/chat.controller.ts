import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Body } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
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

  @Get('history')
  history(
    @Query() query: ChatHistoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getHistory(user.id, query.limit);
  }
}
