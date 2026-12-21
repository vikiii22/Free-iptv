import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATIVE_LIVE_LOAD_TIMEOUT_MS,
  buildNativeVideoSource,
  initialNativeLiveStage,
  initialVlcLiveStage,
  isNativeLoadingStatus,
  nativeLiveSource,
  nextNativeLiveStage,
  nextVlcLiveSource,
} from './nativePlayback';

const PROXY = 'http://10.0.2.2:3000/api/v1/proxy/stream?t=direct';
const DIRECT = 'http://10.0.2.2:3000/api/v1/proxy/stream?t=raw-ts';
const TRANSCODE = 'http://10.0.2.2:3000/api/v1/proxy/transcode?t=direct';

test('marca explícitamente el proxy HLS como contenido hls para ExoPlayer', () => {
  assert.deepEqual(buildNativeVideoSource(PROXY, 'hls'), {
    uri: PROXY,
    contentType: 'hls',
  });
});

test('un error del HLS directo reintenta el mismo proxy como TS progresivo sin requerir FFmpeg', () => {
  assert.equal(nextNativeLiveStage('hls', false), 'progressive');
  assert.deepEqual(nativeLiveSource('progressive', PROXY, undefined), {
    src: PROXY,
    contentType: 'progressive',
  });
});

test('los canales Xtream con directProxyUrl arrancan por TS continuo sin pasar por HLS ni FFmpeg', () => {
  const ticket = { proxyUrl: PROXY, directProxyUrl: DIRECT };
  assert.equal(initialNativeLiveStage(ticket), 'direct');
  assert.deepEqual(nativeLiveSource('direct', PROXY, undefined, DIRECT), {
    src: DIRECT,
    contentType: 'progressive',
  });
});

test('si el TS directo falla pasa a HLS y luego a progresivo antes de FFmpeg', () => {
  assert.equal(initialNativeLiveStage({ proxyUrl: PROXY }), 'hls');
  assert.equal(nextNativeLiveStage('direct', false), 'hls');
  assert.equal(nextNativeLiveStage('direct', true), 'hls');
  assert.deepEqual(nativeLiveSource('direct', PROXY, undefined, undefined), {
    src: PROXY,
    contentType: 'hls',
  });
});

test('solo tras fallar también el directo progresivo se usa FFmpeg si está disponible', () => {
  assert.equal(nextNativeLiveStage('progressive', false), null);
  assert.equal(nextNativeLiveStage('progressive', true), 'transcode');
  assert.equal(nextNativeLiveStage('transcode', true), null);
  assert.deepEqual(nativeLiveSource('transcode', PROXY, TRANSCODE), {
    src: TRANSCODE,
    contentType: 'progressive',
  });
});

test('la fuente preferida del directo nativo es HLS aunque el usuario no tenga FFmpeg', () => {
  assert.deepEqual(nativeLiveSource('hls', PROXY, undefined), {
    src: PROXY,
    contentType: 'hls',
  });
});

test('el watchdog considera colgado solo los estados idle/loading y tiene un límite razonable', () => {
  assert.equal(isNativeLoadingStatus('idle'), true);
  assert.equal(isNativeLoadingStatus('loading'), true);
  assert.equal(isNativeLoadingStatus('readyToPlay'), false);
  assert.equal(isNativeLoadingStatus('error'), false);
  assert.ok(NATIVE_LIVE_LOAD_TIMEOUT_MS >= 5000 && NATIVE_LIVE_LOAD_TIMEOUT_MS <= 20000);
});

test('VLC en directo usa TS directo si existe y luego cae a HLS antes de fallar', () => {
  assert.equal(initialVlcLiveStage(DIRECT), 'direct');
  assert.equal(initialVlcLiveStage(undefined), 'hls');
  assert.equal(nextVlcLiveSource('direct', true), 'hls');
  assert.equal(nextVlcLiveSource('direct', false), null);
  assert.equal(nextVlcLiveSource('hls', true), null);
});
