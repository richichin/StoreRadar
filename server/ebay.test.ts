import { describe, expect, it, vi } from 'vitest';
import { buildSearchUrl, EbayClient, EbayError } from './ebay';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const cfg = { clientId: 'id', clientSecret: 'secret' };

function mockFetch(handlers: Array<(url: string, init?: RequestInit) => Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const h = handlers.shift();
    if (!h) throw new Error('llamada inesperada');
    return h(url, init);
  });
  return { fn, calls };
}

describe('API Browse', () => {
  it('arma la URL con consulta y filtro de condición', () => {
    const u = new URL(buildSearchUrl('https://api.ebay.com', 'Sony WH-1000XM4', 'used'));
    expect(u.searchParams.get('q')).toBe('Sony WH-1000XM4');
    expect(u.searchParams.get('filter')).toBe('conditionIds:{3000}');
    expect(u.searchParams.get('limit')).toBe('1');
    const parts = new URL(buildSearchUrl('https://api.ebay.com', 'x', 'refurbished'));
    expect(parts.searchParams.get('filter')).toContain('2000|2010');
    expect(new URL(buildSearchUrl('https://api.ebay.com', 'x', 'other')).searchParams.has('filter')).toBe(false);
  });

  it('pide token con Basic auth y devuelve el total', async () => {
    const { fn, calls } = mockFetch([
      () => json(200, { access_token: 'T', expires_in: 7200 }),
      () => json(200, { total: 20 }),
    ]);
    const r = await new EbayClient(cfg, fn).activeCount('Sony', 'used');
    expect(r.total).toBe(20);
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`);
    expect((calls[1]!.init!.headers as Record<string, string>)['X-EBAY-C-MARKETPLACE-ID']).toBe('EBAY_US');
    expect((calls[1]!.init!.headers as Record<string, string>).Authorization).toBe('Bearer T');
  });

  it('un total 0 es un cero confirmado, no un error', async () => {
    const { fn } = mockFetch([() => json(200, { access_token: 'T' }), () => json(200, { total: 0 })]);
    expect((await new EbayClient(cfg, fn).activeCount('raro', 'new')).total).toBe(0);
  });

  it('reutiliza el token entre consultas', async () => {
    const { fn } = mockFetch([() => json(200, { access_token: 'T', expires_in: 7200 }), () => json(200, { total: 1 }), () => json(200, { total: 2 })]);
    const c = new EbayClient(cfg, fn);
    await c.activeCount('a', 'new');
    await c.activeCount('b', 'new');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('renueva el token y reintenta una vez ante 401', async () => {
    const { fn } = mockFetch([
      () => json(200, { access_token: 'viejo' }),
      () => json(401, {}),
      () => json(200, { access_token: 'nuevo' }),
      () => json(200, { total: 5 }),
    ]);
    expect((await new EbayClient(cfg, fn).activeCount('a', 'new')).total).toBe(5);
  });

  it('falla con mensaje claro y sin filtrar claves', async () => {
    const { fn } = mockFetch([() => json(401, { error: 'invalid_client' })]);
    const err = await new EbayClient(cfg, fn).activeCount('a', 'new').catch((e) => e);
    expect(err).toBeInstanceOf(EbayError);
    expect(err.message).toMatch(/credenciales/);
    expect(err.message).not.toContain('secret');
  });

  it('rechaza un total ausente o inválido en vez de inventar 0', async () => {
    const { fn } = mockFetch([() => json(200, { access_token: 'T' }), () => json(200, {})]);
    await expect(new EbayClient(cfg, fn).activeCount('a', 'new')).rejects.toThrow(/total/);
  });
});
