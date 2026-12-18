import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AppException } from './app-exception.js';

function privateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b, c] = parts as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isPrivateIp(rawAddress: string): boolean {
  const address = rawAddress.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!address) return true;
  if (isIP(address) === 4) return privateIpv4(address);
  if (isIP(address) === 6) {
    if (address === '::' || address === '::1') return true;
    if (address.startsWith('::ffff:')) {
      const mapped = address.slice('::ffff:'.length);
      if (isIP(mapped) === 4) return privateIpv4(mapped);
    }
    return (
      address.startsWith('fc') ||
      address.startsWith('fd') ||
      address.startsWith('fe8') ||
      address.startsWith('fe9') ||
      address.startsWith('fea') ||
      address.startsWith('feb') ||
      address.startsWith('ff') ||
      address.startsWith('64:ff9b:') ||
      address.startsWith('2001:db8:')
    );
  }
  return true;
}

/**
 * Valida que una URL sea http(s) y que su destino no sea loopback/red privada/link-local,
 * salvo que allowPrivate sea true (tests o instalaciones con IPTV en red local).
 */
export async function assertPublicUrl(rawUrl: string, allowPrivate: boolean): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppException('INVALID_URL', 400, 'La URL no es válida');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppException('INVALID_URL', 400, 'Solo se admiten URLs http o https');
  }
  if (allowPrivate) return parsed;

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new AppException('UPSTREAM_BLOCKED', 403, 'La URL apunta a una dirección de red no permitida');
  }
  if (isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new AppException('UPSTREAM_BLOCKED', 403, 'La URL apunta a una dirección de red no permitida');
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppException('UPSTREAM_UNRESOLVABLE', 400, 'No se pudo resolver el host de la URL');
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateIp(entry.address))) {
    throw new AppException('UPSTREAM_BLOCKED', 403, 'La URL apunta a una dirección de red no permitida');
  }
  return parsed;
}

export interface SafeFetchOptions {
  allowPrivate: boolean;
  maxRedirects?: number;
}

/**
 * fetch con validación SSRF en cada salto de redirección (redirecciones manuales).
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions,
): Promise<Response> {
  let current = await assertPublicUrl(rawUrl, options.allowPrivate);
  let method = (init.method ?? 'GET').toUpperCase();
  let headers = new Headers(init.headers);
  const maxRedirects = options.maxRedirects ?? 3;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(current.toString(), {
      ...init,
      method,
      headers,
      redirect: 'manual',
    });
    const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
    if (!isRedirect) return response;

    const location = response.headers.get('location');
    if (!location) return response;
    void response.body?.cancel().catch(() => undefined);
    if (hop === maxRedirects) {
      throw new AppException('UPSTREAM_REDIRECTS', 502, 'El servidor de origen hace demasiadas redirecciones');
    }
    let next: URL;
    try {
      next = new URL(location, current);
    } catch {
      throw new AppException('UPSTREAM_BLOCKED', 403, 'Redirección a una URL no permitida');
    }
    current = await assertPublicUrl(next.toString(), options.allowPrivate);
    if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
      method = 'GET';
      headers = new Headers(headers);
      headers.delete('content-type');
      headers.delete('content-length');
    }
  }
  throw new AppException('UPSTREAM_REDIRECTS', 502, 'El servidor de origen hace demasiadas redirecciones');
}
