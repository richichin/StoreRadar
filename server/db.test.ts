/**
 * Prueba de integración contra MariaDB real. Solo corre con TEST_DB=1.
 * Crea y borra una base temporal `storeradar_test` usando el admin de DB_ADMIN_USER/DB_ADMIN_PASSWORD (root por defecto).
 */
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CostScenario, DataSet, Observation, Product } from '../src/core/types.ts';
import { Repo } from './db.ts';
import { SCHEMA } from './schema.ts';

const ENABLED = process.env.TEST_DB === '1';
const DB = 'storeradar_test';
const T = '2026-12-10T12:00:00.000Z';

const product = (id: string): Product => ({ id, name: `Modelo ${id} ñ “áéí”`, upc: null, partNumber: null, category: 'Audio', condition: 'used', searchFilters: '', notes: '', createdAt: T, updatedAt: T });
const obs = (id: string, productId: string): Observation => ({
  id, productId, capturedAt: '2026-12-10', windowEnd: '2026-12-09', sold7: 0, sold30: null, soldUnit: 'units', activeListings: 20,
  referencePrice: 80, referencePriceKind: 'average', ebaySellThrough: null, source: 's', filters: 'f',
  saleSamples: [{ listedAt: '2026-11-01', soldAt: '2026-11-04' }], notes: '', createdAt: T, updatedAt: T,
});
const sc = (id: string, productId: string): CostScenario => ({ id, productId, purchaseCost: null, shippingCharged: 0, fees: 18, shippingPaid: 0, otherCosts: 0, targetProfit: 25, updatedAt: T });

describe.skipIf(!ENABLED)('Repo (MariaDB)', () => {
  let repo: Repo;
  const base = { host: '127.0.0.1', port: 3306, user: process.env.DB_ADMIN_USER || 'root', password: process.env.DB_ADMIN_PASSWORD || '' };

  beforeAll(async () => {
    const admin = await mysql.createConnection(base);
    await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.query(`CREATE DATABASE ${DB} CHARACTER SET utf8mb4`);
    await admin.query(`USE ${DB}`);
    for (const s of SCHEMA) await admin.query(s);
    await admin.end();
    repo = new Repo({ ...base, database: DB });
  });
  afterAll(async () => {
    await repo?.close();
    const admin = await mysql.createConnection(base);
    await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.end();
  });

  it('guarda y recarga conservando null, 0 y acentos', async () => {
    await repo.putProduct(product('p1'));
    await repo.putObservation(obs('o1', 'p1'));
    await repo.putScenario(sc('s1', 'p1'));
    const d = await repo.load();
    expect(d.products[0]!.name).toBe('Modelo p1 ñ “áéí”');
    expect(d.observations[0]!.sold7).toBe(0);
    expect(d.observations[0]!.sold30).toBeNull();
    expect(d.observations[0]!.saleSamples).toHaveLength(1);
    expect(d.scenarios[0]!.purchaseCost).toBeNull();
  });
  it('editar corrige el mismo registro', async () => {
    await repo.putObservation({ ...obs('o1', 'p1'), sold30: 70 });
    const d = await repo.load();
    expect(d.observations).toHaveLength(1);
    expect(d.observations[0]!.sold30).toBe(70);
  });
  it('rechaza una observación de un producto inexistente', async () => {
    await expect(repo.putObservation(obs('o9', 'no-existe'))).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
  });
  it('borrar un producto borra sus observaciones y escenarios', async () => {
    await repo.putProduct(product('p2'));
    await repo.putObservation(obs('o2', 'p2'));
    await repo.deleteProduct('p1');
    const d = await repo.load();
    expect(d.products.map((p) => p.id)).toEqual(['p2']);
    expect(d.observations.map((o) => o.id)).toEqual(['o2']);
    expect(d.scenarios).toEqual([]);
  });
  it('replaceAll es atómico: si falla, no cambia nada', async () => {
    const before = await repo.load();
    const bad: DataSet = { products: [product('n1')], observations: [obs('x', 'no-existe')], scenarios: [] };
    await expect(repo.replaceAll(bad)).rejects.toBeDefined();
    expect(await repo.load()).toEqual(before);
    await repo.replaceAll({ products: [product('n1')], observations: [obs('x', 'n1')], scenarios: [] });
    expect((await repo.load()).products.map((p) => p.id)).toEqual(['n1']);
  });
  it('usuarios y sesiones: expiran y se borran', async () => {
    expect(await repo.userCount()).toBe(0);
    const id = await repo.createUser('yo', 'hash');
    expect(await repo.userCount()).toBe(1);
    expect(await repo.findUser('yo')).toEqual({ id, passwordHash: 'hash' });
    expect(await repo.findUser('otro')).toBeNull();
    await repo.createSession(id, 'a'.repeat(64), 7);
    expect(await repo.sessionUser('a'.repeat(64))).toEqual({ userId: id, username: 'yo' });
    await repo.createSession(id, 'b'.repeat(64), -1);
    expect(await repo.sessionUser('b'.repeat(64))).toBeNull();
    await repo.deleteSession('a'.repeat(64));
    expect(await repo.sessionUser('a'.repeat(64))).toBeNull();
  });
  it('rechaza un segundo usuario con el mismo nombre', async () => {
    await expect(repo.createUser('yo', 'h2')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });
});
