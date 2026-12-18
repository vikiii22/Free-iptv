import { apiFetch } from './client';
import type { ParentalState, ParentalUnlock } from './types';

export function fetchParentalState(): Promise<ParentalState> {
  return apiFetch<ParentalState>('/me/parental');
}

export function updateParentalSettings(body: {
  enabled?: boolean;
  maxRating?: number;
  pin?: string;
  currentPin?: string;
}): Promise<ParentalState> {
  return apiFetch<ParentalState>('/me/parental', { method: 'PUT', body });
}

export function setParentalPin(body: { pin: string; currentPin?: string }): Promise<ParentalState> {
  return apiFetch<ParentalState>('/me/parental/pin', { method: 'POST', body });
}

export function unlockParental(pin: string, mediaId: string): Promise<ParentalUnlock> {
  return apiFetch<ParentalUnlock>('/me/parental/unlock', { method: 'POST', body: { pin, mediaId } });
}
