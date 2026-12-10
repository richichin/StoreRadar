import { describe, expect, it } from 'vitest';
import {
  hashPassword, hashToken, isAllowedHost, isAllowedOrigin, LimiterMap, LoginLimiter, localOrigins, newToken,
  parseCookies, passwordProblem, sessionCookie, usernameProblem, verifyPassword,
} from './auth';

describe('contraseñas', () => {
  it('hash verificable, con sal distinta cada vez', async () => {
    const a = await hashPassword('una-clave-larga-123');
    const b = await hashPassword('una-clave-larga-123');
    expect(a).not.toBe(b);
    expect(a).not.toContain('una-clave-larga-123');
    expect(await verifyPassword('una-clave-larga-123', a)).toBe(true);
    expect(await verifyPassword('otra-clave-larga-123', a)).toBe(false);
  });
  it('un hash mal formado no verifica ni lanza', async () => {
    expect(await verifyPassword('x', 'basura')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$1$2$3$a')).toBe(false);
  });
  it('exige longitud mínima y rechaza repetidos', () => {
    expect(passwordProblem('corta')).not.toBeNull();
    expect(passwordProblem('aaaaaaaaaaaa')).not.toBeNull();
    expect(passwordProblem(123)).not.toBeNull();
    expect(passwordProblem('una-clave-larga-123')).toBeNull();
  });
  it('valida el usuario', () => {
    expect(usernameProblem('ricky')).toBeNull();
    expect(usernameProblem('a')).not.toBeNull();
    expect(usernameProblem("x'; drop table")).not.toBeNull();
  });
});

describe('sesiones y cookies', () => {
  it('tokens únicos y su hash es estable y distinto del token', () => {
    const t = newToken();
    expect(t).not.toBe(newToken());
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });
  it('lee cookies', () => {
    expect(parseCookies('a=1; storeradar_session=abc%20d')).toEqual({ a: '1', storeradar_session: 'abc d' });
    expect(parseCookies(undefined)).toEqual({});
  });
  it('la cookie es HttpOnly y SameSite=Strict', () => {
    const c = sessionCookie('tok', 100);
    expect(c).toContain('HttpOnly');
    expect(c).toContain('SameSite=Strict');
  });
});

describe('red local', () => {
  it('solo acepta hosts locales', () => {
    expect(isAllowedHost('localhost:5173')).toBe(true);
    expect(isAllowedHost('127.0.0.1:8787')).toBe(true);
    expect(isAllowedHost('evil.com')).toBe(false);
    expect(isAllowedHost('127.0.0.1.evil.com')).toBe(false);
    expect(isAllowedHost(undefined)).toBe(false);
  });
  it('acepta solo orígenes propios (puerto del servidor y de Vite)', () => {
    const o = localOrigins([8787, 5173]);
    expect(isAllowedOrigin('http://localhost:5173', o)).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:8787', o)).toBe(true);
    expect(isAllowedOrigin(undefined, o)).toBe(true);
    expect(isAllowedOrigin('http://evil.com', o)).toBe(false);
    expect(isAllowedOrigin('http://localhost:9999', o)).toBe(false);
    expect(isAllowedOrigin('https://localhost:5173', o)).toBe(false);
    expect(isAllowedOrigin('http://localhost.evil.com:5173', o)).toBe(false);
    expect(isAllowedOrigin('basura', o)).toBe(false);
  });
  it('en producción: solo el dominio público, por HTTPS', () => {
    const hosts = ['radar.example.com'];
    const origins = ['https://radar.example.com'];
    expect(isAllowedHost('radar.example.com', hosts)).toBe(true);
    expect(isAllowedHost('radar.example.com:443', hosts)).toBe(true);
    expect(isAllowedHost('localhost:8787', hosts)).toBe(false);
    expect(isAllowedHost('evil.com', hosts)).toBe(false);
    expect(isAllowedOrigin('https://radar.example.com', origins)).toBe(true);
    expect(isAllowedOrigin('http://radar.example.com', origins)).toBe(false);
    expect(isAllowedOrigin('https://radar.example.com.evil.com', origins)).toBe(false);
  });
  it('la cookie lleva Secure solo cuando se pide', () => {
    expect(sessionCookie('t', 1)).not.toContain('Secure');
    expect(sessionCookie('t', 1, true)).toContain('; Secure');
  });
  it('limitadores por IP: bloquear a una no bloquea a otra', () => {
    const m = new LimiterMap(() => new LoginLimiter(2, 60_000, () => 0));
    m.get('1.1.1.1').fail(); m.get('1.1.1.1').fail();
    expect(m.get('1.1.1.1').retryAfter()).toBeGreaterThan(0);
    expect(m.get('2.2.2.2').retryAfter()).toBe(0);
  });
});

describe('límite de intentos', () => {
  it('bloquea tras 5 fallos y se libera con el tiempo', () => {
    let t = 0;
    const l = new LoginLimiter(5, 60_000, () => t);
    for (let i = 0; i < 4; i++) l.fail();
    expect(l.retryAfter()).toBe(0);
    l.fail();
    expect(l.retryAfter()).toBe(60);
    t = 61_000;
    expect(l.retryAfter()).toBe(0);
  });
  it('un acierto reinicia el conteo', () => {
    const l = new LoginLimiter(3, 1000, () => 0);
    l.fail(); l.fail(); l.success(); l.fail(); l.fail();
    expect(l.retryAfter()).toBe(0);
  });
});
