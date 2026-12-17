import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express/multer/interceptors/file.interceptor.js';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { DocumentsService } from './documents.service.js';

export interface DocumentUploadResult {
  id: string;
  filename: string;
  status: string;
  errorMessage?: string | null;
  createdAt?: Date;
}

interface UploadedFileMetadata {
  originalname: string;
  buffer: Buffer;
  mimetype: string;
  size: number;
}

@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async post(
    @UploadedFile() file: UploadedFileMetadata | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('No file uploaded');
    return this.documentsService.createDocument(
      {
        filename: file.originalname,
        buffer: file.buffer,
        mimeType: file.mimetype || 'application/octet-stream',
        size: file.size,
      },
      user.id,
    );
  }

  @Get()
  async getAll(@CurrentUser() user: AuthenticatedUser): Promise<DocumentUploadResult[]> {
    const docs = await this.documentsService.findDocuments(user.id);
    return docs.map((d) => ({
      id: d.id,
      filename: d.filename,
      status: d.status,
      errorMessage: d.errorMessage,
      createdAt: d.createdAt,
    }));
  }

  @Get(':id')
  findById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.documentsService.findDocumentById(user.id, id);
  }

  @Delete(':id')
  deleteById(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.documentsService.deleteDocument(user.id, id).then((removed) => ({
      deleted: removed,
    }));
  }
}