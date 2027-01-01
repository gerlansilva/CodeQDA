'use strict';
/* Códigos, memos, listas, menus e o Índice */
function addCode(name, parent = null) {
  name = name.trim();
  const same = P.codes.find(c => fold(c.name) === fold(name) && c.parent === parent);
  if (same) return same;
  const elsewhere = !parent && P.codes.find(c => fold(c.name) === fold(name));
  if (elsewhere) return elsewhere;
  const c = { id: uid(), name, parent, color: parent ? code(parent).color : COLORS[P.codes.filter(c => !c.parent).length % COLORS.length] };
  P.codes.push(c); return c;
}
function applyCode(qid, cid) { S.lastCode = cid; if (!P.links.some(l => l.quote === qid && l.code === cid)) P.links.push({ quote: qid, code: cid }); }
function codePath(c) { return c.parent ? codePath(code(c.parent)) + ' › ' + c.name : c.name; }
const codeOptions = (skip = []) => P.codes.filter(c => !skip.includes(c.id)).map(c => ({ label: codePath(c), value: c.id }));
function codePicker(x, y, done, skip) {
  picker(x, y, { options: codeOptions(skip), placeholder: 'código', onPick: done, onNew: n => done(addCode(n).id) });
}
async function newCode(parent = null) {
  const n = await ask(parent ? `Subcódigo de ${code(parent).name}` : 'Novo código');
  if (n?.trim()) { addCode(n, parent); commit(); }
}
async function defineCode(id) {
  const c = code(id), t = await modal(`Definição de “${c.name}”`, `<textarea placeholder="o que este código reúne, o que fica de fora">${esc(c.def || '')}</textarea>`, 'Guardar');
  if (t !== null) { c.def = t.trim(); commit(); }
}
async function renameCode(id) {
  const c = code(id), n = (await ask('Renomear código', c.name))?.trim();
  if (!n || n === c.name) return;
  const other = P.codes.find(o => o.id !== id && fold(o.name) === fold(n));
  if (other && await sure('Nome repetido', `Já existe o código “${other.name}”. Juntar os dois?`, 'Juntar')) return mergeCodes(id, other.id);
  if (other) return;
  c.name = n; commit();
}
function mergeCodes(from, into) {
  if (descendants(from).includes(into)) code(into).parent = code(from).parent;
  for (const l of P.links) if (l.code === from) l.code = into;
  for (const l of P.links) if (l.code === into && l.rel) for (const m of P.links) if (m.quote === l.quote && m.code === into) m.rel ||= l.rel;
  for (const l of P.links) if (l.code === into && l.contra) for (const m of P.links) if (m.quote === l.quote && m.code === into) m.contra = l.contra;
  P.links = P.links.filter((l, i) => P.links.findIndex(m => m.quote === l.quote && m.code === l.code) === i);
  for (const c of P.codes) if (c.parent === from) c.parent = into;
  // o comentário do código absorvido entra no campo de comentário do que fica
  const kept = memosOf('code', into)[0], gone = memosOf('code', from)[0];
  if (kept && gone) {
    kept.text = [kept.text, gone.text && `De “${code(from).name}”: ${gone.text}`].filter(Boolean).join('\n\n');
    kept.title ||= gone.title;
    P.memos = P.memos.filter(m => m !== gone);
    for (const n of P.nets) {
      if (n.items.some(i => i.id === kept.id)) n.items = n.items.filter(i => i.id !== gone.id);
      else for (const i of n.items) if (i.id === gone.id) i.id = kept.id;
    }
  }
  for (const m of P.memos) if (m.target?.type === 'code' && m.target.id === from) m.target.id = into;
  for (const g of P.groups) if (g.codes.includes(from)) g.codes = [...new Set(g.codes.map(c => c === from ? into : c))];
  for (const r of P.relations) { if (r.from === from) r.from = into; if (r.to === from) r.to = into; }
  P.relations = P.relations.filter(r => r.from !== r.to);
  const a = code(from), b = code(into);
  if (a?.def) b.def = [b.def, a.def].filter(Boolean).join('\n');
  P.codes = P.codes.filter(c => c.id !== from);
  for (const n of P.nets) {
    const has = n.items.some(i => i.id === into);
    n.items = n.items.filter(i => i.id !== from || !has);
    for (const i of n.items) if (i.id === from) i.id = into;
    if (n.focus === from) n.focus = into;
  }
  S.picked.delete(from);
  if (S.drawer?.id === from) S.drawer.id = into;
  commit();
}
/** Põe um código dentro de outro (ou tira, com parent nulo). Soltar o principal num subcódigo dele inverte os dois. */
function nestCode(id, parent) {
  const c = code(id);
  if (!c || id === parent || (c.parent || null) === parent) return;
  if (parent && descendants(id).includes(parent)) code(parent).parent = c.parent;
  c.parent = parent; commit();
  toast(parent ? `“${short(c.name, 30)}” agora é subcódigo de “${short(code(parent).name, 30)}”` : `“${short(c.name, 30)}” agora é um código principal`);
}
/** Código sendo arrastado (o navegador não deixa ler o conteúdo antes de soltar). */
let dragged = null;
const dragCode = e => e.dataTransfer.types.includes('text/codeqda') && dragged && code(dragged);
/** Faz de um elemento um destino: soltar um código ali o coloca dentro de `parent`. */
function codeTarget(el, parent) {
  el.addEventListener('dragover', e => {
    const c = dragCode(e);
    if (!c || c.id === parent || (parent === null && !c.parent)) return;
    e.preventDefault(); e.stopPropagation(); el.classList.add('into');
  });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('into'); });
  el.addEventListener('drop', e => {
    const c = dragCode(e); el.classList.remove('into');
    if (!c) return;
    e.preventDefault(); e.stopPropagation(); endDrag(); nestCode(c.id, parent);
  });
}
function endDrag() { dragged = null; $$('.unnest,.into').forEach(x => x.classList.remove('unnest', 'into')); }
function deleteCode(id) {
  const c = code(id);
  for (const s of P.codes) if (s.parent === id) s.parent = c.parent;
  P.links = P.links.filter(l => l.code !== id);
  P.relations = P.relations.filter(r => r.from !== id && r.to !== id);
  P.codes = P.codes.filter(x => x.id !== id);
  for (const g of P.groups) g.codes = g.codes.filter(c => c !== id);
  for (const m of P.memos) if (m.target?.type === 'code' && m.target.id === id) m.target = null;
  dropFromNets('code', id); S.picked.delete(id);
  if (S.drawer?.kind === 'code' && S.drawer.id === id) S.drawer = null;
  commit(); toast('Código excluído; os trechos continuam. Desfazer: Ctrl+Z');
}
function deleteQuote(id) {
  const q = quote(id);
  for (const m of memosOf('quote', id)) { m.target = null; m.cited = cite(q); }
  P.quotes = P.quotes.filter(x => x.id !== id);
  P.links = P.links.filter(l => l.quote !== id);
  dropFromNets('quote', id);
  if (S.drawer?.kind === 'quote' && S.drawer.id === id) S.drawer = null;
  commit();
}
async function deleteDoc(id) {
  const d = doc(id), n = P.quotes.filter(q => q.doc === id).length;
  if (!await sure('Excluir documento', `“${d.name}” e ${n} trecho(s) serão excluídos.`, 'Excluir')) return;
  P.quotes.filter(q => q.doc === id).map(q => q.id).forEach(q => {
    for (const m of memosOf('quote', q)) { m.target = null; m.cited = cite(quote(q)); }
    P.links = P.links.filter(l => l.quote !== q); dropFromNets('quote', q);
  });
  P.quotes = P.quotes.filter(q => q.doc !== id);
  for (const m of P.memos) if (m.target?.type === 'doc' && m.target.id === id) m.target = null;
  P.docs = P.docs.filter(x => x.id !== id);
  if (S.doc === id) { S.doc = P.docs[0]?.id || null; S.rendered = null; }
  if (S.drawer?.id === id) S.drawer = null;
  commit();
}
async function renameDoc(id) { const d = doc(id), n = (await ask('Renomear documento', d.name))?.trim(); if (n) { d.name = n; commit(); } }

/* ---------- memos ---------- */
function newMemo(target = null) {
  const m = { id: uid(), title: '', text: '', target, created: Date.now() };
  P.memos.push(m); S.text = m.id; commit(); openMemo(m.id);
}
/** Em Escrever o memo abre na folha; nos outros espaços, ao lado. */
function openMemo(id) { if (S.mode === 'write') { S.text = id; refresh().then(() => $('#write textarea')?.focus()); } else showDrawer({ kind: 'memo', id }); }
function annotate(qid) { if (S.mode === 'write') return memoFor('quote', qid); showDrawer({ kind: 'quote', id: qid }); focusComment(); }
function memoFor(type, id) {
  if (S.mode !== 'write') { showDrawer({ kind: type === 'doc' ? 'docInfo' : type, id }); return focusComment(); }
  const m = memosOf(type, id)[0]; if (m) openMemo(m.id); else newMemo({ type, id });
}
function targetName(t) {
  if (!t) return 'Projeto';
  if (t.type === 'code') return 'Código: ' + (code(t.id)?.name || '?');
  if (t.type === 'doc') return 'Documento: ' + (doc(t.id)?.name || '?');
  return 'Trecho: ' + short(quote(t.id)?.text || '?', 80);
}

/* ---------- menus ---------- */
function quoteMenu(x, y, id) {
  openMenu(x, y, [
    ...(S.mode === 'write' ? [['Inserir no texto', () => insertQuote(id)]] : []),
    ['Ver códigos', () => showDrawer({ kind: 'quote', id })],
    ['Codificar…', (x, y) => tagQuote(x, y, id)],
    ['Comentar', () => annotate(id)],
    ['Dar um nome ao trecho…', async () => { const q = quote(id), t = await ask('Nome do trecho', q.title || ''); if (t !== null) { q.title = t.trim(); commit(); } }],
    ['Ver no mapa', () => seeNet('quote', id)],
    ['Abrir no documento', () => goTo(id)],
    ['Copiar com referência', () => copyText(cite(quote(id)))],
    ...codesOf(id).map(c => [linkOf(id, c.id).contra ? `Deixa de tensionar “${short(c.name, 26)}”` : `Contraponto a “${short(c.name, 26)}”`, () => toggleContra(id, c.id)]),
    ...codesOf(id).map(c => [`Tirar o código “${short(c.name, 30)}”`, () => { P.links = P.links.filter(l => !(l.quote === id && l.code === c.id)); commit(); }]),
    '-', ['Excluir trecho', () => deleteQuote(id), true],
  ]);
}
function codeMenu(x, y, id) {
  openMenu(x, y, [
    ['Ver trechos', () => showDrawer({ kind: 'code', id })],
    ['Ver no mapa', () => seeNet('code', id)],
    ['Definição…', () => defineCode(id)],
    ['Comentar', () => memoFor('code', id)],
    ['Cor', (x, y) => colorMenu(x, y, id)],
    ['Grupos…', (x, y) => groupPicker(x, y, [id])],
    ['Novo subcódigo', () => newCode(id)],
    ['Renomear', () => renameCode(id)],
    ['Mover para dentro de…', (x, y) => picker(x, y, { placeholder: 'código principal', options: [{ label: '(nenhum)', value: null }, ...codeOptions(descendants(id))], onPick: p => { code(id).parent = p; commit(); } })],
    ['Separar em outro código…', () => splitCode(id)],
    ['Juntar com…', (x, y) => picker(x, y, { placeholder: 'juntar em', options: codeOptions([id]), onPick: to => mergeCodes(id, to) })],
    '-', ['Excluir código', () => deleteCode(id), true],
  ]);
}
function colorMenu(x, y, id) { openMenu(x, y, [{ el: swatches(id, closeMenu) }]); }
function docMenu(x, y, id) {
  openMenu(x, y, [
    ['Ver códigos', () => showDrawer({ kind: 'docCodes', id })],
    ['Ver trechos', () => showDrawer({ kind: 'docQuotes', id })],
    ['Ver no mapa', () => seeNet('doc', id)],
    ['Comentar', () => memoFor('doc', id)],
    ['Dados (autor, ano, participante)…', () => docData(id)],
    ['Renomear', () => renameDoc(id)],
    '-', ['Excluir documento', () => deleteDoc(id), true],
  ]);
}

/* ---------- barras laterais ---------- */
function row(html, onClick, onMenu) {
  const li = document.createElement('li'); li.className = 'row'; li.tabIndex = 0;
  li.innerHTML = html + '<button class="more" aria-label="Opções">⋯</button>';
  li.onclick = e => {
    if (e.target.closest('.more')) { e.stopPropagation(); const r = e.target.getBoundingClientRect(); onMenu(r.left, r.bottom); }
    else onClick(e);
  };
  li.onkeydown = e => { if (e.key === 'Enter' && e.target === li) onClick(e); };
  li.oncontextmenu = e => { e.preventDefault(); onMenu(e.clientX, e.clientY); };
  return li;
}
/* abas: só os documentos que a pessoa abriu (a lista completa fica em Material) */
const TABS_KEY = 'codeqda.tabs';
const tabsLoad = () => { try { return JSON.parse(localStorage.getItem(TABS_KEY)) || {}; } catch (e) { return {}; } };
const startDoc = () => { const sv = tabsLoad()[P.id]; return (doc(sv?.on) ? sv.on : sv?.open?.find(id => doc(id))) || P.docs[0]?.id || null; };   // reabre onde a pessoa parou
function openTabs() {
  if (S.openFor !== P.id) { S.openFor = P.id; S.open = tabsLoad()[P.id]?.open || []; }
  S.open = S.open.filter(id => doc(id));
  if (S.doc && doc(S.doc) && !S.open.includes(S.doc)) S.open.push(S.doc);
  try { const all = tabsLoad(); all[P.id] = { open: S.open, on: S.doc }; localStorage.setItem(TABS_KEY, JSON.stringify(all)); } catch (e) {}
  return S.open;
}
function closeTab(id) {
  const i = S.open.indexOf(id); if (i < 0 || S.open.length < 2) return;
  S.open.splice(i, 1);
  if (S.doc === id) { S.doc = S.open[Math.min(i, S.open.length - 1)]; S.rendered = null; }
  refresh();
}
function renderSide() {
  const dl = $('#docList'); dl.innerHTML = '';
  for (const id of openTabs()) {
    const d = doc(id);
    const li = row(`<span class="t" title="${esc(d.name)}">${esc(baseName(d.name))}</span><span class="c">${P.quotes.filter(q => q.doc === d.id).length || ''}</span>`,
      () => { if (S.doc !== d.id) { S.doc = d.id; S.rendered = null; } refresh(); }, (x, y) => docMenu(x, y, d.id));
    if (S.doc === d.id) li.classList.add('on');
    if (S.open.length > 1) {
      const x = document.createElement('button'); x.className = 'x'; x.title = 'Fechar'; x.setAttribute('aria-label', 'Fechar documento'); x.innerHTML = icon('x');
      x.onclick = e => { e.stopPropagation(); closeTab(d.id); };
      li.onauxclick = e => { if (e.button === 1) { e.preventDefault(); closeTab(d.id); } };
      li.insertBefore(x, li.querySelector('.more'));
    }
    drag(li, 'doc', d.id); dl.append(li);
  }
  const cl = $('#codeList'); cl.innerHTML = '';
  const group = byId(P.groups, S.group);
  // dentro de um grupo não há hierarquia: só os códigos que pertencem a ele
  const walk = (parent, depth) => {
    for (const c of P.codes.filter(c => group ? group.codes.includes(c.id) : c.parent === parent).sort((a, b) => a.name.localeCompare(b.name, 'pt'))) {
      const li = row(`<span class="dot" style="background:${c.color}"></span><span class="t" title="${esc(c.name)}">${esc(c.name)}</span><span class="c">${quotesOfCode(c.id).length || ''}</span>`,
        e => {
          const sel = readSelection();   // com texto selecionado, um clique no código já codifica
          if (sel) { applyCode(ensureQuote(sel).id, c.id); endSelection(); return commit(); }
          if (e.ctrlKey || e.metaKey) { S.picked.has(c.id) ? S.picked.delete(c.id) : S.picked.add(c.id); if (S.picked.size > 1) return showDrawer({ kind: 'both' }); return refresh(); }
          S.picked = new Set([c.id]); showDrawer({ kind: 'code', id: c.id });
        }, (x, y) => codeMenu(x, y, c.id));
      li.querySelector('.dot').onclick = e => { e.stopPropagation(); colorMenu(e.clientX - 220, e.clientY + 8, c.id); };
      li.querySelector('.dot').title = 'Trocar a cor';
      li.onmousedown = e => { if (!getSelection().isCollapsed) e.preventDefault(); };
      li.style.paddingLeft = 8 + depth * 18 + 'px';
      if (S.picked.has(c.id)) li.classList.add('on');
      drag(li, 'code', c.id); codeTarget(li, c.id); cl.append(li); if (!group) walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  if (!P.codes.length) cl.innerHTML = '<li class="empty">Selecione um texto e codifique.</li>';
  renderGroups();
  renderNavigator();
}
/* ---------- grupos: conjuntos de códigos, sem hierarquia ---------- */
function toggleInGroup(gid, ids) {
  const g = byId(P.groups, gid), all = ids.every(i => g.codes.includes(i));
  g.codes = all ? g.codes.filter(i => !ids.includes(i)) : [...new Set([...g.codes, ...ids])];
  commit();
  toast(`${ids.length > 1 ? ids.length + ' códigos' : '“' + short(code(ids[0]).name, 30) + '”'} ${all ? 'fora do' : 'no'} grupo “${short(g.name, 30)}”`);
}
function newGroup(name, ids = []) {
  name = name?.trim();
  if (!name) return;
  let g = P.groups.find(g => fold(g.name) === fold(name));
  if (!g) P.groups.push(g = { id: uid(), name, codes: [] });
  g.codes = [...new Set([...g.codes, ...ids])];
  commit();
}
function groupPicker(x, y, ids) {
  picker(x, y, {
    placeholder: 'grupo (novo ou existente)',
    options: P.groups.map(g => ({ label: (ids.every(i => g.codes.includes(i)) ? '✓ ' : '') + g.name, value: g.id })),
    onPick: g => toggleInGroup(g, ids), onNew: n => newGroup(n, ids),
  });
}
function groupMenu(x, y, id) {
  const g = byId(P.groups, id);
  openMenu(x, y, [
    ['Criar mapa com os códigos', () => g.codes.length ? createNet({ title: g.name, items: g.codes.map(c => ({ type: 'code', id: c })) }) : toast('O grupo está vazio.')],
    ['Renomear', async () => { const n = (await ask('Renomear grupo', g.name))?.trim(); if (n) { g.name = n; commit(); } }],
    '-', ['Excluir grupo', () => { P.groups = P.groups.filter(o => o !== g); if (S.group === id) S.group = null; commit(); toast('Grupo excluído; os códigos continuam.'); }, true],
  ]);
}
function renderGroups() {
  const ul = $('#groupList'); ul.innerHTML = '';
  ul.closest('section').hidden = !P.groups.length;
  for (const g of [...P.groups].sort((a, b) => a.name.localeCompare(b.name, 'pt'))) {
    const li = row(`${icon('category')}<span class="t" title="${esc(g.name)}">${esc(g.name)}</span><span class="c">${g.codes.length || ''}</span>`,
      () => { S.group = S.group === g.id ? null : g.id; renderSide(); }, (x, y) => groupMenu(x, y, g.id));
    if (S.group === g.id) li.classList.add('on');
    li.addEventListener('dragover', e => { if (dragCode(e)) { e.preventDefault(); e.stopPropagation(); li.classList.add('into'); } });
    li.addEventListener('dragleave', e => { if (!li.contains(e.relatedTarget)) li.classList.remove('into'); });
    li.addEventListener('drop', e => {
      const c = dragCode(e);
      if (!c) return;
      e.preventDefault(); e.stopPropagation(); endDrag();
      if (!g.codes.includes(c.id)) toggleInGroup(g.id, [c.id]);
    });
    ul.append(li);
  }
}
function drag(el, type, id) {
  el.draggable = true;
  el.ondragstart = e => {
    e.stopPropagation(); e.dataTransfer.setData('text/codeqda', JSON.stringify({ type, id }));
    if (type !== 'code') return;
    dragged = id;
    // um subcódigo em movimento mostra onde soltar para voltar a ser principal
    if (code(id).parent) setTimeout(() => dragged && $('#codeList').classList.add('unnest'));
  };
  el.ondragend = endDrag;
}

/* ---------- painel direito ---------- */
function showDrawer(d) { S.drawer = d; S.panelOff = false; renderDrawer(); renderSide(); layout(); if (S.mode === 'doc') renderDoc(); else if (S.mode === 'net') requestAnimationFrame(fit); }
function closeDrawer() { document.activeElement?.blur?.(); if (!S.drawer) S.panelOff = true; S.drawer = null; S.picked.clear(); $('#search').value = ''; refresh(); }
function togglePanel() { if ($('#drawer').hidden) { S.panelOff = false; if (!S.drawer && S.doc) S.drawer = { kind: 'docInfo', id: S.doc }; } else { S.panelOff = true; S.drawer = null; } refresh(); }
/** Sem nada escolhido, o painel mostra o documento aberto. */
const panelState = () => S.drawer || (S.mode === 'doc' && !S.panelOff && doc(S.doc) && innerWidth > 1000 ? { kind: 'docInfo', id: S.doc } : null);
function focusComment() { if ($('#drawer').hidden) renderDrawer(); $('#cm')?.focus(); }
/** Campo fixo: o comentário é o primeiro memo ligado ao item, por isso entra na exportação e na rede. */
function commentBox(type, id) {
  const exists = () => (type === 'code' ? code(id) : type === 'quote' ? quote(id) : doc(id));
  const f = document.createElement('footer'); f.className = 'cm';
  f.innerHTML = `<label for="cm">Comentário ${type === 'doc' ? 'do documento' : type === 'code' ? 'do código' : 'do trecho'}</label><textarea id="cm" placeholder="escreva aqui"></textarea><div><span class="st" role="status"></span><button type="button" disabled>Salvar</button></div>`;
  const x = f.querySelector('textarea'), b = f.querySelector('button'), st = f.querySelector('.st');
  x.value = memosOf(type, id)[0]?.text || '';
  let timer;
  const save = () => {
    clearTimeout(timer);
    if (!exists()) return;
    let m = memosOf(type, id)[0];
    const v = x.value;
    if (v === (m?.text || '') || (!m && !v.trim())) return;
    if (!m) P.memos.push(m = { id: uid(), title: '', text: v, target: { type, id }, created: Date.now() });
    else if (!v.trim() && !m.title) { P.memos = P.memos.filter(o => o !== m); dropFromNets('memo', m.id); }
    else m.text = v;
    commit(false); renderSide(); if (S.mode === 'doc') paintMarks();
    b.disabled = true; st.textContent = 'Salvo';
  };
  x.oninput = () => { b.disabled = false; st.textContent = ''; clearTimeout(timer); timer = setTimeout(save, 900); };
  x.onblur = save;
  x.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); } };
  b.onclick = save;
  $('#drawer').append(f);
}
function quoteCard(q, mark) {
  const el = document.createElement('div'); el.className = 'card'; el.tabIndex = 0;
  const text = mark ? markText(q.text, mark) : esc(q.text);
  el.innerHTML = (q.title ? `<strong class="qt">${esc(q.title)}</strong>` : '') + (q.area ? `<img src="${q.img}" alt="${esc(q.text)}">` : `<p>${text}</p>`) + `<div class="meta"><b>${qid(q)}</b>${codesOf(q.id).map(c => `<span class="chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>`).join('')}<span>${place(q)}</span></div>` +
    memosOf('quote', q.id).filter(m => m.text || m.title).map(m => `<div class="note">${esc(m.text || m.title)}</div>`).join('');
  el.onclick = () => goTo(q.id);
  el.onkeydown = e => { if (e.key === 'Enter') goTo(q.id); };
  el.oncontextmenu = e => { e.preventDefault(); quoteMenu(e.clientX, e.clientY, q.id); };
  drag(el, 'quote', q.id);
  return el;
}
function markText(text, term) {
  // posições no texto sem acentos correspondem ao original letra a letra
  const plain = [...text].map(ch => fold(ch)[0] || ch).join(''), i = plain.indexOf(fold(term));
  return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + term.length)) + '</mark>' + esc(text.slice(i + term.length));
}
function groupByDoc(body, qs) {
  let last = null;
  for (const q of qs) {
    if (q.doc !== last) { last = q.doc; const h = document.createElement('h4'); h.textContent = baseName(doc(q.doc).name); body.append(h); }
    body.append(quoteCard(q));
  }
  if (!qs.length) body.insertAdjacentHTML('beforeend', '<p class="empty">Nenhum trecho.</p>');
}
function frame(title, buttons = []) {
  const d = $('#drawer'); d.innerHTML = ''; d.classList.remove('q');
  const h = document.createElement('header');
  h.innerHTML = `<h3 title="${esc(title)}">${esc(title)}</h3>`;
  for (const [ic, label, fn] of [...buttons, ['x', 'Fechar', closeDrawer]]) {
    const b = document.createElement('button'); b.innerHTML = icon(ic); b.title = label; b.setAttribute('aria-label', label);
    b.onclick = fn; h.append(b);
  }
  const body = document.createElement('div'); body.className = 'body';
  d.append(h, body); d.hidden = false;
  return body;
}
const copyAll = qs => ['copy', 'Copiar tudo com referências', () => copyText(qs.map(cite).join('\n\n'))];
function renderDrawer() {
  const s = panelState(), d = $('#drawer');
  const gone = s && ((s.kind === 'code' && !code(s.id)) || (s.kind === 'quote' && !quote(s.id)) || (s.kind === 'memo' && !byId(P.memos, s.id)) || (s.kind.startsWith('doc') && !doc(s.id)));
  if (!s || gone) { S.drawer = null; d.hidden = true; d.innerHTML = ''; toolsState(); return; }
  if (s.kind === 'docInfo') {
    const body = frame('Documento', [['net', 'Ver no mapa', () => seeNet('doc', s.id)]]);
    const qs = P.quotes.filter(q => q.doc === s.id), used = new Map();
    for (const q of qs) for (const c of codesOf(q.id)) used.set(c, (used.get(c) || 0) + 1);
    body.insertAdjacentHTML('beforeend', `<p class="dname">${esc(baseName(doc(s.id).name))}</p>`);
    body.append(row(`<span class="t">Trechos</span><span class="c">${qs.length}</span>`, () => showDrawer({ kind: 'docQuotes', id: s.id })));
    body.insertAdjacentHTML('beforeend', '<h4>Códigos neste documento</h4>');
    for (const [c, n] of [...used].sort((a, b) => b[1] - a[1])) body.append(row(`<span class="dot" style="background:${c.color}"></span><span class="t">${esc(c.name)}</span><span class="c">${n}</span>`, () => showDrawer({ kind: 'code', id: c.id }), (x, y) => codeMenu(x, y, c.id)));
    if (!used.size) body.insertAdjacentHTML('beforeend', '<p class="empty">Selecione um trecho para codificar.</p>');
  } else if (s.kind === 'cell' && code(s.id)) {
    const qs = inCell(s.id, s.doc);
    groupByDoc(frame(codePath(code(s.id)), [copyAll(qs)]), qs);
  } else if (s.kind === 'code') {
    const qs = quotesOfCode(s.id);
    const body = frame(codePath(code(s.id)), [['net', 'Ver no mapa', () => seeNet('code', s.id)], copyAll(qs)]);
    const def = document.createElement('button'); def.className = 'def'; def.textContent = code(s.id).def || '+ definição'; def.onclick = () => defineCode(s.id); body.append(def);
    for (const m of memosOf('code', s.id).slice(1).filter(m => m.text)) body.insertAdjacentHTML('beforeend', `<div class="note">${esc(m.text)}</div>`);
    groupByDoc(body, qs);
  } else if (s.kind === 'both') {
    const ids = [...S.picked].filter(code);
    const qs = P.quotes.filter(q => ids.every(c => quotesOfCode(c).some(x => overlaps(x, q)))).sort(orderQ);
    groupByDoc(frame('Com todos: ' + ids.map(i => code(i).name).join(' + '), [copyAll(qs)]), qs);
  } else if (s.kind === 'docQuotes') {
    const qs = P.quotes.filter(q => q.doc === s.id).sort(orderQ);
    groupByDoc(frame('Trechos', [['net', 'Ver no mapa', () => seeNet('doc', s.id)], copyAll(qs)]), qs);
  } else if (s.kind === 'docCodes') {
    const body = frame('Códigos do documento', [['net', 'Ver no mapa', () => seeNet('doc', s.id)]]);
    const counts = new Map();
    for (const q of P.quotes.filter(q => q.doc === s.id)) for (const c of codesOf(q.id)) counts.set(c, (counts.get(c) || 0) + 1);
    body.insertAdjacentHTML('beforeend', `<h4>${esc(baseName(doc(s.id).name))}</h4>`);
    for (const [c, n] of [...counts].sort((a, b) => b[1] - a[1])) body.append(row(`<span class="dot" style="background:${c.color}"></span><span class="t">${esc(c.name)}</span><span class="c">${n}</span>`, () => showDrawer({ kind: 'code', id: c.id }), (x, y) => codeMenu(x, y, c.id)));
    if (!counts.size) body.insertAdjacentHTML('beforeend', '<p class="empty">Nenhum código.</p>');
  } else if (s.kind === 'quote') {
    const q = quote(s.id), body = frame('Trecho', [['tag', 'Codificar', e => tagQuote(e.clientX - 260, e.clientY + 10, q.id)], ['net', 'Ver no mapa', () => seeNet('quote', q.id)]]);
    // só o essencial: o trecho, de onde veio, os códigos; o comentário fica no rodapé
    body.parentNode.querySelector('h3').textContent = 'Trecho ' + qid(q);
    body.parentNode.classList.add('q');
    body.append(quoteCard(q)); body.querySelector('.card .note')?.remove(); body.querySelector('.card .meta').textContent = `${baseName(doc(q.doc).name)} · ${place(q)}`; quoteCodes(body, q);
    if (S.mode !== 'doc') quoteContext(body, q);   // no documento o contexto já está na página
  } else if (s.kind === 'memo') {
    const m = byId(P.memos, s.id);
    const body = frame('Nota', [['net', 'Ver no mapa', () => seeNet('memo', m.id)]]);
    body.innerHTML = `<h4>${esc(targetName(m.target))}</h4>${m.cited ? `<div class="note">${esc(m.cited)}</div>` : ''}<input class="title" placeholder="título"><textarea placeholder="escreva aqui"></textarea><p style="margin-top:8px"><button data-del>Excluir nota</button></p>`;
    const t = body.querySelector('input'), x = body.querySelector('textarea');
    t.value = m.title; x.value = m.text;
    let timer;
    const save = () => { clearTimeout(timer); const cur = byId(P.memos, s.id); if (!cur || (cur.title === t.value && cur.text === x.value)) return; cur.title = t.value; cur.text = x.value; commit(false); };
    t.oninput = x.oninput = () => { clearTimeout(timer); timer = setTimeout(save, 400); };
    t.onblur = x.onblur = () => { save(); if (S.mode === 'net') renderNet(); };
    if (m.target?.type === 'quote' && quote(m.target.id)) { const h = body.querySelector('h4'); h.style.cursor = 'pointer'; h.onclick = () => goTo(m.target.id); }
    body.querySelector('[data-del]').onclick = () => { P.memos = P.memos.filter(o => o.id !== m.id); dropFromNets('memo', m.id); S.drawer = null; commit(); };
    if (!m.text && !m.title) x.focus();
  } else if (s.kind === 'search') {
    searchAll(frame('Busca'), s.term);
  }
  if (s.kind === 'code' || s.kind === 'quote') commentBox(s.kind, s.id);
  else if (s.kind === 'docInfo') commentBox('doc', s.id);
  toolsState();
}
const memoName = m => m.title || short(m.text, 60) || '(sem título)';
const memoRow = m => row(`<span class="t">${esc(memoName(m))}</span>`, () => openMemo(m.id), (a, b) => openMenu(a, b, [['Abrir', () => openMemo(m.id)], ['Ver no mapa', () => seeNet('memo', m.id)], '-', ['Excluir nota', () => removeMany('memo', [m.id]), true]]));
let searchToken = 0;
async function searchAll(body, term) {
  const token = ++searchToken, t = fold(term), has = s => fold(s).includes(t);
  const section = name => body.insertAdjacentHTML('beforeend', `<h4>${name}</h4>`);
  const cs = P.codes.filter(c => has(c.name));
  if (cs.length) { section('Códigos'); for (const c of cs) body.append(row(`<span class="dot" style="background:${c.color}"></span><span class="t">${esc(codePath(c))}</span>`, () => showDrawer({ kind: 'code', id: c.id }), (a, b) => codeMenu(a, b, c.id))); }
  const ms = P.memos.filter(m => has(m.title + ' ' + m.text));
  if (ms.length) { section('Caderno'); ms.forEach(m => body.append(memoRow(m))); }
  let total = 0;
  for (const d of P.docs) {
    const pages = TEXT[d.id] || (TEXT[d.id] = await get('text', d.id));
    if (token !== searchToken) return;
    const hits = [];
    pages?.forEach((pg, p) => {
      // sem acentos e com quebras de linha como espaço, mantendo as posições
      const plain = [...pg.text].map(ch => ch === '\n' ? ' ' : (ch.length === 1 ? fold(ch)[0] || ch : ch)).join('');
      for (let i = plain.indexOf(t); i >= 0 && hits.length < 200; i = plain.indexOf(t, i + t.length)) hits.push({ p, i });
    });
    if (!hits.length) continue;
    total += hits.length; section(`${esc(d.name)} · ${hits.length}`);
    for (const h of hits) {
      const tx = pages[h.p].text, el = document.createElement('div'); el.className = 'card';
      el.innerHTML = `<p>…${esc(tx.slice(Math.max(0, h.i - 50), h.i))}<mark>${esc(tx.slice(h.i, h.i + term.length))}</mark>${esc(tx.slice(h.i + term.length, h.i + term.length + 60))}…</p><div class="meta">p. ${h.p + 1}</div>`;
      el.onclick = () => goToText(d.id, h.p, h.i, term.length);
      el.oncontextmenu = e => { e.preventDefault(); openMenu(e.clientX, e.clientY, [['Abrir no documento', () => goToText(d.id, h.p, h.i, term.length)], ['Copiar', () => copyText(tx.slice(Math.max(0, h.i - 50), h.i + term.length + 60).replace(/\s+/g, ' '))]]); };
      body.append(el);
    }
  }
  if (!total && !cs.length && !ms.length) body.innerHTML = '<p class="empty">Nada encontrado.</p>';
}
/** Vai até uma ocorrência da busca e deixa o texto selecionado, pronto para codificar. */
async function goToText(docId, p, i, len) {
  S.mode = 'doc';
  if (S.doc !== docId) { S.doc = docId; S.rendered = null; }
  await refresh();
  const page = $(`#viewer .page[data-p="${p}"]`); if (!page) return;
  let a, b;
  for (const sp of page.querySelectorAll('span[data-o]')) {
    const o = +sp.dataset.o, n = sp.textContent.length;
    if (!a && i < o + n) a = [sp.firstChild, Math.max(0, i - o)];
    if (o < i + len) b = [sp.firstChild, Math.min(n, i + len - o)];
  }
  if (!a || !b) return;
  a[0].parentNode.scrollIntoView({ block: 'center' });
  getSelection().setBaseAndExtent(a[0], a[1], b[0], b[1]);
  showSelbar();
}

/** Do traço de coocorrência na rede: os trechos que têm os dois códigos. */
function showDrawerBoth(a, b) { S.picked = new Set([a, b]); showDrawer({ kind: 'both' }); }

/** Documentos, memos e redes no navegador; os códigos são desenhados em renderSide. */
function renderNavigator() {
  const fill = (id, items) => { const ul = $(id); ul.innerHTML = ''; ul.append(...items); ul.closest('section').querySelector('small').textContent = items.length || ''; };
  fill('#navDocs', P.docs.map(d => {
    const li = row(`${icon('doc')}<span class="t" title="${esc(d.name)}">${esc(baseName(d.name))}</span><span class="c">${P.quotes.filter(q => q.doc === d.id).length || ''}</span>`,
      () => { if (S.doc !== d.id) { S.doc = d.id; S.rendered = null; } refresh(); }, (x, y) => docMenu(x, y, d.id));
    if (S.doc === d.id) li.classList.add('on');
    return li;
  }));
  fill('#navMemos', P.memos.map(m => memoRow(m)));
  fill('#navNets', P.nets.map(n => row(`${icon('net')}<span class="t" title="${esc(n.title)}">${esc(n.title)}</span>`, () => openNet(n.id),
    (x, y) => openMenu(x, y, [['Abrir', () => openNet(n.id)], ['Renomear', () => renameNet(n.id)]]))));
  $('#codeList').closest('section').querySelector('small').textContent = P.codes.length || '';
}
codeTarget($('#codeList').closest('section'), null);
addEventListener('drop', endDrag);
