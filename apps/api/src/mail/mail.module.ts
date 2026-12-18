import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailOutbox, EmailOutboxSchema } from './email-outbox.schema.js';
import { MailService } from './mail.service.js';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: EmailOutbox.name, schema: EmailOutboxSchema }])],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
