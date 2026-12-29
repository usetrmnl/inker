import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionService } from './session.service';
import { AccountService } from './account.service';
import { AuthController } from './auth.controller';
import { SessionGuard } from './guards/session.guard';

@Module({
  controllers: [AuthController],
  providers: [
    SessionService,
    AccountService,
    {
      provide: APP_GUARD,
      useClass: SessionGuard,
    },
  ],
  exports: [SessionService, AccountService],
})
export class AuthModule {}
