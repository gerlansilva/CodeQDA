'use strict';
/* A rede como figura de artigo: prévia, medidas reais, PNG 300 dpi, SVG e quadro dos trechos */
const WIDTHS = { pagina: 16, coluna: 8 };
const FIG = { width: 'pagina', gray: false, legend: true, hideText: null, heading: '', source: '' };

/** Monta o SVG da figura. Devolve texto e medidas em unidades de desenho. */
function figureSVG(n, f) {
  const opt = { gray: f.gray, hideText: f.hideText, forExport: true };
  const sel = S.node; S.node = null;
  // desenha primeiro, mede depois: curvas e rótulos podem passar além dos cartões
  const tmp = el('svg', { xmlns: NS, width: 10, height: 10 }); tmp.style.cssText = 'position:fixed;left:-99999px;top:0';
  const world = el('g', {}, tmp); document.body.append(tmp);
  const items = f.hideText === n.hideText ? n.items : (() => { const c = { ...n, hideText: f.hideText, items: n.items.map(i => ({ ...i })) }; arrange(c); return c.items; })();
  drawNet(world, { ...n, items }, opt);
  const b = world.getBBox(); tmp.remove(); S.node = sel;
  world.querySelectorAll('.hit').forEach(e => e.remove());
  const pad = 16;
  let w = Math.max(b.width + pad * 2, 420), top = 0, bottom = 0;
  const x0 = b.x + b.width / 2 - w / 2;
  const svg = el('svg', { xmlns: NS });
  el('style', {}, svg).textContent = FONT_CSS;
  const back = el('rect', { fill: '#fff' }, svg);
  svg.append(world);
  const ink = { 'font-family': FONT, fill: '#14253b' };
  if (f.heading.trim()) {
    const l = wrap(f.heading.trim(), w - pad * 2, `600 15px ${FONT}`, 4);
    top = l.length * 21 + 12;
    textLines(svg, l, x0 + w / 2, b.y - pad - top + 18, 21, { ...ink, 'font-size': 15, 'font-weight': 600, 'text-anchor': 'middle' });
  }
  let y = b.y + b.height + pad;
  if (f.legend) {
    const kinds = [...new Set(edges(n).map(e => e.kind))].filter(k => !n.off?.includes(k));
    let x = x0 + pad, row = 0;
    for (const k of kinds) {
      const st = EDGE[k], color = f.gray ? GRAY[k] : st.color, tw = widest([st.name], `12px ${FONT}`) + 54;
      if (x + tw > x0 + w - pad && x > x0 + pad) { x = x0 + pad; row += 22; }
      el('line', { x1: x, y1: y + row + 10, x2: x + 32, y2: y + row + 10, stroke: color, 'stroke-width': st.width, ...(st.dash ? { 'stroke-dasharray': st.dash } : {}) }, svg);
      if (st.arrow) el('path', { d: `M${x + 26} ${y + row + 5}l8 5-8 5z`, fill: color }, svg);
      el('text', { x: x + 40, y: y + row + 14, ...ink, 'font-size': 12 }, svg).textContent = st.name;
      x += tw;
    }
    if (kinds.length) bottom += row + 26;
  }
  if (f.source.trim()) {
    const l = wrap(f.source.trim(), w - pad * 2, `12px ${FONT}`, 4);
    textLines(svg, l, x0 + pad, y + bottom + 14, 17, { ...ink, 'font-size': 12 });
    bottom += l.length * 17 + 6;
  }
  const h = b.height + pad * 2 + top + bottom, y0 = b.y - pad - top;
  svg.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
  for (const [k, v] of Object.entries({ x: x0, y: y0, width: w, height: h })) back.setAttribute(k, v);
  return { svg, w, h };
}
function figureFile(n, f) {
  const { svg, w, h } = figureSVG(n, f), cm = WIDTHS[f.width];
  svg.setAttribute('width', cm + 'cm'); svg.setAttribute('height', (cm * h / w).toFixed(2) + 'cm');
  return { text: new XMLSerializer().serializeToString(svg), w, h, cm };
}
/** Grava no PNG a resolução, para o Word abrir já no tamanho certo. */
async function withDpi(blob, dpi) {
  const src = new Uint8Array(await blob.arrayBuffer()), chunk = new Uint8Array(21), v = new DataView(chunk.buffer), ppm = Math.round(dpi / .0254);
  v.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1;
  let c = 0xffffffff;
  for (let i = 4; i < 17; i++) { c ^= chunk[i]; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  v.setUint32(17, (c ^ 0xffffffff) >>> 0);
  return new Blob([src.slice(0, 33), chunk, src.slice(33)], { type: 'image/png' });
}
async function figurePNG(n, f) {
  const { text, w, h, cm } = figureFile(n, f);
  let px = Math.round(cm / 2.54 * 300), py = Math.round(px * h / w), dpi = 300;
  const k = Math.min(1, 12000 / py); px = Math.round(px * k); py = Math.round(py * k); dpi *= k;
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text.replace(/width="[\d.]+cm" height="[\d.]+cm"/, `width="${px}" height="${py}"`)); });
  await img.decode().catch(() => {});
  await new Promise(r => setTimeout(r, 150));   // as fontes embutidas terminam de carregar
  const c = document.createElement('canvas'); c.width = px; c.height = py;
  c.getContext('2d').drawImage(img, 0, 0, px, py);
  const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('png')), 'image/png'));
  return withDpi(blob, dpi);
}
/** Os trechos que aparecem na rede, para o artigo citar pelo número. */
function figureTable(n) {
  const qs = n.items.filter(i => i.type === 'quote').map(i => quote(i.id)).sort(orderQ);
  const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['id', 'codigos', 'trecho', 'documento', 'pagina'], ...qs.map(q => [qid(q), codesOf(q.id).map(codePath).join('; '), q.text, baseName(doc(q.doc).name), q.start.p + 1])];
  const rel = P.relations.filter(r => n.items.some(i => i.id === r.from) && n.items.some(i => i.id === r.to));
  if (rel.length) rows.push([], ['de', 'relacao', 'para', 'justificativa'], ...rel.map(r => [code(r.from).name, r.type, code(r.to).name, r.note || '']));
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
function figureDialog() {
  const n = net();
  if (!n?.items.length) return toast('O mapa está vazio.');
  if (FIG.net !== n.id) Object.assign(FIG, { net: n.id, hideText: !!n.hideText, heading: '', source: '' });
  const back = document.createElement('div'); back.className = 'back';
  const radio = (name, value, label) => `<label><input type="radio" name="${name}" value="${value}">${label}</label>`;
  back.innerHTML = `<div class="modal figure" role="dialog" aria-label="Figura para o artigo">
    <header><h3>Figura para o artigo</h3><button data-x aria-label="Fechar">${icon('x')}</button></header>
    <div class="cols"><div class="preview"></div>
    <form>
      <fieldset><legend>Largura</legend>${radio('width', 'pagina', 'Página (16 cm)')}${radio('width', 'coluna', 'Coluna (8 cm)')}</fieldset>
      <fieldset><legend>Cores</legend>${radio('gray', '0', 'Coloridas')}${radio('gray', '1', 'Tons de cinza')}</fieldset>
      <fieldset><legend>Trechos</legend>${radio('hideText', '0', 'Com o texto')}${radio('hideText', '1', 'Só o número')}</fieldset>
      <label><input type="checkbox" name="legend">Legenda das linhas</label>
      <input type="text" name="heading" placeholder="título na imagem (opcional)">
      <input type="text" name="source" placeholder="fonte na imagem (opcional)">
      <p class="size" role="status"></p>
      <button type="button" class="primary" data-png>Baixar PNG (300 dpi)</button>
      <button type="button" data-svg>Baixar SVG (vetorial)</button>
      <button type="button" data-csv>Baixar quadro dos trechos</button>
    </form></div></div>`;
  document.body.append(back);
  const form = back.querySelector('form'), preview = back.querySelector('.preview');
  form.width.value = FIG.width; form.gray.value = FIG.gray ? '1' : '0'; form.hideText.value = FIG.hideText ? '1' : '0';
  form.legend.checked = FIG.legend; form.heading.value = FIG.heading; form.source.value = FIG.source;
  const draw = () => {
    Object.assign(FIG, { width: form.width.value, gray: form.gray.value === '1', hideText: form.hideText.value === '1', legend: form.legend.checked, heading: form.heading.value, source: form.source.value });
    const { svg, w, h } = figureSVG(n, FIG), cm = WIDTHS[FIG.width];
    svg.removeAttribute('width'); svg.removeAttribute('height');
    preview.innerHTML = ''; preview.append(svg);
    const pt = 13 * (cm / 2.54 * 72) / w, tall = cm * h / w, size = back.querySelector('.size');
    const warn = pt < 7 ? (FIG.hideText ? ' Letra pequena: divida em mapas menores.' : ' Letra pequena: use “Só o número” ou um mapa menor.') : tall > 23 ? ' Mais alta que uma página.' : '';
    size.textContent = `${cm} × ${tall.toFixed(1).replace('.', ',')} cm · letra com ${pt.toFixed(1).replace('.', ',')} pt.${warn}`;
    size.classList.toggle('warn', !!warn);
  };
  let t; form.oninput = () => { clearTimeout(t); t = setTimeout(draw, 120); };
  form.onsubmit = e => e.preventDefault();
  const close = () => back.remove();
  back.querySelector('[data-x]').onclick = close;
  back.onpointerdown = e => { if (e.target === back) close(); };
  back.onkeydown = e => { if (e.key === 'Escape') close(); };
  const name = () => safeName(n.title);
  back.querySelector('[data-png]').onclick = async () => {
    try { await saveFile(name() + '.png', await figurePNG(n, FIG), 'image/png'); }
    catch (e) { console.error(e); toast('Não foi possível gerar o PNG; baixe o SVG.', 6000); }
  };
  back.querySelector('[data-svg]').onclick = () => saveFile(name() + '.svg', figureFile(n, FIG).text, 'image/svg+xml');
  back.querySelector('[data-csv]').onclick = () => saveFile(name() + ' - trechos.csv', figureTable(n), 'text/csv');
  draw();
  back.querySelector('[data-png]').focus();
}
