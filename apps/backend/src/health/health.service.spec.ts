import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('returns ok/up when the database ping succeeds', async () => {
    const ping = vi.fn().mockResolvedValue(undefined);
    const service = new HealthService({ ping } as unknown as PrismaService);

    await expect(service.getStatus()).resolves.toEqual({
      status: 'ok',
      db: 'up',
    });
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException when the database ping fails', async () => {
    const ping = vi
      .fn()
      .mockRejectedValue(new Error('connection refused'));
    const service = new HealthService({ ping } as unknown as PrismaService);

    await expect(service.getStatus()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
