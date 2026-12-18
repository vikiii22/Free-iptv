import { apiFetch } from './client';
import type { CatchupTicket, EpgGrid, EpgProgramDetail, EpgSearchItem } from './types';

export interface EpgQuery {
  date?: string;
  tzOffset?: number;
}

function buildQuery(query: EpgQuery = {}): string {
  const params = new URLSearchParams();
  if (query.date) params.set('date', query.date);
  if (query.tzOffset !== undefined) params.set('tzOffset', String(query.tzOffset));
  const suffix = params.toString();
  return suffix ? `?${suffix}` : '';
}

export async function fetchEpgGrid(query: EpgQuery = {}): Promise<EpgGrid> {
  return apiFetch<EpgGrid>(`/epg${buildQuery(query)}`);
}

export async function searchEpg(q: string, query: EpgQuery = {}): Promise<EpgSearchItem[]> {
  const params = new URLSearchParams();
  params.set('q', q);
  if (query.date) params.set('date', query.date);
  if (query.tzOffset !== undefined) params.set('tzOffset', String(query.tzOffset));
  const response = await apiFetch<{ items: EpgSearchItem[] }>(`/epg/search?${params.toString()}`);
  return response.items;
}

export async function fetchProgramDetail(programId: string): Promise<EpgProgramDetail> {
  return apiFetch<EpgProgramDetail>(`/epg/programs/${encodeURIComponent(programId)}`);
}

export async function createCatchupTicket(programId: string): Promise<CatchupTicket> {
  return apiFetch<CatchupTicket>(`/epg/programs/${encodeURIComponent(programId)}/catchup`, {
    method: 'POST',
    body: {},
  });
}
