import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { UsersService } from '../users/users.service.js';
import type { PublicUser } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { SignupDto } from './dto/signup.dto.js';

// Precomputed dummy hash (argon2id of a throwaway random password, not a real credential).
// Unknown-email login verifies against this so timing matches the wrong-password path.
const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$bFB9R2J85DW6PCQHkPT6cQ$1OYg9VR8A95E6/V2j4AJHMlymEWcDwznBUtTzHNhM2U';

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async signup(
    dto: SignupDto,
  ): Promise<{ id: string; email: string; accessToken: string }> {
    const email = normalizeEmail(dto.email);
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const passwordHash = await argon2.hash(dto.password);
    let user: PublicUser;
    try {
      user = await this.usersService.create({ email, passwordHash });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw error;
    }
    const accessToken = await this.jwtService.signAsync({ sub: user.id });
    return { id: user.id, email: user.email, accessToken };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const email = normalizeEmail(dto.email);
    const user = await this.usersService.findByEmail(email);
    const hashToVerify = user?.passwordHash ?? DUMMY_HASH;
    let valid = false;
    try {
      valid = await argon2.verify(hashToVerify, dto.password);
    } catch {
      valid = false;
    }
    if (!user || !valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const accessToken = await this.jwtService.signAsync({ sub: user.id });
    return { accessToken };
  }
}
