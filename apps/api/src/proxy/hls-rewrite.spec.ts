import { describe, expect, it } from 'vitest';
import { rewriteHlsManifest } from './hls-rewrite.js';

function recorder(): { makeProxy: (absolute: string) => string; seen: string[] } {
  const seen: string[] = [];
  return {
    seen,
    makeProxy: (absolute: string) => {
      seen.push(absolute);
      return `/proxy/stream?t=token-${String(seen.length).padStart(2, '0')}`;
    },
  };
}

describe('rewriteHlsManifest', () => {
  it('reescribe variantes relativas y absolutas y URIs de etiquetas', () => {
    const { makeProxy, seen } = recorder();
    const master = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Español",URI="audio/es.m3u8"',
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
      'low/index.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720',
      'https://cdn.upstream.example/high/index.m3u8',
      '',
    ].join('\n');

    const rewritten = rewriteHlsManifest(master, 'https://cdn.upstream.example/live/master.m3u8', makeProxy);
    expect(seen).toEqual([
      'https://cdn.upstream.example/live/audio/es.m3u8',
      'https://cdn.upstream.example/live/low/index.m3u8',
      'https://cdn.upstream.example/high/index.m3u8',
    ]);
    expect(rewritten).toMatch(/#EXT-X-MEDIA:.*URI="\/proxy\/stream\?t=token-01"/);
    expect(rewritten).toContain('/proxy/stream?t=token-02');
    expect(rewritten).toContain('/proxy/stream?t=token-03');
    expect(rewritten).not.toContain('cdn.upstream.example');
    expect(rewritten).not.toContain('URI="audio/es.m3u8"');
    expect(rewritten).toContain('#EXT-X-VERSION:7');
    expect(rewritten).toContain('#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720');
  });

  it('reescribe claves, mapas de inicialización y segmentos', () => {
    const { makeProxy, seen } = recorder();
    const media = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:4',
      '#EXT-X-KEY:METHOD=AES-128,URI="keys/key.bin",IV=0x00000000000000000000000000000001',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:4.0,',
      'seg-1.m4s',
      '#EXTINF:4.0,',
      'https://other.cdn.example/seg-2.m4s?x=1',
      '#EXT-X-ENDLIST',
    ].join('\n');
    const rewritten = rewriteHlsManifest(media, 'https://cdn.upstream.example/vod/playlist.m3u8', makeProxy);
    expect(seen).toEqual([
      'https://cdn.upstream.example/vod/keys/key.bin',
      'https://cdn.upstream.example/vod/init.mp4',
      'https://cdn.upstream.example/vod/seg-1.m4s',
      'https://other.cdn.example/seg-2.m4s?x=1',
    ]);
    expect(rewritten).toMatch(/#EXT-X-KEY:METHOD=AES-128,URI="\/proxy\/stream\?t=token-01",IV=0x0+1/);
    expect(rewritten).toContain('URI="/proxy/stream?t=token-02"');
    expect(rewritten).toContain('/proxy/stream?t=token-03');
    expect(rewritten).toContain('/proxy/stream?t=token-04');
    expect(rewritten).not.toContain('upstream.example');
    expect(rewritten).not.toContain('other.cdn.example');
    expect(rewritten).toContain('#EXTINF:4.0,');
    expect(rewritten).toContain('#EXT-X-ENDLIST');
  });

  it('deja intactas las URIs data:, skd: o no resolubles', () => {
    const { makeProxy, seen } = recorder();
    const manifest = [
      '#EXTM3U',
      '#EXT-X-SESSION-DATA:DATA-ID="com.example.title",URI="data:text/plain;base64,SG9sYQ=="',
      '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://fairplay-key"',
      '#EXTINF:4.0,',
      'http://[invalida',
    ].join('\n');
    const rewritten = rewriteHlsManifest(manifest, 'https://cdn.example/live/list.m3u8', makeProxy);
    expect(seen).toEqual([]);
    expect(rewritten).toContain('URI="data:text/plain;base64,SG9sYQ=="');
    expect(rewritten).toContain('URI="skd://fairplay-key"');
    expect(rewritten).toContain('http://[invalida');
  });
});
