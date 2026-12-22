import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AddonStreamDescriptor } from '@/api/addons';
import {
  formatAgeBadge,
  groupTorrentStreams,
  streamCardMeta,
  streamCardTitle,
  torrentProviderKey,
  torrentProviderName,
} from './addonContent';

function stream(overrides: Partial<AddonStreamDescriptor> & { index: number }): AddonStreamDescriptor {
  return {
    addonId: 'addon',
    addonName: 'Peerflix',
    name: 'Peerflix 1080p',
    title: 'Ray Gunn (2026) [Bluray 1080p][Esp]\nRay Gunn.mkv\n👤 82 💾 3.14 GB 🌐 Wolfmax4k',
    description: 'Peerflix · TORRENT',
    format: 'torrent',
    playable: true,
    magnetUri: 'magnet:?xt=urn:btih:abc',
    ...overrides,
  };
}

test('torrentProviderName extrae el proveedor del globo o cae al nombre/addon', () => {
  assert.equal(torrentProviderName(stream({ index: 0 })), 'Wolfmax4k');
  assert.equal(
    torrentProviderName(stream({ index: 1, title: 'Película\n👤 4 💾 1 GB ⚙️ Sinsitio' })),
    'Sinsitio',
  );
  assert.equal(
    torrentProviderName(stream({ index: 2, name: 'Peerflix 4K', title: 'Sin proveedor' })),
    'Peerflix',
  );
  assert.equal(
    torrentProviderName(stream({ index: 3, name: 'TORRENT', title: 'Sin proveedor', addonName: 'Torrentio' })),
    'Torrentio',
  );
});

test('groupTorrentStreams agrupa por proveedor conservando el orden de aparición', () => {
  const list = [
    stream({ index: 0, title: 'A\n🌐 Wolfmax4k' }),
    stream({ index: 1, title: 'B\n🌐 Sinsitio' }),
    stream({ index: 2, title: 'C\n🌐 Wolfmax4k' }),
    { ...stream({ index: 3 }), format: 'hls' as const },
  ];
  const groups = groupTorrentStreams(list);
  assert.deepEqual(
    groups.map((group) => ({ key: group.key, name: group.name, indexes: group.streams.map((s) => s.index) })),
    [
      { key: 'wolfmax4k', name: 'Wolfmax4k', indexes: [0, 2] },
      { key: 'sinsitio', name: 'Sinsitio', indexes: [1] },
    ],
  );
  assert.equal(torrentProviderKey(list[2]), 'wolfmax4k');
});

test('streamCardTitle y streamCardMeta separan título, tamaño y seeds', () => {
  const item = stream({ index: 0 });
  assert.equal(streamCardTitle(item), 'Ray Gunn (2026) [Bluray 1080p][Esp]');
  assert.deepEqual(streamCardMeta(item), { provider: 'Wolfmax4k', size: '3.14 GB', seeds: '82' });
  assert.deepEqual(
    streamCardMeta(stream({ index: 1, title: 'Solo título', description: 'Peerflix · TORRENT' })),
    { provider: 'Peerflix', size: null, seeds: null },
  );
});

test('formatAgeBadge normaliza PEGI numérico y certificaciones', () => {
  assert.equal(formatAgeBadge('16'), 'PEGI 16');
  assert.equal(formatAgeBadge('18+'), 'PEGI 18+');
  assert.equal(formatAgeBadge('PG-13'), 'PG-13');
  assert.equal(formatAgeBadge('TV-MA'), 'TV-MA');
  assert.equal(formatAgeBadge(''), null);
  assert.equal(formatAgeBadge(null), null);
});

test('la ficha extendida usa fondo, hero, PEGI, filtro de proveedores y slider', () => {
  const source = readFileSync(fileURLToPath(new URL('./AddonsScreen.tsx', import.meta.url)), 'utf8');
  assert.match(source, /styles\.extendedHero/);
  assert.match(source, /LinearGradient/);
  assert.match(source, /backgroundUri/);
  assert.match(source, /testID="addon-meta-pegi"/);
  assert.match(source, /testID="addon-provider-filters"/);
  assert.match(source, /testID="addon-stream-slider"/);
  assert.match(source, /visibleTorrentStreams\.map/);
  assert.match(source, /hasTVPreferredFocus=\{Platform\.isTV\}/);
});

test('el foco VOD/TV inicial cae en el primer card y las cards lo hacen visible', () => {
  const vodScreen = readFileSync(fileURLToPath(new URL('../vod/VodScreen.tsx', import.meta.url)), 'utf8');
  const addonCard = readFileSync(fileURLToPath(new URL('../vod/AddonVodCard.tsx', import.meta.url)), 'utf8');
  const vodCard = readFileSync(fileURLToPath(new URL('../vod/VodCard.tsx', import.meta.url)), 'utf8');
  assert.match(vodScreen, /preferFocus=\{autoFocus && index === 0\}/);
  assert.match(vodScreen, /preferFocus=\{Platform\.isTV && index === 0\}/);
  for (const card of [addonCard, vodCard]) {
    assert.match(card, /hasTVPreferredFocus=\{preferFocus\}/);
    assert.match(card, /borderColor: focused \? colors\.focus : colors\.border/);
  }
});
