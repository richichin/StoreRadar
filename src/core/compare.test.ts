import { describe, expect, it } from 'vitest';
import { buildRows, daysSince, filterRows, latestObservation, sortRows } from './compare.ts';
import { checkObservation, parseNum } from './forms.ts';
import type { DataSet, Observation, Product } from './types.ts';

const T = '2026-12-10T00:00:00.000Z';
const prod = (id: string, over: Partial<Product> = {}): Product => ({
  id, name: id, upc: null, partNumber: null, category: 'Audio', condition: 'used',
  searchFilters: '', notes: '', createdAt: T, updatedAt: T, ...over,
});
const obs = (id: string, productId: string, over: Partial<Observation> = {}): Observation => ({
  id, productId, capturedAt: '2026-12-10', windowEnd: '2026-12-09', sold7: 14, sold30: 60, soldUnit: 'units',
  activeListings: 20, referencePrice: 80, referencePriceKind: 'average', ebaySellThrough: null,
  source: '', filters: '', saleSamples: [], notes: '', createdAt: T, updatedAt: T, ...over,
});

const data = (): DataSet => ({
  products: [prod('a'), prod('b', { category: 'Video', condition: 'new' }), prod('c')],
  observations: [
    obs('o1', 'a'),
    obs('o2', 'b', { sold30: 300, sold7: 70, activeListings: 0 }),
    obs('o3', 'c', { sold30: null }),
    obs('o0', 'a', { capturedAt: '2026-11-01', sold30: 1 }),
  ],
  scenarios: [
    { id: 's1', productId: 'a', purchaseCost: 37, shippingCharged: 0, fees: 18, shippingPaid: 0, otherCosts: 0, targetProfit: 25, updatedAt: T },
  ],
});

describe('tabla comparativa', () => {
  it('usa la observación más reciente y reproduce el ejemplo', () => {
    expect(latestObservation(data().observations, 'a')!.id).toBe('o1');
    const a = buildRows(data()).find((r) => r.product.id === 'a')!;
    expect(a.daily30).toBe(2);
    expect(a.ratio).toBe(3);
    expect(a.maxBuy).toEqual({ value: 37, outOfReach: false });
    expect(a.profit).toBe(25);
  });
  it('anuncios en 0 => ratio sin calcular; dato faltante listado', () => {
    const rows = buildRows(data());
    expect(rows.find((r) => r.product.id === 'b')!.ratio).toBeNull();
    const c = rows.find((r) => r.product.id === 'c')!;
    expect(c.daily30).toBeNull();
    expect(c.missing).toContain('ventas 30d');
  });
  it('ordena numéricamente (300 > 60 > 9) y deja ausentes al final', () => {
    const d = data();
    d.observations.find((o) => o.id === 'o1')!.sold30 = 9;
    const desc = sortRows(buildRows(d), 'daily30', 'desc').map((r) => r.product.id);
    expect(desc).toEqual(['b', 'a', 'c']);
    const asc = sortRows(buildRows(d), 'daily30', 'asc').map((r) => r.product.id);
    expect(asc).toEqual(['a', 'b', 'c']); // c (sin dato) siempre al final
  });
  it('filtra por categoría y condición', () => {
    const rows = buildRows(data());
    expect(filterRows(rows, { category: 'Video', condition: '', unit: '' })).toHaveLength(1);
    expect(filterRows(rows, { category: '', condition: 'used', unit: '' })).toHaveLength(2);
  });
  it('daysSince', () => {
    expect(daysSince('2026-12-01', '2026-12-10')).toBe(9);
  });
});

describe('formularios', () => {
  it('parseNum distingue vacío, cero y errores', () => {
    expect(parseNum('')).toEqual({ value: null });
    expect(parseNum('0')).toEqual({ value: 0 });
    expect(parseNum('12,5')).toEqual({ value: 12.5 });
    expect(parseNum('-1').error).toBeDefined();
    expect(parseNum('abc').error).toBeDefined();
    expect(parseNum('1.5', { integer: true }).error).toBeDefined();
  });
  it('checkObservation aplica las reglas', () => {
    expect(checkObservation(obs('x', 'a'))).toEqual([]);
    expect(checkObservation(obs('x', 'a', { sold7: 61 })).length).toBe(1);
    expect(checkObservation(obs('x', 'a', { windowEnd: '2026-12-11' })).length).toBe(1);
    expect(checkObservation(obs('x', 'a', { ebaySellThrough: 120 })).length).toBe(1);
    expect(
      checkObservation(obs('x', 'a', { saleSamples: [{ listedAt: '2026-01-05', soldAt: '2026-01-01' }] })).length,
    ).toBe(1);
  });
});
