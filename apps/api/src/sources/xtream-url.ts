/**
 * Utilidades para listas Xtream Codes (`get.php`).
 * Los proveedores Xtream devuelven por defecto una lista sin `group-title` y con
 * streams MPEG-TS; con `type=m3u_plus&output=m3u8` devuelven grupos y HLS, y el
 * XMLTV está en `xmltv.php` con las mismas credenciales.
 */
export function isXtreamGetUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      /\/get\.php$/i.test(url.pathname) &&
      url.searchParams.has('username') &&
      url.searchParams.has('password')
    );
  } catch {
    return false;
  }
}

export function normalizeXtreamM3uUrl(raw: string): string | null {
  if (!isXtreamGetUrl(raw)) return null;
  const url = new URL(raw);
  url.searchParams.set('type', 'm3u_plus');
  url.searchParams.set('output', 'm3u8');
  return url.toString();
}

export function deriveXtreamEpgUrl(raw: string): string | null {
  if (!isXtreamGetUrl(raw)) return null;
  const url = new URL(raw);
  const username = url.searchParams.get('username') ?? '';
  const password = url.searchParams.get('password') ?? '';
  url.pathname = url.pathname.replace(/get\.php$/i, 'xmltv.php');
  url.search = '';
  url.searchParams.set('username', username);
  url.searchParams.set('password', password);
  return url.toString();
}

/**
 * Convierte una URL HLS Xtream (`/live/<user>/<pass>/<id>.m3u8`) en el stream TS continuo
 * equivalente (`/<user>/<pass>/<id>`), útil para transcodificar en servidor.
 */
export function deriveRawXtreamStreamUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    const match = /^\/live\/([^/]+)\/([^/]+)\/([^/]+)\.m3u8$/i.exec(url.pathname);
    if (!match) return null;
    return `${url.origin}/${match[1]}/${match[2]}/${match[3]}`;
  } catch {
    return null;
  }
}
