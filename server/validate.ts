import { parseBackup } from '../src/core/backup.ts';
import type { DataSet } from '../src/core/types.ts';

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const STUB = (id: string) => ({
  id, name: 'x', upc: null, partNumber: null, category: 'x', condition: 'other', searchFilters: '', notes: '',
  createdAt: 'x', updatedAt: 'x',
});

function check(ds: unknown): string[] {
  const r = parseBackup(JSON.stringify({ app: 'StoreRadar', version: 1, exportedAt: '', ...(ds as object) }));
  return r.ok ? [] : r.errors;
}

/** Valida un registro con las mismas reglas del respaldo JSON. Devuelve errores (vacío = válido). */
export function validateRecord(kind: 'product' | 'observation' | 'scenario', body: unknown): string[] {
  if (!isRec(body)) return ['El cuerpo debe ser un objeto JSON.'];
  if (kind === 'product') return check({ products: [body], observations: [], scenarios: [] });
  const pid = typeof body.productId === 'string' ? body.productId : '';
  const products = [STUB(pid)];
  // el producto real lo exige la clave foránea de la base; aquí solo se validan los campos
  return kind === 'observation'
    ? check({ products, observations: [body], scenarios: [] })
    : check({ products, observations: [], scenarios: [body] });
}

export function validateDataSet(body: unknown): { ok: true; data: DataSet } | { ok: false; errors: string[] } {
  const r = parseBackup(JSON.stringify(body));
  return r.ok ? { ok: true, data: r.data } : { ok: false, errors: r.errors };
}

