import { parseResearch, rankRows, suggestExclusions, type RankKey, type ResearchRow, type ResearchSummary } from '../core/importResearch.ts';
import type { Store } from '../core/store.ts';
import { CONDITIONS, type Condition, type DataSet, type Product } from '../core/types.ts';
import { clear, h } from './dom.ts';

export interface DiscoverCtx {
  data: () => DataSet;
  store: Store;
  reload: () => Promise<void>;
  nowIso: () => string;
  uid: () => string;
  /** Al terminar de agregar: ir al catálogo. */
  done: () => void;
}

const COND_ES: Record<Condition, string> = { new: 'Nuevo', used: 'Usado', refurbished: 'Reacondicionado', parts: 'Para piezas', other: 'Otro' };
const money = (n: number | null) => (n === null ? '—' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/**
 * Descubrir: pega una búsqueda amplia de Product Research (categoría o palabra general, pestaña Sold)
 * y obtén el ranking de lo que más se vende. Lo elegido pasa al catálogo para investigarlo.
 */
export function discoverView(ctx: DiscoverCtx): Node {
  let rows: ResearchRow[] = [];
  let summary: ResearchSummary | null = null;
  let unparsed = 0;
  let sortKey: RankKey = 'totalSold';
  const selected = new Set<string>();

  const paste = h('textarea', { rows: 7, placeholder: 'Pega aquí la página de Product Research (pestaña Sold) de una búsqueda amplia: Ctrl+A, Ctrl+C en eBay y Ctrl+V aquí.' });
  const minUnits = h('input', { type: 'number', min: '0', value: '3', onInput: () => draw() });
  const sortSel = h('select', { onChange: () => { sortKey = sortSel.value as RankKey; draw(); } },
    h('option', { value: 'totalSold' }, 'Unidades vendidas'), h('option', { value: 'itemSales' }, 'Ventas en dinero'), h('option', { value: 'avgPrice' }, 'Precio promedio'), h('option', { value: 'lastSold' }, 'Última venta'));
  const category = h('input', { placeholder: 'Ej.: Audio, Juguetes, Cartas…' });
  const condition = h('select', {}, CONDITIONS.map((c) => h('option', { value: c, selected: c === 'used' }, COND_ES[c])));
  const filters = h('input', { placeholder: 'Filtros que usaste en eBay (opcional)' });
  const msg = h('div');
  const out = h('div');

  function analyze() {
    clear(msg);
    const p = parseResearch(paste.value);
    if (!p.rows.length) { msg.append(h('div', { class: 'errors' }, 'No encontré anuncios en ese texto. Copia toda la página de Product Research con la pestaña Sold abierta.')); return; }
    const known = new Set(rows.map((r) => r.itemId));
    const fresh = p.rows.filter((r) => !known.has(r.itemId));
    rows = [...rows, ...fresh];
    unparsed += p.unparsedRows;
    summary = summary ?? p.summary;
    msg.append(h('div', { class: 'ok' }, `Se agregaron ${fresh.length} anuncios${p.rows.length > fresh.length ? ` (${p.rows.length - fresh.length} repetidos ignorados)` : ''}. Total cargado: ${rows.length}.${p.unparsedRows ? ` ${p.unparsedRows} fila(s) cortadas no se leyeron.` : ''}`));
    paste.value = '';
    draw();
  }

  function reset() {
    rows = []; summary = null; unparsed = 0; selected.clear(); clear(msg); paste.value = ''; draw();
  }

  async function add(list: ResearchRow[]) {
    clear(msg);
    if (!category.value.trim()) { msg.append(h('div', { class: 'errors' }, 'Escribe una categoría para los productos que vas a agregar.')); return; }
    const existing = new Set(ctx.data().products.map((p) => p.name.trim().toLowerCase()));
    let added = 0, skipped = 0;
    for (const r of list) {
      const name = r.title.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (existing.has(name.toLowerCase())) { skipped++; continue; }
      existing.add(name.toLowerCase());
      const p: Product = {
        id: ctx.uid(), name, upc: null, partNumber: null, category: category.value.trim(), condition: condition.value as Condition,
        searchFilters: filters.value.trim(), notes: `Descubierto en Product Research: ${r.totalSold} vendidas, promedio ${money(r.avgPrice)}.${r.url ? ' ' + r.url : ''}`,
        createdAt: ctx.nowIso(), updatedAt: ctx.nowIso(),
      };
      await ctx.store.putProduct(p);
      added++;
    }
    await ctx.reload();
    if (added) { ctx.done(); return; }
    msg.append(h('div', { class: 'banner' }, `No se agregó nada: ${skipped} ya estaban en el catálogo.`));
  }

  function draw() {
    clear(out);
    if (!rows.length || !summary) return;
    const ranked = rankRows(rows, sortKey, Number(minUnits.value) || 0);
    const hints = suggestExclusions(ranked, null);
    const totalUnits = rows.reduce((a, r) => a + r.totalSold, 0);
    const kpi = (label: string, value: string, sub = '') => h('div', { class: 'kpi' }, h('small', {}, label), h('div', { class: 'big' }, value), sub && h('small', {}, sub));
    const picked = ranked.filter((r) => selected.has(r.itemId));
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, ['', '#', 'Anuncio', 'Vendidas', 'Precio prom.', 'Ventas', 'Envío gratis', 'Última venta', 'Nota'].map((x, i) => h('th', { class: i >= 3 && i <= 6 ? 'num' : '' }, x)))),
      h('tbody', {}, ranked.map((r, i) => h('tr', {},
        h('td', {}, h('input', { type: 'checkbox', checked: selected.has(r.itemId), onChange: (e: Event) => { if ((e.target as HTMLInputElement).checked) selected.add(r.itemId); else selected.delete(r.itemId); draw(); } })),
        h('td', { class: 'num' }, String(i + 1)),
        h('td', { class: 'title', title: r.title }, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title) : r.title),
        h('td', { class: 'num' }, String(r.totalSold)), h('td', { class: 'num' }, money(r.avgPrice)), h('td', { class: 'num' }, money(r.itemSales)),
        h('td', { class: 'num' }, `${r.freeShippingPct}%`), h('td', {}, r.lastSold ?? ''), h('td', { class: 'warn' }, hints.get(r.itemId) ?? '')))));

    const nodes = (...xs: (Node | false)[]) => xs.filter((x): x is Node => x !== false);
    out.append(...nodes(
      unparsed > 0 && h('div', { class: 'banner' }, `${unparsed} fila(s) se cortaron al copiar y no se leyeron.`),
      h('div', { class: 'kpis' },
        kpi('Anuncios cargados', String(rows.length), `${ranked.length} con al menos ${Number(minUnits.value) || 0} vendidas`),
        kpi('Unidades en lo cargado', String(totalUnits)),
        kpi('Sell-through de la búsqueda', summary.sellThrough === null ? 'Sin dato' : `${summary.sellThrough}%`, 'Qué tanto de lo publicado se vende'),
        kpi('Precio promedio de la búsqueda', money(summary.avgSoldPrice), summary.totalSellers !== null ? `${summary.totalSellers} vendedores` : '')),
      h('div', { class: 'grid', style: 'margin-top:16px' }, h('label', {}, 'Ordenar por', sortSel), h('label', {}, 'Mínimo de unidades por anuncio', minUnits)),
      h('div', { class: 'tablewrap card', style: 'margin-top:12px;max-height:480px' }, tbl),
      h('p', { class: 'hint' }, 'Cada fila es un anuncio, no un modelo: el mismo artículo puede aparecer en varios. Alta demanda no es lo mismo que buen margen: antes de comprar revisa el precio de compra en la calculadora. Las notas son solo avisos por el título.'),
      h('div', { class: 'card' }, h('h2', {}, 'Agregar al catálogo para investigarlos'),
        h('div', { class: 'grid' }, h('label', {}, 'Categoría (obligatoria)', category), h('label', {}, 'Condición', condition), h('label', {}, 'Filtros usados en eBay', filters)),
        h('div', { class: 'row' },
          h('button', { class: 'btn', disabled: !picked.length, onClick: () => add(picked) }, `Agregar ${picked.length} seleccionados`),
          h('button', { class: 'btn sec', onClick: () => add(ranked.slice(0, 10)) }, `Agregar el top ${Math.min(10, ranked.length)}`),
          h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo')),
        h('p', { class: 'hint' }, 'El nombre inicial es el título del anuncio; edítalo en el Catálogo para dejar solo el modelo.'))));
  }

  return h('div', {},
    h('div', { class: 'card' }, h('h2', {}, 'Descubrir qué se vende más'),
      h('ol', { class: 'hint' },
        h('li', {}, 'En Seller Hub → Research → Product research haz una búsqueda amplia: una palabra general o una categoría. Elige el período (Last 30 days) y la pestaña Sold.'),
        h('li', {}, 'Copia toda la página (Ctrl+A, Ctrl+C) y pégala aquí. Si hay varias páginas, pega cada una.'),
        h('li', {}, 'Revisa el ranking, marca lo que te interese y agrégalo al catálogo para investigarlo a fondo.')),
      paste, msg,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: analyze }, 'Analizar y agregar'), h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo'))),
    out);
}
