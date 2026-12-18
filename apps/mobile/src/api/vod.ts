import { apiFetch } from './client';
import type {
  HomeResponse,
  MyListResponse,
  VodCard,
  VodDetail,
  VodListResponse,
  VodPlaybackTicket,
} from './types';

export interface VodCatalogQuery {
  search?: string;
  genre?: string;
  year?: number;
  language?: string;
  kind?: 'movie' | 'series';
  sort?: 'recent' | 'popular' | 'title' | 'rating';
  page?: number;
  limit?: number;
}

export function fetchHome(): Promise<HomeResponse> {
  return apiFetch<HomeResponse>('/home');
}

export function fetchVodCatalog(query: VodCatalogQuery = {}): Promise<VodListResponse> {
  const params = new URLSearchParams();
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.genre) params.set('genre', query.genre);
  if (query.year) params.set('year', String(query.year));
  if (query.language) params.set('language', query.language);
  if (query.kind) params.set('kind', query.kind);
  if (query.sort) params.set('sort', query.sort);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const suffix = params.toString();
  return apiFetch<VodListResponse>(`/vod${suffix ? `?${suffix}` : ''}`);
}

export function fetchVodDetail(id: string): Promise<VodDetail> {
  return apiFetch<VodDetail>(`/vod/${encodeURIComponent(id)}`);
}

export function setVodFavorite(id: string, favorite: boolean): Promise<{ favorite: boolean }> {
  return apiFetch<{ favorite: boolean }>(`/vod/${encodeURIComponent(id)}/favorite`, {
    method: 'PUT',
    body: { favorite },
  });
}

export function fetchMyList(): Promise<MyListResponse> {
  return apiFetch<MyListResponse>('/my-list');
}

export function requestVodPlayback(
  mediaId: string,
  body: { episodeId?: string; parentalUnlockToken?: string } = {},
): Promise<VodPlaybackTicket> {
  return apiFetch<VodPlaybackTicket>(`/vod/${encodeURIComponent(mediaId)}/playback`, {
    method: 'POST',
    body,
  });
}

export type { VodCard };
