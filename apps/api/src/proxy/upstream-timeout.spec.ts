import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  UpstreamTimeoutError,
  bindStreamIdleTimeout,
  readWithTimeout,
} from './upstream-timeout.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('upstream-timeout', () => {
  it('rechaza con UpstreamTimeoutError y aborta la petición si la lectura no termina', async () => {
    const controller = new AbortController();
    await expect(
      readWithTimeout(() => new Promise<string>(() => undefined), controller, 15),
    ).rejects.toBeInstanceOf(UpstreamTimeoutError);
    expect(controller.signal.aborted).toBe(true);
  });

  it('devuelve el valor cuando la lectura termina antes del timeout', async () => {
    const controller = new AbortController();
    const value = await readWithTimeout(async () => 'ok', controller, 100);
    expect(value).toBe('ok');
    expect(controller.signal.aborted).toBe(false);
  });

  it('llama a onTimeout si el stream deja de recibir datos', async () => {
    const stream = new PassThrough();
    let timeouts = 0;
    const stop = bindStreamIdleTimeout(stream, 25, () => {
      timeouts += 1;
    });
    await sleep(45);
    expect(timeouts).toBe(1);
    stop();
    stream.destroy();
  });

  it('reinicia el temporizador cuando llegan chunks y lo cancela al cerrar', async () => {
    const stream = new PassThrough();
    let timeouts = 0;
    const stop = bindStreamIdleTimeout(stream, 25, () => {
      timeouts += 1;
    });
    await sleep(15);
    stream.write('chunk');
    await sleep(15);
    expect(timeouts).toBe(0);
    stop();
    await sleep(30);
    expect(timeouts).toBe(0);
    stream.destroy();
  });
});
