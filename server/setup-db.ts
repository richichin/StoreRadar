/**
 * Crea (si no existen) la base `storeradar`, un usuario propio con permisos SOLO sobre ella y las tablas.
 * Es repetible. La contraseña generada se guarda en .env y nunca se imprime.
 * Uso: npm run db:setup   (necesita MariaDB/MySQL de XAMPP encendido)
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { SCHEMA } from './schema.ts';

const ENV_FILE = '.env';

function readEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(ENV_FILE)) return out;
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

function writeEnv(updates: Record<string, string>) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
  for (const [k, v] of Object.entries(updates)) {
    const re = new RegExp(`^${k}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, `${k}=${v}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${k}=${v}\n`;
  }
  writeFileSync(ENV_FILE, text, { mode: 0o600 });
}

const env = readEnv();
const host = env.DB_HOST || '127.0.0.1';
const port = Number(env.DB_PORT || 3306);
const dbName = env.DB_NAME || 'storeradar';
const appUser = env.DB_USER || 'storeradar';
const appPassword = env.DB_PASSWORD || randomBytes(24).toString('base64url');

if (!/^[A-Za-z0-9_]+$/.test(dbName) || !/^[A-Za-z0-9_]+$/.test(appUser)) throw new Error('DB_NAME y DB_USER solo pueden tener letras, números y _.');

const admin = await mysql.createConnection({
  host, port,
  user: process.env.DB_ADMIN_USER || 'root',
  password: process.env.DB_ADMIN_PASSWORD || '',
});
try {
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  for (const h of ['localhost', '127.0.0.1']) {
    await admin.query(`CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?`, [appUser, h, appPassword]);
    await admin.query(`ALTER USER ?@? IDENTIFIED BY ?`, [appUser, h, appPassword]);
    await admin.query(`GRANT ALL PRIVILEGES ON \`${dbName}\`.* TO ?@?`, [appUser, h]);
  }
  await admin.query('FLUSH PRIVILEGES');
} finally {
  await admin.end();
}

writeEnv({ DB_HOST: host, DB_PORT: String(port), DB_NAME: dbName, DB_USER: appUser, DB_PASSWORD: appPassword });

const app = await mysql.createConnection({ host, port, user: appUser, password: appPassword, database: dbName, multipleStatements: false });
try {
  for (const stmt of SCHEMA) await app.query(stmt);
  const [rows] = await app.query('SHOW TABLES');
  console.log(`Base "${dbName}" lista con el usuario "${appUser}". Tablas: ${(rows as Record<string, string>[]).map((r) => Object.values(r)[0]).join(', ')}`);
  console.log('La contraseña de la base está en .env (no se muestra).');
} finally {
  await app.end();
}
