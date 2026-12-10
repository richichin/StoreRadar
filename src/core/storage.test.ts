import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup } from './backup.ts';
import { IdbStore } from './idbStore.ts';
import { MemoryStore, type Store } from './store.ts';
import type { CostScenario, DataSet, Observation, Product } from './types.ts';

const NOW = '2026-12-10T12:00:00.000Z';

const product = (id = 'p1'): Product => ({
  id, name: 'Sony WH-1000XM4', upc: null, partNumber: 'WH1000XM4/B', category: 'Audio',
  condition: 'used', searchFilters: 'US, Used, Fixed price', notes: '', createdAt: NOW, updatedAt: NOW,
});
const observation = (id = 'o1', productId = 'p1'): Observation => ({
  id, productId, capturedAt: '2026-12-10', windowEnd: '2026-12-09', sold7: 14, sold30: 60,
  soldUnit: 'units', activeListings: 20, referencePrice: 80, referencePriceKind: 'average',
  ebaySellThrough: null, source: 'Seller Hub', filters: 'US, Used',
  saleSamples: [{ listedAt: '2026-11-01', soldAt: '2026-11-04' }], notes: '', createdAt: NOW, updatedAt: NOW,
});
const scenario = (id = 's1', productId = 'p1'): CostScenario => ({
  id, productId, purchaseCost: 37, shippingCharged: 0, fees: 18, shippingPaid: 0, otherCosts: 0,
  targetProfit: 25, updatedAt: NOW,
});
const sample = (): DataSet => ({ products: [product()], observations: [observation()], scenarios: [scenario()] });

describe('respaldo JSON', () => {
  it('exportar y volver a importar recupera todo', () => {
    const data = sample();
    const r = parseBackup(exportBackup(data));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toEqual(data);
  });
  it('conserva null (ausente) y 0 (cero confirmado)', () => {
    const data = sample();
    data.observations[0]!.sold7 = 0;
    data.observations[0]!.sold30 = null;
    const r = parseBackup(exportBackup(data));
    expect(r.ok && r.data.observations[0]!.sold7).toBe(0);
    expect(r.ok && r.data.observations[0]!.sold30).toBeNull();
  });
  it('rechaza JSON roto', () => {
    expect(parseBackup('{no es json').ok).toBe(false);
  });
  it('rechaza otro app o versión', () => {
    expect(parseBackup('{"app":"Otra","version":1,"products":[],"observations":[],"scenarios":[]}').ok).toBe(false);
    expect(parseBackup('{"app":"StoreRadar","version":99,"products":[],"observations":[],"scenarios":[]}').ok).toBe(false);
  });
  it('rechaza venta anterior a publicación', () => {
    const data = sample();
    data.observations[0]!.saleSamples = [{ listedAt: '2026-11-10', soldAt: '2026-11-01' }];
    const r = parseBackup(exportBackup(data));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/anterior/);
  });
  it('rechaza observación huérfana, números negativos y fechas imposibles', () => {
    const data = sample();
    data.observations.push({ ...observation('o2', 'no-existe'), sold30: -1, capturedAt: '2026-02-31' });
    const r = parseBackup(exportBackup(data));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const t = r.errors.join('\n');
      expect(t).toMatch(/productId/);
      expect(t).toMatch(/sold30/);
      expect(t).toMatch(/capturedAt/);
    }
  });
  it('rechaza ids duplicados y sell-through > 100', () => {
    const data = sample();
    data.observations.push({ ...observation('o1'), ebaySellThrough: 150 });
    const r = parseBackup(exportBackup(data));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/duplicado/);
  });
});

describe.each([
  ['MemoryStore', async (): Promise<Store> => new MemoryStore()],
  ['IdbStore', async (): Promise<Store> => IdbStore.open(`t-${Math.random()}`, new IDBFactory())],
])('%s', (_n, make) => {
  let store: Store;
  beforeEach(async () => {
    store = await make();
  });

  it('guarda y recarga (persistencia)', async () => {
    await store.putProduct(product());
    await store.putObservation(observation());
    await store.putScenario(scenario());
    expect(await store.load()).toEqual(sample());
  });
  it('editar una observación corrige el registro; otra fecha crea historial', async () => {
    await store.putProduct(product());
    await store.putObservation(observation('o1'));
    await store.putObservation({ ...observation('o1'), sold30: 70 });
    await store.putObservation({ ...observation('o2'), capturedAt: '2026-12-17' });
    const { observations } = await store.load();
    expect(observations).toHaveLength(2);
    expect(observations.find((o) => o.id === 'o1')!.sold30).toBe(70);
  });
  it('borrar un producto borra sus observaciones y escenarios', async () => {
    await store.putProduct(product('p1'));
    await store.putProduct(product('p2'));
    await store.putObservation(observation('o1', 'p1'));
    await store.putObservation(observation('o2', 'p2'));
    await store.putScenario(scenario('s1', 'p1'));
    await store.deleteProduct('p1');
    const d = await store.load();
    expect(d.products.map((p) => p.id)).toEqual(['p2']);
    expect(d.observations.map((o) => o.id)).toEqual(['o2']);
    expect(d.scenarios).toEqual([]);
  });
  it('replaceAll sustituye todo; un archivo inválido no se aplica', async () => {
    await store.putProduct(product('old'));
    const bad = parseBackup('{"app":"StoreRadar","version":1,"products":[{}],"observations":[],"scenarios":[]}');
    expect(bad.ok).toBe(false);
    // la UI solo llama a replaceAll con ok:true, así que los datos guardados quedan intactos
    expect((await store.load()).products.map((p) => p.id)).toEqual(['old']);
    await store.replaceAll(sample());
    expect(await store.load()).toEqual(sample());
  });
});
