/**
 * Servidor local de StoreRadar. Escucha solo en 127.0.0.1 y guarda las claves de eBay
 * únicamente en variables de entorno (.env, que está en .gitignore).
 * Uso: npm run server
 */
import { createServer } from 'node:http';
import { CONDITION_IDS, EbayClient, EbayError, type Condition } from './ebay.ts';

const PORT = Number(process.env.PORT ?? 8787);
const id = process.env.EBAY_CLIENT_ID;
const secret = process.env.EBAY_CLIENT_SECRET;
const client = id && secret ? new EbayClient({ clientId: id, clientSecret: secret, marketplace: process.env.EBAY_MARKETPLACE }) : null;

function send(res: import('node:http').ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req: import('node:http').IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 10_000) throw new EbayError('Solicitud demasiado grande.', 413);
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/health') return send(res, 200, { configured: client !== null });
    if (req.method === 'POST' && req.url === '/api/active-count') {
      if (!client) return send(res, 503, { error: 'Faltan EBAY_CLIENT_ID y EBAY_CLIENT_SECRET. Ver docs/CONFIGURAR_EBAY.md.' });
      const b = (await readJson(req)) as { query?: unknown; condition?: unknown };
      const query = typeof b.query === 'string' ? b.query.trim() : '';
      if (!query || query.length > 200) return send(res, 400, { error: 'Búsqueda vacía o demasiado larga.' });
      if (typeof b.condition !== 'string' || !(b.condition in CONDITION_IDS)) return send(res, 400, { error: 'Condición no válida.' });
      return send(res, 200, await client.activeCount(query, b.condition as Condition));
    }
    send(res, 404, { error: 'No encontrado.' });
  } catch (e) {
    if (e instanceof EbayError) return send(res, e.status && e.status >= 400 && e.status < 600 ? e.status : 502, { error: e.message });
    send(res, 400, { error: 'Solicitud inválida.' });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`StoreRadar server en http://127.0.0.1:${PORT} (eBay ${client ? 'configurado' : 'SIN configurar'})`);
});
