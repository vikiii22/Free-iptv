import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveVodFallbackStart } from './vodFallback';

test('antes de empezar permite VLC en startPosition para cualquier formato', () => {
  for (const format of ['hls', 'file', 'transcode'] as const) {
    assert.deepEqual(
      resolveVodFallbackStart({
        format,
        hasStarted: false,
        startPosition: 12,
        lastPosition: 30,
      }),
      { allowVlc: true, startPosition: 12 },
    );
  }
});

test('tras empezar en hls/file reanuda VLC en la última posición conocida', () => {
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'hls', hasStarted: true, startPosition: 12, lastPosition: 48 }),
    { allowVlc: true, startPosition: 48 },
  );
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'file', hasStarted: true, startPosition: 0, lastPosition: 25.5 }),
    { allowVlc: true, startPosition: 25.5 },
  );
});

test('tras empezar en transcode no se hace fallback a mitad de reproducción', () => {
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'transcode', hasStarted: true, startPosition: 0, lastPosition: 20 }),
    { allowVlc: false, startPosition: 20 },
  );
});

test('VOD en TV entra en pantalla completa automáticamente al empezar a reproducir', () => {
  const addons = readFileSync(fileURLToPath(new URL('../addons/AddonsScreen.tsx', import.meta.url)), 'utf8');
  const detail = readFileSync(fileURLToPath(new URL('./VodDetailScreen.tsx', import.meta.url)), 'utf8');
  const hook = readFileSync(fileURLToPath(new URL('./useTvVodFullscreen.ts', import.meta.url)), 'utf8');
  const player = readFileSync(fileURLToPath(new URL('./VlcVodPlayer.tsx', import.meta.url)), 'utf8');
  assert.match(hook, /BackHandler\.addEventListener/);
  assert.match(hook, /setTvFullscreen\(true\)/);
  for (const source of [addons, detail]) {
    assert.match(source, /useTvVodFullscreen/);
    assert.match(source, /onPlaying=\{handleTvVodPlaying\}/);
    assert.match(source, /fullscreen=\{Platform\.isTV \? tvFullscreen : undefined\}/);
    assert.match(source, /scrollEnabled=\{!tvFullscreen\}/);
    assert.match(source, /styles\.fullscreenPlayerFrame/);
  }
  assert.match(player, /usesModal/);
  assert.match(player, /onToggleFullscreen/);
});

test('las cards VOD tienen un único objetivo de foco en TV', () => {
  for (const source of [
    readFileSync(fileURLToPath(new URL('./VodCard.tsx', import.meta.url)), 'utf8'),
    readFileSync(fileURLToPath(new URL('./AddonVodCard.tsx', import.meta.url)), 'utf8'),
  ]) {
    assert.match(source, /focusable=\{!Platform\.isTV\}/);
    assert.match(source, /hasTVPreferredFocus=\{preferFocus\}/);
  }
});

test('las filas VOD/Home virtualizan pósters y no retienen imágenes grandes en memoria', () => {
  const vod = readFileSync(fileURLToPath(new URL('./VodScreen.tsx', import.meta.url)), 'utf8');
  const home = readFileSync(fileURLToPath(new URL('../home/HomeScreen.tsx', import.meta.url)), 'utf8');
  const addons = readFileSync(fileURLToPath(new URL('../addons/AddonsScreen.tsx', import.meta.url)), 'utf8');
  assert.match(vod, /<FlatList/);
  assert.match(vod, /initialNumToRender=/);
  assert.match(home, /<FlatList/);
  assert.match(home, /initialNumToRender=/);
  for (const source of [
    home,
    addons,
    readFileSync(fileURLToPath(new URL('./VodCard.tsx', import.meta.url)), 'utf8'),
    readFileSync(fileURLToPath(new URL('./AddonVodCard.tsx', import.meta.url)), 'utf8'),
  ]) {
    assert.match(source, /cachePolicy="disk"/);
  }
});

test('temporadas y episodios muestran foco visible en TV', () => {
  const chip = readFileSync(fileURLToPath(new URL('../admin/adminShared.tsx', import.meta.url)), 'utf8');
  const addons = readFileSync(fileURLToPath(new URL('../addons/AddonsScreen.tsx', import.meta.url)), 'utf8');
  const detail = readFileSync(fileURLToPath(new URL('./VodDetailScreen.tsx', import.meta.url)), 'utf8');
  assert.match(chip, /style=\{\(\{ pressed, focused \}\) => \[/);
  assert.match(chip, /focused \? colors\.focus/);
  assert.match(chip, /borderWidth: focused \? 2 : 1/);
  assert.match(addons, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.episodeRow/);
  assert.match(addons, /borderColor: focused \? colors\.focus : active \? colors\.primary/);
  assert.match(detail, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.seasonChip/);
  assert.match(detail, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.episodeRow/);
});

test('los filtros VOD muestran foco visible en TV', () => {
  const vod = readFileSync(fileURLToPath(new URL('./VodScreen.tsx', import.meta.url)), 'utf8');
  assert.match(vod, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.chip/);
  assert.match(vod, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.selectButton/);
  assert.match(vod, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.yearOption/);
  assert.match(vod, /style=\{\(\{ focused \}\) => \[\s*styles\.modalIconButton/);
});
