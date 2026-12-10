import { estimatedProfit, maxBuyPrice, timeToSell, type Maybe, type SaleSample } from '../core/calc.ts';
import { exportBackup, parseBackup } from '../core/backup.ts';
import { buildRows, daysSince, filterRows, latestObservation, sortRows, type Row, type RowFilter, type SortKey } from '../core/compare.ts';
import { withActiveCount } from '../core/activeCount.ts';
import { checkObservation, parseNum } from '../core/forms.ts';
import type { Store } from '../core/store.ts';
import {
  CONDITIONS, PRICE_KINDS, SOLD_UNITS,
  type Condition, type CostScenario, type DataSet, type Observation, type PriceKind, type Product, type SoldUnit,
} from '../core/types.ts';
import { buildDashboard, STALE_DAYS } from '../core/dashboard.ts';
import { clear, h } from './dom.ts';
import { discoverView } from './discoverView.ts';
import { importView } from './importView.ts';
import { opportunitiesView } from './opportunitiesView.ts';

type View = 'dashboard' | 'discover' | 'opportunities' | 'compare' | 'catalog' | 'observation' | 'import' | 'calc' | 'history';
const COND_ES: Record<Condition, string> = { new: 'Nuevo', used: 'Usado', refurbished: 'Reacondicionado', parts: 'Para piezas', other: 'Otro' };
const UNIT_ES: Record<SoldUnit, string> = { units: 'unidades', listings: 'anuncios vendidos' };
const KIND_ES: Record<PriceKind, string> = { average: 'promedio', median: 'mediana', manual: 'manual' };

interface State {
  data: DataSet;
  view: View;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  filter: RowFilter;
  editProductId: string | null;
  obsEdit: { id: string | null; productId: string } | null;
  calcProductId: string;
  histProductId: string;
  notice: { kind: 'ok' | 'error'; text: string } | null;
}

const today = () => new Date().toLocaleDateString('en-CA');
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const money = (n: Maybe) => (n === null ? null : (n < 0 ? `-$${(-n).toFixed(2)}` : `$${n.toFixed(2)}`));

const NA = (t = 'Sin calcular') => h('span', { class: 'na' }, t);
const val = (t: string | null, fallback = 'Sin calcular') => (t === null ? NA(fallback) : t);

export interface AppOptions {
  username?: string;
  onLogout?: () => void;
}

export async function startApp(root: HTMLElement, store: Store, opts: AppOptions = {}) {
  const state: State = {
    data: await store.load(), view: 'dashboard', sortKey: 'daily30', sortDir: 'desc',
    filter: { category: '', condition: '', unit: '' }, editProductId: null, obsEdit: null,
    calcProductId: '', histProductId: '', notice: null,
  };
  const reload = async () => { state.data = await store.load(); };
  const go = (v: View) => { state.view = v; render(); };

  const sidebar = h('aside', { class: 'sidebar' });
  const main = h('main');
  root.append(h('div', { class: 'shell' }, sidebar, main));

  /** Icono de línea (24x24) a partir de los trazos de su path. */
  const icon = (d: string) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
    return svg;
  };
  const NAV: { group: string; items: [View, string, string][] }[] = [
    { group: 'Análisis', items: [['discover', 'Descubrir', 'M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.3-4.3'], ['opportunities', 'Oportunidades', 'M12 2v20 M17 6H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6'], ['dashboard', 'Panel', 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z'], ['compare', 'Comparar', 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2']] },
    { group: 'Datos', items: [['catalog', 'Catálogo', 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01'], ['observation', 'Nueva observación', 'M12 5v14 M5 12h14'], ['import', 'Importar de Seller Hub', 'M12 3v12 M7 10l5 5 5-5 M5 21h14'], ['history', 'Historial y respaldo', 'M12 7v5l3 2 M21 12a9 9 0 11-18 0 9 9 0 0118 0z']] },
    { group: 'Herramientas', items: [['calc', 'Calculadora', 'M5 3h14v18H5z M8 7h8 M8 12h2 M14 12h2 M8 16h2 M14 16h2']] },
  ];

  function backupChip(): Node {
    const last = localStorage.getItem('storeradar.lastBackup');
    const days = last ? daysSince(last, today()) : null;
    const stale = days === null || days > 7;
    return h('button', { class: `chip ${stale && state.data.products.length ? 'warn' : ''}`, title: 'Ir a Historial y respaldo', onClick: () => go('history') },
      days === null ? 'Sin respaldo exportado' : days === 0 ? 'Respaldo: hoy' : `Respaldo: hace ${days} d`);
  }

  function renderSidebar() {
    clear(sidebar);
    sidebar.append(h('div', { class: 'brand' }, h('span', { class: 'logo' }, 'SR'), h('span', {}, 'StoreRadar')));
    const nav = h('nav');
    for (const g of NAV) {
      nav.append(h('div', { class: 'navgroup' }, g.group));
      for (const [v, label, d] of g.items)
        nav.append(h('button', { class: state.view === v ? 'on' : '', 'aria-current': state.view === v ? 'page' : undefined, onClick: () => { if (v === 'observation') state.obsEdit = null; go(v); } }, icon(d), h('span', {}, label)));
    }
    sidebar.append(nav, h('div', { class: 'sidefoot' }, backupChip(),
      opts.onLogout && h('div', { class: 'who' }, h('span', { class: 'avatar' }, (opts.username || '?').slice(0, 1).toUpperCase()), h('span', { class: 'uname' }, opts.username ?? ''), h('button', { class: 'link', onClick: opts.onLogout }, 'Salir'))));
  }

  function render() {
    renderSidebar();
    clear(main);
    main.append(backupBanner());
    main.append({ opportunities: () => opportunitiesView({ data: () => state.data, store, reload, today, nowIso, uid, goCalc: (id) => { state.calcProductId = id; go('calc'); }, goImport: () => go('import'), done: (id) => { state.histProductId = id; go('history'); } }), discover: () => discoverView({ data: () => state.data, store, reload, nowIso, uid, done: () => go('catalog') }), dashboard: dashboardView, compare: compareView, catalog: catalogView, observation: observationView, calc: calcView, history: historyView, import: () => importView({ data: () => state.data, store, reload, today, nowIso, uid, done: (id) => { state.histProductId = id; go('history'); } }) }[state.view]());
  }

  function backupBanner(): Node {
    if (!state.data.products.length) return document.createDocumentFragment();
    const last = localStorage.getItem('storeradar.lastBackup');
    const days = last ? daysSince(last, today()) : null;
    if (days !== null && days <= 7) return document.createDocumentFragment();
    return h('div', { class: 'banner' }, days === null ? 'Aún no has exportado un respaldo. ' : `Último respaldo hace ${days} días. `,
      'Los datos viven en la base de datos de XAMPP; el respaldo JSON es una copia extra. ', h('button', { class: 'link', onClick: () => go('history') }, 'Ir a respaldo'));
  }

  /* ---------- Panel ---------- */
  function dashboardView(): Node {
    const d = buildDashboard(buildRows(state.data), today());
    if (!d.totalProducts) return h('div', { class: 'card' }, h('h2', {}, 'Panel'), 'Aún no hay productos. Empieza en el Catálogo con la carga masiva.');
    const kpi = (label: string, value: number, cls = '') => h('div', { class: 'kpi' }, h('small', {}, label), h('div', { class: `big ${cls}` }, String(value)));
    const open = (r: Row) => h('button', { class: 'link', onClick: () => { state.calcProductId = r.product.id; go('calc'); } }, r.product.name);
    const bars = (title: string, rows: Row[], pick: (r: Row) => number, fmt: (n: number) => string, hint: string) => {
      const max = Math.max(...rows.map(pick), 0);
      return h('div', { class: 'card' }, h('h2', {}, title), h('p', { class: 'hint' }, hint),
        rows.length ? rows.map((r) => h('div', { class: 'barrow' }, h("div", { class: "barname", title: r.product.name }, open(r)),
          h('div', { class: 'bartrack' }, h('div', { class: 'barfill', style: `width:${max > 0 ? Math.max((pick(r) / max) * 100, 1) : 1}%` })), h('div', { class: 'barval' }, fmt(pick(r)))))
          : h('p', { class: 'na' }, 'Sin datos suficientes todavía.'));
    };
    return h('div', {},
      d.mixedUnits && h('div', { class: 'banner' }, 'Hay observaciones con distintas unidades de venta (unidades y anuncios vendidos). No las compares entre sí.'),
      h('div', { class: 'card' }, h('h2', {}, 'Estado del piloto'), h('div', { class: 'kpis' },
        kpi('Productos', d.totalProducts), kpi('Con medición', d.measured), kpi('Sin medición', d.withoutMeasurement, d.withoutMeasurement ? 'warn' : ''),
        kpi(`Desactualizadas (> ${STALE_DAYS} días)`, d.stale, d.stale ? 'warn' : ''), kpi('Con datos faltantes', d.incomplete, d.incomplete ? 'warn' : ''))),
      h('div', { class: 'cols' },
        bars('Más ventas por día (30 días)', d.topDaily, (r) => r.daily30 as number, (n) => `${n.toFixed(2)} /día`, 'Ritmo de ventas. No dice cuánto dejas de ganancia.'),
        bars('Más ventas por anuncio activo', d.topRatio, (r) => r.ratio as number, (n) => n.toFixed(2), 'Vendidas en 30 días ÷ anuncios activos de hoy. Compara un período pasado con una foto de hoy.'),
        bars('Mayor tope de compra', d.buyable, (r) => r.maxBuy!.value, (n) => (n < 0 ? `-$${(-n).toFixed(2)}` : `$${n.toFixed(2)}`), 'Lo máximo que puedes pagar por unidad con tu ganancia objetivo (estimación).')),
      h('div', { class: 'card tablewrap' }, h('h2', {}, `Requieren atención (${d.attention.length})`),
        d.attention.length ? h('table', {}, h('tbody', {}, d.attention.map((a) => h('tr', {}, h('td', {}, open(a.row)), h('td', { class: 'warn' }, a.reasons.join(' · '))))))
          : h('p', { class: 'ok' }, 'Todas las mediciones están al día y completas.')));
  }

  /* ---------- Comparar ---------- */
  async function refreshActive(products: Product[]) {
    state.notice = { kind: 'ok', text: 'Consultando eBay…' }; render();
    try {
      const health = await fetch('/api/health').then((r) => r.json() as Promise<{ configured: boolean }>).catch(() => null);
      if (!health) throw new Error('El servidor local no está corriendo. Ejecuta "npm run server" (ver docs/CONFIGURAR_EBAY.md).');
      if (!health.configured) throw new Error('Faltan las claves de eBay en el archivo .env (ver docs/CONFIGURAR_EBAY.md).');
      let ok = 0; const fails: string[] = [];
      for (const p of products) {
        const res = await fetch('/api/active-count', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: p.name, condition: p.condition }) });
        const j = (await res.json()) as { total?: number; error?: string };
        if (!res.ok || typeof j.total !== 'number') { fails.push(`${p.name}: ${j.error ?? 'error'}`); continue; }
        await store.putObservation(withActiveCount(state.data, p, j.total, today(), nowIso(), uid()));
        await reload(); ok++;
      }
      state.notice = { kind: fails.length ? 'error' : 'ok', text: `Anuncios activos actualizados: ${ok} de ${products.length}.${fails.length ? ' Fallaron: ' + fails.join('; ') : ''}` };
    } catch (e) {
      state.notice = { kind: 'error', text: e instanceof Error ? e.message : String(e) };
    }
    render();
  }

  function compareView(): Node {
    const all = buildRows(state.data);
    const rows = sortRows(filterRows(all, state.filter), state.sortKey, state.sortDir);
    const cats = [...new Set(state.data.products.map((p) => p.category))].sort();
    const sel = (label: string, key: keyof RowFilter, opts: [string, string][]) =>
      h('label', {}, label, h('select', { onChange: (e: Event) => { (state.filter as unknown as Record<string, string>)[key] = (e.target as HTMLSelectElement).value; render(); } },
        h('option', { value: '' }, 'Todas'), opts.map(([v, t]) => h('option', { value: v, selected: state.filter[key] === v }, t))));
    const cols: { key: SortKey | null; label: string; num?: boolean; cell: (r: Row) => Node | string }[] = [
      { key: 'name', label: 'Producto', cell: (r) => h('button', { class: 'link', onClick: () => { state.calcProductId = r.product.id; go('calc'); } }, r.product.name) },
      { key: 'category', label: 'Categoría', cell: (r) => r.product.category },
      { key: null, label: 'Condición', cell: (r) => COND_ES[r.product.condition] },
      { key: 'daily30', label: 'Ventas/día (30d)', num: true, cell: (r) => val(r.daily30 === null ? null : r.daily30.toFixed(2), 'Sin dato') },
      { key: 'daily7', label: 'Ventas/día (7d)', num: true, cell: (r) => val(r.daily7 === null ? null : r.daily7.toFixed(2), 'Sin dato') },
      { key: 'sold30', label: 'Vendidas 30d', num: true, cell: (r) => r.observation ? h('span', {}, r.observation.sold30 === null ? NA('Sin dato') : String(r.observation.sold30), ' ', h('span', { class: 'tag' }, r.observation.soldUnit === 'units' ? 'uds' : 'anuncios')) : NA('Sin medición') },
      { key: 'active', label: 'Anuncios activos', num: true, cell: (r) => val(r.observation?.activeListings == null ? null : String(r.observation.activeListings), 'Sin dato') },
      { key: 'ratio', label: 'Ventas/anuncio', num: true, cell: (r) => val(r.ratio === null ? null : r.ratio.toFixed(2)) },
      { key: 'price', label: 'Precio ref.', num: true, cell: (r) => r.observation?.referencePrice == null ? NA('Sin dato') : h('span', {}, money(r.observation.referencePrice), ' ', h('span', { class: 'tag' }, KIND_ES[r.observation.referencePriceKind])) },
      { key: 'profit', label: 'Ganancia est.', num: true, cell: (r) => r.profit === null ? NA() : h('span', { class: r.profit < 0 ? 'bad' : 'good' }, money(r.profit)) },
      { key: 'maxBuy', label: 'Tope de compra', num: true, cell: (r) => r.maxBuy === null ? NA() : r.maxBuy.outOfReach ? h('span', { class: 'bad', title: 'La meta de ganancia queda fuera de alcance con esos valores' }, `${money(r.maxBuy.value)} (fuera de alcance)`) : h('strong', {}, money(r.maxBuy.value)) },
      { key: null, label: 'Tiempo a venta', num: true, cell: (r) => r.tts === null || r.tts.value === null ? NA('Sin datos') : `${r.tts.value.medianDays} d (n=${r.tts.value.sampleSize})` },
      { key: 'capturedAt', label: 'Medición', cell: (r) => r.observation ? h('span', {}, r.observation.capturedAt, ' ', h('span', { class: 'tag' }, `hace ${daysSince(r.observation.capturedAt, today())} d`)) : NA('Sin medición') },
      { key: null, label: 'Faltan', cell: (r) => r.missing.length ? h('span', { class: 'warn' }, r.missing.join(', ')) : '' },
    ];
    const table = h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', {
      class: `${c.key ? 'sort' : ''} ${c.num ? 'num' : ''}`,
      onClick: c.key ? () => { const k = c.key!; if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc'; else { state.sortKey = k; state.sortDir = k === 'name' || k === 'category' ? 'asc' : 'desc'; } render(); } : undefined,
    }, c.label, state.sortKey === c.key ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '')))),
      h('tbody', {}, rows.map((r) => h('tr', {}, cols.map((c) => h('td', { class: c.num ? 'num' : '' }, c.cell(r)))))));
    const noticeBox = state.notice ? h('div', { class: state.notice.kind === 'ok' ? 'ok' : 'errors' }, state.notice.text) : '';
    return h('div', {}, h('div', { class: 'card' }, h('h2', {}, 'Comparar candidatos'),
      h('div', { class: 'grid' }, sel('Categoría', 'category', cats.map((c) => [c, c])), sel('Condición', 'condition', CONDITIONS.map((c) => [c, COND_ES[c]])), sel('Unidad de venta', 'unit', SOLD_UNITS.map((u) => [u, UNIT_ES[u]]))),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', disabled: !rows.length, title: 'Cuenta los anuncios activos con la API oficial de eBay. No trae ventas.', onClick: () => refreshActive(rows.map((r) => r.product)) }, `Actualizar anuncios activos (${rows.length})`)), noticeBox,
      h('p', { class: 'hint' }, 'Orden inicial: ventas por día de 30 días. Compara solo filas con las mismas ventanas, filtros y unidad. La ganancia y el tope son estimaciones con las comisiones que ingresaste en la calculadora.')),
      rows.length ? h('div', { class: 'card tablewrap' }, table) : h('div', { class: 'card' }, all.length ? 'Ningún producto coincide con los filtros.' : 'Aún no hay productos. Agrégalos en el Catálogo.'));
  }

  /* ---------- Catálogo ---------- */
  function catalogView(): Node {
    const editing = state.data.products.find((p) => p.id === state.editProductId) ?? null;
    const errBox = h('div');
    const f = (name: string, v: string) => h('input', { name, value: v });
    const name = f('name', editing?.name ?? ''); const upc = f('upc', editing?.upc ?? ''); const part = f('part', editing?.partNumber ?? '');
    const cat = f('category', editing?.category ?? ''); const filters = f('filters', editing?.searchFilters ?? ''); const notes = f('notes', editing?.notes ?? '');
    const cond = h('select', {}, CONDITIONS.map((c) => h('option', { value: c, selected: (editing?.condition ?? 'used') === c }, COND_ES[c])));
    const form = h('form', { onSubmit: async (e: Event) => {
      e.preventDefault(); clear(errBox);
      if (!name.value.trim() || !cat.value.trim()) { errBox.append(h('div', { class: 'errors' }, 'Modelo y categoría son obligatorios.')); return; }
      const p: Product = { id: editing?.id ?? uid(), name: name.value.trim(), upc: upc.value.trim() || null, partNumber: part.value.trim() || null, category: cat.value.trim(), condition: cond.value as Condition, searchFilters: filters.value.trim(), notes: notes.value.trim(), createdAt: editing?.createdAt ?? nowIso(), updatedAt: nowIso() };
      await store.putProduct(p); await reload(); state.editProductId = null; render();
    } },
      h('div', { class: 'grid' }, h('label', {}, 'Modelo exacto *', name), h('label', {}, 'Categoría *', cat), h('label', {}, 'Condición', cond), h('label', {}, 'UPC', upc), h('label', {}, 'Número de parte', part), h('label', {}, 'Filtros de búsqueda', filters), h('label', {}, 'Notas', notes)),
      errBox, h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, editing ? 'Guardar cambios' : 'Agregar producto'), editing && h('button', { class: 'btn sec', type: 'button', onClick: () => { state.editProductId = null; render(); } }, 'Cancelar')));

    const bulkTxt = h('textarea', { placeholder: 'Un modelo por línea. Formato: modelo ; categoría ; condición (nuevo/usado/reacondicionado/piezas)\nSony WH-1000XM4 ; Audio ; usado' });
    const bulkMsg = h('div');
    const COND_IN: Record<string, Condition> = { nuevo: 'new', new: 'new', usado: 'used', used: 'used', reacondicionado: 'refurbished', refurbished: 'refurbished', piezas: 'parts', parts: 'parts', otro: 'other', other: 'other' };
    const bulk = h('div', { class: 'card' }, h('h2', {}, 'Carga masiva'), bulkTxt, bulkMsg,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: async () => {
        clear(bulkMsg); const errs: string[] = []; const items: Product[] = [];
        bulkTxt.value.split('\n').map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
          const [n, c, k] = line.split(';').map((s) => s.trim());
          const condition = COND_IN[(k || 'usado').toLowerCase()];
          if (!n || !c) errs.push(`Línea ${i + 1}: falta modelo o categoría.`); else if (!condition) errs.push(`Línea ${i + 1}: condición "${k}" no reconocida.`);
          else items.push({ id: uid(), name: n, upc: null, partNumber: null, category: c, condition, searchFilters: '', notes: '', createdAt: nowIso(), updatedAt: nowIso() });
        });
        if (errs.length) { bulkMsg.append(h('div', { class: 'errors' }, errs.map((e) => h('p', {}, e)))); return; }
        if (!items.length) return;
        for (const p of items) await store.putProduct(p);
        await reload(); render();
      } }, 'Agregar todos')));

    const list = h('div', { class: 'card tablewrap' }, h('h2', {}, `Productos (${state.data.products.length})`), h('table', {},
      h('thead', {}, h('tr', {}, ['Modelo', 'Categoría', 'Condición', 'Filtros', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, state.data.products.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, p.category), h('td', {}, COND_ES[p.condition]), h('td', {}, p.searchFilters), h('td', {},
        h('button', { class: 'link', onClick: () => { state.editProductId = p.id; render(); } }, 'Editar'), ' · ',
        h('button', { class: 'link', onClick: () => { state.obsEdit = { id: null, productId: p.id }; go('observation'); } }, '+ Observación'), ' · ',
        h('button', { class: 'link', onClick: async () => { if (confirm(`¿Eliminar "${p.name}" con todas sus observaciones y escenarios? No se puede deshacer.`)) { await store.deleteProduct(p.id); await reload(); render(); } } }, 'Eliminar')))))));
    return h('div', {}, h('div', { class: 'card' }, h('h2', {}, editing ? 'Editar producto' : 'Nuevo producto'), form), editing ? '' : bulk, list);
  }

  /* ---------- Observación ---------- */
  function observationView(): Node {
    if (!state.data.products.length) return h('div', { class: 'card' }, 'Primero agrega un producto en el Catálogo.');
    const existing = state.obsEdit?.id ? state.data.observations.find((o) => o.id === state.obsEdit!.id) ?? null : null;
    const pid0 = existing?.productId ?? state.obsEdit?.productId ?? state.data.products[0]!.id;
    const prev = existing ?? latestObservation(state.data.observations, pid0);
    const txt = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
    const num = (v: number | null | undefined) => h('input', { inputMode: 'decimal', value: txt(v) });
    const prodSel = h('select', {}, state.data.products.map((p) => h('option', { value: p.id, selected: p.id === pid0 }, `${p.name} (${COND_ES[p.condition]})`)));
    const captured = h('input', { type: 'date', value: existing?.capturedAt ?? today() });
    const windowEnd = h('input', { type: 'date', value: existing?.windowEnd ?? '' });
    const sold7 = num(existing?.sold7); const sold30 = num(existing?.sold30); const active = num(existing?.activeListings);
    const price = num(existing?.referencePrice); const st = num(existing?.ebaySellThrough);
    const unit = h('select', {}, SOLD_UNITS.map((u) => h('option', { value: u, selected: (prev?.soldUnit ?? 'units') === u }, UNIT_ES[u])));
    const kind = h('select', {}, PRICE_KINDS.map((k) => h('option', { value: k, selected: (prev?.referencePriceKind ?? 'average') === k }, KIND_ES[k])));
    const source = h('input', { value: prev?.source ?? 'Seller Hub – Product Research' });
    const filters = h('input', { value: prev?.filters ?? '' });
    const notes = h('input', { value: existing?.notes ?? '' });
    const samples: SaleSample[] = (existing?.saleSamples ?? []).map((s) => ({ ...s }));
    const sampleBox = h('div');
    const drawSamples = () => { clear(sampleBox); samples.forEach((s, i) => sampleBox.append(h('div', { class: 'row' },
      h('label', {}, 'Publicado', h('input', { type: 'date', value: s.listedAt ?? '', onChange: (e: Event) => { s.listedAt = (e.target as HTMLInputElement).value || null; } })),
      h('label', {}, 'Vendido', h('input', { type: 'date', value: s.soldAt ?? '', onChange: (e: Event) => { s.soldAt = (e.target as HTMLInputElement).value || null; } })),
      h('button', { class: 'btn danger', type: 'button', onClick: () => { samples.splice(i, 1); drawSamples(); } }, 'Quitar')))); };
    drawSamples();
    const errBox = h('div');
    const form = h('form', { onSubmit: async (e: Event) => {
      e.preventDefault(); clear(errBox);
      const errs: string[] = [];
      const n = (label: string, el: HTMLInputElement, integer = false) => { const r = parseNum(el.value, { integer }); if (r.error) errs.push(`${label}: ${r.error}.`); return r.value; };
      const o: Observation = {
        id: existing?.id ?? uid(), productId: prodSel.value, capturedAt: captured.value, windowEnd: windowEnd.value || null,
        sold7: n('Ventas 7 días', sold7, true), sold30: n('Ventas 30 días', sold30, true), soldUnit: unit.value as SoldUnit,
        activeListings: n('Anuncios activos', active, true), referencePrice: n('Precio de referencia', price), referencePriceKind: kind.value as PriceKind,
        ebaySellThrough: n('Sell-through', st), source: source.value.trim(), filters: filters.value.trim(),
        saleSamples: samples.filter((s) => s.listedAt || s.soldAt), notes: notes.value.trim(),
        createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso(),
      };
      errs.push(...checkObservation(o));
      if (errs.length) { errBox.append(h('div', { class: 'errors' }, errs.map((m) => h('p', {}, m)))); return; }
      await store.putObservation(o); await reload();
      state.histProductId = o.productId; state.obsEdit = null; go('history');
    } },
      h('div', { class: 'grid' }, h('label', {}, 'Producto', prodSel), h('label', {}, 'Fecha de consulta', captured), h('label', {}, 'Cierre de las ventanas', windowEnd),
        h('label', {}, 'Vendidas 7 días', sold7), h('label', {}, 'Vendidas 30 días', sold30), h('label', {}, 'Unidad de las ventas', unit),
        h('label', {}, 'Anuncios activos', active), h('label', {}, 'Precio de referencia (USD)', price), h('label', {}, 'El precio es', kind),
        h('label', {}, 'Sell-through eBay (%)', st), h('label', {}, 'Fuente', source), h('label', {}, 'Filtros usados', filters), h('label', {}, 'Notas', notes)),
      h('p', { class: 'hint' }, 'Deja vacío un dato que no tengas; escribe 0 solo si confirmaste que es cero.'),
      h('h3', {}, 'Muestras de tiempo hasta la venta (opcional)'), sampleBox,
      h('div', { class: 'row' }, h('button', { class: 'btn sec', type: 'button', onClick: () => { samples.push({ listedAt: null, soldAt: null }); drawSamples(); } }, '+ Agregar muestra')),
      errBox, h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, existing ? 'Guardar corrección' : 'Guardar observación')));
    return h('div', { class: 'card' }, h('h2', {}, existing ? 'Corregir observación' : 'Nueva observación'), form);
  }

  /* ---------- Calculadora ---------- */
  function calcView(): Node {
    if (!state.data.products.length) return h('div', { class: 'card' }, 'Primero agrega un producto en el Catálogo.');
    if (!state.data.products.some((p) => p.id === state.calcProductId)) state.calcProductId = state.data.products[0]!.id;
    const pid = state.calcProductId;
    const obs = latestObservation(state.data.observations, pid);
    const sc = state.data.scenarios.find((s) => s.productId === pid);
    const t = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
    const inp = (v: number | null | undefined) => h('input', { inputMode: 'decimal', value: t(v), onInput: recalc, onChange: save });
    const price = inp(obs?.referencePrice); const purchase = inp(sc?.purchaseCost); const shipIn = inp(sc?.shippingCharged ?? 0);
    const fees = inp(sc?.fees); const shipOut = inp(sc?.shippingPaid ?? 0); const other = inp(sc?.otherCosts ?? 0); const target = inp(sc?.targetProfit);
    const results = h('div'); const msg = h('div');
    const read = (el: HTMLInputElement) => parseNum(el.value);
    function recalc() {
      clear(results);
      const bad = [price, purchase, shipIn, fees, shipOut, other, target].some((e) => read(e).error);
      if (bad) { results.append(h('div', { class: 'errors' }, 'Hay campos con valores no válidos (números ≥ 0).')); return; }
      const c = { referencePrice: read(price).value, shippingCharged: read(shipIn).value ?? 0, fees: read(fees).value, shippingPaid: read(shipOut).value ?? 0, otherCosts: read(other).value ?? 0 };
      const profit = estimatedProfit(c, read(purchase).value); const mb = maxBuyPrice(c, read(target).value);
      results.append(h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('small', {}, 'Ganancia estimada por unidad'), h('div', { class: `big ${profit !== null ? (profit < 0 ? 'bad' : 'good') : ''}` }, profit === null ? NA() : money(profit)), h('small', {}, 'Estimación con tus comisiones')),
        h('div', { class: 'kpi' }, h('small', {}, 'Tope de compra'), h('div', { class: 'big' }, mb === null ? NA() : money(mb.value)), mb?.outOfReach && h('small', { class: 'bad' }, 'La meta de ganancia queda fuera de alcance con esos valores.'),
          mb === null && h('small', {}, 'Faltan precio de referencia, comisiones o ganancia objetivo.'))));
    }
    async function save() {
      const r = [purchase, shipIn, fees, shipOut, other, target].map(read);
      if (r.some((x) => x.error)) return;
      const s: CostScenario = { id: `scenario-${pid}`, productId: pid, purchaseCost: r[0]!.value, shippingCharged: r[1]!.value ?? 0, fees: r[2]!.value, shippingPaid: r[3]!.value ?? 0, otherCosts: r[4]!.value ?? 0, targetProfit: r[5]!.value, updatedAt: nowIso() };
      await store.putScenario(s); await reload(); clear(msg); msg.append(h('div', { class: 'ok' }, 'Escenario guardado.'));
    }
    const sel = h('select', { onChange: (e: Event) => { state.calcProductId = (e.target as HTMLSelectElement).value; render(); } }, state.data.products.map((p) => h('option', { value: p.id, selected: p.id === pid }, p.name)));
    const ctx = obs ? `Última medición ${obs.capturedAt} · ${obs.sold30 === null ? 'sin ventas 30d' : `${obs.sold30} vendidas en 30 días`} · precio ${KIND_ES[obs.referencePriceKind]}` : 'Este producto aún no tiene observaciones: ingresa el precio a mano.';
    recalc();
    return h('div', { class: 'card' }, h('h2', {}, 'Calculadora de compra'), h('div', { class: 'grid' }, h('label', {}, 'Producto', sel)), h('p', { class: 'hint' }, ctx),
      h('div', { class: 'grid' }, h('label', {}, 'Precio de referencia (USD)', price), h('label', {}, 'Envío cobrado al comprador', shipIn), h('label', {}, 'Comisiones estimadas (USD)', fees), h('label', {}, 'Envío que pagas', shipOut), h('label', {}, 'Otros costos por unidad', other), h('label', {}, 'Ganancia objetivo', target), h('label', {}, 'Costo de adquisición (opcional)', purchase)),
      results, msg, h('p', { class: 'hint' }, 'El precio de referencia viene de la última observación y aquí solo se usa para simular; se corrige editando la observación.'));
  }

  /* ---------- Historial y respaldo ---------- */
  function historyView(): Node {
    const pid = state.histProductId;
    const prods = state.data.products;
    const pname = (id: string) => prods.find((p) => p.id === id)?.name ?? id;
    const list = state.data.observations.filter((o) => !pid || o.productId === pid).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.updatedAt.localeCompare(a.updatedAt));
    const last = list[0];
    const sel = h('select', { onChange: (e: Event) => { state.histProductId = (e.target as HTMLSelectElement).value; render(); } }, h('option', { value: '' }, 'Todos'), prods.map((p) => h('option', { value: p.id, selected: p.id === pid }, p.name)));
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, ['Consulta', 'Producto', 'Cierre', '7d', '30d', 'Unidad', 'Activos', 'Precio', 'Tiempo a venta', 'Fuente / filtros', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, list.map((o) => { const tt = o.saleSamples.length ? timeToSell(o.saleSamples).value : null;
        return h('tr', {}, h('td', {}, o.capturedAt), h('td', {}, pname(o.productId)), h('td', {}, o.windowEnd ?? NA('Sin dato')), h('td', {}, o.sold7 ?? NA('Sin dato')), h('td', {}, o.sold30 ?? NA('Sin dato')), h('td', {}, UNIT_ES[o.soldUnit]), h('td', {}, o.activeListings ?? NA('Sin dato')),
          h('td', {}, o.referencePrice === null ? NA('Sin dato') : `${money(o.referencePrice)} (${KIND_ES[o.referencePriceKind]})`), h('td', {}, tt ? `${tt.medianDays} d (n=${tt.sampleSize})` : NA('Sin datos')), h('td', {}, [o.source, o.filters].filter(Boolean).join(' · ')),
          h('td', {}, h('button', { class: 'link', onClick: () => { state.obsEdit = { id: o.id, productId: o.productId }; go('observation'); } }, 'Editar'), ' · ',
            h('button', { class: 'link', onClick: async () => { if (confirm('¿Eliminar esta observación? No se puede deshacer.')) { await store.deleteObservation(o.id); await reload(); render(); } } }, 'Eliminar'))); })));
    const msg = h('div');
    const file = h('input', { type: 'file', accept: 'application/json,.json', onChange: async () => {
      clear(msg); const f = file.files?.[0]; if (!f) return;
      const r = parseBackup(await f.text()); file.value = '';
      if (!r.ok) { msg.append(h('div', { class: 'errors' }, h('p', {}, 'Archivo inválido: no se cambió nada.'), r.errors.map((e) => h('p', {}, e)))); return; }
      if (!confirm(`Esto reemplaza TODOS los datos actuales por el respaldo (${r.data.products.length} productos, ${r.data.observations.length} observaciones). ¿Continuar?`)) return;
      await store.replaceAll(r.data); await reload(); render();
    } });
    return h('div', {}, h('div', { class: 'card' }, h('h2', {}, 'Historial de observaciones'),
      h('div', { class: 'grid' }, h('label', {}, 'Producto', sel)),
      h('p', { class: 'hint' }, last ? `Última medición: ${last.capturedAt} (hace ${daysSince(last.capturedAt, today())} días)` : 'Sin observaciones.'),
      list.length ? h('div', { class: 'tablewrap' }, tbl) : ''),
      h('div', { class: 'card' }, h('h2', {}, 'Respaldo'), h('p', { class: 'hint' }, 'Exporta a un archivo JSON y guárdalo fuera del repositorio. Importar reemplaza los datos actuales; un archivo inválido no cambia nada.'),
        h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => {
          const blob = new Blob([exportBackup(state.data)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `storeradar-${today()}.json` }); a.click(); URL.revokeObjectURL(a.href);
          localStorage.setItem('storeradar.lastBackup', today()); render();
        } }, 'Exportar respaldo'), h('label', {}, 'Importar respaldo', file)), msg));
  }

  render();
}
