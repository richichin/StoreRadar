import { daysSince, type Row } from './compare.ts';

/** Una medición con más días que esto se considera desactualizada. */
export const STALE_DAYS = 14;

export interface Attention {
  row: Row;
  reasons: string[];
}

export interface Dashboard {
  totalProducts: number;
  measured: number;
  withoutMeasurement: number;
  stale: number;
  incomplete: number;
  /** Más de una unidad de venta entre las observaciones más recientes. */
  mixedUnits: boolean;
  topDaily: Row[];
  topRatio: Row[];
  /** Productos con tope de compra calculado y alcanzable. */
  buyable: Row[];
  attention: Attention[];
}

const top = (rows: Row[], pick: (r: Row) => number | null, n: number) =>
  rows
    .filter((r) => pick(r) !== null)
    .sort((a, b) => (pick(b) as number) - (pick(a) as number))
    .slice(0, n);

export function buildDashboard(rows: Row[], today: string, topN = 5): Dashboard {
  const measuredRows = rows.filter((r) => r.observation);
  const age = (r: Row) => daysSince(r.observation!.capturedAt, today);
  const attention: Attention[] = [];
  for (const r of rows) {
    const reasons: string[] = [];
    if (!r.observation) reasons.push('Sin ninguna medición');
    else {
      if (age(r) > STALE_DAYS) reasons.push(`Medición de hace ${age(r)} días`);
      if (r.missing.length) reasons.push(`Faltan: ${r.missing.join(', ')}`);
    }
    if (reasons.length) attention.push({ row: r, reasons });
  }
  return {
    totalProducts: rows.length,
    measured: measuredRows.length,
    withoutMeasurement: rows.length - measuredRows.length,
    stale: measuredRows.filter((r) => age(r) > STALE_DAYS).length,
    incomplete: measuredRows.filter((r) => r.missing.length > 0).length,
    mixedUnits: new Set(measuredRows.map((r) => r.observation!.soldUnit)).size > 1,
    topDaily: top(rows, (r) => r.daily30, topN),
    topRatio: top(rows, (r) => r.ratio, topN),
    buyable: top(rows, (r) => (r.maxBuy && !r.maxBuy.outOfReach ? r.maxBuy.value : null), topN),
    attention,
  };
}
