import { CronExpressionParser } from 'cron-parser';
import { AppException } from '../common/app-exception.js';

export const DEFAULT_SYNC_CRON = '0 4 * * *';

export function computeNextSyncAt(cron: string | null | undefined, from: Date = new Date()): Date | null {
  const expression = (cron ?? '').trim();
  if (!expression) return null;
  try {
    const next = CronExpressionParser.parse(expression, { currentDate: from }).next().toDate();
    if (!next || Number.isNaN(next.getTime())) throw new Error('next inválido');
    return next;
  } catch {
    throw new AppException('INVALID_CRON', 400, 'La expresión cron no es válida', { cron: expression });
  }
}
