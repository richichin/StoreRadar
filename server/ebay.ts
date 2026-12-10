/**
 * Cliente mínimo de la API Browse de eBay (solo cuenta de anuncios activos).
 * `fetch` es inyectable para poder probarlo sin red. Nunca registra ni devuelve las claves.
 */
export type Condition = 'new' | 'used' | 'refurbished' | 'parts' | 'other';

export interface EbayConfig {
  clientId: string;
  clientSecret: string;
  marketplace?: string;
  baseUrl?: string;
}

/** IDs de condición de eBay por condición del catálogo. `other` no filtra. */
export const CONDITION_IDS: Record<Condition, string[]> = {
  new: ['1000'],
  used: ['3000'],
  refurbished: ['2000', '2010', '2020', '2030', '2500'],
  parts: ['7000'],
  other: [],
};

export class EbayError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function buildSearchUrl(baseUrl: string, query: string, condition: Condition): string {
  const p = new URLSearchParams({ q: query, limit: '1' });
  const ids = CONDITION_IDS[condition];
  if (ids.length) p.set('filter', `conditionIds:{${ids.join('|')}}`);
  return `${baseUrl}/buy/browse/v1/item_summary/search?${p.toString()}`;
}

export class EbayClient {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly base: string;

  private cfg: EbayConfig;
  private fetchFn: FetchFn;
  private now: () => number;

  constructor(cfg: EbayConfig, fetchFn: FetchFn = fetch, now: () => number = Date.now) {
    this.cfg = cfg;
    this.fetchFn = fetchFn;
    this.now = now;
    this.base = cfg.baseUrl ?? 'https://api.ebay.com';
  }

  private async getToken(force = false): Promise<string> {
    if (!force && this.token && this.token.expiresAt > this.now() + 60_000) return this.token.value;
    const basic = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
    const res = await this.fetchFn(`${this.base}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }).toString(),
    });
    if (!res.ok) throw new EbayError(`eBay rechazó las credenciales (HTTP ${res.status}). Revisa EBAY_CLIENT_ID y EBAY_CLIENT_SECRET.`, res.status);
    const j = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) throw new EbayError('Respuesta de token inesperada.');
    this.token = { value: j.access_token, expiresAt: this.now() + (j.expires_in ?? 7200) * 1000 };
    return this.token.value;
  }

  /** Número de anuncios activos (oferta visible ahora) que coinciden con la búsqueda. */
  async activeCount(query: string, condition: Condition): Promise<{ total: number; fetchedAt: string }> {
    const url = buildSearchUrl(this.base, query, condition);
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.getToken(attempt > 0);
      const res = await this.fetchFn(url, {
        headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': this.cfg.marketplace ?? 'EBAY_US' },
      });
      if (res.status === 401 && attempt === 0) continue; // token vencido: renovar y reintentar una vez
      if (!res.ok) throw new EbayError(`La búsqueda en eBay falló (HTTP ${res.status}).`, res.status);
      const j = (await res.json()) as { total?: unknown };
      if (typeof j.total !== 'number' || !Number.isInteger(j.total) || j.total < 0)
        throw new EbayError('eBay no devolvió un total de anuncios válido.');
      return { total: j.total, fetchedAt: new Date(this.now()).toISOString() };
    }
    throw new EbayError('No se pudo autenticar con eBay.', 401);
  }
}
