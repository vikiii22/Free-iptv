import { describe, expect, it } from 'vitest';
import { BodyTooLargeError, readResponseBuffer, readResponseText } from './http-body.js';

function streamingResponse(chunks: string[], contentLength?: number): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  const headers: Record<string, string> = { 'content-type': 'text/plain' };
  if (contentLength !== undefined) headers['content-length'] = String(contentLength);
  return new Response(stream, { headers });
}

describe('readResponseBuffer / readResponseText', () => {
  it('lee cuerpos dentro del límite y concatena chunks', async () => {
    const buffer = await readResponseBuffer(streamingResponse(['hola ', 'mundo']), 64);
    expect(buffer.toString('utf8')).toBe('hola mundo');
    expect(await readResponseText(streamingResponse(['#EXTM3U']), 64)).toBe('#EXTM3U');
  });

  it('rechaza content-length declarado por encima del límite sin leer el cuerpo', async () => {
    await expect(readResponseBuffer(streamingResponse(['abc'], 1000), 10)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it('corta un stream sin content-length en cuanto supera el límite (gzip-bomb / chunked)', async () => {
    const chunks = Array.from({ length: 100 }, () => 'x'.repeat(1024));
    await expect(readResponseBuffer(streamingResponse(chunks), 4 * 1024)).rejects.toBeInstanceOf(BodyTooLargeError);
  });
});
