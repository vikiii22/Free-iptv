import { describe, expect, it } from 'vitest';
import { SourceOperationLock } from './source-operation-lock.service.js';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('SourceOperationLock', () => {
  it('serializa operaciones del mismo sourceId y respeta el orden', async () => {
    const lock = new SourceOperationLock();
    const order: string[] = [];
    const first = lock.runExclusive('s1', async () => {
      order.push('first-start');
      await delay(25);
      order.push('first-end');
      return 1;
    });
    const second = lock.runExclusive('s1', async () => {
      order.push('second');
      return 2;
    });
    await expect(Promise.all([first, second])).resolves.toEqual([1, 2]);
    expect(order).toEqual(['first-start', 'first-end', 'second']);
  });

  it('no bloquea fuentes distintas y continúa la cola aunque una operación falle', async () => {
    const lock = new SourceOperationLock();
    const [a, b] = await Promise.all([
      lock.runExclusive('a', async () => {
        await delay(15);
        return 'a';
      }),
      lock.runExclusive('b', async () => 'b'),
    ]);
    expect([a, b]).toEqual(['a', 'b']);

    await expect(
      lock.runExclusive('c', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(lock.runExclusive('c', async () => 'después')).resolves.toBe('después');
  });

  it('expone el flag de sync en curso', () => {
    const lock = new SourceOperationLock();
    expect(lock.isSyncRunning('s1')).toBe(false);
    lock.beginSync('s1');
    expect(lock.isSyncRunning('s1')).toBe(true);
    lock.endSync('s1');
    expect(lock.isSyncRunning('s1')).toBe(false);
  });
});
