import { apiFetch } from './client';
import type { EpgProgramSummary, LiveChannel, LiveChannelCategory, PlaybackTicket } from './types';

export interface LiveChannelsQuery {
  search?: string;
  categoryId?: string;
  favoritesOnly?: boolean;
}

export async function fetchLiveChannels(query: LiveChannelsQuery = {}): Promise<LiveChannel[]> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.categoryId) params.set('categoryId', query.categoryId);
  if (query.favoritesOnly) params.set('favoritesOnly', 'true');
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const response = await apiFetch<{ items: LiveChannel[] }>(`/channels${suffix}`);
  return response.items;
}

export async function fetchLiveChannelCategories(): Promise<LiveChannelCategory[]> {
  const response = await apiFetch<{ items: LiveChannelCategory[] }>('/channels/categories');
  return response.items;
}

export async function setLiveChannelFavorite(
  channelId: string,
  favorite: boolean,
): Promise<{ favorite: boolean }> {
  return apiFetch<{ favorite: boolean }>(`/channels/${encodeURIComponent(channelId)}/favorite`, {
    method: 'PUT',
    body: { favorite },
  });
}

export async function fetchPlaybackTicket(channelId: string): Promise<PlaybackTicket> {
  return apiFetch<PlaybackTicket>(`/channels/${encodeURIComponent(channelId)}/playback`, {
    method: 'POST',
    body: {},
  });
}

export async function fetchChannelPrograms(
  channelId: string,
  query: { date?: string; tzOffset?: number } = {},
): Promise<EpgProgramSummary[]> {
  const params = new URLSearchParams();
  if (query.date) params.set('date', query.date);
  if (query.tzOffset !== undefined) params.set('tzOffset', String(query.tzOffset));
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const response = await apiFetch<{ items: EpgProgramSummary[] }>(
    `/channels/${encodeURIComponent(channelId)}/programs${suffix}`,
  );
  return response.items;
}
