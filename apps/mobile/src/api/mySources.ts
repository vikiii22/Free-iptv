import { apiFetch } from './client';

export interface UserSource {
  id: string;
  name: string;
  type: 'url' | 'upload';
  enabled: boolean;
  priority: number;
  syncCron: string;
  hasUrl: boolean;
  hasFile: boolean;
  lastSyncStatus: 'never' | 'ok' | 'error';
  lastSyncError: string | null;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  stats: { channels: number; channelsNew?: number; channelsUpdated?: number; channelsRemoved?: number; movies?: number; series?: number; episodes?: number; skipped?: number; errors: number };
  ownerId?: string | null;
  ownerEmail?: string | null;
  ownerUsername?: string | null;
  isPersonal?: boolean;
  createdAt: string;
  updatedAt: string;
}

export function fetchMySources(): Promise<{ items: UserSource[] }> {
  return apiFetch('/me/sources');
}

export function createMySourceUrl(body: { name: string; url: string; syncCron?: string }): Promise<UserSource> {
  return apiFetch('/me/sources', { method: 'POST', body });
}

export function uploadMySource(form: FormData): Promise<UserSource> {
  return apiFetch('/me/sources/upload', { method: 'POST', body: form });
}

export function updateMySource(id: string, body: { name?: string; url?: string; syncCron?: string; enabled?: boolean }): Promise<UserSource> {
  return apiFetch(`/me/sources/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function replaceMySourceFile(id: string, form: FormData): Promise<UserSource> {
  return apiFetch(`/me/sources/${encodeURIComponent(id)}/file`, { method: 'PUT', body: form });
}

export function deleteMySource(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/me/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function syncMySource(id: string): Promise<{ source: UserSource; stats: UserSource['stats'] }> {
  return apiFetch(`/me/sources/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} });
}
