import { describe, expect, it } from 'vitest';
import { evaluateListings, marketStats, parseActive, ACTIVE_DISPLAY_CAP, type EvalContext } from './opportunities';

/** Misma estructura que al copiar la pestaña Active de Product Research. */
const row = (title: string, id: string, price: string, ship: string, bids: string, watchers: string, promo: string, date: string) =>
  `${title}\n, preview full size image\n[${title}](https://www.ebay.com/itm/${id})\nEdit\n\n$${price}\n${ship}\n${bids}\n${watchers}\n${promo}\n${date}\n`;

const HEADER = `SoldActive\nCurrently live today\nShow current trends\n$64.96\nAvg listing price\n$0.01 – $999,999.99\nListing price range\n$10.52\nAvg shipping\n20%\nFree shipping\n1,000\nTotal active listings\n32%\nPromoted listings\nListing\n\nActions\nListing price\n\nBids\nWatchers\n\nPromoted listing\nStart date\n`;

const SAMPLE =
  HEADER +
  row('Acme Pro X100 Headphones Black Used', '1', '60.00', '+$8.00 shipping', '–', '5', '–', 'Dec 1, 2026') +
  row('Acme Pro X100 Headphones Silver', '2', '95.00', 'Free shipping', '–', '0', '–', 'Nov 20, 2026') +
  row('Acme X100 Ear Pads Replacement Cushion', '3', '9.00', '+$3.00 shipping', '–', '1', '–', 'Dec 2, 2026') +
  row('Acme Pro X100 FOR PARTS not working', '4', '25.00', '+$5.00 shipping', '–', '2', '–', 'Dec 3, 2026') +
  row('Acme Pro X100 Auction Headphones', '5', '30.00', '+$5.00 shipping', '4', '9', '–', 'Dec 8, 2026') +
  row('Acme Pro X100 Old Listing', '6', '120.00', 'Free shipping', '–', '0', 'Yes', 'Jan 5, 2024') +
  row('Acme Pro X200 Different Model', '7', '40.00', '+$5.00 shipping', '–', '0', '–', 'Dec 4, 2026') +
  row('Acme Pro X100 Too Cheap', '8', '5.00', '+$3.00 shipping', '–', '0', '–', 'Dec 5, 2026') +
  // fila cortada al copiar:
  'Acme Pro X100 cortada\n, preview full size image\n[Acme Pro X100 cortada](https://www.ebay.com/itm/9)\nEdit\n\n$38.49\nFree shipping\n–\n24\n–\n';

const ctx = (over: Partial<EvalContext> = {}): EvalContext => ({
  referencePrice: 110, costs: { fees: 18, shippingCharged: 0, shippingPaid: 10, otherCosts: 0 }, targetProfit: 25, today: '2026-12-10', modelToken: 'x100', ...over,
});

describe('lectura de la pestaña Active', () => {
  const p = parseActive(SAMPLE);
  it('lee el resumen', () => {
    expect(p.summary).toEqual({ avgListingPrice: 64.96, avgShipping: 10.52, freeShippingPct: 20, totalActive: 1000, promotedPct: 32 });
    expect(p.summary.totalActive).toBe(ACTIVE_DISPLAY_CAP);
  });
  it('lee filas con envío, pujas, vigilantes, promoción y fecha', () => {
    expect(p.rows).toHaveLength(8);
    expect(p.rows[0]).toMatchObject({ itemId: '1', price: 60, shipping: 8, bids: null, watchers: 5, promoted: false, startDate: '2026-12-01' });
    expect(p.rows[1]).toMatchObject({ shipping: 0 });
    expect(p.rows[4]).toMatchObject({ bids: 4 });
    expect(p.rows[5]).toMatchObject({ promoted: true, startDate: '2024-01-05' });
  });
  it('cuenta como no leída la fila cortada', () => {
    expect(p.unparsedRows).toBe(1);
  });
  it('ignora repetidos y acepta saltos de línea de Windows', () => {
    expect(parseActive(SAMPLE + SAMPLE).rows).toHaveLength(8);
    expect(parseActive(SAMPLE.replace(/\n/g, '\r\n')).rows).toHaveLength(8);
  });
  it('un texto cualquiera no da filas', () => {
    expect(parseActive('hola').rows).toEqual([]);
  });
});

describe('evaluación de oportunidades', () => {
  const list = evaluateListings(parseActive(SAMPLE).rows, ctx());
  const by = (id: string) => list.find((e) => e.row.itemId === id)!;

  it('el costo total es precio + envío y se ordena de menor a mayor', () => {
    expect(by('1').totalCost).toBe(68);
    const costs = list.map((e) => e.totalCost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
  });
  it('la ganancia usa el precio de referencia y los costos de reventa', () => {
    expect(by('1').profit).toBe(14); // 110 − 18 − 10 − 68
    expect(by('2').profit).toBe(-13); // 110 − 18 − 10 − 95
  });
  it('solo es oportunidad si cumple la ganancia objetivo y no es riesgoso', () => {
    expect(by('1').opportunity).toBe(false); // gana 14 < 25
    const easy = evaluateListings(parseActive(SAMPLE).rows, ctx({ targetProfit: 10 }));
    expect(easy.find((e) => e.row.itemId === '1')!.opportunity).toBe(true);
  });
  it('marca accesorios, piezas, otros modelos, subastas, precios absurdos y anuncios viejos', () => {
    expect(by('3').flags).toContain('Posible accesorio');
    expect(by('4').flags).toContain('Piezas o dañado');
    expect(by('5').flags).toContain('Subasta');
    expect(by('6').flags).toContain('Publicado hace más de un año');
    expect(by('7').flags).toContain('Parece otro modelo');
    expect(by('8').flags).toContain('Precio sospechosamente bajo');
  });
  it('un anuncio riesgoso nunca es oportunidad aunque deje ganancia', () => {
    const lax = evaluateListings(parseActive(SAMPLE).rows, ctx({ targetProfit: -1000 }));
    for (const e of lax.filter((x) => x.risky)) expect(e.opportunity).toBe(false);
  });
  it('sin comisiones no inventa ganancia', () => {
    const l = evaluateListings(parseActive(SAMPLE).rows, ctx({ costs: { fees: null } }));
    expect(l.every((e) => e.profit === null && !e.opportunity)).toBe(true);
  });
  it('estadísticas del mercado solo con anuncios no riesgosos', () => {
    const s = marketStats(list);
    expect(s.listings).toBe(8);
    expect(s.clean).toBe(3); // 1, 2 y 6 (el viejo no cuenta como riesgoso)
    expect(s.minClean).toBe(68);
    expect(s.staleShare).toBe(13); // 1 de 8 con más de 180 días
  });
});
