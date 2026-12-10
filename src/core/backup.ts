import type { SaleSample } from './calc.ts';
import {
  CONDITIONS,
  PRICE_KINDS,
  SOLD_UNITS,
  type Backup,
  type CostScenario,
  type DataSet,
  type Observation,
  type Product,
} from './types.ts';

export const BACKUP_VERSION = 1;

export function exportBackup(data: DataSet, now: Date = new Date()): string {
  const backup: Backup = {
    app: 'StoreRadar',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    products: data.products,
    observations: data.observations,
    scenarios: data.scenarios,
  };
  return JSON.stringify(backup, null, 2);
}

export type ParseResult =
  | { ok: true; data: DataSet; exportedAt: string }
  | { ok: false; errors: string[] };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

function validDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
    new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
}

/** Valida un respaldo completo sin modificar nada. Devuelve todos los errores encontrados. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['El archivo no es JSON válido.'] };
  }
  const errors: string[] = [];
  const err = (m: string) => {
    if (errors.length < 50) errors.push(m);
  };
  if (!isRec(raw)) return { ok: false, errors: ['El respaldo debe ser un objeto JSON.'] };
  if (raw.app !== 'StoreRadar') err('No es un respaldo de StoreRadar (campo "app").');
  if (raw.version !== BACKUP_VERSION) err(`Versión de respaldo no soportada: ${String(raw.version)}.`);
  for (const k of ['products', 'observations', 'scenarios'] as const) {
    if (!Array.isArray(raw[k])) err(`Falta la lista "${k}".`);
  }
  if (errors.length) return { ok: false, errors };

  const str = (r: Rec, k: string, where: string, required = true) => {
    if (typeof r[k] !== 'string' || (required && (r[k] as string).trim() === '')) err(`${where}: "${k}" debe ser texto${required ? ' no vacío' : ''}.`);
  };
  const numOrNull = (r: Rec, k: string, where: string, max?: number) => {
    const v = r[k];
    if (v === null) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (max !== undefined && v > max))
      err(`${where}: "${k}" debe ser null o un número ≥ 0${max !== undefined ? ` y ≤ ${max}` : ''}.`);
  };
  const num = (r: Rec, k: string, where: string) => {
    const v = r[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) err(`${where}: "${k}" debe ser un número ≥ 0.`);
  };
  const oneOf = (r: Rec, k: string, opts: readonly string[], where: string) => {
    if (typeof r[k] !== 'string' || !opts.includes(r[k] as string)) err(`${where}: "${k}" debe ser uno de ${opts.join(', ')}.`);
  };
  const dateReq = (r: Rec, k: string, where: string) => {
    if (!validDate(r[k])) err(`${where}: "${k}" debe ser una fecha YYYY-MM-DD.`);
  };
  const dateOpt = (v: unknown, k: string, where: string) => {
    if (v !== null && v !== undefined && !validDate(v)) err(`${where}: "${k}" debe ser null o una fecha YYYY-MM-DD.`);
  };

  const seen = new Set<string>();
  const checkId = (r: Rec, where: string) => {
    str(r, 'id', where);
    if (typeof r.id === 'string') {
      if (seen.has(r.id)) err(`${where}: id duplicado "${r.id}".`);
      seen.add(r.id);
    }
  };

  const products = raw.products as unknown[];
  const productIds = new Set<string>();
  products.forEach((p, i) => {
    const w = `Producto #${i + 1}`;
    if (!isRec(p)) return err(`${w}: debe ser un objeto.`);
    checkId(p, w);
    str(p, 'name', w);
    str(p, 'category', w);
    str(p, 'searchFilters', w, false);
    str(p, 'notes', w, false);
    str(p, 'createdAt', w);
    str(p, 'updatedAt', w);
    for (const k of ['upc', 'partNumber']) if (p[k] !== null && typeof p[k] !== 'string') err(`${w}: "${k}" debe ser null o texto.`);
    oneOf(p, 'condition', CONDITIONS, w);
    if (typeof p.id === 'string') productIds.add(p.id);
  });

  (raw.observations as unknown[]).forEach((o, i) => {
    const w = `Observación #${i + 1}`;
    if (!isRec(o)) return err(`${w}: debe ser un objeto.`);
    checkId(o, w);
    if (typeof o.productId !== 'string' || !productIds.has(o.productId)) err(`${w}: "productId" no corresponde a ningún producto.`);
    dateReq(o, 'capturedAt', w);
    dateOpt(o.windowEnd, 'windowEnd', w);
    for (const k of ['sold7', 'sold30', 'activeListings', 'referencePrice']) numOrNull(o, k, w);
    numOrNull(o, 'ebaySellThrough', w, 100);
    oneOf(o, 'soldUnit', SOLD_UNITS, w);
    oneOf(o, 'referencePriceKind', PRICE_KINDS, w);
    str(o, 'source', w, false);
    str(o, 'filters', w, false);
    str(o, 'notes', w, false);
    str(o, 'createdAt', w);
    str(o, 'updatedAt', w);
    if (!Array.isArray(o.saleSamples)) return err(`${w}: "saleSamples" debe ser una lista.`);
    o.saleSamples.forEach((s: unknown, j: number) => {
      const sw = `${w}, muestra #${j + 1}`;
      if (!isRec(s)) return err(`${sw}: debe ser un objeto.`);
      dateOpt(s.listedAt, 'listedAt', sw);
      dateOpt(s.soldAt, 'soldAt', sw);
      if (validDate(s.listedAt) && validDate(s.soldAt) && s.soldAt < s.listedAt)
        err(`${sw}: la fecha de venta es anterior a la de publicación.`);
    });
  });

  (raw.scenarios as unknown[]).forEach((s, i) => {
    const w = `Escenario #${i + 1}`;
    if (!isRec(s)) return err(`${w}: debe ser un objeto.`);
    checkId(s, w);
    if (typeof s.productId !== 'string' || !productIds.has(s.productId)) err(`${w}: "productId" no corresponde a ningún producto.`);
    for (const k of ['purchaseCost', 'fees', 'targetProfit']) numOrNull(s, k, w);
    for (const k of ['shippingCharged', 'shippingPaid', 'otherCosts']) num(s, k, w);
    str(s, 'updatedAt', w);
  });

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    data: {
      products: raw.products as Product[],
      observations: raw.observations as Observation[],
      scenarios: raw.scenarios as CostScenario[],
    },
  };
}

export type { SaleSample };
