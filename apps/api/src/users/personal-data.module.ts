import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AddonRecord, AddonRecordSchema } from '../addons/schemas/addon.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { Category, CategorySchema } from '../categories/schemas/category.schema.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { Favorite, FavoriteSchema } from '../favorites/schemas/favorite.schema.js';
import { Source, SourceSchema } from '../sources/schemas/source.schema.js';
import { PersonalDataService } from './personal-data.service.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Source.name, schema: SourceSchema },
      { name: Channel.name, schema: ChannelSchema },
      { name: Category.name, schema: CategorySchema },
      { name: AddonRecord.name, schema: AddonRecordSchema },
      { name: Favorite.name, schema: FavoriteSchema },
    ]),
  ],
  providers: [PersonalDataService],
  exports: [PersonalDataService],
})
export class PersonalDataModule {}
