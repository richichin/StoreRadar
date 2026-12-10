import { latestObservation } from './compare.ts';
import type { DataSet, Observation, Product } from './types.ts';

/**
 * Observación resultante de aplicar un conteo de anuncios activos obtenido por API.
 * - Si ya hay una observación del mismo producto y día, solo actualiza `activeListings`.
 * - Si no, crea una nueva solo con ese dato (las ventas quedan ausentes, no 0).
 */
export function withActiveCount(
  data: DataSet,
  product: Product,
  total: number,
  today: string,
  nowIso: string,
  newId: string,
): Observation {
  const sameDay = data.observations.find((o) => o.productId === product.id && o.capturedAt === today);
  if (sameDay) return { ...sameDay, activeListings: total, updatedAt: nowIso };
  const prev = latestObservation(data.observations, product.id);
  return {
    id: newId,
    productId: product.id,
    capturedAt: today,
    windowEnd: null,
    sold7: null,
    sold30: null,
    soldUnit: prev?.soldUnit ?? 'units',
    activeListings: total,
    referencePrice: null,
    referencePriceKind: prev?.referencePriceKind ?? 'average',
    ebaySellThrough: null,
    source: 'eBay Browse API',
    filters: product.searchFilters,
    saleSamples: [],
    notes: 'Solo anuncios activos (API Browse). Faltan las ventas.',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
