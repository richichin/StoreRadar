import { describe, expect, it } from 'vitest';
import { buildRows } from './compare.ts';
import { buildDashboard } from './dashboard.ts';
import type { DataSet, Observation, Product } from './types.ts';

const T = '2026-12-10T00:00:00.000Z';
const prod = (id: string): Product => ({ id, name: id, upc: null, partNumber: null, category: 'A', condition: 'used', searchFilters: '', notes: '', createdAt: T, updatedAt: T });
const obs = (id: string, productId: string, o: Partial<Observation> = {}): Observation => ({
  id, productId, capturedAt: '2026-12-10', windowEnd: '2026-12-09', sold7: 10, sold30: 30, soldUnit: 'units', activeListings: 10,
  referencePrice: 50, referencePriceKind: 'average', ebaySellThrough: null, source: '', filters: '', saleSamples: [], notes: '', createdAt: T, updatedAt: T, ...o,
});

const data: DataSet = {
  products: ['a', 'b', 'c', 'd'].map(prod),
  observations: [
    obs('1', 'a', { sold30: 90, activeListings: 90 }),
    obs('2', 'b', { sold30: 60, activeListings: 10, capturedAt: '2026-11-01' }),
    obs('3', 'c', { sold30: null, soldUnit: 'listings' }),
  ],
  scenarios: [
    { id: 's', productId: 'a', purchaseCost: null, shippingCharged: 0, fees: 10, shippingPaid: 0, otherCosts: 0, targetProfit: 5, updatedAt: T },
    { id: 't', productId: 'b', purchaseCost: null, shippingCharged: 0, fees: 60, shippingPaid: 0, otherCosts: 0, targetProfit: 5, updatedAt: T },
  ],
};

describe('panel', () => {
  const d = buildDashboard(buildRows(data), '2026-12-10');
  it('cuenta productos, medidos, desactualizados e incompletos', () => {
    expect(d.totalProducts).toBe(4);
    expect(d.measured).toBe(3);
    expect(d.withoutMeasurement).toBe(1);
    expect(d.stale).toBe(1); // b: 39 días
    expect(d.incomplete).toBe(1); // c: sin ventas 30d
  });
  it('top por ventas/día ignora los datos ausentes', () => {
    expect(d.topDaily.map((r) => r.product.id)).toEqual(['a', 'b']);
  });
  it('top por ventas/anuncio', () => {
    expect(d.topRatio.map((r) => r.product.id)).toEqual(['b', 'a']);
  });
  it('compra: excluye topes fuera de alcance', () => {
    expect(d.buyable.map((r) => r.product.id)).toEqual(['a']); // b: 50-60-5 < 0
  });
  it('detecta unidades mezcladas', () => {
    expect(d.mixedUnits).toBe(true);
  });
  it('lista qué requiere atención y por qué', () => {
    const byId = Object.fromEntries(d.attention.map((a) => [a.row.product.id, a.reasons.join('; ')]));
    expect(byId.b).toMatch(/39 días/);
    expect(byId.c).toMatch(/ventas 30d/);
    expect(byId.d).toMatch(/Sin ninguna medición/);
    expect(byId.a).toBeUndefined();
  });
});
