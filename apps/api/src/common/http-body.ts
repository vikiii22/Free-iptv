export class BodyTooLargeError extends Error {
  constructor() {
    super('El cuerpo de la respuesta supera el tamaño máximo permitido');
    this.name = 'BodyTooLargeError';
  }
}

/**
 * Lee el cuerpo de una respuesta fetch con tope estricto de bytes, cancelando el stream
 * en cuanto se supera maxBytes (evita cargar respuestas enormes o chunked en memoria).
 */
export async function readResponseBuffer(response: Response, maxBytes: number): Promise<Buffer> {
  const contentLength = response.headers.get('content-length');
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      void response.body?.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }
  }
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new BodyTooLargeError();
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BodyTooLargeError();
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignorar si ya se liberó tras cancelar
    }
  }
  return Buffer.concat(chunks, total);
}

export async function readResponseText(response: Response, maxBytes: number): Promise<string> {
  return (await readResponseBuffer(response, maxBytes)).toString('utf8');
}
