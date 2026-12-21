import { apiFetch } from './client';
import type { VodCard, VodDetail } from './types';

export interface AdminDashboard {
  totals: { users: number; channels: number; media: number; sources: number; epgSources: number };
  activeUsersNow: number;
  activeLiveStreams: number;
  topChannels7d: Array<{ id: string; name: string; views: number }>;
  recentErrors: Array<{ type: string; message: string; at: string; entityId: string | null; name: string | null }>;
}

export interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  role: 'user' | 'support' | 'admin';
  status: 'pending_verification' | 'pending_approval' | 'active' | 'suspended' | 'banned';
  emailVerifiedAt: string | null;
  mustChangePassword: boolean;
  flagFfmpeg: boolean;
  maxDevices: number | null;
  planId: string | null;
  expiresAt: string | null;
  locale: 'es' | 'en';
  parentalEnabled: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  activeSessionsCount: number;
}

export interface AdminUserDetail extends AdminUserRow {
  sessions: Array<{
    id: string;
    deviceName: string;
    deviceType: string;
    ip: string;
    userAgent: string;
    createdAt: string;
    lastActiveAt: string;
    expiresAt: string;
    impersonatedBy: string | null;
  }>;
  favorites: {
    channels: Array<{ id: string; number: number; name: string; logo: string | null }>;
    media: Array<{ id: string; title: string; kind: string; poster: string | null }>;
  };
  history: Array<{
    id: string;
    mediaTitle: string | null;
    episodeId: string | null;
    positionSeconds: number;
    durationSeconds: number;
    state: string;
    completed: boolean;
    updatedAt: string;
  }>;
  planName: string | null;
}

export interface AdminUserList {
  items: AdminUserRow[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminPlan {
  id: string;
  name: string;
  description: string;
  maxDevices: number | null;
  allowCatchup: boolean;
  categoryIds: string[];
  channelIds: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCategory {
  id: string;
  type: 'live' | 'vod' | 'genre';
  name: string;
  slug: string;
  sort: number;
  visible: boolean;
  channelsCount?: number;
}

export interface AdminSource {
  id: string;
  name: string;
  ownerId?: string | null;
  ownerEmail?: string | null;
  ownerUsername?: string | null;
  isPersonal?: boolean;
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
  stats: { channels: number; movies: number; series: number; episodes: number; errors: number };
  createdAt: string;
  updatedAt: string;
}

export interface AdminChannel {
  id: string;
  name: string;
  number: number;
  logo: string | null;
  categoryId: string | null;
  categoryName: string | null;
  tvgId: string | null;
  epgId: string | null;
  isVisible: boolean;
  available: boolean;
  health: { status: string; lastCheckedAt: string | null; lastError: string | null; latencyMs: number | null; consecutiveFailures: number };
  offers: Array<{ sourceId: string; sourceName: string | null; priority: number | null; healthy: boolean | null; catchupSupported: boolean }>;
}

export interface AdminEpgSource {
  id: string;
  name: string;
  type: 'url' | 'demo';
  enabled: boolean;
  syncCron: string;
  hasUrl: boolean;
  lastSyncStatus: 'never' | 'ok' | 'error';
  lastSyncError: string | null;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  stats: { channels: number; programmes: number; linked: number; errors: number };
}

export interface AdminVodDetail extends VodCard {
  isVisible: boolean;
  offersCount: number;
  tmdbId: string | null;
  countries: string[];
  cast: string[];
  director: string[];
  trailerUrl: string | null;
  popularity: number;
}

export interface AdminVodList {
  items: AdminVodDetail[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminHeroSlide {
  id: string;
  title: string;
  subtitle: string;
  mediaId: string | null;
  imageUrl: string | null;
  ctaLabel: string;
  order: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminHomeRow {
  id: string;
  title: string;
  type: 'trending' | 'continue' | 'recent' | 'genre' | 'manual';
  genre: string;
  mediaIds: string[];
  order: number;
  active: boolean;
  limit: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSettings {
  registrationMode: 'open' | 'invite' | 'approval';
  requireEmailVerification: boolean;
  defaultMaxDevices: number;
  accessTokenTtlSeconds: number;
  refreshTtlDays: number;
  refreshTtlHoursShort: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  maintenance: { enabled: boolean; message: string };
  tmdb: { hasTmdbKey: boolean };
  smtp: { host: string; port: number; secure: boolean; user: string; from: string; hasPassword: boolean };
  classification: { seriesPatterns: string[]; seriesGroups: string[]; vodGroups: string[]; vodExtensions: string[] };
}

export interface AdminAuditItem {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  changes: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface AdminOutboxItem {
  id: string;
  to: string;
  subject: string;
  template: string;
  status: string;
  error: string | null;
  text: string;
  html: string;
  createdAt: string;
}

function queryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
}

export function fetchAdminDashboard(): Promise<AdminDashboard> {
  return apiFetch<AdminDashboard>('/admin/dashboard');
}

export function fetchAdminUsers(params: { search?: string; role?: string; status?: string; planId?: string; page?: number; limit?: number } = {}): Promise<AdminUserList> {
  return apiFetch<AdminUserList>(`/admin/users${queryString(params)}`);
}

export function fetchAdminUser(id: string): Promise<AdminUserDetail> {
  return apiFetch<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`);
}

export function createAdminUser(body: Record<string, unknown>): Promise<AdminUserRow> {
  return apiFetch<AdminUserRow>('/admin/users', { method: 'POST', body });
}

export function updateAdminUser(id: string, body: Record<string, unknown>): Promise<AdminUserRow> {
  return apiFetch<AdminUserRow>(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminUser(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function resetAdminUserPassword(id: string): Promise<{ ok: boolean; devResetUrl?: string }> {
  return apiFetch(`/admin/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: {} });
}

export function verifyAdminUserEmail(id: string): Promise<AdminUserRow> {
  return apiFetch(`/admin/users/${encodeURIComponent(id)}/verify-email`, { method: 'POST', body: {} });
}

export function forceAdminUserPasswordChange(id: string): Promise<AdminUserRow> {
  return apiFetch(`/admin/users/${encodeURIComponent(id)}/force-password-change`, { method: 'POST', body: {} });
}

export function revokeAdminUserSessions(id: string): Promise<{ revoked: number }> {
  return apiFetch(`/admin/users/${encodeURIComponent(id)}/revoke-sessions`, { method: 'POST', body: {} });
}

export function fetchAdminPlans(): Promise<{ items: AdminPlan[] }> {
  return apiFetch('/admin/plans');
}

export function createAdminPlan(body: Record<string, unknown>): Promise<AdminPlan> {
  return apiFetch('/admin/plans', { method: 'POST', body });
}

export function updateAdminPlan(id: string, body: Record<string, unknown>): Promise<AdminPlan> {
  return apiFetch(`/admin/plans/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminPlan(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAdminCategories(type?: string): Promise<{ items: AdminCategory[] }> {
  return apiFetch(`/admin/categories${queryString({ type })}`);
}

export function createAdminCategory(body: Record<string, unknown>): Promise<AdminCategory> {
  return apiFetch('/admin/categories', { method: 'POST', body });
}

export function updateAdminCategory(id: string, body: Record<string, unknown>): Promise<AdminCategory> {
  return apiFetch(`/admin/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminCategory(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAdminSources(): Promise<{ items: AdminSource[] }> {
  return apiFetch('/admin/sources');
}

export function createAdminSource(body: Record<string, unknown>): Promise<AdminSource> {
  return apiFetch('/admin/sources', { method: 'POST', body });
}

export function updateAdminSource(id: string, body: Record<string, unknown>): Promise<AdminSource> {
  return apiFetch(`/admin/sources/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminSource(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function syncAdminSource(id: string): Promise<{ source: AdminSource; stats: unknown }> {
  return apiFetch(`/admin/sources/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} });
}

export function uploadAdminSource(form: FormData): Promise<AdminSource> {
  return apiFetch('/admin/sources/upload', { method: 'POST', body: form });
}

export function replaceAdminSourceFile(id: string, form: FormData): Promise<AdminSource> {
  return apiFetch(`/admin/sources/${encodeURIComponent(id)}/file`, { method: 'PUT', body: form });
}

export function fetchAdminChannels(params: { search?: string; available?: string; visible?: string } = {}): Promise<{ items: AdminChannel[] }> {
  return apiFetch(`/admin/channels${queryString(params)}`);
}

export function updateAdminChannel(id: string, body: Record<string, unknown>): Promise<AdminChannel> {
  return apiFetch(`/admin/channels/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function runHealthCheck(): Promise<unknown> {
  return apiFetch('/admin/health/check', { method: 'POST', body: {} });
}

export function fetchAdminEpgSources(): Promise<{ items: AdminEpgSource[] }> {
  return apiFetch('/admin/epg/sources');
}

export function createAdminEpgSource(body: Record<string, unknown>): Promise<AdminEpgSource> {
  return apiFetch('/admin/epg/sources', { method: 'POST', body });
}

export function updateAdminEpgSource(id: string, body: Record<string, unknown>): Promise<AdminEpgSource> {
  return apiFetch(`/admin/epg/sources/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminEpgSource(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/epg/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function syncAdminEpgSource(id: string): Promise<unknown> {
  return apiFetch(`/admin/epg/sources/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} });
}

export function fetchAdminVod(params: { search?: string; available?: string; visible?: string; page?: number; limit?: number } = {}): Promise<AdminVodList> {
  return apiFetch(`/admin/vod${queryString(params)}`);
}

export function fetchAdminVodDetail(id: string): Promise<AdminVodDetail> {
  return apiFetch(`/admin/vod/${encodeURIComponent(id)}`);
}

export function updateAdminVod(id: string, body: Record<string, unknown>): Promise<AdminVodDetail> {
  return apiFetch(`/admin/vod/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function enrichAdminVod(id: string): Promise<{ enriched: boolean }> {
  return apiFetch(`/admin/vod/${encodeURIComponent(id)}/enrich`, { method: 'POST', body: {} });
}

export function enrichAdminVodBatch(limit = 10): Promise<{ enriched: number; skipped: number; failed: number }> {
  return apiFetch('/admin/vod/enrich', { method: 'POST', body: { limit } });
}

export function fetchAdminHero(): Promise<{ items: AdminHeroSlide[] }> {
  return apiFetch('/admin/home/hero');
}

export function createAdminHero(body: Record<string, unknown>): Promise<AdminHeroSlide> {
  return apiFetch('/admin/home/hero', { method: 'POST', body });
}

export function updateAdminHero(id: string, body: Record<string, unknown>): Promise<AdminHeroSlide> {
  return apiFetch(`/admin/home/hero/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminHero(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/home/hero/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAdminRows(): Promise<{ items: AdminHomeRow[] }> {
  return apiFetch('/admin/home/rows');
}

export function createAdminRow(body: Record<string, unknown>): Promise<AdminHomeRow> {
  return apiFetch('/admin/home/rows', { method: 'POST', body });
}

export function updateAdminRow(id: string, body: Record<string, unknown>): Promise<AdminHomeRow> {
  return apiFetch(`/admin/home/rows/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function deleteAdminRow(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/home/rows/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface AdminAppearance {
  theme: Record<string, unknown>;
  override: Record<string, unknown> | null;
  defaults: Record<string, unknown>;
}

export function fetchAdminAppearance(): Promise<AdminAppearance> {
  return apiFetch('/admin/appearance');
}

export function updateAdminAppearance(override: Record<string, unknown>): Promise<{ theme: unknown }> {
  return apiFetch('/admin/appearance', { method: 'PUT', body: { override } });
}

export function resetAdminAppearance(): Promise<{ theme: unknown }> {
  return apiFetch('/admin/appearance', { method: 'DELETE' });
}

export function uploadAdminAsset(kind: 'logo' | 'favicon' | 'background', file: { uri?: string; name: string; type: string; blob?: Blob }): Promise<{ url: string; kind: string; filename: string }> {
  const form = new FormData();
  form.append('kind', kind);
  if (file.blob) {
    form.append('file', file.blob, file.name);
  } else {
    form.append('file', { uri: file.uri ?? '', name: file.name, type: file.type } as unknown as Blob);
  }
  return apiFetch('/admin/appearance/assets', { method: 'POST', body: form });
}

export function fetchAdminSettings(): Promise<{ settings: AdminSettings }> {
  return apiFetch('/admin/settings');
}

export function updateAdminSettings(body: Record<string, unknown>): Promise<{ settings: AdminSettings }> {
  return apiFetch('/admin/settings', { method: 'PATCH', body });
}

export function updateAdminTmdbKey(apiKey: string): Promise<{ settings: AdminSettings }> {
  return apiFetch('/admin/settings/tmdb', { method: 'PUT', body: { apiKey } });
}

export function testAdminTmdbKey(apiKey?: string): Promise<{ ok: boolean; message: string }> {
  return apiFetch('/admin/settings/tmdb/test', {
    method: 'POST',
    body: apiKey !== undefined ? { apiKey } : {},
  });
}

export function updateAdminSmtp(body: Record<string, unknown>): Promise<{ settings: AdminSettings }> {
  return apiFetch('/admin/settings/smtp', { method: 'PUT', body });
}

export function testAdminSmtp(to: string): Promise<{ ok: boolean; status: string; outboxId: string }> {
  return apiFetch('/admin/settings/smtp/test', { method: 'POST', body: { to } });
}

export function fetchAdminAudit(params: { actorId?: string; action?: string; entityType?: string; page?: number; limit?: number } = {}): Promise<{ items: AdminAuditItem[]; total: number; page: number; limit: number }> {
  return apiFetch(`/admin/audit${queryString(params)}`);
}

export function fetchAdminOutbox(limit = 50): Promise<{ items: AdminOutboxItem[] }> {
  return apiFetch(`/admin/outbox${queryString({ limit })}`);
}

export type { VodDetail };
