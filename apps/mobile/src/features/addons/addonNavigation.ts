export interface AddonNavigationItem {
  addonId: string;
  addonName: string;
  type: string;
  id: string;
  name: string;
  poster?: string | null;
  description?: string | null;
  releaseInfo?: string | null;
  genres?: string[] | null;
  imdbId?: string | null;
}

export function addonDetailRoute(item: AddonNavigationItem): {
  pathname: '/addons';
  params: Record<string, string>;
} {
  return {
    pathname: '/addons',
    params: {
      from: 'vod',
      type: item.type,
      id: item.id,
      imdbId: item.imdbId ?? '',
      addonId: item.addonId,
      addonName: item.addonName,
      name: item.name,
      poster: item.poster ?? '',
      description: item.description ?? '',
      releaseInfo: item.releaseInfo ?? '',
      genres: (item.genres ?? []).join('|'),
    },
  };
}
