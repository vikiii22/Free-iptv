import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { InviteCode, InviteCodeSchema } from '../auth/schemas/invite-code.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: InviteCode.name, schema: InviteCodeSchema },
    ]),
  ],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
