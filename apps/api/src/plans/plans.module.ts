import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { Category, CategorySchema } from '../categories/schemas/category.schema.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { AdminPlansController } from './admin-plans.controller.js';
import { PlansService } from './plans.service.js';
import { Plan, PlanSchema } from './schemas/plan.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Plan.name, schema: PlanSchema },
      { name: User.name, schema: UserSchema },
      { name: Category.name, schema: CategorySchema },
      { name: Channel.name, schema: ChannelSchema },
    ]),
  ],
  controllers: [AdminPlansController],
  providers: [PlansService],
  exports: [PlansService, MongooseModule],
})
export class PlansModule {}
