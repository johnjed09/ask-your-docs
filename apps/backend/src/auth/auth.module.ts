import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET?.trim();
        if (!secret) {
          throw new Error(
            'JWT_SECRET is not set. Copy .env.example to .env and set a strong JWT_SECRET.',
          );
        }
        const expiresIn = (process.env.JWT_EXPIRES_IN?.trim() ||
          '1h') as `${number}${'s' | 'm' | 'h' | 'd'}`;
        return {
          secret,
          signOptions: { algorithm: 'HS256', expiresIn },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [JwtAuthGuard, JwtModule, UsersModule],
})
export class AuthModule {}
