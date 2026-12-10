import { latestObservation } from '../core/compare.ts';
import {
  applyResearchImport, modelToken, parseResearch, rangeDays, suggestExclusions, totals,
  type ResearchRow, type ResearchSummary,
} from '../core/importResearch.ts';
import type { Store } from '../core/store.ts';
import type { DataSet } from '../core/types.ts';
import { clear, h } from './dom.ts';

export interface ImportCtx {
  data: () => DataSet;
  store: Store;
  reload: () => Promise<void>;
  today: () => string;
  nowIso: () => string;
  uid: () => string;
  /** Al guardar: ir al historial de ese producto. */
  done: (productId: string) => void;
}

const money = (n: number | null) => (n === null ? 'Sin calcular' : (n < 0 ? `-$${(-n).toFixed(2)}` : `$${n.toFixed(2)}`));

/** Importar lo que se copia de Seller Hub → Product Research (pestaña Sold). */
export function importView(ctx: ImportCtx): Node {
  const data = ctx.data();
  if (!data.products.length) return h('div', { class: 'card' }, 'Primero agrega un producto en el Catálogo.');

  let rows: ResearchRow[] = [];
  let summary: ResearchSummary | null = null;
  let unparsed = 0;
  const excluded = new Set<string>();
  const reasons = new Map<string, string>();

  const prodSel = h('select', { onChange: () => { resuggest(); prefillFilters(); } }, data.products.map((p) => h('option', { value: p.id }, p.name)));
  const windowSel = h('select', {}, h('option', { value: '30' }, 'Últimos 30 días'), h('option', { value: '7' }, 'Últimos 7 días'));
  const filters = h('input', { placeholder: 'Ej.: eBay US · Headphones · Used · Todos los formatos' });
  const paste = h('textarea', { placeholder: 'Pega aquí el texto de la página (Ctrl+A, Ctrl+C en Product Research, y Ctrl+V aquí).', rows: 8 });
  const msg = h('div');
  const preview = h('div');
  const allPages = h('input', { type: 'checkbox', onChange: () => draw() });
  const useST = h('input', { type: 'checkbox', checked: true });

  const product = () => data.products.find((p) => p.id === prodSel.value)!;
  function prefillFilters() {
    const prev = latestObservation(data.observations, prodSel.value);
    if (!filters.value && prev?.filters) filters.value = prev.filters;
  }
  function resuggest() {
    excluded.clear();
    reasons.clear();
    for (const [id, why] of suggestExclusions(rows, modelToken(product().name))) { excluded.add(id); reasons.set(id, why); }
    draw();
  }
  prefillFilters();

  function analyze() {
    clear(msg);
    const parsed = parseResearch(paste.value);
    if (!parsed.rows.length) {
      msg.append(h('div', { class: 'errors' }, 'No encontré anuncios en ese texto. Abre Product Research, pestaña Sold, copia toda la página (Ctrl+A, Ctrl+C) y vuelve a pegar.'));
      return;
    }
    const known = new Set(rows.map((r) => r.itemId));
    const fresh = parsed.rows.filter((r) => !known.has(r.itemId));
    rows = [...rows, ...fresh];
    unparsed += parsed.unparsedRows;
    summary = summary ?? parsed.summary;
    if (parsed.summary.rangeEnd && summary.rangeEnd && parsed.summary.rangeEnd !== summary.rangeEnd)
      msg.append(h('div', { class: 'errors' }, `Este texto cierra el ${parsed.summary.rangeEnd} y lo anterior el ${summary.rangeEnd}. No mezcles páginas de consultas distintas: pulsa "Empezar de nuevo".`));
    const sug = suggestExclusions(fresh, modelToken(product().name));
    for (const [id, why] of sug) { excluded.add(id); reasons.set(id, why); }
    msg.append(h('div', { class: 'ok' }, `Se agregaron ${fresh.length} anuncios nuevos${parsed.rows.length - fresh.length ? ` (${parsed.rows.length - fresh.length} repetidos ignorados)` : ''}. Total cargado: ${rows.length}.${parsed.unparsedRows ? ` ${parsed.unparsedRows} fila(s) quedaron cortadas al copiar y no se leyeron.` : ''}`));
    paste.value = '';
    draw();
  }

  function reset() {
    rows = []; summary = null; unparsed = 0; excluded.clear(); reasons.clear(); allPages.checked = false;
    clear(msg); paste.value = ''; draw();
  }

  function draw() {
    clear(preview);
    if (!rows.length || !summary) return;
    const kept = rows.filter((r) => !excluded.has(r.itemId));
    const t = totals(kept);
    const days = rangeDays(summary);
    const want = Number(windowSel.value);
    const rangeOk = days !== null && days >= want && days <= want + 1;
    const kpi = (label: string, value: string, sub = '') => h('div', { class: 'kpi' }, h('small', {}, label), h('div', { class: 'big' }, value), sub && h('small', {}, sub));

    const tbl = h('table', {}, h('thead', {}, h('tr', {}, ['Incluir', 'Anuncio', 'Precio prom.', 'Vendidas', 'Ventas', 'Última venta', 'Aviso'].map((x, i) => h('th', { class: i >= 2 && i <= 4 ? 'num' : '' }, x)))),
      h('tbody', {}, rows.map((r) => h('tr', { class: excluded.has(r.itemId) ? 'off' : '' },
        h('td', {}, h('input', { type: 'checkbox', checked: !excluded.has(r.itemId), onChange: (e: Event) => { if ((e.target as HTMLInputElement).checked) excluded.delete(r.itemId); else excluded.add(r.itemId); draw(); } })),
        h('td', { class: 'title', title: r.title }, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title) : r.title),
        h('td', { class: 'num' }, money(r.avgPrice)), h('td', { class: 'num' }, String(r.totalSold)), h('td', { class: 'num' }, money(r.itemSales)), h('td', {}, r.lastSold ?? ''),
        h('td', { class: 'warn' }, [reasons.get(r.itemId), r.consistent ? '' : 'Precio × unidades no cuadra con las ventas'].filter(Boolean).join(' · '))))));

    const save = h('button', { class: 'btn', disabled: !allPages.checked || !kept.length, onClick: async () => {
      clear(msg);
      const res = applyResearchImport(ctx.data(), product(), {
        windowDays: windowSel.value === '7' ? 7 : 30, rows: kept, summary: summary!, excluded: rows.length - kept.length,
        filters: filters.value, useSellThrough: useST.checked,
      }, ctx.today(), ctx.nowIso(), ctx.uid());
      if (!res.ok) { msg.append(h('div', { class: 'errors' }, res.errors.map((e) => h('p', {}, e)))); return; }
      await ctx.store.putObservation(res.observation);
      await ctx.reload();
      ctx.done(product().id);
    } }, `Guardar ${windowSel.value} días en la observación de hoy`);

    const nodes = (...xs: (Node | false)[]) => xs.filter((x): x is Node => x !== false);
    preview.append(...nodes(
      !rangeOk && h('div', { class: 'banner' }, `El rango detectado (${summary.rangeStart ?? '?'} a ${summary.rangeEnd ?? '?'}, ${days ?? '?'} días) no parece de ${want} días. Revisa la ventana elegida o el período en eBay.`),
      unparsed > 0 && h('div', { class: 'banner' }, `${unparsed} fila(s) se cortaron al copiar y no se leyeron. Si faltan ventas, vuelve a copiar esa página completa.`),
      h('div', { class: 'kpis' },
        kpi(`Vendidas (${windowSel.value} días)`, String(t.units), `${t.listings} anuncios incluidos`),
        kpi('Precio promedio ponderado', money(t.avgPrice), summary.avgSoldPrice !== null ? `eBay muestra ${money(summary.avgSoldPrice)} con todo incluido` : ''),
        kpi('Envío promedio', money(t.avgShipping), t.freeShippingPct !== null ? `${t.freeShippingPct}% con envío gratis` : ''),
        kpi('Sell-through de eBay', summary.sellThrough === null ? 'Sin dato' : `${summary.sellThrough}%`, 'De la búsqueda completa')),
      h('div', { class: 'tablewrap card', style: 'margin-top:16px;max-height:420px' }, tbl),
      h('p', { class: 'hint' }, 'Las casillas desmarcadas se sugieren por título (otro modelo o posible accesorio). Revísalas: son solo sugerencias. La condición (nuevo/usado) no aparece en la tabla: aplícala con el filtro de eBay antes de copiar.'),
      h('div', { class: 'row' }, h('label', { style: 'flex-direction:row;align-items:center;gap:8px' }, allPages, 'Ya pegué todas las páginas de la tabla (si faltan, las ventas serían menores a las reales)')),
      h('div', { class: 'row' }, h('label', { style: 'flex-direction:row;align-items:center;gap:8px' }, useST, 'Guardar también el sell-through de eBay (solo se usa con la ventana de 30 días)')),
      h('div', { class: 'row' }, save, h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo'))));
  }

  return h('div', {},
    h('div', { class: 'card' }, h('h2', {}, 'Importar de Seller Hub (Product Research)'),
      h('ol', { class: 'hint' },
        h('li', {}, 'En Seller Hub → Research → Product research busca el modelo, aplica tus filtros (categoría, condición, formato) y elige el período.'),
        h('li', {}, 'En la pestaña Sold, copia toda la página (Ctrl+A, Ctrl+C) y pégala abajo. Si la tabla tiene varias páginas, repite con cada una.'),
        h('li', {}, 'Excluye accesorios y otros modelos en la vista previa y guarda. Repite con el otro período (7 y 30 días con la misma fecha de cierre).')),
      h('div', { class: 'grid' }, h('label', {}, 'Producto', prodSel), h('label', {}, 'Ventana', windowSel), h('label', {}, 'Filtros aplicados en eBay (obligatorio)', filters)),
      h('div', { style: 'margin-top:12px' }, paste), msg,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: analyze }, 'Analizar y agregar'), h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo'))),
    preview);
}
