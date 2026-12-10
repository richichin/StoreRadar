/**
 * Utilidades de autenticación (sin dependencias externas).
 * - Contraseñas: scrypt con sal aleatoria, comparación en tiempo constante.
 * - Sesiones: token aleatorio de 256 bits; en la BD solo se guarda su SHA-256.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const SESSION_COOKIE = 'storeradar_session';
export const SESSION_DAYS = 7;
export const MIN_PASSWORD = 10;

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) =>
    scryptCb(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p }, (e, k) => (e ? rej(e) : res(k))),
  );
}

/** Formato: scrypt$N$r$p$saltB64$hashB64 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[4]!, 'base64');
  const expected = Buffer.from(parts[5]!, 'base64');
  const actual = await scrypt(password, salt);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Devuelve un mensaje si la contraseña no es aceptable, o null si lo es. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > 200) return 'La contraseña es demasiado larga.';
  if (/^(.)\1+$/.test(password)) return 'La contraseña no puede ser un solo carácter repetido.';
  return null;
}

export function usernameProblem(username: unknown): string | null {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,40}$/.test(username)) return 'El usuario debe tener 3 a 40 caracteres (letras, números, _ . -).';
  return null;
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(token: string, maxAgeSeconds: number, secure = false): string {
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

/** Hosts locales (desarrollo y uso en tu computadora). */
export const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Protege contra DNS rebinding: solo se atienden peticiones dirigidas a un host permitido
 * (sin puerto en la lista; se ignora el puerto de la petición).
 */
export function isAllowedHost(host: string | undefined, allowed: string[] = LOCAL_HOSTS): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/:\d+$/, '');
  return allowed.includes(h);
}

/** Orígenes propios en uso local: el servidor y Vite (desarrollo), por HTTP. */
export function localOrigins(ports: number[]): string[] {
  return ports.flatMap((p) => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]);
}

/**
 * Para peticiones que cambian datos: el Origin, si viene, debe ser uno de los orígenes propios
 * (comparación exacta de esquema, host y puerto). Anti-CSRF.
 */
export function isAllowedOrigin(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true; // no es una petición de navegador entre sitios
  try {
    return allowedOrigins.includes(new URL(origin).origin);
  } catch {
    return false;
  }
}

/** Un limitador por clave (p. ej. IP), para que un atacante no bloquee tu propio acceso. */
export class LimiterMap {
  private map = new Map<string, LoginLimiter>();
  private make: () => LoginLimiter;
  private maxKeys: number;
  constructor(make: () => LoginLimiter = () => new LoginLimiter(), maxKeys = 5000) {
    this.make = make;
    this.maxKeys = maxKeys;
  }
  get(key: string): LoginLimiter {
    let l = this.map.get(key);
    if (!l) {
      if (this.map.size >= this.maxKeys) this.map.clear(); // evita crecer sin límite
      l = this.make();
      this.map.set(key, l);
    }
    return l;
  }
}

/** Limita intentos de inicio de sesión fallidos: tras `max` fallos, bloquea `lockMs`. */
export class LoginLimiter {
  private fails = 0;
  private lockedUntil = 0;
  private max: number;
  private lockMs: number;
  private now: () => number;
  constructor(max = 5, lockMs = 60_000, now: () => number = Date.now) {
    this.max = max;
    this.lockMs = lockMs;
    this.now = now;
  }
  /** Segundos restantes de bloqueo, o 0 si puede intentar. */
  retryAfter(): number {
    return this.now() < this.lockedUntil ? Math.ceil((this.lockedUntil - this.now()) / 1000) : 0;
  }
  fail() {
    if (++this.fails >= this.max) {
      this.lockedUntil = this.now() + this.lockMs;
      this.fails = 0;
    }
  }
  success() {
    this.fails = 0;
    this.lockedUntil = 0;
  }
}
