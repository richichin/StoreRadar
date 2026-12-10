import type { Store } from './store.ts';
import type { CostScenario, DataSet, Observation, Product } from './types.ts';

const STORES = ['products', 'observations', 'scenarios'] as const;
type StoreName = (typeof STORES)[number];

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error('Transacción abortada'));
  });
}

export class IdbStore implements Store {
  private constructor(private db: IDBDatabase) {}

  static open(name = 'storeradar', factory: IDBFactory = indexedDB): Promise<IdbStore> {
    return new Promise((res, rej) => {
      const r = factory.open(name, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        for (const s of STORES) db.createObjectStore(s, { keyPath: 'id' });
        const obs = r.transaction!.objectStore('observations');
        obs.createIndex('productId', 'productId');
        r.transaction!.objectStore('scenarios').createIndex('productId', 'productId');
      };
      r.onsuccess = () => res(new IdbStore(r.result));
      r.onerror = () => rej(r.error);
    });
  }

  close() {
    this.db.close();
  }

  async load(): Promise<DataSet> {
    const tx = this.db.transaction([...STORES], 'readonly');
    const [products, observations, scenarios] = await Promise.all(
      STORES.map((s) => req(tx.objectStore(s).getAll())),
    );
    return {
      products: products as Product[],
      observations: observations as Observation[],
      scenarios: scenarios as CostScenario[],
    };
  }

  private async put(store: StoreName, value: unknown) {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await done(tx);
  }
  private async del(store: StoreName, id: string) {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await done(tx);
  }

  putProduct(p: Product) {
    return this.put('products', p);
  }
  putObservation(o: Observation) {
    return this.put('observations', o);
  }
  putScenario(s: CostScenario) {
    return this.put('scenarios', s);
  }
  deleteObservation(id: string) {
    return this.del('observations', id);
  }
  deleteScenario(id: string) {
    return this.del('scenarios', id);
  }

  async deleteProduct(id: string) {
    const tx = this.db.transaction([...STORES], 'readwrite');
    tx.objectStore('products').delete(id);
    for (const s of ['observations', 'scenarios'] as const) {
      const store = tx.objectStore(s);
      const keys = await req(store.index('productId').getAllKeys(id));
      for (const k of keys) store.delete(k);
    }
    await done(tx);
  }

  async replaceAll(data: DataSet) {
    const tx = this.db.transaction([...STORES], 'readwrite');
    for (const s of STORES) {
      const store = tx.objectStore(s);
      store.clear();
      for (const item of data[s]) store.put(item);
    }
    await done(tx);
  }
}
