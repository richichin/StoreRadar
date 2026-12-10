/**
 * Cálculos puros de StoreRadar (sin DOM, sin almacenamiento).
 *
 * Convención: `null` significa "Sin calcular" / "Sin datos" (dato ausente o
 * cálculo imposible). Un 0 es siempre un cero confirmado.
 */

export type Maybe = number | null;

const isNum = (n: Maybe | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n);

/** Unidades por día de una ventana (7 o 30 días). */
export function dailySales(units: Maybe | undefined, days: number): Maybe {
  if (!isNum(units) || units < 0 || !(days > 0)) return null;
  return units / days;
}

/** Unidades vendidas en 30 días por anuncio activo. Con 0 anuncios o dato faltante: null. */
export function salesPerListing(
  sold30: Maybe | undefined,
  activeListings: Maybe | undefined,
): Maybe {
  if (!isNum(sold30) || !isNum(activeListings)) return null;
  if (activeListings <= 0 || sold30 < 0) return null;
  return sold30 / activeListings;
}

export interface SaleSample {
  listedAt?: string | null; // YYYY-MM-DD
  soldAt?: string | null; // YYYY-MM-DD
}

export interface TimeToSell {
  medianDays: number;
  /** Anuncios con ambas fechas válidas usados en la mediana. */
  sampleSize: number;
}

export interface TimeToSellResult {
  /** null = "Sin datos". */
  value: TimeToSell | null;
  /** Anuncios con fecha de venta anterior a la publicación (excluidos). */
  rejected: number;
  /** Anuncios con alguna fecha ausente (excluidos). */
  incomplete: number;
}

const DAY_MS = 86_400_000;

function parseDay(s: string | null | undefined): number | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Mediana de días entre publicación y venta. Venta anterior a publicación se rechaza. */
export function timeToSell(samples: SaleSample[]): TimeToSellResult {
  const days: number[] = [];
  let rejected = 0;
  let incomplete = 0;
  for (const s of samples) {
    const l = parseDay(s.listedAt);
    const v = parseDay(s.soldAt);
    if (l === null || v === null) {
      incomplete++;
    } else if (v < l) {
      rejected++;
    } else {
      days.push((v - l) / DAY_MS);
    }
  }
  return {
    value: days.length ? { medianDays: median(days), sampleSize: days.length } : null,
    rejected,
    incomplete,
  };
}

export interface CostInputs {
  referencePrice: Maybe | undefined;
  shippingCharged?: number; // envío cobrado al comprador
  fees: Maybe | undefined; // comisiones estimadas (USD, ingresadas por el usuario)
  shippingPaid?: number; // envío pagado por el vendedor
  otherCosts?: number;
}

function netBeforeCost(c: CostInputs): Maybe {
  if (!isNum(c.referencePrice) || !isNum(c.fees)) return null;
  return (
    c.referencePrice +
    (c.shippingCharged ?? 0) -
    c.fees -
    (c.shippingPaid ?? 0) -
    (c.otherCosts ?? 0)
  );
}

/** Ganancia estimada por unidad (USD). */
export function estimatedProfit(c: CostInputs, purchaseCost: Maybe | undefined): Maybe {
  const net = netBeforeCost(c);
  if (net === null || !isNum(purchaseCost)) return null;
  return net - purchaseCost;
}

export interface MaxBuy {
  value: number;
  /** true si el tope es negativo: la meta de ganancia queda fuera de alcance. */
  outOfReach: boolean;
}

/** Tope de compra por unidad dada la ganancia objetivo. */
export function maxBuyPrice(c: CostInputs, targetProfit: Maybe | undefined): MaxBuy | null {
  const net = netBeforeCost(c);
  if (net === null || !isNum(targetProfit)) return null;
  const value = net - targetProfit;
  return { value, outOfReach: value < 0 };
}
