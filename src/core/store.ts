import type { CostScenario, DataSet, Observation, Product } from './types.ts';

/** Almacenamiento asíncrono. Implementaciones: IndexedDB (navegador) y memoria (pruebas). */
export interface Store {
  load(): Promise<DataSet>;
  putProduct(p: Product): Promise<void>;
  /** Borra el producto y sus observaciones y escenarios. */
  deleteProduct(id: string): Promise<void>;
  putObservation(o: Observation): Promise<void>;
  deleteObservation(id: string): Promise<void>;
  putScenario(s: CostScenario): Promise<void>;
  deleteScenario(id: string): Promise<void>;
  /** Reemplaza todo en una sola operación atómica. Los datos deben estar ya validados. */
  replaceAll(data: DataSet): Promise<void>;
}

export class MemoryStore implements Store {
  private d: DataSet = { products: [], observations: [], scenarios: [] };

  async load() {
    return structuredClone(this.d);
  }
  private upsert<T extends { id: string }>(list: T[], item: T) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = structuredClone(item);
    else list.push(structuredClone(item));
  }
  async putProduct(p: Product) {
    this.upsert(this.d.products, p);
  }
  async deleteProduct(id: string) {
    this.d.products = this.d.products.filter((x) => x.id !== id);
    this.d.observations = this.d.observations.filter((x) => x.productId !== id);
    this.d.scenarios = this.d.scenarios.filter((x) => x.productId !== id);
  }
  async putObservation(o: Observation) {
    this.upsert(this.d.observations, o);
  }
  async deleteObservation(id: string) {
    this.d.observations = this.d.observations.filter((x) => x.id !== id);
  }
  async putScenario(s: CostScenario) {
    this.upsert(this.d.scenarios, s);
  }
  async deleteScenario(id: string) {
    this.d.scenarios = this.d.scenarios.filter((x) => x.id !== id);
  }
  async replaceAll(data: DataSet) {
    this.d = structuredClone(data);
  }
}
