import type { AddonStreamDescriptor } from '@/api/addons';

export interface TorrentProviderGroup {
  key: string;
  name: string;
  streams: AddonStreamDescriptor[];
}

export interface StreamCardMeta {
  provider: string;
  size: string | null;
  seeds: string | null;
}

function providerKey(name: string): string {
  return name.trim().toLowerCase();
}

export function torrentProviderName(stream: AddonStreamDescriptor): string {
  const combined = [stream.title, stream.description, stream.name].filter(Boolean).join('\n');
  const marker = combined.match(/(?:🌐|🌍|🌎|⚙️|⚙)\s*([^\n\r·|]+)/u);
  const fromMarker = marker?.[1]?.split(/\s{2,}/)[0]?.replace(/\s+/g, ' ').trim();
  if (fromMarker) return fromMarker;

  const rawName = (stream.name ?? '').replace(/\s+/g, ' ').trim();
  if (rawName) {
    const candidate = rawName
      .replace(/\b(4K|UHD|2160p|1080p|720p|480p|HD|SD|TORRENT)\b.*$/i, '')
      .trim();
    if (candidate && candidate.toLowerCase() !== 'torrent') return candidate;
  }
  return (stream.addonName || 'Torrent').trim();
}

export function torrentProviderKey(stream: AddonStreamDescriptor): string {
  return providerKey(torrentProviderName(stream));
}

export function groupTorrentStreams(streams: AddonStreamDescriptor[]): TorrentProviderGroup[] {
  const groups = new Map<string, TorrentProviderGroup>();
  for (const stream of streams) {
    if (stream.format !== 'torrent') continue;
    const name = torrentProviderName(stream);
    const key = providerKey(name);
    const existing = groups.get(key);
    if (existing) {
      existing.streams.push(stream);
    } else {
      groups.set(key, { key, name, streams: [stream] });
    }
  }
  return [...groups.values()];
}

export function streamCardTitle(stream: AddonStreamDescriptor): string {
  const firstLine = (stream.title ?? '')
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .find(Boolean);
  return firstLine || stream.name || stream.addonName || 'Stream';
}

export function streamCardMeta(stream: AddonStreamDescriptor): StreamCardMeta {
  const combined = [stream.title, stream.description].filter(Boolean).join('\n');
  const seeds = combined.match(/👤\s*([0-9]+)/u)?.[1] ?? null;
  const size =
    combined
      .match(/💾\s*([^\n\r]+?)(?=\s*(?:👤|💾|🌐|🌍|🌎|⚙|$))/u)?.[1]
      ?.trim() ?? null;
  return { provider: torrentProviderName(stream), size, seeds };
}

export function formatAgeBadge(value?: string | null): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  if (/^\d+\+?$/.test(raw)) return `PEGI ${raw}`;
  return raw.toUpperCase();
}
