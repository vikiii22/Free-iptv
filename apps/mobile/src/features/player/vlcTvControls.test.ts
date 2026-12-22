import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(file: string): string {
  return readFileSync(new URL(file, import.meta.url), 'utf8');
}

test('VlcSeekBar atrapa el foco izquierda/derecha para hacer seek con D-pad', () => {
  const source = read('./VlcSeekBar.tsx');
  assert.match(source, /TVFocusGuideView/);
  assert.match(source, /trapFocusLeft/);
  assert.match(source, /trapFocusRight/);
  assert.match(source, /tvSeekAction/);
  assert.match(source, /previewSeekSeconds/);
});

test('VlcPlayerControls no enfoca el fondo y da foco visible e inicial en TV', () => {
  const source = read('./VlcPlayerControls.tsx');
  assert.match(source, /accessibilityLabel=\{t\('player\.videoArea'\)\}[\s\S]{0,200}focusable=\{false\}/);
  assert.match(source, /hasTVPreferredFocus=\{fullscreen\}/);
  assert.match(source, /player\.showControls/);
  assert.match(source, /trackButtonStyle\(focused/);
  assert.match(source, /centerButtonStyle\(focused/);
});

test('VlcPlayerControls atiende mando con controles ocultos sin romper VlcSeekBar', () => {
  const source = read('./VlcPlayerControls.tsx');
  assert.match(source, /useTVEventHandler/);
  assert.match(source, /type === 'playPause'/);
  assert.match(source, /previewSeekSeconds/);
  assert.match(source, /onTvZap/);
  assert.match(source, /onControlsVisibilityChange/);
  assert.match(source, /requestTVFocus/);
  assert.match(source, /revealWithFocus/);
});

test('VlcSeekBar aplica el seek automáticamente y muestra preview de tiempo y recorrido', () => {
  const source = read('./VlcSeekBar.tsx');
  assert.match(source, /AUTO_SEEK_DELAY_MS/);
  assert.match(source, /scheduleAutoSeek/);
  assert.match(source, /flushPendingSeek/);
  assert.match(source, /onSeekRef\.current\(/);
  assert.match(source, /-preview/);
  assert.match(source, /previewBubble/);
  assert.match(source, /previewRange/);
  assert.match(source, /positionMarker/);
  assert.match(source, /previewSeekSeconds\([\s\S]*tvPreviewRef\.current/);
});

test('TrackPicker muestra foco visible y enfoca la pista activa en TV', () => {
  const source = read('./TrackPicker.tsx');
  assert.match(source, /focusable=\{false\}/);
  assert.match(source, /hasTVPreferredFocus=\{Platform\.isTV && index === preferredIndex\}/);
  assert.match(source, /focused \? colors\.focus/);
  assert.match(source, /borderWidth: focused \? 2 : 1/);
});

test('VLC móvil usa SurfaceView para renderizar vídeo en Android', () => {
  const surface = read('./vlcSurface.ts');
  const live = read('./VlcLivePlayer.tsx');
  const vod = read('../vod/VlcVodPlayer.tsx');
  assert.match(surface, /Platform\.OS === 'android' && !Platform\.isTV \? 'surface' : undefined/);
  assert.match(live, /surfaceType=\{VLC_SURFACE_TYPE\}/);
  assert.match(vod, /surfaceType=\{VLC_SURFACE_TYPE\}/);
});

test('los controles no se auto-ocultan mientras se avanza la barra', () => {
  const seek = read('./VlcSeekBar.tsx');
  const controls = read('./VlcPlayerControls.tsx');
  assert.match(seek, /onScrubbingChange/);
  assert.match(seek, /reportScrubbing\(true\)/);
  assert.match(seek, /reportScrubbing\(false\)/);
  assert.match(controls, /seekScrubbingRef/);
  assert.match(controls, /if \(!playing \|\| picker !== null \|\| seekScrubbing/);
  assert.match(controls, /onScrubbingChange=\{handleSeekScrubbingChange\}/);
});
