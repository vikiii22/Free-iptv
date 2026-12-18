import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import { EpgSyncService } from './epg-sync.service.js';
import { EpgSource } from './schemas/epg-source.schema.js';

@Injectable()
export class EpgScheduler {
  private readonly logger = new Logger(EpgScheduler.name);

  constructor(
    @InjectModel(EpgSource.name) private readonly sourceModel: Model<EpgSource>,
    private readonly syncService: EpgSyncService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(now: Date = new Date()): Promise<void> {
    const due = await this.sourceModel
      .find({
        enabled: true,
        syncCron: { $exists: true, $nin: ['', null] },
        $or: [
          { nextSyncAt: { $lte: now } },
          { nextSyncAt: null, lastSyncStatus: 'never' },
        ],
      })
      .select('_id name')
      .lean()
      .exec();
    for (const source of due) {
      try {
        await this.syncService.syncSource(String(source._id));
      } catch (error) {
        this.logger.warn(
          `No se pudo sincronizar la EPG ${source.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}
