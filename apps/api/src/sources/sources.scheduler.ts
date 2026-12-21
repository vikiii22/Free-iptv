import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import { Source } from './schemas/source.schema.js';
import { SourcesSyncService } from './sources.sync.service.js';
import { PersonalDataService } from '../users/personal-data.service.js';

const GLOBAL_OWNER_FILTER = { $or: [{ ownerId: null }, { ownerId: { $exists: false } }] };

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
    private readonly personalData: PersonalDataService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(now: Date = new Date()): Promise<void> {
    const due = await this.sourceModel
      .find({
        ownerId: null,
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
    const pending: Array<{ id: string; name: string }> = due.map((source) => ({
      id: String(source._id),
      name: String(source.name ?? ''),
    }));
    const users = await this.personalData.listUsersWithPersonal();
    for (const user of users) {
      for (const source of user.sources) {
        if (source.enabled === false) continue;
        const cron = source.syncCron ? String(source.syncCron) : '';
        if (!cron) continue;
        const nextSyncAt = source.nextSyncAt ? new Date(source.nextSyncAt) : null;
        const dueByDate = Boolean(nextSyncAt && nextSyncAt.getTime() <= now.getTime());
        const neverSynced = !nextSyncAt && source.lastSyncStatus === 'never';
        if (dueByDate || neverSynced) {
          pending.push({ id: String(source._id), name: String(source.name ?? '') });
        }
      }
    }
    for (const source of pending) {
      try {
        await this.syncService.syncSource(source.id);
      } catch (error) {
        this.logger.warn(
          `No se pudo sincronizar la fuente ${source.name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}
