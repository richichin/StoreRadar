import { describe, expect, it } from 'vitest';
import { applyResearchImport, modelToken, parseResearch, rangeDays, rankRows, suggestExclusions, totals, type ImportInput } from './importResearch';
import type { DataSet, Product } from './types';

/** Texto con la misma estructura que se obtiene al copiar la página de Product Research. */
const row = (title: string, id: string, avg: string, ship: string, free: number, sold: number, sales: string, date: string, bids = '–') =>
  `${title}\n, preview full size image\n[${title}](https://www.ebay.com/itm/${id})\nEdit\n\n$${avg}\nFixed price\n$${ship}\n${free}% Free shipping\n${sold}\n$${sales}\n${bids}\n${date}\n`;

const header = (range = 'Nov 10, 2026 – Dec 10, 2026') =>
  `SoldActive\n${range}\nShow sales trends\n$87.89\nAvg sold price\n$5.00 – $599.00\nSold price range\n$8.99\nAvg shipping\n57%\nFree shipping\n23.46%\nSell-through\n356\nTotal sellers\nListing\n\nActions\nAvg sold price\nAvg shipping\n\nTotal sold\nItem sales\n\nBids\nDate last sold\n`;

const SAMPLE =
  header() +
  row('Acme Pro X100 Wireless Headphones Black', '111', '120.00', '10.00', 90, 35, '4,200.00', 'Dec 9, 2026') +
  row('Acme X100 Ear Pads Cushion Replacement', '222', '14.86', '5.00', 17, 32, '475.52', 'Dec 8, 2026') +
  row('Acme Pro X200 Wireless Headphones', '333', '200.00', '0.00', 100, 4, '800.00', 'Dec 5, 2026') +
  row('Acme Pro X100 Over Ear Headset Silver', '444', '100.00', '0.00', 100, 10, '1,000.00', 'Dec 7, 2026', '3') +
  // fila cortada al copiar:
  'Acme Pro X100 truncated\n, preview full size image\n[Acme Pro X100 truncated](https://www.ebay.com/itm/555)\nEdit\n\n$171.00\nFixed price\n$0.00\n100% Free shipping\n5\n$85';

const T = '2026-12-10T00:00:00.000Z';
const product: Product = { id: 'p', name: 'Acme Pro X100', upc: null, partNumber: null, category: 'Audio', condition: 'used', searchFilters: '', notes: '', createdAt: T, updatedAt: T };
const empty = (): DataSet => ({ products: [product], observations: [], scenarios: [] });

describe('lectura del texto de Product Research', () => {
  const p = parseResearch(SAMPLE);
  it('lee el resumen', () => {
    expect(p.summary).toMatchObject({ avgSoldPrice: 87.89, avgShipping: 8.99, freeShippingPct: 57, sellThrough: 23.46, totalSellers: 356, rangeStart: '2026-11-10', rangeEnd: '2026-12-10' });
  });
  it('lee las filas con comas, fechas y pujas', () => {
    expect(p.rows.map((r) => r.itemId)).toEqual(['111', '222', '333', '444']);
    expect(p.rows[0]).toMatchObject({ avgPrice: 120, totalSold: 35, itemSales: 4200, lastSold: '2026-12-09', bids: null, format: 'Fixed price', freeShippingPct: 90 });
    expect(p.rows[3]!.bids).toBe(3);
  });
  it('cuenta la fila cortada como no leída, sin inventar datos', () => {
    expect(p.unparsedRows).toBe(1);
    expect(p.rows.find((r) => r.itemId === '555')).toBeUndefined();
  });
  it('marca filas cuyo precio × unidades no cuadra con las ventas', () => {
    const bad = parseResearch(header() + row('Acme Pro X100 raro', '9', '100.00', '0.00', 100, 10, '5,000.00', 'Dec 9, 2026'));
    expect(bad.rows[0]!.consistent).toBe(false);
    expect(p.rows.every((r) => r.consistent)).toBe(true);
  });
  it('ignora anuncios repetidos al pegar varias páginas', () => {
    expect(parseResearch(SAMPLE + SAMPLE).rows).toHaveLength(4);
  });
  it('acepta saltos de línea de Windows', () => {
    expect(parseResearch(SAMPLE.replace(/\n/g, '\r\n')).rows).toHaveLength(4);
  });
  it('un texto cualquiera no da filas ni rompe', () => {
    const e = parseResearch('hola mundo');
    expect(e.rows).toEqual([]);
    expect(e.summary.rangeEnd).toBeNull();
    expect(e.summary.sellThrough).toBeNull();
  });
  it('el rango de 10 nov a 10 dic abarca 31 días', () => {
    expect(rangeDays(p.summary)).toBe(31);
  });
});

describe('exclusiones sugeridas', () => {
  const p = parseResearch(SAMPLE);
  it('detecta el código de modelo', () => {
    expect(modelToken('Sony WH-1000XM4')).toBe('wh1000xm4');
    expect(modelToken('Acme Pro X100')).toBe('x100');
    expect(modelToken('Sin números')).toBeNull();
  });
  it('sugiere excluir accesorios y otros modelos, y deja pasar lo demás', () => {
    const s = suggestExclusions(p.rows, modelToken(product.name));
    expect(s.get('222')).toMatch(/accesorio/i);
    expect(s.get('333')).toMatch(/otro modelo/i);
    expect(s.has('111')).toBe(false);
    expect(s.has('444')).toBe(false);
  });
});

describe('totales', () => {
  it('unidades, ventas y precio promedio ponderado', () => {
    const p = parseResearch(SAMPLE);
    const keep = p.rows.filter((r) => ['111', '444'].includes(r.itemId));
    const t = totals(keep);
    expect(t.units).toBe(45);
    expect(t.sales).toBe(5200);
    expect(t.avgPrice).toBe(115.56); // 5200 / 45
    expect(t.listings).toBe(2);
  });
  it('sin filas no inventa promedios', () => {
    expect(totals([])).toMatchObject({ units: 0, avgPrice: null, avgShipping: null });
  });
});

describe('aplicar la importación a la observación', () => {
  const parsed = parseResearch(SAMPLE);
  const keep = parsed.rows.filter((r) => ['111', '444'].includes(r.itemId));
  const input = (over: Partial<ImportInput> = {}): ImportInput => ({ windowDays: 30, rows: keep, summary: parsed.summary, excluded: 2, filters: 'US · Headphones · Used', useSellThrough: true, ...over });

  it('30 días: guarda unidades, precio promedio, cierre y sell-through', () => {
    const r = applyResearchImport(empty(), product, input(), '2026-12-10', T, 'o1');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.observation).toMatchObject({ sold30: 45, sold7: null, referencePrice: 115.56, referencePriceKind: 'average', windowEnd: '2026-12-10', ebaySellThrough: 23.46, soldUnit: 'units', filters: 'US · Headphones · Used' });
      expect(r.observation.notes).toContain('[Seller Hub 30d] 2 anuncios incluidos, 2 excluidos');
    }
  });
  it('no guarda el sell-through si no se pide', () => {
    const r = applyResearchImport(empty(), product, input({ useSellThrough: false }), '2026-12-10', T, 'o1');
    expect(r.ok && r.observation.ebaySellThrough).toBeNull();
  });
  it('7 días se suma a la misma observación sin tocar precio ni sell-through', () => {
    const d = empty();
    const a = applyResearchImport(d, product, input(), '2026-12-10', T, 'o1');
    if (!a.ok) throw new Error('falló');
    d.observations.push(a.observation);
    const seven = parseResearch(SAMPLE.replace('Nov 10, 2026', 'Dec 4, 2026'));
    const b = applyResearchImport(d, product, input({ windowDays: 7, rows: [seven.rows[0]!], summary: seven.summary }), '2026-12-10', T, 'o2');
    expect(b.ok).toBe(true);
    if (b.ok) {
      expect(b.observation.id).toBe('o1');
      expect(b.observation).toMatchObject({ sold7: 35, sold30: 45, referencePrice: 115.56, ebaySellThrough: 23.46 });
      expect(b.observation.notes).toContain('[Seller Hub 30d]');
      expect(b.observation.notes).toContain('[Seller Hub 7d]');
    }
  });
  it('rechaza ventanas que cierran en días distintos', () => {
    const d = empty();
    const a = applyResearchImport(d, product, input(), '2026-12-10', T, 'o1');
    if (!a.ok) throw new Error('falló');
    d.observations.push(a.observation);
    const other = parseResearch(SAMPLE.replace('Dec 10, 2026', 'Dec 9, 2026'));
    const b = applyResearchImport(d, product, input({ windowDays: 7, rows: [other.rows[0]!], summary: other.summary }), '2026-12-10', T, 'o2');
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.errors[0]).toMatch(/mismo día/);
  });
  it('rechaza 7 días mayor que 30 días', () => {
    const d = empty();
    const a = applyResearchImport(d, product, input(), '2026-12-10', T, 'o1');
    if (!a.ok) throw new Error('falló');
    d.observations.push(a.observation); // sold30 = 45
    const big = parseResearch(header() + row('Acme Pro X100 A', '7', '100.00', '0', 100, 60, '6,000.00', 'Dec 9, 2026'));
    const b = applyResearchImport(d, product, input({ windowDays: 7, rows: big.rows, summary: big.summary }), '2026-12-10', T, 'o2');
    expect(b.ok).toBe(false);
  });
  it('exige filtros, rango de fechas y al menos un anuncio', () => {
    expect(applyResearchImport(empty(), product, input({ filters: ' ' }), '2026-12-10', T, 'o').ok).toBe(false);
    expect(applyResearchImport(empty(), product, input({ rows: [] }), '2026-12-10', T, 'o').ok).toBe(false);
    expect(applyResearchImport(empty(), product, input({ summary: { ...parsed.summary, rangeEnd: null } }), '2026-12-10', T, 'o').ok).toBe(false);
  });
  it('importar de nuevo la misma ventana reemplaza su nota en vez de duplicarla', () => {
    const d = empty();
    const a = applyResearchImport(d, product, input(), '2026-12-10', T, 'o1');
    if (!a.ok) throw new Error('falló');
    d.observations.push(a.observation);
    const b = applyResearchImport(d, product, input({ excluded: 3 }), '2026-12-10', T, 'o2');
    expect(b.ok && b.observation.notes.match(/\[Seller Hub 30d\]/g)).toHaveLength(1);
  });
});

describe('ranking para descubrir', () => {
  const rows = parseResearch(SAMPLE).rows; // unidades: 111=35, 222=32, 333=4, 444=10
  it('ordena por unidades vendidas de mayor a menor', () => {
    expect(rankRows(rows, 'totalSold').map((r) => r.itemId)).toEqual(['111', '222', '444', '333']);
  });
  it('ordena por ventas en dinero y por precio', () => {
    expect(rankRows(rows, 'itemSales').map((r) => r.itemId)).toEqual(['111', '444', '333', '222']);
    expect(rankRows(rows, 'avgPrice').map((r) => r.itemId)).toEqual(['333', '111', '444', '222']);
  });
  it('descarta anuncios por debajo del mínimo de unidades', () => {
    expect(rankRows(rows, 'totalSold', 10).map((r) => r.itemId)).toEqual(['111', '222', '444']);
    expect(rankRows(rows, 'totalSold', 1000)).toEqual([]);
  });
  it('no modifica la lista original', () => {
    const before = rows.map((r) => r.itemId).join();
    rankRows(rows, 'totalSold');
    expect(rows.map((r) => r.itemId).join()).toBe(before);
  });
});
