import type { Store } from './store.ts';
import type { CostScenario, DataSet, Observation, Product } from './types.ts';

/** La sesión no existe o expiró: hay que volver a iniciar sesión. */
export class AuthError extends Error {}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* respuesta no JSON */
  }
  if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/setup')) throw new AuthError('Sesión expirada.');
  if (!res.ok) throw new Error((json as { error?: string } | null)?.error ?? `Error del servidor (HTTP ${res.status}).`);
  return json as T;
}

export const auth = {
  status: () => api<{ hasUser: boolean; setupAllowed: boolean; authenticated: boolean; username: string | null }>('GET', '/api/auth/status'),
  setup: (username: string, password: string) => api<{ ok: true }>('POST', '/api/auth/setup', { username, password }),
  login: (username: string, password: string) => api<{ ok: true }>('POST', '/api/auth/login', { username, password }),
  logout: () => api<{ ok: true }>('POST', '/api/auth/logout', {}),
};

/** Store respaldado por la API local (MariaDB). */
export class HttpStore implements Store {
  load() {
    return api<DataSet>('GET', '/api/data');
  }
  async putProduct(p: Product) {
    await api('PUT', `/api/products/${p.id}`, p);
  }
  async deleteProduct(id: string) {
    await api('DELETE', `/api/products/${id}`);
  }
  async putObservation(o: Observation) {
    await api('PUT', `/api/observations/${o.id}`, o);
  }
  async deleteObservation(id: string) {
    await api('DELETE', `/api/observations/${id}`);
  }
  async putScenario(s: CostScenario) {
    await api('PUT', `/api/scenarios/${s.id}`, s);
  }
  async deleteScenario(id: string) {
    await api('DELETE', `/api/scenarios/${id}`);
  }
  async replaceAll(data: DataSet) {
    await api('PUT', '/api/data', { app: 'StoreRadar', version: 1, exportedAt: new Date().toISOString(), ...data });
  }
}
