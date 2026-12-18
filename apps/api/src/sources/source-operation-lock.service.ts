import { Injectable } from '@nestjs/common';

/**
 * Serializa las operaciones que modifican una fuente y sus ofertas (sync, disable/enable,
 * borrado) por sourceId dentro del proceso. Varios syncs concurrentes de la misma fuente
 * se rechazan con isSyncRunning; las mutaciones admin esperan a que termine el sync en curso.
 */
@Injectable()
export class SourceOperationLock {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly runningSyncs = new Set<string>();

  isSyncRunning(sourceId: string): boolean {
    return this.runningSyncs.has(sourceId);
  }

  beginSync(sourceId: string): void {
    this.runningSyncs.add(sourceId);
  }

  endSync(sourceId: string): void {
    this.runningSyncs.delete(sourceId);
  }

  async runExclusive<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(operation);
    const marker = result.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(key, marker);
    try {
      return await result;
    } finally {
      if (this.queues.get(key) === marker) this.queues.delete(key);
    }
  }
}
