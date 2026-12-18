import { describe, expect, it, vi } from 'vitest';
import { AppException } from './app-exception.js';
import { assertPublicUrl, isPrivateIp, safeFetch } from './url-safety.js';

describe('isPrivateIp', () => {
  it('detecta rangos privados IPv4/IPv6 y permite IPs públicas', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.10',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      '::1',
      '::',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      'fec0::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::127.0.0.1',
      '::7f00:1',
      '2002:7f00:1::',
      '64:ff9b::7f00:1',
      '224.0.0.1',
      '[::ffff:127.0.0.1]',
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:8.8.8.8', '64:ff9b::808:808']) {
      expect(isPrivateIp(ip), ip).toBe(false);
    }
  });
});

describe('assertPublicUrl', () => {
  it('bloquea localhost y redes privadas por defecto', async () => {
    await expect(assertPublicUrl('http://127.0.0.1:3000/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://localhost/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[::1]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('file:///etc/passwd', false)).rejects.toMatchObject({ code: 'INVALID_URL' });
  });

  it('bloquea IPv6 privadas normalizadas por URL (v4-mapped hex, site-local, 6to4, NAT64)', async () => {
    await expect(assertPublicUrl('http://[::ffff:127.0.0.1]:3000/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[::ffff:7f00:1]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[::ffff:10.0.0.5]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[fec0::1]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[::127.0.0.1]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[2002:7f00:1::]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[64:ff9b::7f00:1]/x', false)).rejects.toMatchObject({ code: 'UPSTREAM_BLOCKED' });
    await expect(assertPublicUrl('http://[fe80::1%25eth0]/x', false)).rejects.toThrow();
  });

  it('permite IPv6 públicas y IPs públicas sin hacer DNS, y permite privadas con allowPrivate', async () => {
    await expect(assertPublicUrl('https://[2606:4700:4700::1111]/x', false)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('http://[::ffff:8.8.8.8]/x', false)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('https://8.8.8.8/live.m3u8', false)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('http://127.0.0.1:8080/x', true)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('http://localhost:8080/x', true)).resolves.toBeInstanceOf(URL);
  });
});

describe('safeFetch', () => {
  it('bloquea una redirección hacia una IP privada', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: new Headers({ location: 'http://127.0.0.1:9999/secret' }),
      body: null,
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await safeFetch('https://93.184.216.34/start', {}, { allowPrivate: false });
      throw new Error('debía bloquear');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe('UPSTREAM_BLOCKED');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.redirect).toBe('manual');
    vi.unstubAllGlobals();
  });

  it('sigue redirecciones permitidas y devuelve la respuesta final', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ status: 302, headers: new Headers({ location: 'https://8.8.8.8/final' }), body: null })
      .mockResolvedValueOnce({ status: 200, headers: new Headers(), body: null });
    vi.stubGlobal('fetch', fetchMock);
    const response = await safeFetch('https://1.1.1.1/start', {}, { allowPrivate: false });
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://8.8.8.8/final');
    vi.unstubAllGlobals();
  });
});
