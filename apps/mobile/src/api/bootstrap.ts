import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { BootstrapResponseDto } from './types';

export function useBootstrapInfo() {
  return useQuery({
    queryKey: ['public', 'bootstrap', 'info'],
    queryFn: () => apiFetch<BootstrapResponseDto>('/public/bootstrap', { auth: false }),
    staleTime: 60_000,
    retry: 1,
  });
}
