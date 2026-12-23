'use strict';
/* Os espaços próprios do CodeQDA: o quadro de trechos, a lista de redes e a folha de escrita */

/* ---------- Trechos: uma coluna por código ---------- */
function boardCard(q, from) {
  const card = quoteCard(q);
  card.querySelectorAll('.chip').forEach(c => { if (from && c.textContent === code(from).name) c.remove(); });
  card.querySelector('.meta > span:last-child').textContent = `${short(baseName(doc(q.doc).name), 24)} · ${place(q)}`;
  card.ondragstart = e => e.dataTransfer.setData('text/codeqda', JSON.stringify({ type: 'quote', id: q.id, from }));
  return card;
}
function renderBoard() {
  const b = $('#board'), scroll = b.scrollLeft, tops = [...b.querySelectorAll('.cards')].map(c => c.scrollTop);
  b.innerHTML = '';
  const column = (title, color, cid, groups) => {
    const col = document.createElement('div'); col.className = 'col'; col.style.setProperty("--cc", color);
    const total = groups.reduce((a, g) => a + g.qs.length, 0);
    col.innerHTML = `<header><span>${esc(title)}</span><small>${total}</small>${cid ? '<button aria-label="Opções">⋯</button>' : ''}</header><div class="cards"></div>`;
    const cards = col.querySelector('.cards');
    if (cid) {
      if (code(cid).def) { const d = document.createElement('p'); d.className = 'def'; d.textContent = code(cid).def; cards.append(d); }
      for (const m of memosOf('code', cid).filter(m => m.text)) cards.insertAdjacentHTML('beforeend', `<div class="note" style="margin:0 0 8px">${esc(m.text)}</div>`);
      col.querySelector('header button').onclick = e => codeMenu(e.clientX, e.clientY, cid);
      drag(col.querySelector('header'), 'code', cid); codeTarget(col.querySelector('header'), cid);
      col.querySelector('header').oncontextmenu = e => { e.preventDefault(); codeMenu(e.clientX, e.clientY, cid); };
    }
    for (const g of groups) {
      if (g.label) { const h = document.createElement('h4'); h.textContent = g.label; drag(h, 'code', g.code); codeTarget(h, g.code); cards.append(h); }
      const against = q => g.code && linkOf(q.id, g.code)?.contra;
      for (const q of [...g.qs].sort((a, b) => !!against(a) - !!against(b))) {
        const card = boardCard(q, g.code);
        if (against(q)) { card.classList.add('contra'); card.insertAdjacentHTML('afterbegin', `<span class="against">${icon('contra')}contraponto</span>`); }
        cards.append(card);
      }
    }
    if (cid) {
      col.ondragover = e => { if (dragCode(e)) return; e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = e => {
        e.preventDefault(); col.classList.remove('over');
        const raw = e.dataTransfer.getData('text/codeqda'); if (!raw) return;
        const d = JSON.parse(raw); if (d.type !== 'quote' || descendants(cid).includes(d.from)) return;
        const keep = e.altKey || e.ctrlKey || e.metaKey;
        if (d.from && !keep) P.links = P.links.filter(l => !(l.quote === d.id && l.code === d.from));
        applyCode(d.id, cid); commit();
        toast(d.from && !keep ? `Movido para “${code(cid).name}”` : `Codificado com “${code(cid).name}”`);
      };
    }
    b.append(col);
  };
  const direct = cid => { const ids = new Set(P.links.filter(l => l.code === cid).map(l => l.quote)); return P.quotes.filter(q => ids.has(q.id)).sort(orderQ); };
  const free = P.quotes.filter(q => !codesOf(q.id).length).sort(orderQ);
  if (free.length) column('Sem código', '#b9b5ac', null, [{ qs: free }]);
  for (const c of P.codes.filter(c => !c.parent))
    column(c.name, c.color, c.id, descendants(c.id).map(id => ({ code: id, label: id === c.id ? '' : codePath(code(id)), qs: direct(id) })));
  const add = document.createElement('button'); add.className = 'newcol'; add.textContent = '+ código'; add.onclick = () => newCode(); b.append(add);
  if (!b.dataset.target) { b.dataset.target = 1; codeTarget(b, null); }
  b.scrollLeft = scroll;
  b.querySelectorAll('.cards').forEach((c, i) => c.scrollTop = tops[i] || 0);
}

/* ---------- Rede: lista das redes ao lado do desenho ---------- */
function renderNetSpace() {
  const list = $('#netList'); list.innerHTML = '';
  for (const n of P.nets) {
    const li = row(`<span class="t" title="${esc(n.title)}">${esc(n.title)}</span>`, () => openNet(n.id),
      (x, y) => openMenu(x, y, [['Renomear', () => renameNet(n.id)], ['Excluir mapa', () => { P.nets = P.nets.filter(o => o.id !== n.id); if (S.net === n.id) S.net = P.nets[0]?.id || null; commit(); }, true]]));
    if (n.id === S.net) li.classList.add('on');
    list.append(li);
  }
  for (const [label, fn] of [['+ novo mapa', newNet]]) {
    const li = document.createElement('li'); li.className = 'row'; li.tabIndex = 0; li.textContent = label; li.onclick = fn; li.onkeydown = e => { if (e.key === 'Enter') fn(); }; list.append(li);
  }
  if (net()) addPanel(list);
  $('#netView').hidden = !net();
  $('#netNew')?.remove();
  if (!net()) { const w = document.createElement('div'); w.id = 'netNew'; w.innerHTML = '<button class="primary" type="button">Novo mapa</button>'; w.firstChild.onclick = newNet; $('#netSpace').append(w); }
  if (net()) renderNet();
}

/* ---------- Escrever: o texto ao lado dos trechos ---------- */
function renderWrite() {
  const w = $('#write');
  const at = w.querySelector('textarea'), pos = at && [at.dataset.id, at.selectionStart, at.selectionEnd, at.scrollTop];
  w.innerHTML = '<div></div><div class="sheet"></div><div></div>';
  const [list, sheet, side] = w.children;
  const ul = document.createElement('ul'); ul.style.listStyle = 'none';
  const nb = document.createElement('li'); nb.className = 'row'; nb.tabIndex = 0; nb.textContent = '+ texto'; nb.onclick = () => newMemo(); ul.append(nb);
  for (const m of [...P.memos].reverse()) { const li = memoRow(m); if (m.id === S.text) li.classList.add('on'); ul.append(li); }
  list.append(ul);
  let m = byId(P.memos, S.text) || P.memos[P.memos.length - 1];
  if (!m) { sheet.innerHTML = '<button class="primary" style="margin:auto">Começar um texto</button>'; sheet.firstChild.onclick = () => newMemo(); }
  else {
    S.text = m.id;
    sheet.innerHTML = `<input placeholder="título"><textarea placeholder="escreva aqui"></textarea><div class="cites"></div><div class="foot"><span></span><button data-dl title="Baixar">${icon('export')}<b>Baixar</b></button><button data-net title="Ver no mapa">${icon('net')}<b>Ver no mapa</b></button><button data-del>Excluir</button></div>`;
    const t = sheet.querySelector('input'), x = sheet.querySelector('textarea'), foot = sheet.querySelector('span');
    t.value = m.title; x.value = m.text; x.dataset.id = m.id;
    const count = () => foot.textContent = `${targetName(m.target)} · ${x.value.trim().split(/\s+/).filter(Boolean).length} palavras`;
    count();
    const strip = sheet.querySelector('.cites'); citeStrip(strip, m.text);
    let timer;
    const save = () => { clearTimeout(timer); const cur = byId(P.memos, m.id); if (!cur || (cur.title === t.value && cur.text === x.value)) return; cur.title = t.value; cur.text = x.value; commit(false); renderBar(); };
    t.oninput = x.oninput = () => { citeStrip(strip, x.value); count(); clearTimeout(timer); timer = setTimeout(save, 150); };
    t.onblur = x.onblur = save;
    if (m.cited) x.title = m.cited;
    sheet.querySelector('[data-dl]').onclick = () => { save(); saveFile(safeName(memoName(byId(P.memos, m.id))) + '.md', `# ${t.value}\n\n${x.value}\n`, 'text/markdown'); };
    sheet.querySelector('[data-net]').onclick = () => { save(); seeNet('memo', m.id); };
    sheet.querySelector('[data-del]').onclick = () => { clearTimeout(timer); P.memos = P.memos.filter(o => o.id !== m.id); dropFromNets('memo', m.id); S.text = null; commit(); };
    if (pos && pos[0] === m.id) { x.setSelectionRange(pos[1], pos[2]); x.scrollTop = pos[3]; }
  }
  const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Código');
  sel.innerHTML = '<option value="">Todos os trechos</option>' + P.codes.map(c => `<option value="${c.id}">${esc(codePath(c))}</option>`).join('');
  sel.value = code(S.filter) ? S.filter : '';
  sel.onchange = () => { S.filter = sel.value; renderWrite(); };
  side.append(sel);
  const qs = code(S.filter) ? quotesOfCode(S.filter) : [...P.quotes].sort(orderQ);
  for (const q of qs) {
    const card = quoteCard(q);
    card.title = 'Clique para inserir no texto';
    if (P.memos.some(o => citedIn(o.text).includes(q))) { card.classList.add('used'); card.querySelector('.meta').insertAdjacentHTML('beforeend', '<span title="Já citado em um texto">✓ citado</span>'); }
    card.onmousedown = e => e.preventDefault();
    card.onclick = () => insertQuote(q.id);
    card.onkeydown = e => { if (e.key === 'Enter') insertQuote(q.id); };
    side.append(card);
  }
  if (!qs.length) side.insertAdjacentHTML('beforeend', '<p class="empty">Nenhum trecho ainda.</p>');
}
/** Cola o trecho, com a referência, onde está o cursor. */
function insertQuote(qid) {
  const x = $('#write textarea');
  if (!x) return toast('Comece um texto primeiro.');
  const before = x.value.slice(0, x.selectionStart), lead = before && !/\s$/.test(before) ? ' ' : '';
  x.setRangeText(lead + cite(quote(qid)) + ' ', x.selectionStart, x.selectionEnd, 'end');
  x.focus(); x.dispatchEvent(new Event('input'));
}

/* ---------- adicionar ao mapa: escolhe o tipo, depois clica ou arrasta ---------- */
const ADD = { type: 'code', term: '' };
const ADD_TYPES = { code: 'Códigos', quote: 'Trechos', doc: 'Documentos', memo: 'Notas' };
function addRows(type) {
  if (type === 'code') { const out = []; const walk = (p, d) => P.codes.filter(c => (c.parent || null) === p).forEach(c => { out.push({ id: c.id, label: c.name, color: c.color, depth: d }); walk(c.id, d + 1); }); walk(null, 0); return out; }
  if (type === 'quote') return [...P.quotes].sort(orderQ).map(q => ({ id: q.id, label: short(q.text, 70), tag: qid(q) }));
  if (type === 'doc') return P.docs.map(d => ({ id: d.id, label: baseName(d.name) }));
  return P.memos.map(m => ({ id: m.id, label: memoName(m) }));
}
function addPanel(list) {
  const head = document.createElement('li'); head.className = 'addhead';
  const pick = document.createElement('button'); pick.type = 'button'; pick.className = 'addtype'; pick.textContent = ADD_TYPES[ADD.type];
  pick.onclick = e => { e.stopPropagation(); const r = pick.getBoundingClientRect(); openMenu(r.left, r.bottom + 4, Object.entries(ADD_TYPES).map(([t, label]) => [(t === ADD.type ? '✓ ' : '') + label, () => { ADD.type = t; ADD.term = ''; renderNetSpace(); }])); };
  head.append(pick); list.append(head);
  const rows = addRows(ADD.type), box = document.createElement('ul'); box.className = 'addlist';
  const draw = () => {
    box.innerHTML = '';
    for (const o of rows.filter(o => fold((o.tag || '') + ' ' + o.label).includes(fold(ADD.term)))) {
      const item = [{ type: ADD.type, id: o.id }];
      const li = row(`${o.color ? `<span class="dot" style="background:${o.color}"></span>` : ''}${o.tag ? `<b>${o.tag}</b>` : ''}<span class="t" title="${esc(o.label)}">${esc(o.label)}</span>`, () => bring(item),
        ADD.type === 'code' ? (x, y) => openMenu(x, y, [['Trazer com os trechos', () => bring([...item, ...quotesOfCode(o.id).map(q => ({ type: 'quote', id: q.id }))])]]) : null);
      if (o.depth) li.style.paddingLeft = 8 + o.depth * 16 + 'px';
      if (ADD.type === 'quote') li.classList.add('two');
      if (net().items.some(i => i.id === o.id)) li.classList.add('used');
      drag(li, ADD.type, o.id); box.append(li);
    }
    if (!box.firstChild) box.innerHTML = '<li class="empty">Nada aqui ainda.</li>';
  };
  if (rows.length > 8) {
    const li = document.createElement('li'), f = document.createElement('input'); f.className = 'addfind'; f.placeholder = 'filtrar'; f.value = ADD.term; f.setAttribute('aria-label', 'Filtrar');
    f.oninput = () => { ADD.term = f.value; draw(); }; li.append(f); list.append(li);
  }
  draw(); const wrap = document.createElement('li'); wrap.append(box); list.append(wrap);
  if (rows.some(o => !net().items.some(i => i.id === o.id))) {
    const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.className = 'addall'; b.textContent = 'trazer todos';
    b.onclick = () => bring(rows.map(o => ({ type: ADD.type, id: o.id }))); li.append(b); list.append(li);
  }
}
