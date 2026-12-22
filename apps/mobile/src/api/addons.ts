import { apiFetch } from './client';

export interface AddonCatalogDescriptor {
  type: string;
  id: string;
  name?: string;
  pageSize?: number;
  extra?: Array<{ name: string; isRequired?: boolean; options?: string[] }>;
}

export interface AddonPublic {
  id: string;
  version: string;
  name: string;
  description: string;
  logo: string | null;
  background: string | null;
  types: string[];
  catalogs: AddonCatalogDescriptor[];
  resources: Array<string | Record<string, unknown>>;
  internal: boolean;
}

export interface AdminAddon extends AddonPublic {
  recordId?: string;
  hasUrl?: boolean;
  enabled?: boolean;
  lastError?: string | null;
  lastFetchedAt?: string | null;
  createdAt?: string;
}

export interface AddonCatalogItem {
  addonId: string;
  addonName: string;
  id: string;
  imdbId?: string | null;
  type: string;
  name: string;
  poster: string | null;
  description: string | null;
  releaseInfo: string | null;
  genres?: string[];
  rating?: string | null;
}

export interface AddonFavorite {
  id: string;
  addonId: string;
  addonName: string;
  type: string;
  name: string;
  poster: string | null;
  description: string | null;
  releaseInfo: string | null;
  genres: string[];
  createdAt: string;
}

export interface AddonFavoriteInput {
  addonId: string;
  addonName: string;
  type: 'movie' | 'series';
  id: string;
  name: string;
  poster?: string | null;
  description?: string | null;
  releaseInfo?: string | null;
  genres?: string[];
}

export function addonFavoriteKey(item: { addonId: string; type: string; id: string }): string {
  return `${item.addonId}:${item.type}:${item.id}`;
}

export function fetchAddonFavorites(): Promise<{ items: AddonFavorite[] }> {
  return apiFetch('/addons/favorites');
}

export function setAddonFavorite(
  item: AddonFavoriteInput,
  favorite: boolean,
): Promise<{ favorite: boolean }> {
  return apiFetch('/addons/favorite', { method: 'PUT', body: { ...item, favorite } });
}

export function addonCatalogItemToFavoriteInput(item: AddonCatalogItem): AddonFavoriteInput | null {
  if (item.type !== 'movie' && item.type !== 'series') return null;
  return {
    addonId: item.addonId,
    addonName: item.addonName,
    type: item.type,
    id: item.id,
    name: item.name,
    poster: item.poster ?? null,
    description: item.description ?? null,
    releaseInfo: item.releaseInfo ?? null,
    genres: item.genres ?? [],
  };
}

export interface AddonMeta {
  id: string;
  type: string;
  name: string;
  imdbId?: string;
  poster?: string;
  background?: string;
  description?: string;
  releaseInfo?: string;
  cast?: string[];
  director?: string[];
  genres?: string[];
  runtime?: string;
  imdbRating?: string;
  ageRating?: string;
  videos?: Array<{ id: string; title: string; season?: number; episode?: number; overview?: string; thumbnail?: string }>;
}

export interface AddonStreamDescriptor {
  index: number;
  addonId: string;
  addonName: string;
  name: string | null;
  title: string | null;
  description: string | null;
  format: 'hls' | 'file' | 'torrent';
  playable: boolean;
  reason?: string | null;
  magnetUri?: string | null;
}

export interface AddonSubtitleOption {
  index?: number;
  lang: string;
  label: string;
}

export interface AddonPlaybackTicket {
  proxyUrl: string;
  directProxyUrl?: string;
  expiresAt: string;
  mode: 'addon';
  title: string;
  format: 'hls' | 'file' | 'transcode';
  addonId: string;
  durationSeconds?: number | null;
  audioTracks?: string[];
  subtitles?: AddonSubtitleOption[];
  metadataPending?: boolean;
}

export interface AddonPlaybackMetadata {
  durationSeconds: number | null;
  audioTracks: string[];
  subtitles: AddonSubtitleOption[];
  pending: boolean;
}

export interface AddonSubtitleCue {
  start: number;
  end: number;
  text: string;
}

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

export function fetchAddons(): Promise<{ items: AddonPublic[] }> {
  return apiFetch('/addons');
}

export interface AddonCatalogError {
  addonId: string;
  addonName: string;
  message: string;
}

export function fetchAddonCatalog(params: {
  type: string;
  id: string;
  search?: string;
  addonId?: string;
  skip?: number;
  genre?: string;
  year?: number;
  language?: string;
}): Promise<{ items: AddonCatalogItem[]; errors?: AddonCatalogError[] }> {
  return apiFetch(`/addons/catalog${qs(params)}`);
}

export function fetchAddonMeta(type: string, id: string, addonId?: string): Promise<{ addonId: string; meta: AddonMeta }> {
  return apiFetch(`/addons/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}${qs({ addonId })}`);
}

export function fetchAddonStreams(type: string, id: string): Promise<{ items: AddonStreamDescriptor[] }> {
  return apiFetch(`/addons/streams/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
}

export function fetchAddonPlaybackMetadata(params: {
  type: string;
  id: string;
  index: number;
}): Promise<AddonPlaybackMetadata> {
  return apiFetch(`/addons/playback/metadata${qs(params)}`);
}

export function fetchAddonSubtitleCues(params: {
  type: string;
  id: string;
  index: number;
  track: number;
  start: number;
  duration?: number;
}): Promise<{ cues: AddonSubtitleCue[] }> {
  return apiFetch(`/addons/playback/subtitles${qs(params)}`);
}

export function requestAddonPlayback(body: {
  type: string;
  id: string;
  addonId?: string;
  index: number;
  startSeconds?: number;
  audioTrack?: number;
}): Promise<AddonPlaybackTicket> {
  return apiFetch('/addons/playback', { method: 'POST', body });
}

export function fetchAdminAddons(): Promise<{ items: AdminAddon[] }> {
  return apiFetch('/admin/addons');
}

export function fetchMyAddons(): Promise<{ items: AdminAddon[] }> {
  return apiFetch('/me/addons');
}

export function installMyAddon(manifestUrl: string): Promise<AdminAddon> {
  return apiFetch('/me/addons', { method: 'POST', body: { manifestUrl } });
}

export function updateMyAddon(id: string, body: { enabled?: boolean }): Promise<AdminAddon> {
  return apiFetch(`/me/addons/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function refreshMyAddon(id: string): Promise<AdminAddon> {
  return apiFetch(`/me/addons/${encodeURIComponent(id)}/refresh`, { method: 'POST', body: {} });
}

export function deleteMyAddon(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/me/addons/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function installAdminAddon(manifestUrl: string): Promise<AdminAddon> {
  return apiFetch('/admin/addons', { method: 'POST', body: { manifestUrl } });
}

export function updateAdminAddon(id: string, body: { enabled?: boolean }): Promise<AdminAddon> {
  return apiFetch(`/admin/addons/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function refreshAdminAddon(id: string): Promise<AdminAddon> {
  return apiFetch(`/admin/addons/${encodeURIComponent(id)}/refresh`, { method: 'POST', body: {} });
}

export function deleteAdminAddon(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/addons/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
