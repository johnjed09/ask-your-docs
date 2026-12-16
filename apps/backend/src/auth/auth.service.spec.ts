import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const usersService = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
  };
  const jwtService = new JwtService({
    secret: 'unit-test-secret-32-bytes-long!!',
    signOptions: { algorithm: 'HS256', expiresIn: '1h' },
  });
  const service = new AuthService(usersService as never, jwtService);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('signup hashes the password and returns id/email/token', async () => {
    usersService.findByEmail.mockResolvedValueOnce(null);
    usersService.create.mockImplementationOnce(
      async ({ email }: { email: string }) => ({ id: 'user-1', email }),
    );

    const result = await service.signup({
      email: '  Alice@Test.COM ',
      password: 'super-secret-123',
    } as never);

    expect(result.id).toBe('user-1');
    expect(result.email).toBe('alice@test.com');
    expect(typeof result.accessToken).toBe('string');
    const createArg = usersService.create.mock.calls[0][0] as {
      passwordHash: string;
    };
    expect(createArg.passwordHash).not.toBe('super-secret-123');
    expect(createArg.passwordHash.startsWith('$argon2')).toBe(true);
    expect(
      await argon2.verify(createArg.passwordHash, 'super-secret-123'),
    ).toBe(true);
    const payload = jwtService.verify<{ sub: string }>(result.accessToken, {
      algorithms: ['HS256'],
    });
    expect(payload.sub).toBe('user-1');
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
  });

  it('signup rejects duplicate email with 409', async () => {
    usersService.findByEmail.mockResolvedValueOnce({
      id: 'x',
      email: 'a@test.com',
      passwordHash: 'h',
    });
    await expect(
      service.signup({ email: 'a@test.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(usersService.create).not.toHaveBeenCalled();
  });

  it('login succeeds with correct password', async () => {
    const passwordHash = await argon2.hash('correct-password');
    usersService.findByEmail.mockResolvedValueOnce({
      id: 'user-1',
      email: 'a@test.com',
      passwordHash,
    });
    const result = await service.login({
      email: 'a@test.com',
      password: 'correct-password',
    });
    expect(typeof result.accessToken).toBe('string');
  });

  it('login wrong password and unknown email give the same generic 401', async () => {
    const passwordHash = await argon2.hash('correct-password');
    usersService.findByEmail.mockResolvedValueOnce({
      id: 'user-1',
      email: 'a@test.com',
      passwordHash,
    });
    const wrongPw = await service
      .login({ email: 'a@test.com', password: 'wrong-password' })
      .catch((e: unknown) => e);

    usersService.findByEmail.mockResolvedValueOnce(null);
    const unknown = await service
      .login({ email: 'ghost@test.com', password: 'any-password-1' })
      .catch((e: unknown) => e);

    expect(wrongPw).toBeInstanceOf(UnauthorizedException);
    expect(unknown).toBeInstanceOf(UnauthorizedException);
    expect((wrongPw as Error).message).toBe('Invalid credentials');
    expect((unknown as Error).message).toBe('Invalid credentials');
    expect(wrongPw).toEqual(unknown);
  });
});
