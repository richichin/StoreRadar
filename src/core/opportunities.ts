import { estimatedProfit, median, type CostInputs, type Maybe } from './calc.ts';
import { isoDate, labeled, MON, money, rowIdentity, suggestExclusions, unreadRows } from './importResearch.ts';

/** Una fila de la tabla de Product Research, pestaña Active (anuncios activos de otros vendedores). */
export interface ActiveRow {
  itemId: string;
  title: string;
  url: string;
  price: number;
  /** Envío que paga el comprador (0 si es gratis). */
  shipping: number;
  bids: number | null;
  watchers: number | null;
  promoted: boolean;
  startDate: string | null; // YYYY-MM-DD
}

export interface ActiveSummary {
  avgListingPrice: number | null;
  avgShipping: number | null;
  freeShippingPct: number | null;
  /** Total que muestra eBay. Si es exactamente 1000, probablemente es un tope de la pantalla. */
  totalActive: number | null;
  promotedPct: number | null;
}

export interface ParsedActive {
  summary: ActiveSummary;
  rows: ActiveRow[];
  unparsedRows: number;
}

/** eBay parece mostrar como máximo 1,000 en "Total active listings". */
export const ACTIVE_DISPLAY_CAP = 1000;

export function parseActive(raw: string): ParsedActive {
  const text = raw.replace(/\r\n?/g, '\n');
  const pct = (s: string | null) => (s && /^[\d.]+%$/.test(s) ? Number(s.replace('%', '')) : null);
  const usd = (s: string | null) => (s && /^\$[\d,]+(\.\d+)?$/.test(s) ? money(s) : null);
  const total = labeled(text, 'Total active listings');
  const summary: ActiveSummary = {
    avgListingPrice: usd(labeled(text, 'Avg listing price')),
    avgShipping: usd(labeled(text, 'Avg shipping')),
    freeShippingPct: pct(labeled(text, 'Free shipping')),
    totalActive: total && /^[\d,]+$/.test(total) ? Number(total.replace(/,/g, '')) : null,
    promotedPct: pct(labeled(text, 'Promoted listings')),
  };

  // La fila se reconoce por sus columnas; el título y el enlace son opcionales (al copiar a un cuadro de texto el enlace no viaja).
  const rowRe = new RegExp(
    '\\$([\\d,]+\\.\\d{2})[ \\t]*\\n' + // precio
      '\\s*(?:\\+\\$([\\d,]+\\.\\d{2}) shipping|(Free shipping))\\s*\\n' + // envío
      '\\s*([–-]|\\d+)\\s*\\n' + // pujas
      '\\s*([–-]|\\d+)\\s*\\n' + // vigilantes
      '\\s*([^\\n]+?)\\s*\\n' + // promocionado
      `\\s*(${MON})`, // fecha de inicio
    'g',
  );
  const rows: ActiveRow[] = [];
  const seen = new Set<string>();
  let matched = 0;
  let lastEnd = 0;
  for (const m of text.matchAll(rowRe)) {
    matched++;
    const id = rowIdentity(text.slice(lastEnd, m.index ?? 0), `${m[1]}|${m[2] ?? 'free'}|${m[7]}`);
    lastEnd = (m.index ?? 0) + m[0].length;
    if (seen.has(id.itemId)) continue;
    seen.add(id.itemId);
    rows.push({
      itemId: id.itemId,
      title: id.title,
      url: id.url,
      price: money(m[1]!),
      shipping: m[2] ? money(m[2]) : 0,
      bids: /^\d+$/.test(m[4]!) ? Number(m[4]) : null,
      watchers: /^\d+$/.test(m[5]!) ? Number(m[5]) : null,
      promoted: !/^[–-]$/.test(m[6]!.trim()),
      startDate: isoDate(m[7]!),
    });
  }
  return { summary, rows, unparsedRows: unreadRows(text, matched, lastEnd) };
}

/* ---------- Evaluación ---------- */

export interface EvalContext {
  /** Precio al que se vende típicamente (de la última observación). */
  referencePrice: number;
  /** Costos de reventa del escenario (comisiones, envíos, otros). */
  costs: Omit<CostInputs, 'referencePrice'>;
  targetProfit: number | null;
  today: string;
  modelToken: string | null;
}

export interface Evaluated {
  row: ActiveRow;
  /** Lo que te cuesta tenerlo: precio + envío que pagas al comprarlo. */
  totalCost: number;
  /** Ganancia estimada si lo revendes al precio de referencia; null si faltan comisiones. */
  profit: Maybe;
  ageDays: number | null;
  flags: string[];
  /** Hay un motivo serio para desconfiar del anuncio (accesorio, piezas, precio absurdo, subasta…). */
  risky: boolean;
  /** Cumple la ganancia objetivo y no tiene señales de riesgo. */
  opportunity: boolean;
}

const BROKEN = /\b(for parts|parts only|not working|broken|as[- ]is|damaged|untested|repair|read (?:the )?description|salvage)\b/i;
const RISKY_FLAGS = new Set(['Posible accesorio', 'Piezas o dañado', 'Precio sospechosamente bajo', 'Parece otro modelo', 'Subasta']);

export function evaluateListings(rows: ActiveRow[], ctx: EvalContext): Evaluated[] {
  const ex = suggestExclusions(rows, ctx.modelToken);
  const out = rows.map((row): Evaluated => {
    const totalCost = Math.round((row.price + row.shipping) * 100) / 100;
    const flags: string[] = [];
    const why = ex.get(row.itemId);
    if (why) flags.push(why.startsWith('Posible accesorio') ? 'Posible accesorio' : 'Parece otro modelo');
    if (BROKEN.test(row.title)) flags.push('Piezas o dañado');
    if (totalCost < ctx.referencePrice * 0.15) flags.push('Precio sospechosamente bajo');
    if (row.bids !== null && row.bids > 0) flags.push('Subasta');
    const ageDays = row.startDate ? Math.round((Date.parse(`${ctx.today}T00:00:00Z`) - Date.parse(`${row.startDate}T00:00:00Z`)) / 86_400_000) : null;
    if (ageDays !== null && ageDays > 365) flags.push('Publicado hace más de un año');
    const profit = estimatedProfit({ ...ctx.costs, referencePrice: ctx.referencePrice }, totalCost);
    const risky = flags.some((f) => RISKY_FLAGS.has(f));
    const opportunity = !risky && profit !== null && ctx.targetProfit !== null && profit >= ctx.targetProfit;
    return { row, totalCost, profit, ageDays, flags, risky, opportunity };
  });
  return out.sort((a, b) => a.totalCost - b.totalCost);
}

export interface MarketStats {
  listings: number;
  clean: number;
  opportunities: number;
  minClean: number | null;
  medianClean: number | null;
  /** Porcentaje de anuncios publicados hace más de 180 días (señal de poca rotación). */
  staleShare: number | null;
}

export function marketStats(list: Evaluated[]): MarketStats {
  const clean = list.filter((e) => !e.risky);
  const withAge = list.filter((e) => e.ageDays !== null);
  return {
    listings: list.length,
    clean: clean.length,
    opportunities: list.filter((e) => e.opportunity).length,
    minClean: clean.length ? Math.min(...clean.map((e) => e.totalCost)) : null,
    medianClean: clean.length ? median(clean.map((e) => e.totalCost)) : null,
    staleShare: withAge.length ? Math.round((withAge.filter((e) => (e.ageDays as number) > 180).length / withAge.length) * 100) : null,
  };
}
