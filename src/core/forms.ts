import type { Observation } from './types.ts';

export type NumParse = { value: number | null; error?: string };

/** Texto de un campo numérico: vacío = ausente (null); "0" = cero confirmado. */
export function parseNum(text: string, opts: { integer?: boolean } = {}): NumParse {
  const t = text.trim().replace(',', '.');
  if (t === '') return { value: null };
  const n = Number(t);
  if (!Number.isFinite(n)) return { value: null, error: 'no es un número' };
  if (n < 0) return { value: null, error: 'no puede ser negativo' };
  if (opts.integer && !Number.isInteger(n)) return { value: null, error: 'debe ser entero' };
  return { value: n };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Reglas de negocio de una observación. Devuelve la lista de errores (vacía = válida). */
export function checkObservation(o: Observation): string[] {
  const e: string[] = [];
  if (!DATE.test(o.capturedAt)) e.push('La fecha de consulta es obligatoria.');
  if (o.windowEnd && !DATE.test(o.windowEnd)) e.push('La fecha de cierre no es válida.');
  if (o.windowEnd && o.capturedAt && o.windowEnd > o.capturedAt)
    e.push('La fecha de cierre de las ventanas no puede ser posterior a la fecha de consulta.');
  if (o.sold7 !== null && o.sold30 !== null && o.sold7 > o.sold30)
    e.push('Las ventas de 7 días no pueden superar las de 30 días (misma fecha de cierre).');
  if (o.ebaySellThrough !== null && o.ebaySellThrough > 100) e.push('El sell-through no puede superar 100%.');
  o.saleSamples.forEach((s, i) => {
    if (s.listedAt && s.soldAt && s.soldAt < s.listedAt)
      e.push(`Muestra #${i + 1}: la fecha de venta es anterior a la de publicación.`);
  });
  return e;
}
