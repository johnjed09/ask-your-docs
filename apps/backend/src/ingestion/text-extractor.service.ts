import { Injectable } from '@nestjs/common';
import { extractText } from 'unpdf';
import { TextDecoder } from 'node:util';

export interface TextExtractionResult {
  text: string;
  charCount: number;
}

@Injectable()
export class TextExtractorService {
  async extractText(buffer: Buffer, mimeType: string): Promise<string> {
    if (mimeType === 'application/pdf') {
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      return (result.text as string).trim();
    }

    // UTF-8 text files (.md, .txt)
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    if (text.includes('\x00')) {
      throw new Error('Invalid UTF-8: null bytes detected');
    }
    return text.trim();
  }
}