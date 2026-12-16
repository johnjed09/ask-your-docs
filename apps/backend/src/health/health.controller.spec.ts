import { HealthService } from './health.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('delegates to HealthService.getStatus()', async () => {
    const getStatus = vi
      .fn()
      .mockResolvedValue({ status: 'ok', db: 'up' });
    const controller = new HealthController({
      getStatus,
    } as unknown as HealthService);

    await expect(controller.getStatus()).resolves.toEqual({
      status: 'ok',
      db: 'up',
    });
    expect(getStatus).toHaveBeenCalledTimes(1);
  });
});