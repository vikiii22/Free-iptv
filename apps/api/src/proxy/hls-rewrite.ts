const NON_HTTP_URI = /^(data|skd|uuid|urn|file|srt|tms|bz|cenc|blob):/i;

function resolveHttpUri(uri: string, baseUrl: string): string | null {
  const candidate = uri.trim();
  if (!candidate || candidate.startsWith('#') || NON_HTTP_URI.test(candidate)) return null;
  try {
    const absolute = new URL(candidate, baseUrl);
    if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return null;
    return absolute.toString();
  } catch {
    return null;
  }
}

/**
 * Reescribe un manifiesto HLS (master o media) para que todas las URLs http(s)
 * pasen por el proxy. Resuelve URIs relativas contra la URL del manifiesto,
 * reescribe líneas de variante/segmento y atributos URI="..." de cualquier etiqueta.
 */
export function rewriteHlsManifest(
  manifest: string,
  baseUrl: string,
  makeProxyUrl: (absoluteUrl: string) => string,
): string {
  return manifest
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (match, uri: string) => {
          const absolute = resolveHttpUri(uri, baseUrl);
          return absolute ? `URI="${makeProxyUrl(absolute)}"` : match;
        });
      }
      const absolute = resolveHttpUri(trimmed, baseUrl);
      return absolute ? makeProxyUrl(absolute) : line;
    })
    .join('\n');
}
