import {
  dailySales,
  estimatedProfit,
  maxBuyPrice,
  salesPerListing,
  timeToSell,
  type MaxBuy,
  type Maybe,
  type TimeToSellResult,
} from './calc.ts';
import type { Condition, CostScenario, DataSet, Observation, Product, SoldUnit } from './types.ts';

export interface Row {
  product: Product;
  observation: Observation | null;
  scenario: CostScenario | null;
  daily7: Maybe;
  daily30: Maybe;
  ratio: Maybe;
  profit: Maybe;
  maxBuy: MaxBuy | null;
  tts: TimeToSellResult | null;
  /** Campos de la observación que faltan (null). */
  missing: string[];
}

/** Observación más reciente por fecha de consulta (desempata por última edición). */
export function latestObservation(list: Observation[], productId: string): Observation | null {
  let best: Observation | null = null;
  for (const o of list) {
    if (o.productId !== productId) continue;
    if (
      !best ||
      o.capturedAt > best.capturedAt ||
      (o.capturedAt === best.capturedAt && o.updatedAt > best.updatedAt)
    )
      best = o;
  }
  return best;
}

export function buildRows(data: DataSet): Row[] {
  return data.products.map((product) => {
    const observation = latestObservation(data.observations, product.id);
    const scenario = data.scenarios.find((s) => s.productId === product.id) ?? null;
    const o = observation;
    const costs = {
      referencePrice: o?.referencePrice ?? null,
      shippingCharged: scenario?.shippingCharged ?? 0,
      fees: scenario?.fees ?? null,
      shippingPaid: scenario?.shippingPaid ?? 0,
      otherCosts: scenario?.otherCosts ?? 0,
    };
    const missing: string[] = [];
    if (o) {
      if (o.sold7 === null) missing.push('ventas 7d');
      if (o.sold30 === null) missing.push('ventas 30d');
      if (o.activeListings === null) missing.push('anuncios activos');
      if (o.referencePrice === null) missing.push('precio');
      if (o.windowEnd === null) missing.push('fecha de cierre');
    }
    return {
      product,
      observation,
      scenario,
      daily7: o ? dailySales(o.sold7, 7) : null,
      daily30: o ? dailySales(o.sold30, 30) : null,
      ratio: o ? salesPerListing(o.sold30, o.activeListings) : null,
      profit: scenario ? estimatedProfit(costs, scenario.purchaseCost) : null,
      maxBuy: scenario ? maxBuyPrice(costs, scenario.targetProfit) : null,
      tts: o && o.saleSamples.length ? timeToSell(o.saleSamples) : null,
      missing,
    };
  });
}

export type SortKey =
  | 'name'
  | 'category'
  | 'daily30'
  | 'daily7'
  | 'sold30'
  | 'active'
  | 'ratio'
  | 'price'
  | 'profit'
  | 'maxBuy'
  | 'capturedAt';

export function sortValue(r: Row, key: SortKey): number | string | null {
  const o = r.observation;
  switch (key) {
    case 'name': return r.product.name.toLowerCase();
    case 'category': return r.product.category.toLowerCase();
    case 'daily30': return r.daily30;
    case 'daily7': return r.daily7;
    case 'sold30': return o?.sold30 ?? null;
    case 'active': return o?.activeListings ?? null;
    case 'ratio': return r.ratio;
    case 'price': return o?.referencePrice ?? null;
    case 'profit': return r.profit;
    case 'maxBuy': return r.maxBuy?.value ?? null;
    case 'capturedAt': return o?.capturedAt ?? null;
  }
}

/** Orden numérico (no textual). Los valores ausentes van siempre al final. */
export function sortRows(rows: Row[], key: SortKey, dir: 'asc' | 'desc'): Row[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sign;
    return String(x).localeCompare(String(y), 'es') * sign;
  });
}

export interface RowFilter {
  category: string;
  condition: Condition | '';
  unit: SoldUnit | '';
}

export function filterRows(rows: Row[], f: RowFilter): Row[] {
  return rows.filter(
    (r) =>
      (!f.category || r.product.category === f.category) &&
      (!f.condition || r.product.condition === f.condition) &&
      (!f.unit || r.observation?.soldUnit === f.unit),
  );
}

/** Días entre una fecha YYYY-MM-DD y hoy. */
export function daysSince(date: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
}
