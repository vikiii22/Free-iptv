import type { Readable } from 'node:stream';

export class UpstreamTimeoutError extends Error {
  constructor(message = 'El servidor de origen tardó demasiado en responder') {
    super(message);
    this.name = 'UpstreamTimeoutError';
  }
}

/**
 * Ejecuta una lectura del cuerpo de una respuesta con un límite duro de tiempo.
 * Si se agota, aborta el AbortController para cancelar también el body upstream.
 */
export async function readWithTimeout<T>(
  read: () => Promise<T>,
  controller: AbortController,
  timeoutMs: number,
): Promise<T> {
  const operation = read();
  // Si gana el timeout, la promesa original puede rechazar después; evitar unhandled rejection.
  void operation.catch(() => undefined);
  let timer: NodeJS.Timeout | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new UpstreamTimeoutError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Vigila un stream para que no quede colgado indefinidamente sin recibir chunks.
 * Devuelve una función para desarmar el temporizador y quitar los listeners.
 */
export function bindStreamIdleTimeout(
  stream: Readable,
  timeoutMs: number,
  onTimeout: () => void,
): () => void {
  let timer: NodeJS.Timeout | null = null;

  const clear = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const arm = (): void => {
    clear();
    timer = setTimeout(() => {
      timer = null;
      onTimeout();
    }, timeoutMs);
  };

  const onData = (): void => {
    arm();
  };
  const stop = (): void => {
    clear();
  };

  arm();
  stream.on('data', onData);
  stream.once('end', stop);
  stream.once('close', stop);
  stream.once('error', stop);

  return () => {
    stop();
    stream.off('data', onData);
    stream.off('end', stop);
    stream.off('close', stop);
    stream.off('error', stop);
  };
}
