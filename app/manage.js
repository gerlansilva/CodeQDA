'use strict';
/* Gerenciadores, escolha do que entra na rede, codificação com vários códigos e busca no documento */

/* ---------- cores ---------- */
function swatches(cid, after) {
  const box = document.createElement('div'); box.className = 'sw';
  const set = c => { code(cid).color = c; commit(); after?.(); };
  for (const c of COLORS) {
    const b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.title = c; b.setAttribute('aria-label', 'Cor ' + c);
    if (code(cid).color === c) b.className = 'on';
    b.onclick = () => set(c); box.append(b);
  }
  const other = document.createElement('input'); other.type = 'color'; other.value = code(cid).color; other.title = 'Outra cor'; other.setAttribute('aria-label', 'Outra cor');
  other.onchange = () => set(other.value);
  box.append(other);
  return box;
}

/* ---------- codificar: vários códigos no mesmo trecho ---------- */
const sameRange = sel => !sel.area && P.quotes.find(q => !q.area && q.doc === sel.doc && q.start.p === sel.start.p && q.start.o === sel.start.o && q.end.p === sel.end.p && q.end.o === sel.end.o);
/** get() devolve o trecho se ele já existe; make() o cria na primeira marcação. */
function tagPicker(x, y, get, make, onClose, anchor) {
  const box = document.createElement('div'); box.className = 'tags';
  box.innerHTML = '<div class="seg"><button type="button" data-v="all" class="on">Todos os códigos</button><button type="button" data-v="on">Aplicados</button></div><input placeholder="código (novo ou existente)" aria-label="Código"><div class="list"></div><div class="foot2"><button type="button" class="note2">Comentar o trecho</button><button type="button" class="primary done">Concluir</button></div>';
  const inp = box.querySelector('input'), list = box.querySelector('.list');
  let sel = 0, shown = [], painting = null, only = false;
  const linked = cid => { const q = get(); return !!q && P.links.some(l => l.quote === q && l.code === cid); };
  const toggle = cid => {
    const q = get() || make();
    if (linked(cid)) P.links = P.links.filter(l => !(l.quote === q && l.code === cid)); else applyCode(q, cid);
    commit();
  };
  const create = name => { const c = addCode(name); if (!linked(c.id)) toggle(c.id); inp.value = ''; painting = c.id; draw(); };
  const close = () => { closeMenu(); onClose?.(); };
  function draw() {
    const t = inp.value.trim();
    shown = P.codes.filter(c => fold(codePath(c)).includes(fold(t))).sort((a, b) => codePath(a).localeCompare(codePath(b), 'pt')).filter(c => !only || linked(c.id)).map(c => ({ c }));
    if (t && !P.codes.some(c => fold(c.name) === fold(t))) shown.push({ name: t });
    sel = Math.max(0, Math.min(sel, shown.length - 1));
    list.innerHTML = '';
    shown.forEach((o, i) => {
      const row = document.createElement('div'); row.className = 'tag' + (i === sel ? ' sel' : '');
      if (o.c) {
        const on = linked(o.c.id);
        row.innerHTML = `<button type="button" class="color" title="Trocar a cor" aria-label="Trocar a cor de ${esc(o.c.name)}"><span class="dot" style="background:${o.c.color}"></span></button><button type="button" class="name" aria-pressed="${on}"><span>${esc(codePath(o.c))}</span><b>${on ? '✓' : ''}</b></button>`;
        row.querySelector('.color').onclick = () => { painting = painting === o.c.id ? null : o.c.id; draw(); };
        row.querySelector('.name').onclick = () => { toggle(o.c.id); draw(); };
      } else {
        row.innerHTML = `<button type="button" class="name"><span>Criar “${esc(o.name)}”</span></button>`;
        row.querySelector('.name').onclick = () => create(o.name);
      }
      list.append(row);
      if (o.c && painting === o.c.id) list.append(swatches(o.c.id, () => { painting = null; draw(); }));
    });
    if (!shown.length) list.innerHTML = `<p class="empty">${only ? 'Nenhum código neste trecho.' : 'Digite um nome para criar o código.'}</p>`;
    // a lista muda de altura: o menu não pode sair da tela
    const m = $('#menu'), r = m.getBoundingClientRect();
    if (!m.hidden && r.bottom > innerHeight - 6) m.style.top = Math.max(6, innerHeight - 6 - r.height) + 'px';
  }
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { sel++; draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel--; draw(); e.preventDefault(); }
    if (e.key === 'Enter') {
      e.preventDefault();
      const o = shown[sel];
      if (o) { const c = o.c || addCode(o.name); if (!linked(c.id)) toggle(c.id); }
      close();
    }
  };
  box.querySelector('.done').onclick = close;
  box.querySelector('.note2').onclick = () => { const q = get() || make(); commit(); close(); annotate(q); };
  box.querySelectorAll('.seg button').forEach(b => b.onclick = () => { only = b.dataset.v === 'on'; box.querySelectorAll('.seg button').forEach(o => o.classList.toggle('on', o === b)); draw(); });
  draw();
  openMenu(x, y, [{ el: box }]);
  if (anchor) pointAt($('#menu'), anchor);
  draw();
  inp.focus();
}
const tagQuote = (x, y, id) => tagPicker(x, y, () => id, () => id);

/** Os códigos de um trecho: trocar cor, tirar, acrescentar. */
function quoteCodes(body, q) {
  body.insertAdjacentHTML('beforeend', '<h4>Códigos</h4>');
  for (const c of codesOf(q.id)) {
    const li = document.createElement('div'); li.className = 'row qc';
    li.innerHTML = `<button class="color" title="Trocar a cor"><span class="dot" style="background:${c.color}"></span></button><span class="t">${esc(codePath(c))}</span><button class="contra" aria-pressed="${!!linkOf(q.id, c.id).contra}" title="Contraponto: este trecho tensiona o código" aria-label="Contraponto a ${esc(c.name)}">${icon('contra')}</button><button class="rm" title="Tirar deste trecho" aria-label="Tirar ${esc(c.name)}">${icon('x')}</button>`;
    li.querySelector('.color').onclick = e => { e.stopPropagation(); colorMenu(e.clientX - 200, e.clientY + 8, c.id); };
    li.querySelector('.t').onclick = () => showDrawer({ kind: 'code', id: c.id });
    li.querySelector('.contra').onclick = e => { e.stopPropagation(); toggleContra(q.id, c.id); };
    li.querySelector('.rm').onclick = () => { P.links = P.links.filter(l => !(l.quote === q.id && l.code === c.id)); commit(); };
    li.oncontextmenu = e => { e.preventDefault(); codeMenu(e.clientX, e.clientY, c.id); };
    body.append(li);
  }
  const add = document.createElement('button'); add.className = 'addtag'; add.textContent = '+ código';
  add.onclick = () => { const r = add.getBoundingClientRect(); tagQuote(r.left, r.bottom + 4, q.id); };
  body.append(add);
}
function chipMenu(x, y, qid_, cid) {
  openMenu(x, y, [
    ['Cor do código', (x, y) => colorMenu(x, y, cid)],
    [linkOf(qid_, cid)?.contra ? 'Deixa de tensionar o código' : 'Marcar como contraponto', () => toggleContra(qid_, cid)],
    ['Outros códigos neste trecho…', (x, y) => tagQuote(x, y, qid_)],
    ['Tirar este código do trecho', () => { P.links = P.links.filter(l => !(l.quote === qid_ && l.code === cid)); commit(); }],
    ['Mais opções do trecho…', (x, y) => quoteMenu(x, y, qid_)],
  ]);
}

/* ---------- buscar dentro do documento ---------- */
const FIND = { hits: [], cur: 0, term: '' };
function openFind() {
  if (!doc(S.doc)) return;
  if (S.mode !== 'doc') go('doc');
  $('#findbar').hidden = false;
  const i = $('#findbar input'); i.focus(); i.select(); runFind();
}
function closeFind() { $('#findbar').hidden = true; FIND.hits = []; FIND.term = ''; paintFind(); }
function runFind() {
  const term = $('#findbar input').value.trim(), pages = TEXT[S.doc] || [];
  FIND.hits = []; FIND.cur = 0; FIND.term = term; FIND.doc = TEXT[S.doc] ? S.doc : null;
  if (term.length > 1) {
    const t = fold(term);
    pages.forEach((pg, p) => {
      const plain = [...pg.text].map(ch => ch === '\n' ? ' ' : (ch.length === 1 ? fold(ch)[0] || ch : ch)).join('');
      for (let i = plain.indexOf(t); i >= 0; i = plain.indexOf(t, i + t.length)) FIND.hits.push({ p, i, len: t.length });
    });
  }
  paintFind(); showHit();
}
function paintFind() {
  $$('#viewer .find').forEach(e => e.remove());
  const n = $('#findbar span');
  if (!$('#findbar').hidden && FIND.doc !== S.doc && TEXT[S.doc]) return runFind();
  n.textContent = FIND.term.length > 1 ? (FIND.hits.length ? `${FIND.cur + 1} de ${FIND.hits.length}` : 'nada') : '';
  const byPage = new Map();
  FIND.hits.forEach((h, k) => (byPage.get(h.p) || byPage.set(h.p, []).get(h.p)).push([h, k]));
  for (const [p, list] of byPage) {
    const page = $(`#viewer .page[data-p="${p}"]`); if (!page) continue;
    const base = page.getBoundingClientRect(), z = +page.style.zoom || 1;
    for (const [h, k] of list) for (const l of rangesFor(page, h.i, h.i + h.len)) {
      const d = document.createElement('div'); d.className = 'find' + (k === FIND.cur ? ' cur' : '');
      d.style.cssText = `left:${(l.left - base.left) / z}px;top:${(l.top - base.top) / z}px;width:${(l.right - l.left) / z}px;height:${(l.bottom - l.top) / z}px`;
      page.append(d);
    }
  }
}
function showHit() { $('#viewer .find.cur')?.scrollIntoView({ block: 'center' }); }
function stepFind(d) { if (!FIND.hits.length) return; FIND.cur = (FIND.cur + d + FIND.hits.length) % FIND.hits.length; paintFind(); showHit(); }
function bindFind() {
  const bar = $('#findbar');
  bar.innerHTML = `<input type="search" placeholder="buscar neste documento" aria-label="Buscar neste documento"><span aria-live="polite"></span><button data-p title="Anterior" aria-label="Anterior">‹</button><button data-n title="Próximo" aria-label="Próximo">›</button><button data-c title="Codificar o que foi achado" aria-label="Codificar o que foi achado">${icon('tag')}</button><button data-x title="Fechar" aria-label="Fechar a busca">${icon('x')}</button>`;
  const i = bar.querySelector('input');
  i.oninput = runFind;
  i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') closeFind(); };
  bar.querySelector('[data-p]').onclick = () => stepFind(-1);
  bar.querySelector('[data-n]').onclick = () => stepFind(1);
  bar.querySelector('[data-x]').onclick = closeFind;
  bar.querySelector('[data-c]').onclick = () => { const h = FIND.hits[FIND.cur]; if (h) goToText(S.doc, h.p, h.i, h.len); };
  $('#findBtn').innerHTML = icon('search') + '<b>Buscar</b>';
  $('#findBtn').onclick = () => $('#findbar').hidden ? openFind() : closeFind();
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && doc(S.doc)) { e.preventDefault(); openFind(); } });
}

/* ---------- Gerenciar: documentos, códigos, trechos e memos ---------- */
const codeDepth = c => c.parent && code(c.parent) ? 1 + codeDepth(code(c.parent)) : 0;
const MG = { tab: 'docs', sort: null, dir: 1, sel: new Set(), filter: '' };
const uniq = a => [...new Set(a)];
const chips = cs => cs.map(c => `<span class="chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>`).join(' ');
const TABLES = {
  docs: { label: 'Documentos', type: 'doc', rows: () => P.docs,
    cols: [['Nome', d => baseName(d.name)], ['Citado como', d => refName(d) === baseName(d.name) ? '—' : refName(d)], ['Grupo', d => d.meta?.group || ''], ['Tipo', d => d.type.toUpperCase()], ['Trechos', d => P.quotes.filter(q => q.doc === d.id).length], ['Códigos', d => uniq(P.quotes.filter(q => q.doc === d.id).flatMap(q => codesOf(q.id))).length]],
    open: d => { S.doc = d.id; S.rendered = null; go('doc'); }, menu: (x, y, d) => docMenu(x, y, d.id) },
  codes: { label: 'Códigos', type: 'code', rows: () => [...P.codes].sort((a, b) => codePath(a).localeCompare(codePath(b), 'pt')),
    cols: [['Código', c => codePath(c), c => `<span class="ind" style="padding-left:${codeDepth(c) * 20}px"><button class="color" title="Trocar a cor"><span class="dot" style="background:${c.color}"></span></button>${esc(c.name)}</span>`], ['Grupos', c => P.groups.filter(g => g.codes.includes(c.id)).map(g => g.name).join(', ')], ['Trechos', c => quotesOfCode(c.id).length], ['Documentos', c => uniq(quotesOfCode(c.id).map(q => q.doc)).length], ['Relações', c => P.relations.filter(r => r.from === c.id || r.to === c.id).length], ['Definição', c => c.def || '']],
    open: c => showDrawer({ kind: 'code', id: c.id }), menu: (x, y, c) => codeMenu(x, y, c.id) },
  quotes: { label: 'Trechos', type: 'quote', rows: () => [...P.quotes].sort(orderQ),
    cols: [['Nº', q => qid(q)], ['Trecho', q => (q.title ? q.title + ' — ' : '') + (q.area ? '[imagem] ' + q.text : q.text)], ['Códigos', q => codesOf(q.id).map(c => c.name).join(', '), q => chips(codesOf(q.id))], ['Documento', q => baseName(doc(q.doc).name)], ['Página', q => q.start.p + 1]],
    open: q => goTo(q.id), menu: (x, y, q) => quoteMenu(x, y, q.id) },
  memos: { label: 'Caderno', type: 'memo', rows: () => P.memos,
    cols: [['Título', m => memoName(m)], ['Sobre', m => targetName(m.target)], ['Palavras', m => m.text.trim().split(/\s+/).filter(Boolean).length]],
    open: m => openMemo(m.id), menu: (x, y, m) => openMenu(x, y, [['Abrir', () => openMemo(m.id)], ['Ver no mapa', () => seeNet('memo', m.id)], '-', ['Excluir nota', () => removeMany('memo', [m.id]), true]]) },
};
function mgRows() {
  const t = TABLES[MG.tab], f = fold(MG.filter);
  let rows = t.rows().filter(r => !f || t.cols.some(c => fold(String(c[1](r))).includes(f)));
  if (MG.sort !== null) {
    const get = t.cols[MG.sort][1];
    rows = [...rows].sort((a, b) => MG.dir * String(get(a)).localeCompare(String(get(b)), 'pt', { numeric: true }));
  }
  return rows;
}
async function removeMany(type, ids) {
  const names = { doc: 'documento(s)', code: 'código(s)', quote: 'trecho(s)', memo: 'nota(s)' };
  const extra = type === 'doc' ? ` e ${P.quotes.filter(q => ids.includes(q.doc)).length} trecho(s)` : type === 'code' ? ' (os trechos continuam)' : '';
  if (!await sure('Excluir', `Excluir ${ids.length} ${names[type]}${extra}?`, 'Excluir')) return;
  S.batch = true;
  if (type === 'code') ids.forEach(id => code(id) && deleteCode(id));
  if (type === 'quote') ids.forEach(id => quote(id) && deleteQuote(id));
  if (type === 'memo') ids.forEach(id => { P.memos = P.memos.filter(m => m.id !== id); dropFromNets('memo', id); });
  if (type === 'doc') {
    for (const q of P.quotes.filter(q => ids.includes(q.doc)).map(q => q.id)) deleteQuote(q);
    for (const m of P.memos) if (m.target?.type === 'doc' && ids.includes(m.target.id)) m.target = null;
    P.docs = P.docs.filter(d => !ids.includes(d.id)); ids.forEach(id => dropFromNets('doc', id));
    if (ids.includes(S.doc)) { S.doc = P.docs[0]?.id || null; S.rendered = null; }
  }
  S.batch = false; MG.sel.clear(); commit();
}
function renderManage() {
  const m = $('#manage'), t = TABLES[MG.tab];
  if (!m.firstChild) {
    m.innerHTML = '<div class="mgbar"><nav></nav><input type="search" placeholder="filtrar" aria-label="Filtrar"><span class="count"></span><div class="do"></div></div><div class="mgtable"></div>';
    m.querySelector('input').oninput = e => { MG.filter = e.target.value; renderManage(); };
  }
  const nav = m.querySelector('nav'); nav.innerHTML = '';
  for (const [k, v] of Object.entries(TABLES)) {
    const b = document.createElement('button'); b.textContent = `${v.label} ${v.rows().length}`; b.className = k === MG.tab ? 'on' : '';
    b.onclick = () => { MG.matrix = false; MG.tab = k; MG.sort = null; MG.sel.clear(); MG.filter = m.querySelector('input').value = ''; renderManage(); };
    nav.append(b);
  }
  const mx = document.createElement('button'); mx.textContent = 'Matriz'; mx.className = MG.matrix ? 'on' : '';
  mx.onclick = () => { MG.matrix = true; MG.sel.clear(); renderManage(); }; nav.append(mx);
  if (MG.matrix) {
    nav.querySelectorAll('button').forEach(b => { if (b !== mx) b.classList.remove('on'); });
    m.querySelector('.count').textContent = '';
    const acts = m.querySelector('.do'); acts.innerHTML = `<button title="Planilha">${icon('export')}<b>Planilha</b></button>`;
    acts.firstChild.onclick = () => saveFile(safeName(P.name) + ' - matriz.csv', matrixCSV(), 'text/csv');
    if (P.docs.some(d => d.meta?.group)) {
      const g = document.createElement('button'); g.title = 'Colunas por grupo ou por documento'; g.innerHTML = icon('category') + `<b>${MG.byGroup ? 'Por documento' : 'Por grupo'}</b>`;
      g.onclick = () => { MG.byGroup = !MG.byGroup; S.drawer = null; renderDrawer(); layout(); renderManage(); }; acts.prepend(g);
    }
    return renderMatrix(m.querySelector('.mgtable'));
  }
  const rows = mgRows(), ids = new Set(t.rows().map(r => r.id));
  for (const id of MG.sel) if (!ids.has(id)) MG.sel.delete(id);
  const picked = [...MG.sel];
  m.querySelector('.count').textContent = picked.length ? `${picked.length} marcado(s)` : '';
  const acts = m.querySelector('.do'); acts.innerHTML = '';
  const act = (ic, label, fn, need = 1) => {
    const b = document.createElement('button'); b.innerHTML = icon(ic) + `<b>${label}</b>`; b.title = label; b.disabled = picked.length < need;
    b.onclick = () => { const r = b.getBoundingClientRect(); fn(r.left, r.bottom + 4); }; acts.append(b);
  };
  act('net', 'Criar mapa', () => createNet({ items: picked.map(id => ({ type: t.type, id })) }));
  if (MG.tab === 'quotes') act('tag', 'Codificar', (x, y) => picker(x, y, { options: codeOptions(), placeholder: 'código', onPick: c => { picked.forEach(q => applyCode(q, c)); commit(); }, onNew: n => { const c = addCode(n).id; picked.forEach(q => applyCode(q, c)); commit(); } }));
  if (MG.tab === 'codes') act('category', 'Categoria', () => groupCodes(picked));
  if (MG.tab === 'codes') act('category', 'Grupo', (x, y) => groupPicker(x, y, picked));
  if (MG.tab === 'codes') act('merge', 'Juntar', (x, y) => picker(x, y, { placeholder: 'juntar tudo em', options: codeOptions().filter(o => MG.sel.has(o.value)), onPick: into => { S.batch = true; picked.filter(id => id !== into).forEach(id => code(id) && mergeCodes(id, into)); S.batch = false; MG.sel.clear(); commit(); } }), 2);
  act('export', 'Planilha', () => {
    const list = picked.length ? rows.filter(r => MG.sel.has(r.id)) : rows;
    const cell = v => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    saveFile(`${safeName(P.name)} - ${t.label.toLowerCase()}.csv`, '\ufeff' + [t.cols.map(c => c[0]), ...list.map(r => t.cols.map(c => c[1](r)))].map(l => l.map(cell).join(';')).join('\n'), 'text/csv');
  }, 0);
  act('copy', 'Copiar', () => {
    const list = picked.length ? rows.filter(r => MG.sel.has(r.id)) : rows, td = 'style="border-bottom:1px solid #ccc;padding:4px 8px;text-align:left"';
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-9999px;top:0';
    box.innerHTML = `<table style="border-collapse:collapse"><thead><tr>${t.cols.map(c => `<th style="border-top:2px solid #000;border-bottom:1.5px solid #000;padding:4px 8px;text-align:left;font-weight:normal">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${list.map(r => `<tr>${t.cols.map((c, i) => `<td ${td}>${MG.tab === 'codes' && i === 0 ? '&nbsp;&nbsp;&nbsp;&nbsp;'.repeat(codeDepth(r)) + esc(r.name) : esc(c[1](r))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    document.body.append(box); const sel = getSelection(), rg = document.createRange(); rg.selectNodeContents(box); sel.removeAllRanges(); sel.addRange(rg);
    const ok = document.execCommand('copy'); sel.removeAllRanges(); box.remove(); toast(ok ? 'Tabela copiada, é só colar no Word' : 'Não consegui copiar');
  }, 0);
  act('trash', 'Excluir', () => removeMany(t.type, picked));
  const wrap = m.querySelector('.mgtable'), top = wrap.scrollTop;
  wrap.innerHTML = `<table class="t-${MG.tab}"><thead><tr><th><input type="checkbox" aria-label="Marcar todos"></th>${t.cols.map((c, i) => `<th><button data-s="${i}">${c[0]}${MG.sort === i ? (MG.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}<th></th></tr></thead><tbody></tbody></table>`;
  const all = wrap.querySelector('th input');
  all.checked = rows.length > 0 && rows.every(r => MG.sel.has(r.id));
  all.onchange = () => { rows.forEach(r => all.checked ? MG.sel.add(r.id) : MG.sel.delete(r.id)); renderManage(); };
  wrap.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const i = +b.dataset.s; MG.dir = MG.sort === i ? -MG.dir : 1; MG.sort = i; renderManage(); });
  const body = wrap.querySelector('tbody');
  for (const r of rows) {
    const tr = document.createElement('tr'); tr.tabIndex = 0; tr.dataset.id = r.id; if (MG.sel.has(r.id)) tr.className = 'on';
    tr.innerHTML = `<td><input type="checkbox" aria-label="Marcar"${MG.sel.has(r.id) ? ' checked' : ''}></td>` + t.cols.map(c => `<td title="${esc(String(c[1](r)))}"><div>${c[2] ? c[2](r) : esc(String(c[1](r)))}</div></td>`).join('') + '<td><button class="more" aria-label="Opções">⋯</button></td>';
    const flip = () => { MG.sel.has(r.id) ? MG.sel.delete(r.id) : MG.sel.add(r.id); renderManage(); };
    tr.onclick = e => {
      if (e.target.closest('.color')) { const b = e.target.closest('.color').getBoundingClientRect(); return colorMenu(b.left, b.bottom + 4, r.id); }
      if (e.target.closest('.more')) { const b = e.target.getBoundingClientRect(); return t.menu(b.left - 200, b.bottom, r); }
      if (e.target.type === 'checkbox' || e.ctrlKey || e.metaKey) return flip();
      t.open(r);
    };
    tr.onkeydown = e => { if (e.key === 'Enter' && e.target === tr) t.open(r); if (e.key === ' ' && e.target === tr) { e.preventDefault(); flip(); } };
    tr.oncontextmenu = e => { e.preventDefault(); t.menu(e.clientX, e.clientY, r); };
    body.append(tr);
  }
  if (!rows.length) body.innerHTML = `<tr><td colspan="${t.cols.length + 2}" class="empty">Nada aqui.</td></tr>`;
  wrap.scrollTop = top;
}

/* ---------- próprios do CodeQDA ---------- */
/** Título do recorte: o trecho dito com as palavras do pesquisador. */
/** Contraponto: o trecho que tensiona o código, em vez de só confirmar. */
const linkOf = (q, c) => P.links.find(l => l.quote === q && l.code === c);
function toggleContra(q, c) { const l = linkOf(q, c); if (!l) return; l.contra = !l.contra || undefined; commit(); }
/** Citação viva: os trechos citados no texto continuam ligados ao documento. */
const citedIn = text => [...P.quotes].sort(orderQ).filter(q => text.includes(q.area ? `[imagem ${qid(q)}]` : `“${q.text}”`));
function citeStrip(el, text) {
  el.innerHTML = '';
  for (const q of citedIn(text)) {
    const b = document.createElement('button'); b.type = 'button'; b.title = q.text;
    b.innerHTML = `${icon('eye')}<b>${qid(q)}</b><span>${esc(short(q.title || q.text, 28))}</span>`;
    b.onclick = () => goTo(q.id); el.append(b);
  }
}

/* ---------- ajustar um trecho já marcado ---------- */
function adjustQuote(id, sel) {
  Object.assign(quote(id), { start: sel.start, end: sel.end, text: sel.text });
  endSelection(); commit(); toast('Trecho ajustado; códigos e notas continuam nele.');
}
/** Dois trechos se cruzam quando partilham ao menos um caractere do mesmo documento. */
const before = (a, b) => a.p < b.p || (a.p === b.p && a.o < b.o);
const overlaps = (a, b) => a.id === b.id || (a.doc === b.doc && !a.area && !b.area && before(a.start, b.end) && before(b.start, a.end));

/* ---------- matriz: códigos × documentos ---------- */
const inCell = (c, k) => quotesOfCode(c).filter(q => columnKey(doc(q.doc)) === k);
const byGroup = () => MG.byGroup && P.docs.some(d => d.meta?.group);
const columnKey = d => byGroup() ? d.meta?.group || '(sem grupo)' : d.id;
const matrixCols = () => byGroup() ? [...new Set(P.docs.map(columnKey))].map(g => ({ id: g, name: g })) : P.docs.map(d => ({ id: d.id, name: baseName(d.name) }));
function renderMatrix(wrap) {
  const codes = TABLES.codes.rows().filter(c => fold(codePath(c)).includes(fold(MG.filter)));
  wrap.innerHTML = `<table class="matrix"><thead><tr><th>Código</th>${matrixCols().map(d => `<th data-th="${esc(d.id)}" title="${esc(d.name)}">${esc(short(d.name, 22))}</th>`).join('')}<th>Total</th></tr></thead><tbody></tbody></table>`;
  if (!byGroup()) wrap.querySelectorAll('[data-th]').forEach(th => th.oncontextmenu = e => { e.preventDefault(); docMenu(e.clientX, e.clientY, th.dataset.th); });
  const max = Math.max(1, ...codes.flatMap(c => matrixCols().map(d => inCell(c.id, d.id).length)));
  for (const c of codes) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><span class="dot" style="background:${c.color}"></span> ${esc(codePath(c))}</td>` + matrixCols().map(d => { const n = inCell(c.id, d.id).length; return `<td><button data-d="${esc(d.id)}" ${n ? `style="color:rgba(90,30,110,${(.55 + .45 * n / max).toFixed(2)})"` : 'disabled'}>${n || '·'}</button></td>`; }).join('') + `<td class="tot">${quotesOfCode(c.id).length}</td>`;
    tr.querySelectorAll('[data-d]').forEach(b => b.onclick = () => showDrawer({ kind: 'cell', id: c.id, doc: b.dataset.d }));
    tr.oncontextmenu = e => { e.preventDefault(); codeMenu(e.clientX, e.clientY, c.id); };
    wrap.querySelector('tbody').append(tr);
  }
  if (!codes.length || !P.docs.length) wrap.innerHTML = '<p class="empty">A matriz aparece quando houver documentos e códigos.</p>';
}
const matrixCSV = () => {
  const cell = v => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  return '\ufeff' + [['Código', ...matrixCols().map(d => d.name), 'Total'], ...TABLES.codes.rows().map(c => [codePath(c), ...matrixCols().map(d => inCell(c.id, d.id).length), quotesOfCode(c.id).length])].map(r => r.map(cell).join(';')).join('\r\n');
};

/* ---------- capítulo em Word ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** Um .docx é um zip; aqui sem compressão, o que o Word aceita. */
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let at = 0;
  const num = (v, n) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255);
  for (const [name, text] of files) {
    const data = enc.encode(text), nm = enc.encode(name);
    let c = ~0; for (const x of data) c = CRC[(c ^ x) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const common = [...num(20, 2), ...num(0x800, 2), ...num(0, 2), ...num(0, 2), ...num(0x21, 2), ...num(c, 4), ...num(data.length, 4), ...num(data.length, 4), ...num(nm.length, 2), ...num(0, 2)];
    const head = new Uint8Array([...num(0x04034b50, 4), ...common]);
    dir.push(new Uint8Array([...num(0x02014b50, 4), ...num(20, 2), ...common, ...num(0, 2), ...num(0, 2), ...num(0, 2), ...num(0, 4), ...num(at, 4)]), nm);
    parts.push(head, nm, data); at += head.length + nm.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0);
  return new Blob([...parts, ...dir, new Uint8Array([...num(0x06054b50, 4), ...num(0, 4), ...num(files.length, 2), ...num(files.length, 2), ...num(size, 4), ...num(at, 4), ...num(0, 2)])]);
}
function chapterDocx() {
  const x = s => esc(String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
  const p = (text, style, italic) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r>${italic ? '<w:rPr><w:i/></w:rPr>' : ''}<w:t xml:space="preserve">${x(text)}</w:t></w:r></w:p>`;
  const paras = (text, style) => String(text).split(/\n+/).filter(Boolean).map(t => p(t, style)).join('');
  const excerpt = (q, c) => {
    const against = c && linkOf(q.id, c.id)?.contra;
    return (q.title ? p((against ? 'Contraponto — ' : '') + q.title, 'Titulo3') : against ? p('Contraponto', 'Titulo3') : '') +
      p(q.area ? `[imagem ${qid(q)}]` : `“${q.text}”`, 'Citacao') + p(`(${ref(q)})`, 'Citacao') +
      memosOf('quote', q.id).map(m => paras(m.text)).join('');
  };
  let body = p(P.name, 'Titulo1');
  const walk = (parent, level) => {
    for (const c of P.codes.filter(c => c.parent === parent)) {
      body += p(c.name, level > 2 ? 'Titulo3' : 'Titulo2');
      if (c.def) body += p(c.def, null, true);
      body += memosOf('code', c.id).map(m => paras(m.text)).join('');
      const ids = new Set(P.links.filter(l => l.code === c.id).map(l => l.quote));
      body += P.quotes.filter(q => ids.has(q.id)).sort(orderQ).map(q => excerpt(q, c)).join('');
      walk(c.id, level + 1);
    }
  };
  walk(null, 2);
  const free = P.quotes.filter(q => !codesOf(q.id).length).sort(orderQ);
  if (free.length) body += p('Trechos sem código', 'Titulo2') + free.map(q => excerpt(q)).join('');
  const texts = P.memos.filter(m => !m.target && (m.text || m.title));
  if (texts.length) body += p('Textos', 'Titulo2') + texts.map(m => (m.title ? p(m.title, 'Titulo3') : '') + paras(m.text)).join('');
  if (P.codes.length) {
    const cell = (t, w) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${p(t)}</w:tc>`, row = (a, b, c) => `<w:tr>${cell(a, 2600)}${cell(b, 5200)}${cell(c, 1200)}</w:tr>`;
    const edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4"/>`).join('');
    body += p('Livro de códigos', 'Titulo2') + `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2600"/><w:gridCol w:w="5200"/><w:gridCol w:w="1200"/></w:tblGrid>${row('Código', 'Definição', 'Trechos')}${TABLES.codes.rows().map(c => row(codePath(c), c.def || '', quotesOfCode(c.id).length)).join('')}</w:tbl>` + p('');
  }
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const style = (id, name, size, extra = '', ppr = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${ppr}</w:pPr><w:rPr>${extra}<w:sz w:val="${size}"/></w:rPr></w:style>`;
  const styles = `${XML}<w:styles ${W}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:style>` +
    style('Titulo1', 'heading 1', 32, '<w:b/>', '<w:keepNext/><w:outlineLvl w:val="0"/>') + style('Titulo2', 'heading 2', 28, '<w:b/>', '<w:keepNext/><w:outlineLvl w:val="1"/>') + style('Titulo3', 'heading 3', 24, '<w:b/>', '<w:keepNext/><w:outlineLvl w:val="2"/>') +
    style('Citacao', 'Quote', 20, '', '<w:spacing w:after="80" w:line="240" w:lineRule="auto"/><w:ind w:left="2268"/><w:jc w:val="both"/>') + '</w:styles>';
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', styles],
    ['word/document.xml', `${XML}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:left="1701" w:bottom="1134" w:right="1134"/></w:sectPr></w:body></w:document>`],
  ]);
}
const saveChapter = () => saveFile(safeName(P.name) + ' - capítulo.docx', chapterDocx(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

/* ---------- dados do documento e citação ---------- */
async function docData(id) {
  const d = doc(id), m = d.meta || {};
  const field = (k, label) => `<input type="text" data-k="${k}" placeholder="${label}" aria-label="${label}" value="${esc(m[k] || '')}">`;
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = `<div class="modal docdata" role="dialog" aria-label="Dados do documento"><h3>Dados do documento</h3>${field('author', 'autor (ex.: Silva)')}${field('year', 'ano')}${field('participant', 'participante (ex.: P1), em entrevistas')}${field('group', 'grupo ou turma')}
    <p class="quoted" data-ex></p><div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>Guardar</button></div></div>`;
  document.body.append(back);
  const read = () => Object.fromEntries([...back.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()]).filter(x => x[1]));
  const preview = () => back.querySelector('[data-ex]').textContent = `(${refName({ ...d, meta: read() })}, ${d.type === 'pdf' ? 'p. 3' : '§ 3'})`;
  back.oninput = preview; preview();
  const ok = () => { d.meta = read(); back.remove(); commit(); };
  back.querySelector('[data-ok]').onclick = ok;
  back.querySelector('[data-no]').onclick = () => back.remove();
  back.onkeydown = e => { if (e.key === 'Escape') back.remove(); if (e.key === 'Enter') ok(); };
  back.querySelector('input').focus();
}

/* ---------- o trecho dentro do que o cerca ---------- */
function quoteContext(body, q) {
  if (q.area) return;
  const box = document.createElement('div'); box.className = 'context'; body.append(box);
  const draw = pages => {
    const a = pages?.[q.start.p], b = pages?.[q.end.p]; if (!a || !b) return;
    const from = Math.max(0, q.start.o - 350), to = Math.min(b.text.length, q.end.o + 350);
    const clean = s => s.replace(/(?<!\p{L})(pré|pós|pró|ex|vice|recém|além|bem|sócio)-\n/giu, '$1-').replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ');
    box.innerHTML = `<h4>No contexto</h4><p>${from ? '…' : ''}${esc(clean(a.text.slice(from, q.start.o)))}<mark>${esc(q.text)}</mark>${esc(clean(b.text.slice(q.end.o, to)))}${to < b.text.length ? '…' : ''}</p>`;
  };
  if (TEXT[q.doc]) draw(TEXT[q.doc]); else get('text', q.doc).then(t => { TEXT[q.doc] = t; draw(t); });
}

/* ---------- separar um código em dois ---------- */
function splitCode(cid) {
  const c = code(cid), ids = new Set(P.links.filter(l => l.code === cid).map(l => l.quote)), qs = P.quotes.filter(q => ids.has(q.id)).sort(orderQ);
  if (!qs.length) return toast('Este código ainda não tem trechos.');
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = `<div class="modal" role="dialog" aria-label="Separar código"><h3>Separar “${esc(c.name)}”</h3><input type="text" data-n placeholder="nome do novo código" aria-label="Nome do novo código">
    <div class="found">${qs.map(q => `<label><input type="checkbox" value="${q.id}"><span>${esc(short(q.text, 200))}</span><small>${qid(q)}</small></label>`).join('')}</div>
    <div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>Mover os marcados</button></div></div>`;
  document.body.append(back);
  const name = back.querySelector('[data-n]');
  back.querySelector('[data-no]').onclick = () => back.remove();
  back.onkeydown = e => { if (e.key === 'Escape') back.remove(); };
  back.querySelector('[data-ok]').onclick = () => {
    const picked = [...back.querySelectorAll('.found input:checked')].map(i => i.value), n = name.value.trim();
    if (!n) return name.focus();
    if (!picked.length) return toast('Marque os trechos que vão para o novo código.');
    const to = addCode(n, c.parent);
    if (to.id === cid) return toast('Use outro nome.');
    for (const l of P.links) if (l.code === cid && picked.includes(l.quote)) l.code = to.id;
    P.links = P.links.filter((l, i) => P.links.findIndex(m => m.quote === l.quote && m.code === l.code) === i);
    back.remove(); commit(); toast(`${picked.length} trecho(s) em “${to.name}”`);
  };
  name.focus();
}

/* ---------- lembrete de cópia ---------- */
/** Os dados ficam só neste navegador: um ponto em "Exportar" avisa quando há muito trabalho sem cópia. */
const needsBackup = () => P.quotes.length > 0 && P.rev - (P.backupRev || 0) > 40;

/** Encosta o balão no trecho, com a seta virada para ele. */
function pointAt(m, r) {
  m.classList.add('pop');
  const w = m.offsetWidth, h = m.offsetHeight;
  const side = r.right + 18 + w < innerWidth ? 'left' : r.left - 18 - w > 0 ? 'right' : '';
  if (!side) return placeAt(m, r.left, r.bottom + 12);
  m.dataset.side = side;
  placeAt(m, side === 'left' ? r.right + 16 : r.left - 16 - w, r.top + r.height / 2 - 70);
  m.style.setProperty('--tip', Math.max(12, Math.min(h - 28, r.top + r.height / 2 - parseFloat(m.style.top) - 8)) + 'px');
}
