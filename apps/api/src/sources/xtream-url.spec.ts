import { describe, expect, it } from 'vitest';
import { deriveRawXtreamStreamUrl, deriveXtreamEpgUrl, isXtreamGetUrl, normalizeXtreamM3uUrl } from './xtream-url.js';

describe('xtream-url', () => {
  const base = 'http://iptv.example:8080/get.php?username=user1&password=pass1&type=m3u&output=ts';

  it('detecta URLs get.php con credenciales', () => {
    expect(isXtreamGetUrl(base)).toBe(true);
    expect(isXtreamGetUrl('http://iptv.example:8080/lista.m3u')).toBe(false);
    expect(isXtreamGetUrl('http://iptv.example:8080/get.php?username=user1')).toBe(false);
  });

  it('normaliza a m3u_plus y m3u8 conservando host y credenciales', () => {
    const normalized = new URL(normalizeXtreamM3uUrl(base) as string);
    expect(normalized.pathname).toBe('/get.php');
    expect(normalized.searchParams.get('username')).toBe('user1');
    expect(normalized.searchParams.get('password')).toBe('pass1');
    expect(normalized.searchParams.get('type')).toBe('m3u_plus');
    expect(normalized.searchParams.get('output')).toBe('m3u8');
  });

  it('deriva xmltv.php con las mismas credenciales', () => {
    const epg = new URL(deriveXtreamEpgUrl(base) as string);
    expect(epg.pathname).toBe('/xmltv.php');
    expect(epg.searchParams.get('username')).toBe('user1');
    expect(epg.searchParams.get('password')).toBe('pass1');
    expect(epg.searchParams.has('type')).toBe(false);
    expect(epg.searchParams.has('output')).toBe(false);
  });

  it('devuelve null para URLs que no son Xtream', () => {
    expect(normalizeXtreamM3uUrl('https://cdn.example/list.m3u')).toBeNull();
    expect(deriveXtreamEpgUrl('https://cdn.example/list.m3u')).toBeNull();
  });

  it('deriva el stream TS continuo desde la URL HLS Xtream', () => {
    expect(deriveRawXtreamStreamUrl('http://iptv.example:8080/live/user1/pass1/12021.m3u8')).toBe(
      'http://iptv.example:8080/user1/pass1/12021',
    );
    expect(deriveRawXtreamStreamUrl('https://cdn.example/live/master.m3u8')).toBeNull();
  });
});
