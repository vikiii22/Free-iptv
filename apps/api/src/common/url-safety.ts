import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AppException } from './app-exception.js';

function ipv4OctetsPrivate(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b, c] = octets as [number, number, number, number];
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

function privateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  return ipv4OctetsPrivate(parts);
}

function parseIpv6(raw: string): number[] | null {
  let address = raw.trim().toLowerCase();
  const zone = address.indexOf('%');
  if (zone >= 0) address = address.slice(0, zone);
  if (!address.includes(':')) return null;
  // IPv4 embebida al final (p. ej. ::ffff:127.0.0.1)
  const lastColon = address.lastIndexOf(':');
  const tail = address.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (isIP(tail) !== 4) return null;
    const octets = tail.split('.').map(Number);
    const hi = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const lo = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    address = `${address.slice(0, lastColon + 1)}${hi.toString(16)}:${lo.toString(16)}`;
  }
  const doubleColon = address.indexOf('::');
  let groups: string[];
  if (doubleColon >= 0) {
    if (address.indexOf('::', doubleColon + 2) >= 0) return null;
    const left = address.slice(0, doubleColon);
    const right = address.slice(doubleColon + 2);
    const leftGroups = left ? left.split(':') : [];
    const rightGroups = right ? right.split(':') : [];
    const missing = 8 - leftGroups.length - rightGroups.length;
    if (missing < 1) return null;
    groups = [...leftGroups, ...Array<string>(missing).fill('0'), ...rightGroups];
  } else {
    groups = address.split(':');
  }
  if (groups.length !== 8) return null;
  const numbers: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    numbers.push(Number.parseInt(group, 16));
  }
  return numbers;
}

function embeddedIpv4(groups: number[], highIndex: number): number[] {
  const high = groups[highIndex] ?? 0;
  const low = groups[highIndex + 1] ?? 0;
  return [high >> 8, high & 0xff, low >> 8, low & 0xff];
}

function privateIpv6(groups: number[]): boolean {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  // :: sin especificar y ::1 loopback
  if (groups.every((group) => group === 0)) return true;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) {
    return true;
  }
  // ::ffff:0:0/96 IPv4 mapeada (incluye la forma normalizada ::ffff:7f00:1)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return ipv4OctetsPrivate(embeddedIpv4(groups, 6));
  }
  // ::/96 IPv4 compatible (obsoleta) — se bloquea cualquier ::a.b.c.d distinta de :: y ::1
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true;
  // fc00::/7 unique local
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local y fec0::/10 site-local (obsoleta)
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  // ff00::/8 multicast
  if ((g0 & 0xff00) === 0xff00) return true;
  // 100::/64 discard-only
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // 2001:db8::/32 documentación y 2001::/32 Teredo
  if (g0 === 0x2001 && (g1 === 0x0db8 || g1 === 0x0000)) return true;
  // 2002::/16 6to4: la IPv4 va en los grupos 1 y 2
  if (g0 === 0x2002) return ipv4OctetsPrivate(embeddedIpv4(groups, 1));
  // 64:ff9b::/96 NAT64
  if (g0 === 0x0064 && g1 === 0xff9b) return ipv4OctetsPrivate(embeddedIpv4(groups, 6));
  return false;
}

export function isPrivateIp(rawAddress: string): boolean {
  const address = rawAddress.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!address) return true;
  if (isIP(address) === 4) return privateIpv4(address);
  if (isIP(address) === 6) {
    const groups = parseIpv6(address);
    return groups ? privateIpv6(groups) : true;
  }
  // Hostname con formato IPv6 normalizado por URL que no pase isIP: intentar parsear
  if (address.includes(':')) {
    const groups = parseIpv6(address);
    return groups ? privateIpv6(groups) : true;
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
  if (isIP(hostname) !== 0 || hostname.includes(':')) {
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
