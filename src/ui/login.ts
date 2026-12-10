import { auth } from '../core/httpStore.ts';
import { clear, h } from './dom.ts';

/** Muestra el formulario de acceso (o de creación de la cuenta la primera vez). Resuelve al autenticarse. */
export function showLogin(root: HTMLElement, mode: 'setup' | 'login'): Promise<void> {
  return new Promise((resolve) => {
    clear(root);
    const user = h('input', { name: 'username', autocomplete: 'username', required: true, autofocus: true });
    const pass = h('input', { name: 'password', type: 'password', autocomplete: mode === 'setup' ? 'new-password' : 'current-password', required: true });
    const pass2 = h('input', { name: 'password2', type: 'password', autocomplete: 'new-password', required: true });
    const err = h('div');
    const submit = h('button', { class: 'btn', type: 'submit' }, mode === 'setup' ? 'Crear cuenta' : 'Entrar');
    const form = h('form', {
      onSubmit: async (e: Event) => {
        e.preventDefault();
        clear(err);
        if (mode === 'setup' && pass.value !== pass2.value) {
          err.append(h('div', { class: 'errors' }, 'Las contraseñas no coinciden.'));
          return;
        }
        submit.disabled = true;
        try {
          await (mode === 'setup' ? auth.setup(user.value.trim(), pass.value) : auth.login(user.value.trim(), pass.value));
          pass.value = pass2.value = '';
          resolve();
        } catch (ex) {
          err.append(h('div', { class: 'errors' }, ex instanceof Error ? ex.message : String(ex)));
          submit.disabled = false;
        }
      },
    },
      h('div', { class: 'grid', style: 'grid-template-columns:1fr' }, h('label', {}, 'Usuario', user), h('label', {}, mode === 'setup' ? 'Contraseña (mínimo 10 caracteres)' : 'Contraseña', pass), mode === 'setup' && h('label', {}, 'Repite la contraseña', pass2)),
      err, h('div', { class: 'row' }, submit));
    root.append(h('div', { class: 'loginbox card' }, h('h1', { style: 'margin:0 0 4px' }, 'StoreRadar'),
      h('p', { class: 'hint' }, mode === 'setup' ? 'Primera vez: crea tu cuenta. Solo existirá esta cuenta y solo funciona en esta computadora.' : 'Inicia sesión para continuar.'), form));
  });
}
