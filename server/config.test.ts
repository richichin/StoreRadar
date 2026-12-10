import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('configuración', () => {
  it('local por defecto: solo localhost, sin Secure, cuenta desde la web', () => {
    const c = loadConfig({});
    expect(c.production).toBe(false);
    expect(c.bindHost).toBe('127.0.0.1');
    expect(c.allowedHosts).toContain('localhost');
    expect(c.allowedOrigins).toContain('http://localhost:8787');
    expect(c.allowedOrigins).toContain('http://localhost:5173');
    expect(c.secureCookies).toBe(false);
    expect(c.webSetup).toBe(true);
  });
  it('producción: dominio público, HTTPS, Secure y sin alta desde la web', () => {
    const c = loadConfig({ NODE_ENV: 'production', PUBLIC_URL: 'https://radar.example.com' });
    expect(c.allowedHosts).toEqual(['radar.example.com']);
    expect(c.allowedOrigins).toEqual(['https://radar.example.com']);
    expect(c.secureCookies).toBe(true);
    expect(c.webSetup).toBe(false);
  });
  it('producción exige PUBLIC_URL con https y sin ruta', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/PUBLIC_URL/);
    expect(() => loadConfig({ NODE_ENV: 'production', PUBLIC_URL: 'http://radar.example.com' })).toThrow(/https/);
    expect(() => loadConfig({ NODE_ENV: 'production', PUBLIC_URL: 'https://radar.example.com/app' })).toThrow(/ruta/);
    expect(() => loadConfig({ NODE_ENV: 'production', PUBLIC_URL: 'no es url' })).toThrow(/válida/);
  });
  it('en producción no se aceptan hosts locales', () => {
    const c = loadConfig({ NODE_ENV: 'production', PUBLIC_URL: 'https://radar.example.com' });
    expect(c.allowedHosts).not.toContain('localhost');
  });
  it('valida el puerto y el proxy', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
    expect(loadConfig({ TRUST_PROXY: '1' }).trustProxy).toBe(true);
    expect(loadConfig({}).trustProxy).toBe(false);
  });
});
