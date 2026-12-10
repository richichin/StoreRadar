import './style.css';
import { IdbStore } from './core/idbStore';
import { startApp } from './ui/app';

IdbStore.open()
  .then((store) => startApp(document.querySelector<HTMLDivElement>('#app')!, store))
  .catch((e) => {
    document.querySelector('#app')!.textContent = `No se pudo abrir el almacenamiento del navegador: ${String(e)}`;
  });
