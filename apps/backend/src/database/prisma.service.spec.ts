import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalUrl;
    }
  });

  it('throws a clear error when DATABASE_URL is not set', () => {
    delete process.env.DATABASE_URL;
    expect(() => new PrismaService()).toThrow(/DATABASE_URL is not set/);
  });

  it('ping runs SELECT 1 through $queryRaw', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    const service = new PrismaService();
    const queryRaw = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    Object.defineProperty(service, '$queryRaw', {
      value: queryRaw,
      configurable: true,
    });

    await expect(service.ping()).resolves.toBeUndefined();
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [strings] = queryRaw.mock.calls[0] as [TemplateStringsArray];
    expect(strings.join(' ')).toContain('SELECT 1');
  });

  it('onModuleDestroy disconnects the client and ends the pool', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    const service = new PrismaService();
    const disconnect = vi.fn().mockResolvedValue(undefined);
    const end = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(service, '$disconnect', {
      value: disconnect,
      configurable: true,
    });
    Object.defineProperty(service, 'pool', {
      value: { end },
      configurable: true,
    });

    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });
});
