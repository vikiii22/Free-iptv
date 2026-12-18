import { apiFetch } from './client';
import type { PlaybackSession } from './types';

export function startPlaybackSession(body: {
  mediaId: string;
  episodeId?: string;
  positionSeconds?: number;
  durationSeconds?: number;
}): Promise<PlaybackSession> {
  return apiFetch<PlaybackSession>('/playback/sessions', { method: 'POST', body });
}

export function updatePlaybackSession(
  sessionId: string,
  body: { positionSeconds: number; durationSeconds?: number; state?: 'playing' | 'paused' },
): Promise<PlaybackSession> {
  return apiFetch<PlaybackSession>(`/playback/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    body,
  });
}

export function endPlaybackSession(
  sessionId: string,
  body: { positionSeconds?: number } = {},
): Promise<{ completed: boolean; positionSeconds: number; durationSeconds: number; percentage: number }> {
  return apiFetch(`/playback/sessions/${encodeURIComponent(sessionId)}/end`, {
    method: 'POST',
    body,
  });
}
