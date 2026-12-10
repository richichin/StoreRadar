import { checkObservation } from './forms.ts';
import { latestObservation } from './compare.ts';
import type { DataSet, Observation, Product } from './types.ts';

/** Una fila de la tabla de Product Research (pestaña Sold). */
export interface ResearchRow {
  itemId: string;
  title: string;
  url: string;
  avgPrice: number;
  format: string;
  avgShipping: number;
  freeShippingPct: number;
  totalSold: number;
  itemSales: number;
  bids: number | null;
  lastSold: string | null; // YYYY-MM-DD
  /** avgPrice × totalSold coincide con itemSales (dentro del redondeo). */
  consistent: boolean;
}

export interface ResearchSummary {
  avgSoldPrice: number | null;
  avgShipping: number | null;
  freeShippingPct: number | null;
  /** Sell-through oficial de eBay, en % (0–100). */
  sellThrough: number | null;
  totalSellers: number | null;
  rangeStart: string | null; // YYYY-MM-DD
  rangeEnd: string | null;
}

export interface ParsedResearch {
  summary: ResearchSummary;
  rows: ResearchRow[];
  /** Filas que se detectaron pero no se pudieron leer completas (p. ej. cortadas al copiar). */
  unparsedRows: number;
}

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

/** "Dec 9, 2026" → "2026-12-09" */
export function isoDate(s: string): string | null {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(s.trim());
  if (!m || !MONTHS[m[1]!]) return null;
  return `${m[3]}-${MONTHS[m[1]!]}-${m[2]!.padStart(2, '0')}`;
}

export const money = (s: string) => Number(s.replace(/[$,\s]/g, ''));
export const MON = '[A-Z][a-z]{2} \\d{1,2}, \\d{4}';

export function labeled(text: string, label: string): string | null {
  const m = new RegExp(`(?:^|\\n)([^\\n]+)\\n${label}(?:\\n|$)`).exec(text);
  return m ? m[1]!.trim() : null;
}

/**
 * Lee el texto copiado de Seller Hub → Product Research (pestaña Sold).
 * Es tolerante: ignora lo que no reconoce y cuenta las filas que quedaron incompletas.
 */
export function parseResearch(raw: string): ParsedResearch {
  const text = raw.replace(/\r\n?/g, '\n');

  const pct = (s: string | null) => (s && /^[\d.]+%$/.test(s) ? Number(s.replace('%', '')) : null);
  const usd = (s: string | null) => (s && /^\$[\d,]+(\.\d+)?$/.test(s) ? money(s) : null);
  const range = new RegExp(`(${MON})\\s*[–-]\\s*(${MON})`).exec(text);
  const sellers = labeled(text, 'Total sellers');
  const summary: ResearchSummary = {
    avgSoldPrice: usd(labeled(text, 'Avg sold price')),
    avgShipping: usd(labeled(text, 'Avg shipping')),
    freeShippingPct: pct(labeled(text, 'Free shipping')),
    sellThrough: pct(labeled(text, 'Sell-through')),
    totalSellers: sellers && /^[\d,]+$/.test(sellers) ? Number(sellers.replace(/,/g, '')) : null,
    rangeStart: range ? isoDate(range[1]!) : null,
    rangeEnd: range ? isoDate(range[2]!) : null,
  };

  const rowRe = new RegExp(
    '\\[(.+?)\\]\\(https?://www\\.ebay\\.[a-z.]+/itm/(\\d+)[^)]*\\)\\s*\\n' + // [título](url)
      '(?:\\s*Edit\\s*\\n)?\\s*' +
      '\\$([\\d,]+\\.\\d{2})\\s*\\n' + // precio promedio
      '\\s*([^\\n$]+?)\\s*\\n' + // formato
      '\\s*\\$([\\d,]+\\.\\d{2})\\s*\\n' + // envío promedio
      '\\s*(\\d+)% Free shipping\\s*\\n' +
      '\\s*(\\d+)\\s*\\n' + // total vendido
      '\\s*\\$([\\d,]+\\.\\d{2})\\s*\\n' + // ventas ($)
      `\\s*([–-]|\\d+)\\s*\\n\\s*(${MON})?`, // pujas, fecha última venta
    'g',
  );
  const rows: ResearchRow[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(rowRe)) {
    const itemId = m[2]!;
    if (seen.has(itemId)) continue;
    seen.add(itemId);
    const avgPrice = money(m[3]!);
    const totalSold = Number(m[7]);
    const itemSales = money(m[8]!);
    rows.push({
      itemId,
      title: m[1]!.trim(),
      url: `https://www.ebay.com/itm/${itemId}`,
      avgPrice,
      format: m[4]!.trim(),
      avgShipping: money(m[5]!),
      freeShippingPct: Number(m[6]),
      totalSold,
      itemSales,
      bids: /^\d+$/.test(m[9]!) ? Number(m[9]) : null,
      lastSold: m[10] ? isoDate(m[10]) : null,
      consistent: Math.abs(avgPrice * totalSold - itemSales) <= totalSold * 0.01 + 0.01,
    });
  }
  const detected = (text.match(/, preview full size image/g) ?? []).length;
  return { summary, rows, unparsedRows: Math.max(0, detected - rows.length) };
}

/* ---------- Sugerencia de exclusiones ---------- */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Código de modelo del producto (p. ej. "Sony WH-1000XM4" → "wh1000xm4"), o null si no hay. */
export function modelToken(productName: string): string | null {
  const toks = productName.split(/\s+/).map(norm).filter((t) => /\d/.test(t) && t.length >= 3);
  return toks.sort((a, b) => b.length - a.length)[0] ?? null;
}

const ACCESSORY = /\b(ear ?pads?|earpads?|cushions?|cables?|cases?|batter(?:y|ies)|replacements?|parts?|hinges?|tools?|covers?|chargers?|adapters?|straps?|stands?|mounts?|repair|pouch|bag|skins?)\b/i;

/**
 * Sugiere qué filas excluir: otros modelos y posibles accesorios. Es solo una sugerencia:
 * el usuario decide. Devuelve itemId → motivo.
 */
export function suggestExclusions(rows: { itemId: string; title: string }[], token: string | null): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) {
    if (token && !norm(r.title).includes(token)) out.set(r.itemId, 'Parece otro modelo');
    else {
      const a = ACCESSORY.exec(r.title);
      if (a) out.set(r.itemId, `Posible accesorio ("${a[1]!.toLowerCase()}")`);
    }
  }
  return out;
}

/* ---------- Totales de la selección ---------- */

export interface Totals {
  listings: number;
  units: number;
  sales: number;
  /** Precio promedio ponderado por unidades (ventas ÷ unidades). */
  avgPrice: number | null;
  avgShipping: number | null;
  freeShippingPct: number | null;
}

export function totals(rows: ResearchRow[]): Totals {
  const units = rows.reduce((a, r) => a + r.totalSold, 0);
  const sales = rows.reduce((a, r) => a + r.itemSales, 0);
  const w = (f: (r: ResearchRow) => number) => (units > 0 ? rows.reduce((a, r) => a + f(r) * r.totalSold, 0) / units : null);
  return {
    listings: rows.length,
    units,
    sales: Math.round(sales * 100) / 100,
    avgPrice: units > 0 ? Math.round((sales / units) * 100) / 100 : null,
    avgShipping: w((r) => r.avgShipping) === null ? null : Math.round(w((r) => r.avgShipping)! * 100) / 100,
    freeShippingPct: w((r) => r.freeShippingPct) === null ? null : Math.round(w((r) => r.freeShippingPct)!),
  };
}

/** Días que abarca el rango detectado (incluye ambos extremos), o null. */
export function rangeDays(s: ResearchSummary): number | null {
  if (!s.rangeStart || !s.rangeEnd) return null;
  return Math.round((Date.parse(`${s.rangeEnd}T00:00:00Z`) - Date.parse(`${s.rangeStart}T00:00:00Z`)) / 86_400_000) + 1;
}

/* ---------- Fusión en la observación ---------- */

export interface ImportInput {
  windowDays: 7 | 30;
  /** Solo las filas incluidas. */
  rows: ResearchRow[];
  summary: ResearchSummary;
  excluded: number;
  filters: string;
  /** Guardar el sell-through oficial de eBay (de la búsqueda completa, no de la selección). */
  useSellThrough: boolean;
}

export type ImportResult = { ok: true; observation: Observation } | { ok: false; errors: string[] };

const TAG = (d: number) => `[Seller Hub ${d}d]`;

/**
 * Aplica la importación a la observación de ese producto y día (o crea una).
 * - Cada ventana se guarda en su campo (sold7 o sold30), en unidades.
 * - Las dos ventanas deben cerrar el mismo día.
 * - El precio de referencia y el sell-through solo salen de la importación de 30 días.
 */
export function applyResearchImport(
  data: DataSet,
  product: Product,
  input: ImportInput,
  today: string,
  nowIso: string,
  newId: string,
): ImportResult {
  const errors: string[] = [];
  const end = input.summary.rangeEnd;
  if (!end) errors.push('No se detectó el rango de fechas en el texto pegado. Copia también la parte de arriba de la página.');
  if (!input.filters.trim()) errors.push('Anota los filtros que aplicaste en eBay (categoría, condición, formato): sin ellos no se pueden comparar mediciones.');
  if (!input.rows.length) errors.push('No hay ningún anuncio incluido.');
  if (errors.length) return { ok: false, errors };

  const existing = data.observations.find((o) => o.productId === product.id && o.capturedAt === today);
  const prev = latestObservation(data.observations, product.id);
  const base: Observation = existing ?? {
    id: newId, productId: product.id, capturedAt: today, windowEnd: null, sold7: null, sold30: null,
    soldUnit: 'units', activeListings: null, referencePrice: null, referencePriceKind: prev?.referencePriceKind ?? 'average',
    ebaySellThrough: null, source: 'Seller Hub – Product Research', filters: '', saleSamples: [], notes: '',
    createdAt: nowIso, updatedAt: nowIso,
  };

  const otherSold = input.windowDays === 30 ? base.sold7 : base.sold30;
  if (base.windowEnd && otherSold !== null && base.windowEnd !== end)
    return { ok: false, errors: [`Las ventanas de 7 y 30 días deben cerrar el mismo día. La otra importación cierra el ${base.windowEnd} y esta el ${end}. Vuelve a consultar ambas con la misma fecha.`] };
  if (otherSold !== null && base.soldUnit !== 'units')
    return { ok: false, errors: ['La otra ventana está en "anuncios vendidos"; esta importación es en unidades. No se mezclan.'] };

  const t = totals(input.rows);
  const o: Observation = { ...base, windowEnd: end, soldUnit: 'units', filters: input.filters.trim(), updatedAt: nowIso };
  if (input.windowDays === 30) {
    o.sold30 = t.units;
    o.referencePrice = t.avgPrice;
    o.referencePriceKind = 'average';
    if (input.useSellThrough && input.summary.sellThrough !== null) o.ebaySellThrough = input.summary.sellThrough;
  } else {
    o.sold7 = t.units;
  }
  const tag = TAG(input.windowDays);
  const line = `${tag} ${t.listings} anuncios incluidos, ${input.excluded} excluidos.${input.windowDays === 30 && input.useSellThrough ? ' El sell-through es de la búsqueda completa en eBay (incluye lo excluido aquí).' : ''}`;
  o.notes = [...base.notes.split('\n').filter((l) => l && !l.startsWith(tag)), line].join('\n');

  const problems = checkObservation(o);
  if (problems.length) return { ok: false, errors: problems };
  return { ok: true, observation: o };
}

/* ---------- Ranking para descubrir ---------- */

export type RankKey = 'totalSold' | 'itemSales' | 'avgPrice' | 'lastSold';

/**
 * Ordena de mayor a menor por la clave elegida, descartando los anuncios con menos de `minUnits`
 * unidades. Desempata por unidades y luego por ventas. Las fechas ausentes van al final.
 */
export function rankRows(rows: ResearchRow[], key: RankKey, minUnits = 0): ResearchRow[] {
  const val = (r: ResearchRow): number => (key === 'lastSold' ? (r.lastSold ? Date.parse(`${r.lastSold}T00:00:00Z`) : -Infinity) : r[key]);
  return rows
    .filter((r) => r.totalSold >= minUnits)
    .sort((a, b) => val(b) - val(a) || b.totalSold - a.totalSold || b.itemSales - a.itemSales);
}
