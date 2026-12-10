/**
 * Servidor de StoreRadar: API + sesión + base de datos (MariaDB/MySQL) + eBay Browse + interfaz estática.
 * Local: escucha solo en 127.0.0.1. Producción: ver docs/DESPLIEGUE_VPS.md.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import {
  hashPassword, hashToken, isAllowedHost, isAllowedOrigin, LimiterMap, newToken, parseCookies,
  passwordProblem, SESSION_COOKIE, SESSION_DAYS, sessionCookie, usernameProblem, verifyPassword,
} from './auth.ts';
import { loadConfig } from './config.ts';
import { dbConfigFromEnv, Repo, type SessionUser } from './db.ts';
import { CONDITION_IDS, EbayClient, EbayError, type Condition } from './ebay.ts';
import { validateDataSet, validateRecord } from './validate.ts';

const cfg = loadConfig(process.env);
const repo = new Repo(dbConfigFromEnv(process.env));
const ebay =
  process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET
    ? new EbayClient({ clientId: process.env.EBAY_CLIENT_ID, clientSecret: process.env.EBAY_CLIENT_SECRET, marketplace: process.env.EBAY_MARKETPLACE })
    : null;
const limiters = new LimiterMap();
const DUMMY_HASH = await hashPassword('relleno-para-igualar-tiempos');
const DIST = resolve('dist');

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Encabezados de seguridad en todas las respuestas. */
function securityHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
  if (cfg.secureCookies) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...securityHeaders(), ...headers });
  res.end(JSON.stringify(body));
}

/** IP del cliente. Solo se confía en X-Forwarded-For si hay un proxy propio delante (TRUST_PROXY=1). */
function clientIp(req: IncomingMessage): string {
  if (cfg.trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'desconocida';
}

async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Solicitud demasiado grande.');
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

async function currentUser(req: IncomingMessage): Promise<SessionUser | null> {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  return token ? repo.sessionUser(hashToken(token)) : null;
}

async function startSession(userId: number) {
  const token = newToken();
  await repo.createSession(userId, hashToken(token), SESSION_DAYS);
  return { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400, cfg.secureCookies) };
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png' };

function serveStatic(url: string, res: ServerResponse): boolean {
  if (!existsSync(DIST)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.split('?')[0]!);
  } catch {
    return false;
  }
  const path = normalize(decoded).replace(/^([/\\])+/, '');
  let file = resolve(join(DIST, path || 'index.html'));
  if (!file.startsWith(DIST)) return false; // evita salir de dist/
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  const immutable = file.includes(`${join(DIST, 'assets')}`);
  res.writeHead(200, {
    'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...securityHeaders(),
  });
  res.end(readFileSync(file));
  return true;
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
  const method = req.method ?? 'GET';
  const body = (limit = 20_000) => readJson(req, limit) as Promise<Record<string, unknown>>;

  /* ---- sesión ---- */
  if (path === '/api/auth/status' && method === 'GET') {
    const user = await currentUser(req);
    const hasUser = (await repo.userCount()) > 0;
    return send(res, 200, { hasUser, setupAllowed: cfg.webSetup && !hasUser, authenticated: user !== null, username: user?.username ?? null });
  }
  if (path === '/api/auth/setup' && method === 'POST') {
    if (!cfg.webSetup) throw new HttpError(403, 'La cuenta se crea desde la terminal del servidor: npm run user:create.');
    if ((await repo.userCount()) > 0) throw new HttpError(403, 'La cuenta ya existe. Inicia sesión.');
    const b = await body();
    const problem = usernameProblem(b.username) ?? passwordProblem(b.password);
    if (problem) throw new HttpError(400, problem);
    const id = await repo.createUser(b.username as string, await hashPassword(b.password as string));
    return send(res, 200, { ok: true }, await startSession(id));
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const limiter = limiters.get(clientIp(req));
    const wait = limiter.retryAfter();
    if (wait) throw new HttpError(429, `Demasiados intentos. Espera ${wait} segundos.`);
    const b = await body();
    const user = typeof b.username === 'string' ? await repo.findUser(b.username) : null;
    const ok = await verifyPassword(typeof b.password === 'string' ? b.password : '', user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      limiter.fail();
      throw new HttpError(401, 'Usuario o contraseña incorrectos.');
    }
    limiter.success();
    return send(res, 200, { ok: true }, await startSession(user.id));
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) await repo.deleteSession(hashToken(token));
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0, cfg.secureCookies) });
  }

  /* ---- a partir de aquí se requiere sesión ---- */
  if (!(await currentUser(req))) throw new HttpError(401, 'Sesión requerida.');

  if (path === '/api/data' && method === 'GET') return send(res, 200, await repo.load());
  if (path === '/api/data' && method === 'PUT') {
    const v = validateDataSet(await body(50_000_000));
    if (!v.ok) throw new HttpError(400, v.errors.join(' '));
    await repo.replaceAll(v.data);
    return send(res, 200, { ok: true });
  }

  const m = /^\/api\/(products|observations|scenarios)\/([A-Za-z0-9_-]{1,64})$/.exec(path);
  if (m) {
    const [, kind, id] = m as unknown as [string, 'products' | 'observations' | 'scenarios', string];
    if (method === 'DELETE') {
      if (kind === 'products') await repo.deleteProduct(id);
      else if (kind === 'observations') await repo.deleteObservation(id);
      else await repo.deleteScenario(id);
      return send(res, 200, { ok: true });
    }
    if (method === 'PUT') {
      const doc = await body(200_000);
      if (doc.id !== id) throw new HttpError(400, 'El id de la URL no coincide con el del cuerpo.');
      const errors = validateRecord(kind === 'products' ? 'product' : kind === 'observations' ? 'observation' : 'scenario', doc);
      if (errors.length) throw new HttpError(400, errors.join(' '));
      try {
        if (kind === 'products') await repo.putProduct(doc as never);
        else if (kind === 'observations') await repo.putObservation(doc as never);
        else await repo.putScenario(doc as never);
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_NO_REFERENCED_ROW_2') throw new HttpError(400, 'El producto indicado no existe.');
        throw e;
      }
      return send(res, 200, { ok: true });
    }
  }

  /* ---- eBay ---- */
  if (path === '/api/health' && method === 'GET') return send(res, 200, { configured: ebay !== null });
  if (path === '/api/active-count' && method === 'POST') {
    if (!ebay) throw new HttpError(503, 'Faltan EBAY_CLIENT_ID y EBAY_CLIENT_SECRET. Ver docs/CONFIGURAR_EBAY.md.');
    const b = await body();
    const query = typeof b.query === 'string' ? b.query.trim() : '';
    if (!query || query.length > 200) throw new HttpError(400, 'Búsqueda vacía o demasiado larga.');
    if (typeof b.condition !== 'string' || !(b.condition in CONDITION_IDS)) throw new HttpError(400, 'Condición no válida.');
    return send(res, 200, await ebay.activeCount(query, b.condition as Condition));
  }
  throw new HttpError(404, 'No encontrado.');
}

const server = createServer(async (req, res) => {
  try {
    const url = req.url ?? '/';
    const path = url.split('?')[0]!;

    // Comprobación de salud para Docker/monitoreo: sin sesión ni host; no revela datos.
    if (path === '/healthz' && req.method === 'GET') {
      const ok = await repo.ping().then(() => true, () => false);
      return send(res, ok ? 200 : 503, { ok });
    }

    if (!isAllowedHost(req.headers.host, cfg.allowedHosts)) throw new HttpError(403, 'Host no permitido.');
    if (path.startsWith('/api/')) {
      if (req.method !== 'GET') {
        if (!isAllowedOrigin(req.headers.origin, cfg.allowedOrigins)) throw new HttpError(403, 'Origen no permitido.');
        const ct = req.headers['content-type'] ?? '';
        const len = req.headers['content-length'];
        if (!ct.startsWith('application/json') && len !== '0' && len !== undefined) throw new HttpError(415, 'Se requiere application/json.');
      }
      return await handleApi(req, res, path);
    }
    if (req.method === 'GET' && serveStatic(url, res)) return;
    throw new HttpError(404, 'No encontrado.');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    if (e instanceof EbayError) return send(res, e.status && e.status >= 400 && e.status < 600 ? e.status : 502, { error: e.message });
    console.error('Error interno:', e instanceof Error ? e.message : e);
    send(res, 500, { error: 'Error interno del servidor.' });
  }
});

// Las tablas se crean/actualizan al arrancar (idempotente). Si la base no está lista, se avisa y se sigue.
const schemaOk = await repo.ensureSchema().then(() => true, (e) => {
  console.error('No se pudo preparar la base de datos:', e instanceof Error ? e.message : e);
  return false;
});

server.listen(cfg.port, cfg.bindHost, () => {
  console.log(`StoreRadar en ${cfg.production ? 'producción' : 'modo local'} · ${cfg.bindHost}:${cfg.port} · base de datos ${schemaOk ? 'OK' : 'NO DISPONIBLE (¿MySQL encendido? ¿credenciales en .env?)'} · eBay ${ebay ? 'configurado' : 'sin configurar'}`);
});

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    server.close(() => void repo.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
