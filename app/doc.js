'use strict';
/* Importação, visualização de documentos e seleção de trechos */
const S = { doc: null, net: null, mode: 'doc', drawer: null, picked: new Set(), rendered: null, sel: null, flash: null, zoom: 1, text: null, filter: '', node: null };
const pdfDocs = {};
const measure = document.createElement('canvas').getContext('2d');

async function loadPdf(docId) {
  if (!pdfDocs[docId]) {
    const blob = await get('files', docId);
    pdfDocs[docId] = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  }
  return pdfDocs[docId];
}
async function extractPdf(buf) {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent(), items = []; let text = '', prev = null;
    for (const it of tc.items) {
      if (it.str) {
        const m = pdfjsLib.Util.transform(vp.transform, it.transform), h = Math.hypot(m[2], m[3]);
        // separa palavras que o PDF entrega em pedaços sem espaço entre eles
        if (prev && !/\s$/.test(text) && !/^\s/.test(it.str)) {
          if (Math.abs(prev.y - (m[5] - h)) > h * .6) text += '\n';
          else if (m[4] - (prev.x + prev.w) > h * .2) text += ' ';
        }
        const item = { s: it.str, o: text.length, x: m[4], y: m[5] - h, w: it.width, h, f: tc.styles[it.fontName]?.fontFamily || 'serif' };
        items.push(item); text += it.str; prev = item;
      }
      if (it.hasEOL && !text.endsWith('\n')) text += '\n';
    }
    pages.push({ w: vp.width, h: vp.height, items, text });
  }
  markRunning(pages);
  return pages;
}
/** Marca cabeçalhos e rodapés repetidos, para não entrarem em trechos que mudam de página. */
function markRunning(pages) {
  const lines = pages.map(pg => {
    const out = [];
    for (const it of pg.items) {
      if (it.y > pg.h * .09 && it.y < pg.h * .91) continue;
      let l = out.find(l => Math.abs(l.y - it.y) < it.h * .6);
      if (!l) out.push(l = { y: it.y, s: '', items: [] });
      l.s += it.s; l.items.push(it);
    }
    out.forEach(l => l.key = l.s.replace(/\d+/g, '#').replace(/\s+/g, ''));
    return out;
  });
  const seen = {};
  lines.forEach(ls => new Set(ls.map(l => l.key)).forEach(k => seen[k] = (seen[k] || 0) + 1));
  const need = Math.max(2, Math.ceil(pages.length / 3));
  pages.forEach((pg, i) => { pg.skip = lines[i].filter(l => seen[l.key] >= need || /^#$/.test(l.key)).flatMap(l => l.items.map(it => [it.o, it.o + it.s.length])).sort((a, b) => a[0] - b[0]); });
}
function textPages(str) {
  const items = []; let text = '';
  for (const para of str.replace(/\r\n?/g, '\n').split(/\n+/)) {
    if (!para.trim()) continue;
    items.push({ s: para, o: text.length }); text += para + '\n';
  }
  return [{ items, text }];
}
async function importFiles(files) {
  let last = null;
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase();
    toast(`Lendo ${f.name}…`, 60000);
    try {
      const buf = await f.arrayBuffer(); let pages;
      if (ext === 'pdf') pages = await extractPdf(buf.slice(0));
      else if (ext === 'docx') pages = textPages((await mammoth.extractRawText({ arrayBuffer: buf.slice(0) })).value);
      else if (ext === 'txt' || ext === 'md') {
        let s = new TextDecoder('utf-8').decode(buf);
        if (s.includes('\ufffd')) s = new TextDecoder('windows-1252').decode(buf);
        pages = textPages(s);
      } else throw new Error('tipo');
      let name = f.name, k = 2;
      while (P.docs.some(d => d.name === name)) name = f.name.replace(/(\.\w+)$/, ` (${k++})$1`);
      const d = { id: uid(), name, type: ext === 'pdf' ? 'pdf' : 'text', pages: pages.length, added: Date.now() };
      await put('files', d.id, new Blob([buf], { type: f.type }));
      await put('text', d.id, pages); TEXT[d.id] = pages;
      P.docs.push(d); last = d.id;
      const chars = pages.reduce((a, p) => a + p.text.trim().length, 0);
      if (chars < 30 * pages.length) toast(`${name}: quase sem texto. Parece digitalizado; é preciso passar OCR antes.`, 8000);
      else toast(`${name} importado`);
    } catch (e) {
      console.error(e);
      toast(`Não foi possível ler ${f.name}. Use PDF, DOCX ou TXT.`, 8000);
    }
  }
  if (last) { S.doc = last; S.mode = 'doc'; S.rendered = null; commit(); }
}

/* ---------- visualização ---------- */
let renderToken = 0;
async function renderDoc() {
  const v = $('#viewer'), d = doc(S.doc);
  if (!d) {
    S.rendered = null;
    v.innerHTML = `<div class="welcome"><button data-a="import">${icon('docadd')}Importar documento</button><button data-a="proj">${icon('open')}Abrir cópia de projeto</button></div>`;
    v.querySelector('[data-a=import]').onclick = () => $('#fileDoc').click();
    v.querySelector('[data-a=proj]').onclick = () => $('#fileProj').click();
    return;
  }
  // a margem só se alarga quando há trechos cruzados, que pedem duas colunas
  const mine = P.quotes.filter(q => q.doc === d.id && !q.area).sort(orderQ);
  const crossed = mine.some((q, i) => mine[i + 1] && mine[i + 1].start.p === q.end.p && mine[i + 1].start.o < q.end.o + 90);
  // em tela estreita os nomes dos códigos continuam na margem, se a página ainda couber
  const marginW = innerWidth > 1000 ? (crossed ? 244 : 180) : v.clientWidth >= 480 ? 128 : 26;
  v.style.setProperty('--mg', marginW + 'px');
  v.classList.toggle('tight', marginW <= 26);
  const base = Math.min(860, Math.max(320, v.clientWidth - 36 - marginW));
  const width = Math.round(base * S.zoom);
  const key = d.id + ':' + width;
  if (S.rendered === key) return paintMarks();
  // mesmo documento com outra largura (painel aberto, zoom): a leitura continua no mesmo ponto
  const keep = S.shown === d.id && v.scrollHeight ? v.scrollTop / v.scrollHeight : 0;
  S.rendered = key; const token = ++renderToken;
  const pages = TEXT[d.id] || (TEXT[d.id] = await get('text', d.id));
  if (token !== renderToken) return;
  v.innerHTML = ''; v.scrollTop = 0;
  if (!pages) { v.innerHTML = '<p class="empty">O conteúdo deste documento não está neste navegador.</p>'; return; }
  const shells = pages.map((pg, i) => {
    const wrap = document.createElement('div'); wrap.className = 'pagewrap';
    const el = document.createElement('div'); el.className = 'page'; el.dataset.p = i;
    const tl = document.createElement('div');
    if (d.type === 'pdf') {
      const k = width / pg.w; el.dataset.k = k;
      el.style.width = width + 'px'; el.style.height = pg.h * k + 'px';
      tl.className = 'tl';
      for (const it of pg.items) {
        const sp = document.createElement('span'); sp.dataset.o = it.o; sp.textContent = it.s;
        const fs = it.h * k;
        sp.style.cssText = `left:${it.x * k}px;top:${it.y * k + fs * .12}px;font-size:${fs}px;font-family:${it.f}`;
        measure.font = `${fs}px ${it.f}`; const mw = measure.measureText(it.s).width;
        if (mw > 0 && it.w > 0) sp.style.transform = `scaleX(${it.w * k / mw})`;
        tl.append(sp);
      }
    } else {
      el.classList.add('textdoc'); el.style.width = Math.min(720, base) + 'px'; el.style.zoom = S.zoom;
      for (const it of pg.items) { const sp = document.createElement('span'); sp.dataset.o = it.o; sp.textContent = it.s; tl.append(sp); }
    }
    const margin = document.createElement('div'); margin.className = 'margin';
    el.append(tl); wrap.append(el, margin); v.append(wrap);
    return el;
  });
  S.shown = d.id; v.scrollTop = keep * v.scrollHeight;
  paintMarks();
  if (d.type === 'pdf') observePages(d, shells, token);
  if (S.flash) flashQuote(S.flash);
}
let io;
function observePages(d, shells, token) {
  io?.disconnect();
  io = new IntersectionObserver(async entries => {
    for (const e of entries) {
      if (!e.isIntersecting || e.target.dataset.done) continue;
      e.target.dataset.done = 1;
      const pdf = await loadPdf(d.id), page = await pdf.getPage(+e.target.dataset.p + 1);
      if (token !== renderToken) return;
      const dpr = Math.min(devicePixelRatio || 1, 2), vp = page.getViewport({ scale: +e.target.dataset.k * dpr });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      c.style.width = '100%'; c.style.height = '100%';
      e.target.prepend(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
  }, { root: $('#viewer'), rootMargin: '900px' });
  shells.forEach(s => io.observe(s));
}
function rangesFor(pageEl, from, to, skip = []) {
  const rects = [];
  for (const sp of pageEl.querySelectorAll('span[data-o]')) {
    const o = +sp.dataset.o, len = sp.textContent.length;
    const a = Math.max(0, from - o), b = Math.min(len, to - o);
    if (b <= a || !sp.firstChild || skip.some(([x]) => x === o)) continue;
    const r = document.createRange(); r.setStart(sp.firstChild, a); r.setEnd(sp.firstChild, b);
    rects.push(...r.getClientRects());
  }
  // une os retângulos da mesma linha
  const lines = [];
  for (const r of rects) {
    if (r.width < 1) continue;
    const l = lines.find(l => Math.abs(l.top - r.top) < r.height / 2);
    if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.bottom = Math.max(l.bottom, r.bottom); }
    else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }
  return lines;
}
function paintMarks() {
  const v = $('#viewer');
  v.querySelectorAll('.hl,.brk,.grip,.knob.saved').forEach(e => e.remove());
  if (!doc(S.doc)) return;
  const qs = P.quotes.filter(q => q.doc === S.doc).sort(orderQ);
  for (const pageEl of v.querySelectorAll('.page')) {
    const p = +pageEl.dataset.p, z = +pageEl.style.zoom || 1, base = pageEl.getBoundingClientRect(), margin = pageEl.nextSibling;
    const found = [];
    for (const q of qs) {
      if (p < q.start.p || p > q.end.p) continue;
      let lines;
      if (q.area) {
        const k = +pageEl.dataset.k, r = q.area;
        lines = [{ left: base.left + r.x * k, top: base.top + r.y * k, right: base.left + (r.x + r.w) * k, bottom: base.top + (r.y + r.h) * k }];
      } else {
        const skip = q.start.p === q.end.p ? [] : TEXT[q.doc][p].skip || [];
        lines = rangesFor(pageEl, p === q.start.p ? q.start.o : 0, p === q.end.p ? q.end.o : 1e9, skip);
      }
      const cs = codesOf(q.id), color = cs[0]?.color || '#f2b705';
      for (const l of lines) {
        const h = document.createElement('div'); h.className = 'hl'; h.dataset.q = q.id;
        h.style.cssText = `left:${(l.left - base.left) / z}px;top:${(l.top - base.top) / z}px;width:${(l.right - l.left) / z}px;height:${(l.bottom - l.top) / z}px;background:${color}${q.area ? '1f' : '40'}` + (q.area ? `;border:2px solid ${color}` : '');
        pageEl.append(h);
      }
      if (lines.length && q.area && S.drawer?.kind === 'quote' && S.drawer.id === q.id) { const k = +pageEl.dataset.k, r = q.area; addKnobs(pageEl, { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k }, q.id); }
      if (lines.length && !q.area && S.drawer?.kind === 'quote' && S.drawer.id === q.id) {
        if (p === q.start.p) addHandle(pageEl, q.id, 'start', (lines[0].left - base.left) / z, (lines[0].top - base.top) / z, (lines[0].bottom - lines[0].top) / z);
        const l = lines[lines.length - 1];
        if (p === q.end.p) addHandle(pageEl, q.id, 'end', (l.right - base.left) / z, (l.top - base.top) / z, (l.bottom - l.top) / z);
      }
      if (!lines.length || p !== q.start.p) continue;
      found.push({ q, cs, top: (lines[0].top - base.top), bottom: (lines[lines.length - 1].bottom - base.top) });
    }
    paintMargin(margin, found);
  }
  paintFind();
}
/** Margem: cada trecho tem uma barra da sua altura, com os códigos juntos; trechos sobrepostos vão para a coluna ao lado. */
function paintMargin(margin, found) {
  found.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  if (!found.length) return;
  // duas colunas só quando algum trecho de fato cruza outro
  const two = found.some((f, i) => found.slice(i + 1).some(g => g.top < f.bottom - 2)) && margin.clientWidth > 170;
  const floors = two ? [0, 0] : [0], w = margin.clientWidth / floors.length;
  for (const f of found) {
    const { q, cs } = f, b = document.createElement('div');
    b.className = 'brk' + (w < 140 ? ' narrow' : '') + (S.drawer?.kind === 'quote' && S.drawer.id === q.id ? ' on' : ''); b.dataset.q = q.id;
    b.innerHTML = `<button class="bar" title="Trecho ${qid(q)}" aria-label="Trecho ${qid(q)}"><span>${qid(q)}</span></button><div class="tags"></div>`;
    const tags = b.lastElementChild;
    const tag = (html, title, click, menu) => {
      const m = document.createElement('button'); m.className = 'mk'; m.dataset.q = q.id; m.innerHTML = html; m.title = title;
      m.onclick = click; m.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu(e.clientX, e.clientY); };
      tags.append(m); return m;
    };
    for (const c of cs) {
      const parent = c.parent && code(c.parent);
      tag(`<i style="background:${c.color}"></i><span>${parent ? `<small>${esc(parent.name)}</small>` : ''}${esc(c.name)}</span>`, codePath(c),
        () => showDrawer({ kind: 'code', id: c.id }), (x, y) => chipMenu(x, y, q.id, c.id)).style.setProperty('--cc', c.color);
    }
    if (memosOf('quote', q.id).length) tag('<span>comentário</span>', memosOf('quote', q.id)[0].text, () => showDrawer({ kind: 'quote', id: q.id }), (x, y) => quoteMenu(x, y, q.id)).classList.add('note');
    const bar = b.firstElementChild;
    bar.onclick = () => showDrawer({ kind: 'quote', id: q.id });
    bar.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); quoteMenu(e.clientX, e.clientY, q.id); };
    const lit = on => $('#viewer').querySelectorAll(`.hl[data-q="${q.id}"]`).forEach(h => h.classList.toggle('lit', on));
    b.onmouseenter = () => lit(true); b.onmouseleave = () => lit(false);
    // arrastar um código da lista e soltar aqui codifica o mesmo trecho
    b.ondragover = e => { if (e.dataTransfer.types.includes('text/codeqda')) { e.preventDefault(); b.classList.add('drop'); } };
    b.ondragleave = () => b.classList.remove('drop');
    b.ondrop = e => { e.preventDefault(); const d = JSON.parse(e.dataTransfer.getData('text/codeqda') || '{}'); b.classList.remove('drop'); if (d.type === 'code') { applyCode(q.id, d.id); commit(); } };
    let col = floors.findIndex(v => v <= f.top);
    if (col < 0) col = floors.indexOf(Math.min(...floors));
    const y = Math.max(f.top, floors[col]);
    b.style.cssText = `top:${y}px;left:${col * w}px;width:${w - 4}px;min-height:${Math.max(24, f.bottom - y)}px`;
    margin.append(b);
    floors[col] = y + b.offsetHeight + 4;
  }
}
function quoteAt(x, y) {
  const hits = [...$('#viewer').querySelectorAll('.hl')].filter(h => { const r = h.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
  const qs = [...new Set(hits.map(h => h.dataset.q))].map(quote);
  return qs.sort((a, b) => a.text.length - b.text.length)[0]?.id;
}
function goTo(qid) {
  const q = quote(qid); if (!q) return;
  S.mode = 'doc'; S.flash = qid;
  if (S.doc !== q.doc) { S.doc = q.doc; S.rendered = null; }
  refresh().then(() => flashQuote(qid));
}
function flashQuote(qid) {
  const els = $('#viewer').querySelectorAll(`.hl[data-q="${qid}"]`);
  if (!els.length) return;
  S.flash = null;
  els[0].scrollIntoView({ block: 'center' });
  els.forEach(e => e.classList.add('flash'));
}

/* ---------- seleção ---------- */
function pointOf(node, offset, atEnd) {
  const el = node.nodeType === 3 ? node.parentNode : node;
  const sp = el.closest?.('span[data-o]');
  if (sp && node.nodeType === 3) return { p: +sp.closest('.page').dataset.p, o: +sp.dataset.o + offset };
  return null;
}
/** Converte a seleção do navegador em posições (página, caractere). */
function readSelection() {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed || !doc(S.doc)) return null;
  const r = sel.getRangeAt(0), v = $('#viewer');
  const spans = [...v.querySelectorAll('span[data-o]')].filter(s => r.intersectsNode(s));
  if (!spans.length) return null;
  const first = spans[0], last = spans[spans.length - 1];
  const a = pointOf(r.startContainer, r.startOffset) || { p: +first.closest('.page').dataset.p, o: +first.dataset.o };
  const b = pointOf(r.endContainer, r.endOffset) || { p: +last.closest('.page').dataset.p, o: +last.dataset.o + last.textContent.length };
  const text = sliceText(S.doc, a, b);
  if (!text) return null;
  return { doc: S.doc, start: a, end: b, text, rect: r.getBoundingClientRect() };
}
function sliceText(docId, a, b) {
  let s = '';
  for (let p = a.p; p <= b.p; p++) {
    const pg = TEXT[docId][p], from = p === a.p ? a.o : 0, to = p === b.p ? b.o : pg.text.length;
    let part = '', at = from;
    for (const [x, y] of a.p === b.p ? [] : pg.skip || []) { if (y <= at || x >= to) continue; part += pg.text.slice(at, Math.max(at, x)); at = y; }
    s += part + pg.text.slice(at, to) + (p < b.p ? '\n' : '');
  }
  return s.replace(/(?<!\p{L})(pré|pós|pró|ex|vice|recém|além|bem|sócio)-\n/giu, '$1-').replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').trim();
}
/** Devolve o trecho igual já existente ou cria um novo. */
function ensureQuote(sel) {
  const same = sameRange(sel);
  if (same) return same;
  const q = { id: uid(), doc: sel.doc, start: sel.start, end: sel.end, text: sel.text, created: Date.now() };
  if (sel.area) { q.area = sel.area; q.img = sel.img; }
  P.quotes.push(q); qid(q); return q;
}
const TOOLS = [['mark', 'mark', 'Grifar', 'G', 'Grifar sem código'], ['code', 'list', 'Codificar', 'C', 'Codificar por lista: um ou vários códigos'], ['open', 'open_code', 'Novo código', 'N', 'Codificação aberta'], ['vivo', 'vivo', 'In vivo', 'V', 'O próprio texto vira código'], ['quick', 'quick', 'Rápida', 'R', 'Repetir o último código'], ['note', 'memo', 'Comentar', 'A', 'Escrever um comentário sobre o trecho']];
function buildSelbar() {
  const bar = $('#selbar');
  bar.innerHTML = TOOLS.map(([a, ic, label, key, title]) => `<button data-a="${a}" title="${title} (${key})">${icon(ic)}<span>${label}</span></button>`).join('') + `<i></i><button data-a="panel" title="Mostrar ou esconder o painel">${icon('panel')}</button>`;
  bar.querySelectorAll('button').forEach(b => {
    b.onmousedown = e => e.preventDefault();
    b.onpointerdown = e => e.preventDefault();
    b.onclick = () => runTool(b.dataset.a, b.getBoundingClientRect());
  });
}
/** Trecho aberto no painel: as ferramentas também valem para ele. */
const openQuoteId = () => S.drawer?.kind === 'quote' && quote(S.drawer.id) ? S.drawer.id : null;
const selOn = () => !!$('#selbar').dataset.on;
function toolsState() {
  const q = openQuoteId(), last = P ? lastCode() : null;
  $$('#selbar button[data-a]').forEach(b => {
    const a = b.dataset.a;
    if (a === 'panel') return;
    b.disabled = !(selOn() || (q && ['code', 'note', 'quick'].includes(a))) || (a === 'quick' && !last) || (a === 'vivo' && selOn() && !!S.sel?.area);
    if (a === 'quick') b.title = last ? `Repetir o código “${last.name}” (R)` : 'Repetir o último código (R)';
  });
}
function selOff() { $('#selbar').dataset.on = ''; toolsState(); }
function showSelbar() {
  const sel = readSelection();
  if (!sel) return selOff();
  showActions(sel);
}
function showActions(sel) { S.sel = sel; $('#selbar').dataset.on = '1'; toolsState(); }
function runTool(a, at) {
  if (a === 'panel') return togglePanel();
  if (selOn()) return selAction(a, S.sel, at);
  const q = openQuoteId();
  if (!q) return;
  if (a === 'code') tagQuote(at.left, at.bottom + 6, q);
  if (a === 'note') focusComment();
  if (a === 'quick' && lastCode()) { const c = lastCode(); applyCode(q, c.id); commit(); toast(`Codificado com “${c.name}”`); }
}
function endSelection() { dropAreas(); getSelection().removeAllRanges(); selOff(); }
function selAction(a, sel, at) {
  if (a === 'mark') { ensureQuote(sel); endSelection(); commit(); }
  if (a === 'note') { endSelection(); annotate(ensureQuote(sel).id); }
  if (a === 'code') {
    selOff();
    let made = null;
    tagPicker(at.left, at.bottom + 6, () => made || sameRange(sel)?.id, () => made = ensureQuote(sel).id, endSelection, sel.rect);
  }
  if (a === 'open') { selOff(); codeOpen({ text: sel.text, make: () => ensureQuote(sel).id, done: endSelection }); }
  if (a === 'quick') { const c = lastCode(); applyCode(ensureQuote(sel).id, c.id); endSelection(); commit(); toast(`Codificado com “${c.name}”`); }
  if (a === 'vivo') { const c = addCode(short(sel.text, 80)); applyCode(ensureQuote(sel).id, c.id); endSelection(); commit(); }
}

/* ---------- área: figura, tabela, manuscrito ou página digitalizada ---------- */
const dropAreas = () => $$('.ghost').forEach(g => g.remove());
/** Quatro pontos nos cantos: arrastar um deles redimensiona a área, com o canto oposto parado. */
function addKnobs(into, box, qid) {
  for (const c of ['nw', 'ne', 'sw', 'se']) {
    const k = document.createElement('div'); k.className = 'knob' + (qid ? ' saved' : ''); k.dataset.c = c; k.title = 'Arraste para ajustar a área';
    if (qid) { k.dataset.q = qid; k.style.left = box.x + (c[1] === 'e' ? box.w : 0) + 'px'; k.style.top = box.y + (c[0] === 's' ? box.h : 0) + 'px'; }
    into.append(k);
  }
}
/** Recorte de uma área da página (em pixels da tela) como imagem e texto. */
function cutArea(page, b) {
  const k = +page.dataset.k, canvas = page.querySelector('canvas'), r = page.getBoundingClientRect();
  const s = canvas.width / r.width, out = document.createElement('canvas'), shrink = Math.min(1, 900 / (b.w * s));
  out.width = b.w * s * shrink; out.height = b.h * s * shrink;
  out.getContext('2d').drawImage(canvas, b.x * s, b.y * s, b.w * s, b.h * s, 0, 0, out.width, out.height);
  const area = { x: b.x / k, y: b.y / k, w: b.w / k, h: b.h / k }, p = +page.dataset.p;
  const inside = TEXT[S.doc][p].items.filter(i => i.x + i.w / 2 > area.x && i.x + i.w / 2 < area.x + area.w && i.y + i.h / 2 > area.y && i.y + i.h / 2 < area.y + area.h).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim();
  const o = TEXT[S.doc][p].items.find(i => i.y >= area.y)?.o || 0;
  return { doc: S.doc, start: { p, o }, end: { p, o }, area, img: out.toDataURL('image/jpeg', .85), text: inside || 'Imagem sem texto', rect: { left: r.left + b.x, top: r.top + b.y, bottom: r.top + b.y + b.h, width: b.w } };
}
function areaMenu(x, y, sel) {
  const at = { left: x, bottom: y }, go = a => () => selAction(a, sel, at), last = lastCode();
  showActions(sel);
  openMenu(x, y, [
    ['Aberta (código novo)', go('open'), false, 'N'], ['Por lista (vários códigos)', go('code'), false, 'C'],
    last && [`Rápida: “${short(last.name, 22)}”`, go('quick'), false, 'R'],
    '-', ['Grifar sem código', go('mark'), false, 'G'], ['Comentar', go('note'), false, 'A'],
    '-', ['Descartar área', endSelection, true],
  ]);
}
/** Como no ATLAS.ti: arrastar fora do texto (ou com Alt, por cima dele) desenha a área; o botão direito codifica. */
function bindArea(viewer) {
  let start = null, ghost = null;
  viewer.addEventListener('pointerdown', e => {
    const page = e.target.closest('.page');
    if (e.button !== 0 || !page || !page.dataset.k || !page.querySelector('canvas')) return;
    const knob = e.target.closest('.knob');
    if (!knob && (e.target.closest('.ghost') || !(e.altKey || (e.pointerType === 'mouse' && e.target.matches('.page, .tl, canvas'))))) return;
    e.preventDefault(); getSelection().removeAllRanges();
    const r = page.getBoundingClientRect();
    let x = e.clientX - r.left, y = e.clientY - r.top, edit = null;
    if (knob) {
      edit = knob.dataset.q || null;
      const g = knob.parentElement, k = +page.dataset.k, q = edit && quote(edit);
      const box = q ? { x: q.area.x * k, y: q.area.y * k, w: q.area.w * k, h: q.area.h * k } : { x: g.offsetLeft, y: g.offsetTop, w: g.offsetWidth, h: g.offsetHeight };
      x = box.x + (knob.dataset.c[1] === 'w' ? box.w : 0); y = box.y + (knob.dataset.c[0] === 'n' ? box.h : 0);
    }
    dropAreas(); selOff();
    start = { page, x, y, edit, moved: false, cx: e.clientX, cy: e.clientY };
    ghost = document.createElement('div'); ghost.className = 'ghost'; page.append(ghost);
    viewer.setPointerCapture(e.pointerId);
  });
  const box = e => {
    const r = start.page.getBoundingClientRect(), cx = Math.max(0, Math.min(r.width, e.clientX - r.left)), cy = Math.max(0, Math.min(r.height, e.clientY - r.top));
    return { x: Math.min(cx, start.x), y: Math.min(cy, start.y), w: Math.abs(cx - start.x), h: Math.abs(cy - start.y) };
  };
  viewer.addEventListener('pointermove', e => {
    if (!start) return;
    if (Math.hypot(e.clientX - start.cx, e.clientY - start.cy) > 4) start.moved = true;
    if (!start.moved) return;
    const b = box(e); Object.assign(ghost.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  });
  viewer.addEventListener('pointercancel', () => { if (start) { start = null; ghost.remove(); } });
  viewer.addEventListener('pointerup', e => {
    if (!start) return;
    const b = box(e), { page, edit, moved } = start;
    start = null;
    if (!moved || b.w < 12 || b.h < 12) {
      ghost.remove();
      const q = !moved && quoteAt(e.clientX, e.clientY);
      if (q) showDrawer({ kind: 'quote', id: q });
      return;
    }
    const sel = cutArea(page, b);
    if (edit) {
      const { rect, ...data } = sel; Object.assign(quote(edit), data); ghost.remove(); return commit();
    }
    ghost.classList.add('done'); ghost.sel = sel; addKnobs(ghost);
    showActions(sel);
  });
}
/** Vai ao trecho codificado seguinte (ou anterior) do documento aberto. */
function stepQuote(dir) {
  const qs = P.quotes.filter(q => q.doc === S.doc).sort(orderQ); if (!qs.length) return;
  const i = qs.findIndex(q => q.id === S.navQ);
  S.navQ = qs[i < 0 ? (dir > 0 ? 0 : qs.length - 1) : (i + dir + qs.length) % qs.length].id;
  goTo(S.navQ);
}

/** Alça na ponta do trecho: arrastar aumenta ou diminui; códigos e memos continuam nele. */
function addHandle(pageEl, id, end, x, y, h) {
  const g = document.createElement('div'); g.className = 'grip ' + end; g.title = 'Arraste para ajustar o trecho';
  g.style.cssText = `left:${x}px;top:${y}px;height:${h}px`;
  g.onmousedown = g.onmouseup = g.onclick = e => e.stopPropagation();
  g.onpointerdown = e => {
    e.preventDefault(); e.stopPropagation();
    const q = quote(id), v = $('#viewer'); let next = null;
    v.classList.add('gripping');
    const move = ev => {
      const r = document.caretRangeFromPoint?.(ev.clientX, ev.clientY), pt = r && pointOf(r.startContainer, r.startOffset);
      if (!pt) return;
      const a = end === 'start' ? pt : q.start, b = end === 'end' ? pt : q.end;
      if (!before(a, b)) return;
      const text = sliceText(q.doc, a, b); if (!text) return;
      next = { start: a, end: b, text };
      const from = nodeAt(a), to = nodeAt(b);
      if (from && to) getSelection().setBaseAndExtent(from[0], from[1], to[0], to[1]);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); v.classList.remove('gripping');
      if (next) adjustQuote(id, next);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  pageEl.append(g);
}
/** Nó de texto e posição dentro dele que correspondem a um ponto do documento. */
function nodeAt(pt) {
  const spans = [...$('#viewer').querySelectorAll(`.page[data-p="${pt.p}"] span[data-o]`)];
  const sp = spans.filter(s => +s.dataset.o <= pt.o).pop();
  return sp?.firstChild ? [sp.firstChild, Math.min(pt.o - +sp.dataset.o, sp.firstChild.length)] : null;
}
