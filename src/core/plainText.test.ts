import { describe, expect, it } from 'vitest';
import { parseResearch } from './importResearch';
import { parseActive } from './opportunities';

/**
 * Al copiar la página de eBay y pegarla en un cuadro de texto NO viaja el enlace del anuncio:
 * solo el texto visible. Estas pruebas cubren ese formato (sin "[título](url)").
 */

const SOLD_HEAD = `SoldActive\nNov 10, 2026 – Dec 10, 2026\nShow sales trends\n$58.77\nAvg sold price\n$1.00 – $2,000.00\nSold price range\n$11.07\nAvg shipping\n35%\nFree shipping\n12.43%\nSell-through\n183\nTotal sellers\nListing\nActions\nAvg sold price\nAvg shipping\nTotal sold\nItem sales\nBids\nDate last sold\n`;

const sold = (title: string, avg: string, ship: string, free: number, units: number, sales: string, date: string, extra = '') =>
  `${title}\n${extra}Edit\n\n$${avg}\nFixed price\n$${ship}\n${free}% Free shipping\n${units}\n$${sales}\n–\n${date}\n`;

describe('Sold sin enlaces (texto pegado directo)', () => {
  const text =
    SOLD_HEAD +
    sold('Acme Pro X100 Headphones Black', '120.00', '10.00', 90, 35, '4,200.00', 'Dec 9, 2026') +
    sold('Acme X100 Ear Pads Cushion', '14.86', '5.00', 17, 32, '475.52', 'Dec 8, 2026', ', preview full size image\n') +
    sold('Silence, Foil 2779, Secret Lair Drop', '50.00', '12.28', 0, 1, '50.00', 'Nov 21, 2026');

  const p = parseResearch(text);
  it('lee las filas aunque no haya enlace', () => {
    expect(p.rows).toHaveLength(3);
    expect(p.rows[0]).toMatchObject({ title: 'Acme Pro X100 Headphones Black', avgPrice: 120, totalSold: 35, itemSales: 4200, lastSold: '2026-12-09', url: '' });
    expect(p.rows[2]).toMatchObject({ title: 'Silence, Foil 2779, Secret Lair Drop', avgPrice: 50, totalSold: 1, freeShippingPct: 0, lastSold: '2026-11-21' });
  });
  it('toma el título correcto aunque aparezca la línea ", preview full size image"', () => {
    expect(p.rows[1]!.title).toBe('Acme X100 Ear Pads Cushion');
  });
  it('lee el resumen igual que antes', () => {
    expect(p.summary).toMatchObject({ sellThrough: 12.43, totalSellers: 183, rangeEnd: '2026-12-10' });
  });
  it('da identificadores distintos y estables, y no duplica al pegar dos veces', () => {
    const ids = new Set(p.rows.map((r) => r.itemId));
    expect(ids.size).toBe(3);
    expect(parseResearch(text).rows.map((r) => r.itemId)).toEqual(p.rows.map((r) => r.itemId));
    expect(parseResearch(text + text).rows).toHaveLength(3);
  });
  it('dos anuncios con el mismo título y cifras distintas no se confunden', () => {
    const t = SOLD_HEAD + sold('Mismo título', '10.00', '1.00', 0, 5, '50.00', 'Dec 1, 2026') + sold('Mismo título', '12.00', '1.00', 0, 7, '84.00', 'Dec 2, 2026');
    expect(parseResearch(t).rows).toHaveLength(2);
  });
  it('detecta la fila final cortada', () => {
    const cut = text + 'Acme Pro X100 cortada\nEdit\n\n$171.00\nFixed price\n$0.00\n100% Free shipping\n5\n$85';
    const c = parseResearch(cut);
    expect(c.rows).toHaveLength(3);
    expect(c.unparsedRows).toBe(1);
  });
  it('sin filas cortadas, no avisa de ninguna', () => {
    expect(p.unparsedRows).toBe(0);
  });
  it('acepta saltos de línea de Windows', () => {
    expect(parseResearch(text.replace(/\n/g, '\r\n')).rows).toHaveLength(3);
  });
});

const ACTIVE_HEAD = `SoldActive\nCurrently live today\nShow current trends\n$64.96\nAvg listing price\n$0.01 – $999,999.99\nListing price range\n$10.52\nAvg shipping\n20%\nFree shipping\n1,000\nTotal active listings\n32%\nPromoted listings\nListing\nActions\nListing price\nBids\nWatchers\nPromoted listing\nStart date\n`;

const active = (title: string, price: string, ship: string, bids: string, w: string, date: string) =>
  `${title}\nEdit\n\n$${price}\n${ship}\n${bids}\n${w}\n–\n${date}\n`;

describe('Active sin enlaces (texto pegado directo)', () => {
  const text =
    ACTIVE_HEAD +
    active('Acme Pro X100 Headphones Used', '60.00', '+$8.00 shipping', '–', '5', 'Dec 1, 2026') +
    active('Acme Pro X100 Silver', '95.00', 'Free shipping', '3', '0', 'Nov 20, 2026');
  const p = parseActive(text);
  it('lee las filas sin enlace', () => {
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ title: 'Acme Pro X100 Headphones Used', price: 60, shipping: 8, bids: null, watchers: 5, startDate: '2026-12-01', url: '' });
    expect(p.rows[1]).toMatchObject({ shipping: 0, bids: 3 });
  });
  it('no duplica al pegar dos veces y lee el resumen', () => {
    expect(parseActive(text + text).rows).toHaveLength(2);
    expect(p.summary.totalActive).toBe(1000);
  });
  it('detecta la fila final cortada', () => {
    const c = parseActive(text + 'Acme cortada\nEdit\n\n$38.49\nFree shipping\n–\n24\n–\n');
    expect(c.rows).toHaveLength(2);
    expect(c.unparsedRows).toBe(1);
  });
});
