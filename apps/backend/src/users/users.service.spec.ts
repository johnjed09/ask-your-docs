import { ConflictException } from '@nestjs/common';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  const user = {
    findUnique: vi.fn(),
    create: vi.fn(),
  };
  const prisma = { user };
  const service = new UsersService(prisma as never);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('findByEmail selects id, email and passwordHash (internal)', async () => {
    user.findUnique.mockResolvedValueOnce({
      id: '1',
      email: 'a@test.com',
      passwordHash: 'hash',
    });
    await expect(service.findByEmail('a@test.com')).resolves.toEqual({
      id: '1',
      email: 'a@test.com',
      passwordHash: 'hash',
    });
    expect(user.findUnique).toHaveBeenCalledWith({
      where: { email: 'a@test.com' },
      select: { id: true, email: true, passwordHash: true },
    });
  });

  it('findById selects only id and email', async () => {
    user.findUnique.mockResolvedValueOnce({ id: '1', email: 'a@test.com' });
    await expect(service.findById('1')).resolves.toEqual({
      id: '1',
      email: 'a@test.com',
    });
    expect(user.findUnique).toHaveBeenCalledWith({
      where: { id: '1' },
      select: { id: true, email: true },
    });
  });

  it('create maps P2002 to 409 Conflict', async () => {
    const err = new Error('unique') as Error & { code?: string };
    err.code = 'P2002';
    user.create.mockRejectedValueOnce(err);
    await expect(
      service.create({ email: 'a@test.com', passwordHash: 'h' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
