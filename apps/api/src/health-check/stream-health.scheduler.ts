import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { StreamHealthService } from './stream-health.service.js';

@Injectable()
export class StreamHealthScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StreamHealthScheduler.name);
  private readonly jobName = 'josetev-health-check';

  constructor(
    private readonly healthService: StreamHealthService,
    private readonly schedulerRegistry: SchedulerRegistry,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  onModuleInit(): void {
    try {
      const job = new CronJob(this.env.healthCheckCron, () => {
        void this.healthService.checkAllChannels(20).catch((error) => {
          this.logger.warn(
            `Chequeo de salud fallido: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
      });
      this.schedulerRegistry.addCronJob(this.jobName, job);
      job.start();
    } catch (error) {
      this.logger.warn(
        `HEALTH_CHECK_CRON no es válido (${this.env.healthCheckCron}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  onModuleDestroy(): void {
    try {
      this.schedulerRegistry.deleteCronJob(this.jobName);
    } catch {
      // no registrado
    }
  }
}
