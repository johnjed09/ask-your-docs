import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';

describe('HealthController (e2e)', () => {
  let app: INestApplication<App>;
  let ping: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    ping = vi.fn().mockResolvedValue(undefined);
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ ping })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/health (GET) returns ok/up when the database responds', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', db: 'up' });
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('/health (GET) returns a clear 503 when the database is unreachable', async () => {
    ping.mockRejectedValueOnce(new Error('connection refused'));

    await request(app.getHttpServer())
      .get('/health')
      .expect(503)
      .expect({
        status: 'error',
        db: 'down',
        message: 'Database unreachable',
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
