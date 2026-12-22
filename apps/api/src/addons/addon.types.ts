export interface AddonResourceDescriptor {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

export interface AddonCatalogExtra {
  name: string;
  isRequired?: boolean;
  options?: string[];
}

export interface AddonCatalogDescriptor {
  type: string;
  id: string;
  name?: string;
  pageSize?: number;
  extra?: AddonCatalogExtra[];
}

export interface AddonManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  resources: Array<string | AddonResourceDescriptor>;
  types: string[];
  catalogs: AddonCatalogDescriptor[];
  idPrefixes?: string[];
  background?: string;
  logo?: string;
  contactEmail?: string;
  behaviorHints?: Record<string, unknown>;
}

export interface AddonMetaPreview {
  id: string;
  type: string;
  name: string;
  imdbId?: string;
  poster?: string;
  posterShape?: 'square' | 'poster' | 'landscape';
  description?: string;
  releaseInfo?: string;
  genres?: string[];
  imdbRating?: string;
  runtime?: string;
  ageRating?: string;
}

export interface AddonMeta extends AddonMetaPreview {
  background?: string;
  logo?: string;
  cast?: string[];
  director?: string[];
  videos?: Array<{
    id: string;
    title: string;
    season?: number;
    episode?: number;
    overview?: string;
    thumbnail?: string;
    released?: string;
  }>;
}

export interface AddonStream {
  name?: string;
  title?: string;
  description?: string;
  /** URL http(s) del stream. Solo se usa en servidor; nunca se envía directamente al cliente. */
  url?: string;
  ytId?: string;
  infoHash?: string;
  fileIdx?: number;
  /** Trackers anunciados por el addon para construir el magnet del torrent. */
  trackers?: string[];
  externalUrl?: string;
  behaviorHints?: {
    proxyHeaders?: { request?: Record<string, string>; response?: Record<string, string> };
    notWebReady?: boolean;
    [key: string]: unknown;
  };
}

export interface AddonContext {
  userId?: string;
}

export interface Addon {
  readonly manifest: AddonManifest;
  readonly ownerId?: string | null;
  catalog?(
    type: string,
    id: string,
    extra?: Record<string, string>,
    context?: AddonContext,
  ): Promise<{ metas: AddonMetaPreview[] }>;
  meta?(type: string, id: string, context?: AddonContext): Promise<{ meta: AddonMeta }>;
  stream?(type: string, id: string, context?: AddonContext): Promise<{ streams: AddonStream[] }>;
}
