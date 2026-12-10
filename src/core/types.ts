import type { SaleSample } from './calc.ts';

export type Condition = 'new' | 'used' | 'refurbished' | 'parts' | 'other';
export const CONDITIONS: readonly Condition[] = ['new', 'used', 'refurbished', 'parts', 'other'];

/** Unidad en que la fuente reporta las ventas. No se mezclan en una misma comparación. */
export type SoldUnit = 'units' | 'listings';
export const SOLD_UNITS: readonly SoldUnit[] = ['units', 'listings'];

/** Qué representa el precio de referencia. */
export type PriceKind = 'average' | 'median' | 'manual';
export const PRICE_KINDS: readonly PriceKind[] = ['average', 'median', 'manual'];

/** Fecha calendario YYYY-MM-DD. */
export type DateStr = string;

export interface Product {
  id: string;
  /** Modelo exacto. */
  name: string;
  upc: string | null;
  partNumber: string | null;
  category: string;
  condition: Condition;
  /** Filtros de búsqueda usados para encontrar el producto (texto libre). */
  searchFilters: string;
  notes: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

/**
 * Una medición fechada del mercado. `null` = dato no capturado; `0` = cero confirmado.
 * Editar una observación corrige su registro; otra fecha crea otra observación (historial).
 */
export interface Observation {
  id: string;
  productId: string;
  /** Fecha en que se hizo la consulta. */
  capturedAt: DateStr;
  /** Fecha de cierre común de las ventanas de 7 y 30 días. */
  windowEnd: DateStr | null;
  sold7: number | null;
  sold30: number | null;
  soldUnit: SoldUnit;
  /** Anuncios activos al consultar. */
  activeListings: number | null;
  referencePrice: number | null;
  referencePriceKind: PriceKind;
  /** Sell-through oficial de eBay, en porcentaje 0–100, como campo independiente. */
  ebaySellThrough: number | null;
  source: string;
  filters: string;
  saleSamples: SaleSample[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CostScenario {
  id: string;
  productId: string;
  purchaseCost: number | null;
  shippingCharged: number;
  fees: number | null;
  shippingPaid: number;
  otherCosts: number;
  targetProfit: number | null;
  updatedAt: string;
}

export interface DataSet {
  products: Product[];
  observations: Observation[];
  scenarios: CostScenario[];
}

export interface Backup extends DataSet {
  app: 'StoreRadar';
  version: 1;
  exportedAt: string;
}
