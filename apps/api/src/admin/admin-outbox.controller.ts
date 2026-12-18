import { Controller, Get, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Model } from 'mongoose';
import { Roles } from '../common/decorators.js';
import { EmailOutbox } from '../mail/email-outbox.schema.js';
import { OutboxItemDto, OutboxListDto, OutboxQueryDto } from './dto/admin-panel.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/outbox')
export class AdminOutboxController {
  constructor(@InjectModel(EmailOutbox.name) private readonly outboxModel: Model<EmailOutbox>) {}

  @Get()
  @ApiOkResponse({ type: OutboxListDto })
  async list(@Query() query: OutboxQueryDto): Promise<OutboxListDto> {
    const docs = await this.outboxModel
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(query.limit ?? 50)
      .lean()
      .exec();
    const items: OutboxItemDto[] = docs.map((doc) => ({
      id: String(doc._id),
      to: doc.to,
      subject: doc.subject,
      template: doc.template,
      status: doc.status,
      error: doc.error ?? null,
      text: doc.text,
      html: doc.html,
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    }));
    return { items };
  }
}
