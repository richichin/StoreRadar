import { LOCAL_HOSTS, localOrigins } from './auth.ts';

export interface AppConfig {
  port: number;
  bindHost: string;
  production: boolean;
  allowedHosts: string[];
  allowedOrigins: string[];
  /** Cookie con atributo Secure (solo HTTPS). */
  secureCookies: boolean;
  /** Confiar en X-Forwarded-For (solo si hay un proxy inverso propio delante). */
  trustProxy: boolean;
  /** Crear la cuenta desde la web (solo en uso local; en producción se usa la línea de comandos). */
  webSetup: boolean;
}

/**
 * Lee la configuración del entorno.
 * - Local (por defecto): solo localhost, sin HTTPS, la cuenta se crea desde la web.
 * - Producción (NODE_ENV=production): exige PUBLIC_URL con https, solo ese dominio, cookie Secure,
 *   y la cuenta se crea con `npm run user:create` (no desde la web, para que nadie se adelante).
 */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const port = Number(env.PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT no válido.');
  const production = env.NODE_ENV === 'production';
  const bindHost = env.BIND_HOST || '127.0.0.1';
  const trustProxy = env.TRUST_PROXY === '1';

  if (!production) {
    const devPort = Number(env.DEV_PORT ?? 5173);
    return {
      port, bindHost, production, trustProxy,
      allowedHosts: LOCAL_HOSTS,
      allowedOrigins: localOrigins([port, devPort]),
      secureCookies: false,
      webSetup: true,
    };
  }

  const raw = env.PUBLIC_URL;
  if (!raw) throw new Error('En producción falta PUBLIC_URL (por ejemplo https://radar.tudominio.com).');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('PUBLIC_URL no es una URL válida.');
  }
  if (url.protocol !== 'https:') throw new Error('PUBLIC_URL debe usar https:// (la sesión viaja en una cookie).');
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) throw new Error('PUBLIC_URL debe ser solo el dominio, sin ruta.');
  return {
    port, bindHost, production, trustProxy,
    allowedHosts: [url.hostname.toLowerCase()],
    allowedOrigins: [url.origin],
    secureCookies: true,
    webSetup: false,
  };
}
