import './style.css';
import { AuthError, auth, HttpStore } from './core/httpStore.ts';
import { IdbStore } from './core/idbStore.ts';
import { showLogin } from './ui/login.ts';
import { startApp } from './ui/app.ts';

const root = document.querySelector<HTMLDivElement>('#app')!;

// Si la sesión expira a mitad de uso, volver al login.
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason instanceof AuthError) location.reload();
});

/** Datos de versiones anteriores (guardados en este navegador) → base de datos, solo si la base está vacía. */
async function migrateFromBrowser(store: HttpStore) {
  try {
    const idb = await IdbStore.open();
    const local = await idb.load();
    idb.close();
    if (!local.products.length) return;
    const remote = await store.load();
    if (remote.products.length) return;
    if (confirm(`Encontré datos guardados en este navegador (${local.products.length} productos, ${local.observations.length} observaciones). ¿Pasarlos a la base de datos?\n\nLos datos del navegador no se borran.`)) {
      await store.replaceAll(local);
    }
  } catch (e) {
    if (e instanceof AuthError) throw e;
    console.warn('No se pudo revisar el almacenamiento anterior del navegador.', e);
  }
}

async function main() {
  let status;
  try {
    status = await auth.status();
  } catch (e) {
    root.textContent = `No se pudo contactar al servidor local: ${e instanceof Error ? e.message : String(e)}. ¿Está corriendo "npm run server" y XAMPP (MySQL) encendido?`;
    return;
  }
  if (!status.authenticated) {
    if (!status.hasUser && !status.setupAllowed) {
      root.textContent = 'Aún no hay ninguna cuenta. Créala en la terminal del servidor con: npm run user:create -- tu-usuario (ver docs/DESPLIEGUE_VPS.md).';
      return;
    }
    await showLogin(root, status.hasUser ? 'login' : 'setup');
    status = await auth.status();
  }
  root.textContent = '';
  const store = new HttpStore();
  await migrateFromBrowser(store);
  await startApp(root, store, {
    username: status.username ?? '',
    onLogout: async () => {
      await auth.logout();
      location.reload();
    },
  });
}

main().catch((e) => {
  root.textContent = `Error al iniciar: ${e instanceof Error ? e.message : String(e)}`;
});
