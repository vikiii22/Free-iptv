import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import { Source } from './schemas/source.schema.js';
import { SourcesSyncService } from './sources.sync.service.js';

/**
 * Cada minuto sincroniza las fuentes M3U habilitadas cuyo nextSyncAt ha vencido
 * (o que nunca se han sincronizado). El próximo vencimiento se calcula con la
 * expresión cron propia de cada fuente.
 */
@Injectable()
export class SourcesScheduler {
  private readonly logger = new Logger(SourcesScheduler.name);

  constructor(
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    private readonly syncService: SourcesSyncService,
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
          `No se pudo sincronizar la fuente ${source.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}
