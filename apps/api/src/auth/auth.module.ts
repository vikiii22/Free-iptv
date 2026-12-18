import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { MaintenanceGuard } from '../common/maintenance.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { JwtService } from './jwt.service.js';
import { PlansModule } from '../plans/plans.module.js';
import { PasswordService } from './password.service.js';
import { InviteCode, InviteCodeSchema } from './schemas/invite-code.schema.js';
import { LoginAttempt, LoginAttemptSchema } from './schemas/login-attempt.schema.js';
import { Session, SessionSchema } from './schemas/session.schema.js';
import { User, UserSchema } from './schemas/user.schema.js';
import { InviteCodesService } from './invite-codes.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: LoginAttempt.name, schema: LoginAttemptSchema },
      { name: InviteCode.name, schema: InviteCodeSchema },
    ]),
    PlansModule,
  ],
  controllers: [AuthController],
  providers: [
    PasswordService,
    TokenService,
    JwtService,
    InviteCodesService,
    AuthService,
    AuthGuard,
    RolesGuard,
    MaintenanceGuard,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: MaintenanceGuard },
  ],
  exports: [
    AuthService,
    PasswordService,
    TokenService,
    JwtService,
    InviteCodesService,
    AuthGuard,
    RolesGuard,
    MongooseModule,
  ],
})
export class AuthModule {}
