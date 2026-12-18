import { afterEach, describe, expect, it, vi } from 'vitest';
import { EncryptionService } from '../common/encryption.service.js';
import type { EnvConfig } from '../config/env.js';
import { StreamHealthService } from './stream-health.service.js';

const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_ENV = { allowPrivateUpstreams: true } as EnvConfig;
const CHANNEL_ID = '64b7f0c2a1b2c3d4e5f60718';

function makeOffer(url: string) {
  return {
    sourceId: 's1',
    streamUrlEncrypted: new EncryptionService(KEY).encrypt(url),
    headersEncrypted: null,
    catchup: { supported: false, type: null, days: 7, sourceTemplate: null, timezone: 'UTC', correctionHours: 0 },
    lastSeenAt: new Date(),
    healthy: null,
    rawName: 'Canal',
  };
}

function buildService(offers: ReturnType<typeof makeOffer>[], previousFailures = 0) {
  const channel = {
    _id: CHANNEL_ID,
    offers,
    health: {
      status: 'unknown',
      lastCheckedAt: null,
      lastError: null,
      latencyMs: null,
      consecutiveFailures: previousFailures,
    },
  };
  const updateCalls: Array<{ filter: Record<string, unknown>; $set: Record<string, unknown> }> = [];
  const channelModel = {
    findById: vi.fn(() => ({ exec: vi.fn().mockResolvedValue(channel) })),
    updateOne: vi.fn((filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      updateCalls.push({ filter, $set: update.$set });
      return { exec: vi.fn().mockResolvedValue({}) };
    }),
  };
  const channelsService = {
    getSourceInfoMap: vi.fn().mockResolvedValue(
      new Map([['s1', { id: 's1', name: 'Fuente', enabled: true, priority: 1, createdAt: null }]]),
    ),
  };
  const service = new StreamHealthService(channelModel as never, channelsService as never, new EncryptionService(KEY), TEST_ENV);
  return { service, channelModel, updateCalls };
}

describe('StreamHealthService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reintenta una vez y marca online si el segundo intento responde', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ status: 200, body: null });
    vi.stubGlobal('fetch', fetchMock);
    const { service, updateCalls } = buildService([makeOffer('https://up.example/a.m3u8')]);

    const result = await service.checkChannel(CHANNEL_ID);
    expect(result.status).toBe('online');
    expect(result.lastError).toBeNull();
    expect(result.consecutiveFailures).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers as HeadersInit);
    expect(headers.get('range')).toBe('bytes=0-1023');
    const healthUpdate = updateCalls.find((call) => 'health' in call.$set);
    expect((healthUpdate?.$set.health as { status: string } | undefined)?.status).toBe('online');
    const offerUpdate = updateCalls.find((call) => 'offers.$.healthy' in call.$set);
    expect(offerUpdate?.$set['offers.$.healthy']).toBe(true);
    // El array offers no se reemplaza en bloque (evita pisar cambios de un sync concurrente).
    expect(updateCalls.every((call) => !('offers' in call.$set))).toBe(true);
  });

  it('marca offline tras dos fallos y suma consecutiveFailures', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('network'));
    vi.stubGlobal('fetch', fetchMock);
    const { service, updateCalls } = buildService([makeOffer('https://up.example/a.m3u8')], 2);

    const result = await service.checkChannel(CHANNEL_ID);
    expect(result.status).toBe('offline');
    expect(result.lastError).toBe('Error de red');
    expect(result.consecutiveFailures).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const offerUpdate = updateCalls.find((call) => 'offers.$.healthy' in call.$set);
    expect(offerUpdate?.$set['offers.$.healthy']).toBe(false);
    const healthUpdate = updateCalls.find((call) => 'health' in call.$set);
    expect((healthUpdate?.$set.health as { consecutiveFailures: number } | undefined)?.consecutiveFailures).toBe(3);
  });

  it('prueba la siguiente oferta si la de mayor prioridad está caída', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ status: 206, body: null });
    vi.stubGlobal('fetch', fetchMock);
    const { service } = buildService([
      makeOffer('https://up.example/primary.m3u8'),
      makeOffer('https://up.example/fallback.m3u8'),
    ]);

    const result = await service.checkChannel(CHANNEL_ID);
    expect(result.status).toBe('online');
    expect(result.consecutiveFailures).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[2]?.[0])).toBe('https://up.example/fallback.m3u8');
  });

  it('sin ofertas de fuentes habilitadas devuelve unknown sin llamar al upstream', async () => {    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { service, updateCalls } = buildService([]);
    const result = await service.checkChannel(CHANNEL_ID);
    expect(result.status).toBe('unknown');
    expect(result.lastError).toBeNull();
    expect(result.consecutiveFailures).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    const healthUpdate = updateCalls.find((call) => 'health' in call.$set);
    expect((healthUpdate?.$set.health as { status: string } | undefined)?.status).toBe('unknown');
    expect(updateCalls.some((call) => 'offers.$.healthy' in call.$set)).toBe(false);
  });
});
