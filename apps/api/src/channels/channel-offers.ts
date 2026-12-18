import type { Types } from 'mongoose';

export interface OfferLike {
  sourceId: Types.ObjectId | string;
  healthy?: boolean | null;
}

export interface SourcePriorityLike {
  id: string;
  enabled: boolean;
  priority: number;
  createdAt?: Date | string | null;
}

function timeOf(value: Date | string | null | undefined): number {
  if (!value) return 0;
  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Ofertas de fuentes habilitadas ordenadas por prioridad, antigüedad de la fuente e id. */
export function getOffersByPriority<T extends OfferLike>(
  offers: T[],
  sources: Map<string, SourcePriorityLike>,
): T[] {
  return offers
    .map((offer) => ({ offer, source: sources.get(String(offer.sourceId)) }))
    .filter((entry): entry is { offer: T; source: SourcePriorityLike } => Boolean(entry.source?.enabled))
    .sort((first, second) => {
      if (first.source.priority !== second.source.priority) {
        return first.source.priority - second.source.priority;
      }
      const createdDiff = timeOf(first.source.createdAt) - timeOf(second.source.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return first.source.id.localeCompare(second.source.id);
    })
    .map((entry) => entry.offer);
}

/**
 * Oferta activa: la de mayor prioridad (menor número) entre fuentes habilitadas,
 * prefiriendo las no marcadas como caídas. Si todas están caídas, devuelve la primera
 * para permitir reintentar la reproducción.
 */
export function pickActiveOffer<T extends OfferLike>(
  offers: T[],
  sources: Map<string, SourcePriorityLike>,
): T | null {
  const ordered = getOffersByPriority(offers, sources);
  if (ordered.length === 0) return null;
  return ordered.find((offer) => offer.healthy !== false) ?? ordered[0] ?? null;
}

/**
 * Oferta reproducible: como pickActiveOffer pero nunca devuelve una oferta marcada
 * como caída. Si todas las ofertas habilitadas están caídas, no hay reproducción.
 */
export function pickPlayableOffer<T extends OfferLike>(
  offers: T[],
  sources: Map<string, SourcePriorityLike>,
): T | null {
  return getOffersByPriority(offers, sources).find((offer) => offer.healthy !== false) ?? null;
}
