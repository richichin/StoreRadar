import { maxBuyPrice } from '../core/calc.ts';
import { withActiveCount } from '../core/activeCount.ts';
import { latestObservation } from '../core/compare.ts';
import { modelToken } from '../core/importResearch.ts';
import { ACTIVE_DISPLAY_CAP, evaluateListings, marketStats, parseActive, type ActiveRow, type ActiveSummary } from '../core/opportunities.ts';
import type { Store } from '../core/store.ts';
import type { DataSet } from '../core/types.ts';
import { clear, h } from './dom.ts';

export interface OpportunitiesCtx {
  data: () => DataSet;
  store: Store;
  reload: () => Promise<void>;
  today: () => string;
  nowIso: () => string;
  uid: () => string;
  goCalc: (productId: string) => void;
  goImport: () => void;
  done: (productId: string) => void;
}

const money = (n: number | null) => (n === null ? 'Sin calcular' : (n < 0 ? `-$${(-n).toFixed(2)}` : `$${n.toFixed(2)}`));

/**
 * Oportunidades: compara los anuncios activos de un producto (pestaña Active de Product Research)
 * con el precio al que se vende, usando los costos y la ganancia objetivo de la calculadora.
 */
export function opportunitiesView(ctx: OpportunitiesCtx): Node {
  const data = ctx.data();
  if (!data.products.length) return h('div', { class: 'card' }, 'Primero agrega un producto en el Catálogo.');

  let rows: ActiveRow[] = [];
  let summary: ActiveSummary | null = null;
  let unparsed = 0;

  const prodSel = h('select', { onChange: () => { reset(); drawParams(); } }, data.products.map((p) => h('option', { value: p.id }, p.name)));
  const paste = h('textarea', { rows: 7, placeholder: 'Pega aquí la pestaña Active de Product Research del MISMO producto y filtros (Ctrl+A, Ctrl+C en eBay y Ctrl+V aquí).' });
  const hideRisky = h('input', { type: 'checkbox', checked: true, onChange: () => draw() });
  const msg = h('div');
  const params = h('div');
  const out = h('div');

  const product = () => data.products.find((p) => p.id === prodSel.value)!;
  const obs = () => latestObservation(data.observations, prodSel.value);
  const scenario = () => data.scenarios.find((s) => s.productId === prodSel.value) ?? null;

  /** Parámetros que se usan para evaluar. null si falta lo imprescindible. */
  function evalParams() {
    const o = obs();
    const sc = scenario();
    if (!o || o.referencePrice === null) return null;
    return {
      referencePrice: o.referencePrice,
      costs: { fees: sc?.fees ?? null, shippingCharged: sc?.shippingCharged ?? 0, shippingPaid: sc?.shippingPaid ?? 0, otherCosts: sc?.otherCosts ?? 0 },
      targetProfit: sc?.targetProfit ?? null,
    };
  }

  function drawParams() {
    clear(params);
    const o = obs();
    const p = evalParams();
    if (!p || !o) {
      params.append(h('div', { class: 'banner' }, 'Este producto aún no tiene un precio de venta de referencia. Importa sus ventas primero para saber a cuánto lo puedes revender. ',
        h('button', { class: 'link', onClick: ctx.goImport }, 'Ir a Importar de Seller Hub')));
      return;
    }
    const mb = maxBuyPrice({ ...p.costs, referencePrice: p.referencePrice }, p.targetProfit);
    const missing: string[] = [];
    if (p.costs.fees === null) missing.push('comisiones');
    if (p.targetProfit === null) missing.push('ganancia objetivo');
    params.append(
      h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('small', {}, `Precio de reventa (${o.referencePriceKind}, ${o.capturedAt})`), h('div', { class: 'big' }, money(p.referencePrice))),
        h('div', { class: 'kpi' }, h('small', {}, 'Comisiones + envío + otros al revender'), h('div', { class: 'big' }, p.costs.fees === null ? 'Sin dato' : money(p.costs.fees + p.costs.shippingPaid + p.costs.otherCosts - p.costs.shippingCharged))),
        h('div', { class: 'kpi' }, h('small', {}, 'Ganancia objetivo'), h('div', { class: 'big' }, money(p.targetProfit))),
        h('div', { class: 'kpi' }, h('small', {}, 'Tope de compra (precio + envío)'), h('div', { class: `big ${mb?.outOfReach ? 'bad' : ''}` }, mb === null ? 'Sin calcular' : money(mb.value)), mb?.outOfReach && h('small', { class: 'bad' }, 'Fuera de alcance con estos valores'))),
      missing.length > 0
        ? h('div', { class: 'banner', style: 'margin-top:12px' }, `Faltan ${missing.join(' y ')} en la calculadora: sin eso no se puede marcar ninguna oportunidad. `, h('button', { class: 'link', onClick: () => ctx.goCalc(prodSel.value) }, 'Ir a la calculadora'))
        : '',
    );
  }

  function analyze() {
    clear(msg);
    const parsed = parseActive(paste.value);
    if (!parsed.rows.length) {
      msg.append(h('div', { class: 'errors' }, 'No encontré anuncios en ese texto. Abre Product research, pestaña Active, copia toda la página y vuelve a pegar.'));
      return;
    }
    const known = new Set(rows.map((r) => r.itemId));
    const fresh = parsed.rows.filter((r) => !known.has(r.itemId));
    rows = [...rows, ...fresh];
    unparsed += parsed.unparsedRows;
    summary = summary ?? parsed.summary;
    msg.append(h('div', { class: 'ok' }, `Se agregaron ${fresh.length} anuncios${parsed.rows.length > fresh.length ? ` (${parsed.rows.length - fresh.length} repetidos ignorados)` : ''}. Total cargado: ${rows.length}.${parsed.unparsedRows ? ` ${parsed.unparsedRows} fila(s) cortadas no se leyeron.` : ''}`));
    paste.value = '';
    draw();
  }

  function reset() {
    rows = []; summary = null; unparsed = 0; clear(msg); paste.value = ''; draw();
  }

  async function saveCount() {
    if (!summary || summary.totalActive === null) return;
    const today = ctx.today();
    const o = withActiveCount(ctx.data(), product(), summary.totalActive, today, ctx.nowIso(), ctx.uid());
    if (o.source === 'eBay Browse API') o.source = 'Seller Hub – Product Research';
    const capped = summary.totalActive >= ACTIVE_DISPLAY_CAP;
    const line = `[Seller Hub Active] ${summary.totalActive}${capped ? ' o más (tope que muestra eBay)' : ''} anuncios activos.`;
    o.notes = [...o.notes.split('\n').filter((l) => l && !l.startsWith('[Seller Hub Active]')), line].join('\n');
    await ctx.store.putObservation(o);
    await ctx.reload();
    ctx.done(product().id);
  }

  function draw() {
    clear(out);
    const p = evalParams();
    if (!rows.length || !summary || !p) return;
    const list = evaluateListings(rows, { ...p, today: ctx.today(), modelToken: modelToken(product().name) });
    const stats = marketStats(list);
    const shown = hideRisky.checked ? list.filter((e) => !e.risky) : list;
    const capped = summary.totalActive !== null && summary.totalActive >= ACTIVE_DISPLAY_CAP;
    const kpi = (label: string, value: string, sub = '', cls = '') => h('div', { class: 'kpi' }, h('small', {}, label), h('div', { class: `big ${cls}` }, value), sub && h('small', {}, sub));
    const nodes = (...xs: (Node | false)[]) => xs.filter((x): x is Node => x !== false);
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, ['Anuncio', 'Precio', 'Envío', 'Costo total', 'Ganancia est.', 'Pujas', 'Vigilantes', 'Publicado', 'Alertas'].map((x, i) => h('th', { class: i >= 1 && i <= 6 ? 'num' : '' }, x)))),
      h('tbody', {}, shown.map((e) => h('tr', { class: e.opportunity ? 'opp' : e.risky ? 'off' : '' },
        h('td', { class: 'title', title: e.row.title }, e.row.url ? h('a', { href: e.row.url, target: '_blank', rel: 'noopener noreferrer' }, e.row.title) : e.row.title),
        h('td', { class: 'num' }, money(e.row.price)), h('td', { class: 'num' }, e.row.shipping ? money(e.row.shipping) : 'Gratis'),
        h('td', { class: 'num' }, h('strong', {}, money(e.totalCost))),
        h('td', { class: `num ${e.profit === null ? '' : e.profit < 0 ? 'bad' : 'good'}` }, e.profit === null ? 'Sin calcular' : money(e.profit)),
        h('td', { class: 'num' }, e.row.bids === null ? '—' : String(e.row.bids)), h('td', { class: 'num' }, e.row.watchers === null ? '—' : String(e.row.watchers)),
        h('td', {}, e.ageDays === null ? '' : e.ageDays > 365 ? `hace ${Math.round(e.ageDays / 365)} a` : `hace ${e.ageDays} d`),
        h('td', { class: 'warn' }, e.flags.join(' · '))))));

    out.append(...nodes(
      unparsed > 0 && h('div', { class: 'banner' }, `${unparsed} fila(s) se cortaron al copiar y no se leyeron.`),
      capped && h('div', { class: 'banner' }, 'eBay muestra "1,000" anuncios activos: es probablemente el tope de la pantalla, no la cifra real. Trátalo como "1,000 o más".'),
      h('div', { class: 'kpis' },
        kpi('Oportunidades', String(stats.opportunities), `de ${stats.listings} anuncios cargados`, stats.opportunities ? 'good' : ''),
        kpi('Costo total más bajo (sin alertas)', stats.minClean === null ? 'Sin datos' : money(stats.minClean), 'precio + envío'),
        kpi('Mediana de lo ofrecido (sin alertas)', stats.medianClean === null ? 'Sin datos' : money(stats.medianClean)),
        kpi('Publicados hace más de 180 días', stats.staleShare === null ? 'Sin datos' : `${stats.staleShare}%`, 'Mucho anuncio viejo = poca rotación')),
      h('div', { class: 'row' }, h('label', { style: 'flex-direction:row;align-items:center;gap:8px' }, hideRisky, `Ocultar anuncios con alertas (${list.length - stats.clean} ocultos)`)),
      h('div', { class: 'tablewrap card', style: 'margin-top:12px;max-height:480px' }, tbl),
      h('p', { class: 'hint' }, 'Verde = costo total por debajo del tope de compra y sin alertas. Un precio bajo en un anuncio activo no garantiza que se venda a ese precio ni que el artículo sea el que buscas: abre el anuncio y revisa condición, fotos y vendedor antes de comprar. En subastas el precio puede subir. Para ordenar por precio, hazlo en eBay antes de copiar: la página viene ordenada por fecha.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', disabled: summary.totalActive === null, onClick: saveCount }, `Guardar ${summary.totalActive === null ? '' : summary.totalActive.toLocaleString('en-US') + (capped ? '+ ' : ' ')}como anuncios activos de hoy`), h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo'))));
  }

  drawParams();
  return h('div', {},
    h('div', { class: 'card' }, h('h2', {}, 'Oportunidades de compra'),
      h('ol', { class: 'hint' },
        h('li', {}, 'Elige un producto que ya tenga ventas importadas y su calculadora llena (comisiones y ganancia objetivo).'),
        h('li', {}, 'En Product research busca ese mismo producto con los mismos filtros, abre la pestaña Active y ordena por precio (de menor a mayor).'),
        h('li', {}, 'Copia toda la página (Ctrl+A, Ctrl+C) y pégala aquí. Verás qué anuncios cuestan menos que tu tope de compra.')),
      h('div', { class: 'grid' }, h('label', {}, 'Producto', prodSel)), params),
    h('div', { class: 'card' }, paste, msg, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: analyze }, 'Analizar y agregar'), h('button', { class: 'btn sec', onClick: reset }, 'Empezar de nuevo'))),
    out);
}
