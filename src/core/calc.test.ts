import { describe, expect, it } from 'vitest';
import {
  dailySales,
  estimatedProfit,
  maxBuyPrice,
  median,
  salesPerListing,
  timeToSell,
} from './calc.ts';

describe('ejemplo ficticio del documento', () => {
  it('60 vendidas en 30 días = 2 por día', () => {
    expect(dailySales(60, 30)).toBe(2);
  });
  it('60 vendidas / 20 anuncios = 3 por anuncio', () => {
    expect(salesPerListing(60, 20)).toBe(3);
  });
  it('precio $80, comisiones+envío $18, ganancia $25 => tope $37', () => {
    const r = maxBuyPrice({ referencePrice: 80, fees: 18 }, 25);
    expect(r).toEqual({ value: 37, outOfReach: false });
  });
  it('comprando al tope se gana exactamente el objetivo', () => {
    const c = { referencePrice: 80, fees: 18 };
    expect(estimatedProfit(c, 37)).toBe(25);
  });
});

describe('ceros confirmados vs datos ausentes', () => {
  it('0 ventas es 0, no "sin calcular"', () => {
    expect(dailySales(0, 30)).toBe(0);
    expect(salesPerListing(0, 20)).toBe(0);
  });
  it('dato ausente => null', () => {
    expect(dailySales(null, 30)).toBeNull();
    expect(dailySales(undefined, 30)).toBeNull();
    expect(salesPerListing(null, 20)).toBeNull();
    expect(salesPerListing(60, null)).toBeNull();
  });
  it('cero anuncios activos => null (Sin calcular)', () => {
    expect(salesPerListing(60, 0)).toBeNull();
  });
  it('la relación puede superar 1', () => {
    expect(salesPerListing(90, 30)).toBe(3);
  });
});

describe('costos', () => {
  it('suma envío cobrado y resta envío pagado y otros costos', () => {
    const c = {
      referencePrice: 100,
      shippingCharged: 10,
      fees: 15,
      shippingPaid: 8,
      otherCosts: 2,
    };
    // neto = 100 + 10 - 15 - 8 - 2 = 85
    expect(estimatedProfit(c, 50)).toBe(35);
    expect(maxBuyPrice(c, 20)).toEqual({ value: 65, outOfReach: false });
  });
  it('tope negativo se marca fuera de alcance', () => {
    const r = maxBuyPrice({ referencePrice: 20, fees: 10 }, 25);
    expect(r).toEqual({ value: -15, outOfReach: true });
  });
  it('comisiones ausentes => null, no se asumen 0', () => {
    expect(maxBuyPrice({ referencePrice: 80, fees: null }, 25)).toBeNull();
    expect(estimatedProfit({ referencePrice: 80, fees: null }, 10)).toBeNull();
  });
  it('ganancia puede ser negativa', () => {
    expect(estimatedProfit({ referencePrice: 50, fees: 10 }, 60)).toBe(-20);
  });
});

describe('tiempo hasta la venta', () => {
  it('mediana con tamaño de muestra', () => {
    const r = timeToSell([
      { listedAt: '2026-01-01', soldAt: '2026-01-04' }, // 3
      { listedAt: '2026-01-01', soldAt: '2026-01-11' }, // 10
      { listedAt: '2026-02-01', soldAt: '2026-02-02' }, // 1
    ]);
    expect(r.value).toEqual({ medianDays: 3, sampleSize: 3 });
  });
  it('mediana par promedia los dos centrales', () => {
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
  it('venta el mismo día es 0 días', () => {
    const r = timeToSell([{ listedAt: '2026-01-01', soldAt: '2026-01-01' }]);
    expect(r.value?.medianDays).toBe(0);
  });
  it('rechaza venta anterior a publicación', () => {
    const r = timeToSell([
      { listedAt: '2026-01-10', soldAt: '2026-01-05' },
      { listedAt: '2026-01-01', soldAt: '2026-01-03' },
    ]);
    expect(r.rejected).toBe(1);
    expect(r.value).toEqual({ medianDays: 2, sampleSize: 1 });
  });
  it('sin fechas completas => Sin datos (null)', () => {
    const r = timeToSell([{ listedAt: '2026-01-01' }, { soldAt: null }, {}]);
    expect(r.value).toBeNull();
    expect(r.incomplete).toBe(3);
  });
  it('fechas con formato inválido cuentan como incompletas', () => {
    const r = timeToSell([{ listedAt: '01/02/2026', soldAt: '2026-01-03' }]);
    expect(r.value).toBeNull();
    expect(r.incomplete).toBe(1);
  });
});
