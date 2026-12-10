import { describe, expect, it } from 'vitest';
import { withActiveCount } from './activeCount.ts';
import type { DataSet, Product } from './types.ts';

const T = '2026-12-10T00:00:00.000Z';
const product: Product = { id: 'p', name: 'x', upc: null, partNumber: null, category: 'A', condition: 'used', searchFilters: 'US', notes: '', createdAt: T, updatedAt: T };
const empty = (): DataSet => ({ products: [product], observations: [], scenarios: [] });

describe('conteo de anuncios activos por API', () => {
  it('crea observación con ventas ausentes (null), no 0', () => {
    const o = withActiveCount(empty(), product, 20, '2026-12-10', T, 'n1');
    expect(o.activeListings).toBe(20);
    expect(o.sold7).toBeNull();
    expect(o.sold30).toBeNull();
    expect(o.source).toBe('eBay Browse API');
  });
  it('un total de 0 se conserva como cero confirmado', () => {
    expect(withActiveCount(empty(), product, 0, '2026-12-10', T, 'n1').activeListings).toBe(0);
  });
  it('el mismo día solo actualiza anuncios activos y conserva las ventas', () => {
    const d = empty();
    const first = withActiveCount(d, product, 20, '2026-12-10', T, 'n1');
    d.observations.push({ ...first, sold30: 60, sold7: 14, referencePrice: 80 });
    const again = withActiveCount(d, product, 25, '2026-12-10', '2026-12-10T05:00:00.000Z', 'n2');
    expect(again.id).toBe('n1');
    expect(again.activeListings).toBe(25);
    expect(again.sold30).toBe(60);
    expect(again.referencePrice).toBe(80);
  });
  it('otro día crea otra observación (historial)', () => {
    const d = empty();
    d.observations.push(withActiveCount(d, product, 20, '2026-12-10', T, 'n1'));
    expect(withActiveCount(d, product, 22, '2026-12-17', T, 'n2').id).toBe('n2');
  });
});
