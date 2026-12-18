import { apiFetch } from './client';

export interface AddonCatalogDescriptor {
  type: string;
  id: string;
  name?: string;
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
  type: string;
  name: string;
  poster: string | null;
  description: string | null;
  releaseInfo: string | null;
  genres?: string[];
}

export interface AddonMeta {
  id: string;
  type: string;
  name: string;
  poster?: string;
  background?: string;
  description?: string;
  releaseInfo?: string;
  cast?: string[];
  director?: string[];
  genres?: string[];
  videos?: Array<{ id: string; title: string; season?: number; episode?: number; overview?: string; thumbnail?: string }>;
}

export interface AddonStreamDescriptor {
  index: number;
  addonId: string;
  addonName: string;
  name: string | null;
  title: string | null;
  description: string | null;
  format: 'hls' | 'file';
}

export interface AddonPlaybackTicket {
  proxyUrl: string;
  expiresAt: string;
  mode: 'addon';
  title: string;
  format: 'hls' | 'file';
  addonId: string;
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

export function fetchAddonCatalog(params: { type: string; id: string; search?: string; addonId?: string }): Promise<{ items: AddonCatalogItem[] }> {
  return apiFetch(`/addons/catalog${qs(params)}`);
}

export function fetchAddonMeta(type: string, id: string, addonId?: string): Promise<{ addonId: string; meta: AddonMeta }> {
  return apiFetch(`/addons/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}${qs({ addonId })}`);
}

export function fetchAddonStreams(type: string, id: string): Promise<{ items: AddonStreamDescriptor[] }> {
  return apiFetch(`/addons/streams/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
}

export function requestAddonPlayback(body: { type: string; id: string; addonId?: string; index: number }): Promise<AddonPlaybackTicket> {
  return apiFetch('/addons/playback', { method: 'POST', body });
}

export function fetchAdminAddons(): Promise<{ items: AdminAddon[] }> {
  return apiFetch('/admin/addons');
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
