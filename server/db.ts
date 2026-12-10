import mysql from 'mysql2/promise';
import type { Store } from '../src/core/store.ts';
import { SCHEMA } from './schema.ts';
import type { CostScenario, DataSet, Observation, Product } from '../src/core/types.ts';

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export function dbConfigFromEnv(env: NodeJS.ProcessEnv): DbConfig {
  return {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'storeradar',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'storeradar',
  };
}

export interface SessionUser {
  userId: number;
  username: string;
}

type Row = Record<string, unknown>;

/** Datos de StoreRadar + usuarios y sesiones, sobre MariaDB/MySQL. Implementa `Store`. */
export class Repo implements Store {
  private pool: mysql.Pool;

  constructor(cfg: DbConfig) {
    this.pool = mysql.createPool({ ...cfg, connectionLimit: 5, dateStrings: true, timezone: 'Z' });
  }

  async close() {
    await this.pool.end();
  }

  async ping() {
    await this.pool.query('SELECT 1');
  }

  /** Crea las tablas si no existen (idempotente). */
  async ensureSchema() {
    for (const stmt of SCHEMA) await this.pool.query(stmt);
  }

  /* ---- usuarios y sesiones ---- */
  async setPassword(userId: number, passwordHash: string) {
    await this.pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
    await this.pool.query('DELETE FROM sessions WHERE user_id = ?', [userId]); // cierra sesiones abiertas
  }
  async userCount(): Promise<number> {
    const [rows] = await this.pool.query('SELECT COUNT(*) AS n FROM users');
    return Number((rows as Row[])[0]!.n);
  }
  async createUser(username: string, passwordHash: string): Promise<number> {
    const [r] = await this.pool.query('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, passwordHash]);
    return (r as mysql.ResultSetHeader).insertId;
  }
  async findUser(username: string): Promise<{ id: number; passwordHash: string } | null> {
    const [rows] = await this.pool.query('SELECT id, password_hash FROM users WHERE username = ?', [username]);
    const r = (rows as Row[])[0];
    return r ? { id: Number(r.id), passwordHash: String(r.password_hash) } : null;
  }
  async createSession(userId: number, tokenHash: string, days: number) {
    await this.pool.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
    await this.pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))', [tokenHash, userId, days]);
  }
  async sessionUser(tokenHash: string): Promise<SessionUser | null> {
    const [rows] = await this.pool.query(
      'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()',
      [tokenHash],
    );
    const r = (rows as Row[])[0];
    return r ? { userId: Number(r.id), username: String(r.username) } : null;
  }
  async deleteSession(tokenHash: string) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
  }

  /* ---- Store ---- */
  async load(): Promise<DataSet> {
    const docs = async <T>(table: string): Promise<T[]> => {
      const [rows] = await this.pool.query(`SELECT doc FROM ${table} ORDER BY id`);
      return (rows as Row[]).map((r) => JSON.parse(String(r.doc)) as T);
    };
    return {
      products: await docs<Product>('products'),
      observations: await docs<Observation>('observations'),
      scenarios: await docs<CostScenario>('scenarios'),
    };
  }

  async putProduct(p: Product) {
    await this.pool.query('INSERT INTO products (id, doc) VALUES (?, ?) ON DUPLICATE KEY UPDATE doc = VALUES(doc)', [p.id, JSON.stringify(p)]);
  }
  async deleteProduct(id: string) {
    await this.pool.query('DELETE FROM products WHERE id = ?', [id]); // observaciones y escenarios: ON DELETE CASCADE
  }
  async putObservation(o: Observation) {
    await this.pool.query(
      'INSERT INTO observations (id, product_id, captured_at, doc) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE product_id = VALUES(product_id), captured_at = VALUES(captured_at), doc = VALUES(doc)',
      [o.id, o.productId, o.capturedAt, JSON.stringify(o)],
    );
  }
  async deleteObservation(id: string) {
    await this.pool.query('DELETE FROM observations WHERE id = ?', [id]);
  }
  async putScenario(s: CostScenario) {
    await this.pool.query(
      'INSERT INTO scenarios (id, product_id, doc) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE product_id = VALUES(product_id), doc = VALUES(doc)',
      [s.id, s.productId, JSON.stringify(s)],
    );
  }
  async deleteScenario(id: string) {
    await this.pool.query('DELETE FROM scenarios WHERE id = ?', [id]);
  }

  /** Atómico: si algo falla, no cambia nada. */
  async replaceAll(data: DataSet) {
    const c = await this.pool.getConnection();
    try {
      await c.beginTransaction();
      await c.query('DELETE FROM scenarios');
      await c.query('DELETE FROM observations');
      await c.query('DELETE FROM products');
      for (const p of data.products) await c.query('INSERT INTO products (id, doc) VALUES (?, ?)', [p.id, JSON.stringify(p)]);
      for (const o of data.observations)
        await c.query('INSERT INTO observations (id, product_id, captured_at, doc) VALUES (?, ?, ?, ?)', [o.id, o.productId, o.capturedAt, JSON.stringify(o)]);
      for (const s of data.scenarios) await c.query('INSERT INTO scenarios (id, product_id, doc) VALUES (?, ?, ?)', [s.id, s.productId, JSON.stringify(s)]);
      await c.commit();
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
}
