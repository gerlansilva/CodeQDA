'use strict';
/* Exportação, cópia do projeto, projetos e inicialização */
let downloads;
const downloadsReady = (async () => { try { downloads = window.claude?.use ? await window.claude.use('downloads') : undefined; } catch (e) { downloads = null; } })();
const safeName = s => s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'codeqda';
async function saveFile(filename, data, type) {
  // no programa de Mac e Windows: janela nativa de "salvar como"
  const tauri = window.__TAURI__;
  if (tauri) {
    try {
      const ext = filename.split('.').pop(), path = await tauri.dialog.save({ defaultPath: filename, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!path) return false;
      await tauri.fs.writeFile(path, new Uint8Array(await new Blob([data]).arrayBuffer()));
      return true;
    } catch (e) { toast('Não foi possível salvar o arquivo.'); return false; }
  }
  if (window.claude?.use) await downloadsReady;
  if (downloads) {
    try { await downloads.save({ filename, data }); return true; }
    catch (e) { if (e.code !== 'declined') toast('Não foi possível salvar o arquivo aqui.'); return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
async function exportProject() {
  const files = {};
  for (const d of P.docs) {
    const f = await get('files', d.id), text = await get('text', d.id);
    if (!f || !text) return toast(`Falta o arquivo de ${d.name}; a cópia não foi feita.`, 8000);
    files[d.id] = { type: f.type, data: await b64(f), text };
  }
  const out = JSON.stringify({ app: 'CodeQDA', format: 1, project: P, files });
  if (await saveFile(safeName(P.name) + '.codeqda.json', out, 'application/json')) { P.lastBackup = Date.now(); P.backupRev = P.rev + 1; persist(); renderBar(); toast('Projeto salvo em arquivo'); }
}
/** Botão Salvar: grava o que estiver sendo digitado e gera o arquivo do projeto. */
async function saveNow() {
  document.activeElement?.blur?.(); await saveChain;
  if (!P.docs.length && !P.codes.length) return toast('Ainda não há o que salvar.');
  exportProject();
}
async function importProject(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'CodeQDA') throw new Error('formato');
    if (j.format > 1) return toast('Esta cópia foi feita por uma versão mais nova do CodeQDA.', 8000);
    const p = j.project;
    if (await get('projects', p.id)) { p.id = uid(); p.name += ' (cópia)'; }
    const map = {};
    for (const d of p.docs) {
      const f = j.files[d.id], bytes = Uint8Array.from(atob(f.data), c => c.charCodeAt(0)), id = uid();
      map[d.id] = id;
      await put('files', id, new Blob([bytes], { type: f.type })); await put('text', id, f.text); TEXT[id] = f.text;
    }
    // novos identificadores de documento para não dividir arquivos com o projeto de origem
    let s = JSON.stringify(p);
    for (const [a, b] of Object.entries(map)) s = s.split(`"${a}"`).join(`"${b}"`).split(`:${a}"`).join(`:${b}"`);
    const np = JSON.parse(s); await put('projects', np.id, np); setProject(np);
    toast('Projeto aberto');
  } catch (e) { console.error(e); toast('Este arquivo não é uma cópia de projeto do CodeQDA.', 8000); }
}
function quotesMarkdown() {
  let s = `# ${P.name}\n`;
  const walk = (parent, level) => {
    for (const c of P.codes.filter(c => c.parent === parent)) {
      s += `\n${'#'.repeat(Math.min(level, 6))} ${c.name}\n`;
      for (const m of memosOf('code', c.id)) if (m.text) s += `\nMemo: ${m.text}\n`;
      const ids = new Set(P.links.filter(l => l.code === c.id).map(l => l.quote));
      for (const q of P.quotes.filter(q => ids.has(q.id)).sort(orderQ)) {
        s += `\n> ${q.text}\n> — ${ref(q)}\n`;
        for (const m of memosOf('quote', q.id)) if (m.text) s += `\nComentário: ${m.text}\n`;
      }
      walk(c.id, level + 1);
    }
  };
  walk(null, 2);
  const loose = P.quotes.filter(q => !codesOf(q.id).length).sort(orderQ);
  if (loose.length) { s += '\n## Sem código\n'; for (const q of loose) s += `\n> ${q.text}\n> — ${ref(q)}\n`; }
  const free = P.memos.filter(m => !m.target || m.target.type === 'doc');
  if (free.length) { s += '\n## Caderno\n'; for (const m of free) s += `\n### ${m.title || targetName(m.target)}\n\n${m.text}\n${m.cited ? '\n> ' + m.cited + '\n' : ''}`; }
  return s;
}
function quotesCSV() {
  const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['id', 'documento', 'pagina', 'codigos', 'trecho', 'anotacao', 'titulo', 'contraponto', 'autor', 'ano', 'participante', 'grupo']];
  for (const q of [...P.quotes].sort(orderQ)) rows.push([qid(q), doc(q.doc).name, q.start.p + 1, codesOf(q.id).map(codePath).join('; '), q.text, memosOf('quote', q.id).map(m => m.text).join(' | '), q.title || '', codesOf(q.id).filter(c => linkOf(q.id, c.id).contra).map(codePath).join('; '), ...['author', 'year', 'participant', 'group'].map(k => doc(q.doc).meta?.[k] || '')]);
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
/** Livro de códigos: o quadro que o artigo costuma pedir. */
function codebook() {
  const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['codigo', 'definicao', 'trechos', 'documentos', 'exemplo']];
  for (const c of [...P.codes].sort((a, b) => codePath(a).localeCompare(codePath(b), 'pt'))) {
    const qs = quotesOfCode(c.id), ex = qs.find(q => !q.area);
    rows.push([codePath(c), c.def || '', qs.length, new Set(qs.map(q => q.doc)).size, ex ? cite(ex) : '']);
  }
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
function exportMenu(x, y) {
  const when = P.lastBackup ? new Date(P.lastBackup).toLocaleDateString('pt-BR') : 'nunca';
  const info = document.createElement('div'); info.style.cssText = 'padding:6px 12px;font-size:12px;color:#6d7480'; info.textContent = 'Última cópia do projeto: ' + when;
  openMenu(x, y, [
    ['Cópia do projeto', exportProject],
    ['Capítulo em Word (.docx)', saveChapter],
    ['Livro de códigos (planilha CSV)', () => saveFile(safeName(P.name) + ' - livro de códigos.csv', codebook(), 'text/csv')],
    ['Trechos por código (texto)', () => saveFile(safeName(P.name) + ' - trechos.md', quotesMarkdown(), 'text/markdown')],
    ['Trechos (planilha CSV)', () => saveFile(safeName(P.name) + ' - trechos.csv', quotesCSV(), 'text/csv')],
    S.mode === 'net' && net() && ['Figura do mapa…', figureDialog],
    '-', { el: info },
  ]);
}

/* ---------- projetos ---------- */
async function projectMenu(x, y) {
  await saveChain;
  const list = (await allProjects()).sort((a, b) => b.updated - a.updated);
  openMenu(x, y, [
    ...list.map(p => [(p.id === P.id ? '● ' : '') + p.name, () => setProject(p)]),
    '-',
    ['Novo projeto', async () => { const n = (await ask('Nome do projeto'))?.trim(); if (n) { const p = newProject(n); await put('projects', p.id, p); setProject(p); } }],
    ['Renomear projeto', async () => { const n = (await ask('Nome do projeto', P.name))?.trim(); if (n) { P.name = n; persist(); refresh(); } }],
    ['Abrir cópia de projeto…', () => $('#fileProj').click()],
    ['Excluir projeto', async () => {
      if (!await sure('Excluir projeto', `“${P.name}”, com documentos, códigos e notas, será apagado deste navegador. Não dá para desfazer.`, 'Excluir')) return;
      const id = P.id;
      for (const d of P.docs) { await del('files', d.id); await del('text', d.id); }
      await saveChain; await del('projects', id);
      const rest = (await allProjects()).filter(p => p.id !== id);
      const p = rest[0] || newProject('Meu projeto'); if (!rest[0]) await put('projects', p.id, p);
      setProject(p);
    }, true],
  ]);
}
function setProject(p) {
  P = p; P.view ||= {};
  Object.assign(S, { doc: P.docs[0]?.id || null, net: null, mode: 'doc', drawer: null, rendered: null, flash: null, text: null, filter: '' });
  savedId = P.id; savedRev = P.rev;
  S.picked.clear(); undoStack = []; redoStack = []; lastSnap = snap();
  try { localStorage.setItem('codeqda.last', P.id); } catch (e) {}
  refresh();
}

/* ---------- tela ---------- */
const SPACES = [['doc', 'read', 'Material', 'Documento'], ['board', 'board', 'Códigos', 'Código'], ['net', 'net', 'Mapas', 'Rede'], ['write', 'write', 'Caderno', 'Memo'], ['manage', 'manage', 'Gerenciar', 'Projeto']];
function go(mode) {
  S.mode = mode; S.drawer = null; $('#search').value = ''; selOff(); $('#toast').hidden = true; $$('.ghost').forEach(g => g.remove());
  if (mode === 'net' && !net() && P.nets.length) S.net = P.nets[P.nets.length - 1].id;
  refresh().then(() => { if (mode === 'net') fit(); });
}
function renderBar() {
  const sv = $('#saveBtn');
  if (sv) {
    const pending = !!(P.docs.length || P.codes.length) && P.rev !== P.backupRev;
    sv.classList.toggle('pending', pending);
    sv.title = pending ? 'Há alterações que ainda não estão no arquivo (Ctrl+S)' : 'Salvar o projeto num arquivo (Ctrl+S)';
  }
  $('#pname').textContent = P.name;
  $('[data-t=undo]').disabled = !undoStack.length;
  $('[data-t=redo]').disabled = !redoStack.length;
  const exp = $('[data-t=export]'); exp.classList.toggle('due', needsBackup()); exp.title = needsBackup() ? 'Exportar — há trabalho sem cópia de segurança' : 'Exportar';
  for (const [m] of SPACES) $(`#rail [data-t=${m}]`).classList.toggle('on', S.mode === m);
  const empty = !P.docs.length && !P.codes.length && !P.memos.length && !P.nets.length;
  for (const m of ['manage', 'board', 'net']) $(`#rail [data-t=${m}]`).disabled = empty;
  $('#docbar').hidden = !P.docs.length;
  const z = $('#zoom'); z.hidden = !doc(S.doc);
  $('#findBtn').hidden = !doc(S.doc); if (!doc(S.doc)) $('#findbar').hidden = true;
}
function layout() {
  $('#readView').hidden = S.mode !== 'doc'; $('#board').hidden = S.mode !== 'board';
  $('#netSpace').hidden = S.mode !== 'net'; $('#write').hidden = S.mode !== 'write'; $('#manage').hidden = S.mode !== 'manage';
  $('#palette').hidden = S.mode !== 'doc' || !P.docs.length;
}
async function refresh() {
  if (S.drawer?.kind !== 'memo' && S.drawer && S.mode === 'write') S.drawer = null;
  renderBar(); renderSide(); layout();
  if (!(document.activeElement?.id === 'cm' || (document.activeElement?.closest?.('#drawer') && S.drawer?.kind === 'memo'))) renderDrawer();
  if (S.mode === 'board') renderBoard();
  else if (S.mode === 'net') renderNetSpace();
  else if (S.mode === 'write') renderWrite();
  else if (S.mode === 'manage') renderManage();
  else await renderDoc();
}
function pageMenu(x, y) {
  const d = doc(S.doc); if (!d) return openMenu(x, y, MENUS.Documento());
  openMenu(x, y, [
    ['Aumentar', () => $('#zoom button:last-child').click()], ['Diminuir', () => $('#zoom button:first-child').click()],
    ['Buscar neste documento', () => openFind(), false, 'Ctrl+F'],
    ['Automática (buscar e codificar)…', () => codeAuto()],
    ['Ver códigos deste documento', () => showDrawer({ kind: 'docCodes', id: d.id })],
    ['Importar outro documento', () => $('#fileDoc').click()],
  ]);
}
async function start() {
  const rail = $('#rail'), acts = $('#acts');
  const button = (parent, t, ic, label, fn, text = true) => {
    const b = document.createElement('button'); b.dataset.t = t; b.innerHTML = icon(ic) + (text ? label : ''); b.title = label; b.setAttribute('aria-label', label);
    b.onclick = () => { const r = b.getBoundingClientRect(); closeMenu(); fn(r.right, r.top); };
    parent.append(b); return b;
  };
  // botão direito em cada tela abre as ações dela
  for (const [mode, ic, label, menu] of SPACES) button(rail, mode, ic, label, () => go(mode)).oncontextmenu = e => { e.preventDefault(); openMenu(e.clientX, e.clientY, MENUS[menu]()); };
  button(rail, 'find', 'search', 'Buscar', () => $('#search').focus());
  button(acts, 'undo', 'undo', 'Desfazer', undo, false);
  button(acts, 'redo', 'redo', 'Refazer', redo, false);
  const save = document.createElement('button'); save.id = 'saveBtn'; save.type = 'button'; save.innerHTML = 'Salvar<i></i>'; save.onclick = () => { closeMenu(); saveNow(); }; acts.append(save);
  button(acts, 'export', 'export', 'Exportar', (x, y) => exportMenu(x, y + 44), false);
  $('#logo span').innerHTML = icon('caret');
  $('#logo').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); openMenu(r.left, r.bottom + 6, MENUS.Projeto()); };
  const zoom = z => { S.zoom = Math.min(2.5, Math.max(.6, z)); S.rendered = null; renderZoom(); renderDoc(); };
  const renderZoom = () => {
    const z = $('#zoom'); z.innerHTML = '<button title="Diminuir">−</button><span></span><button title="Aumentar">+</button>';
    const [m, p] = z.querySelectorAll('button'); z.querySelector('span').textContent = Math.round(S.zoom * 100) + '%';
    m.onclick = () => zoom(S.zoom - .2); p.onclick = () => zoom(S.zoom + .2);
  };
  renderZoom();
  bindArea($('#viewer'));
  bindFind();
  // onde não há um menu próprio, vale o do espaço em que se está
  addEventListener('contextmenu', e => {
    if (e.defaultPrevented || e.target.closest('input,textarea,#menu,.back')) return;
    e.preventDefault();
    if (e.target.closest('#drawer')) return openMenu(e.clientX, e.clientY, [['Fechar painel', closeDrawer]]);
    openMenu(e.clientX, e.clientY, MENUS[{ doc: 'Documento', manage: 'Projeto', board: 'Código', net: 'Rede', write: 'Memo' }[S.mode]]());
  });
  const search = $('#search');
  search.oninput = () => { const t = search.value.trim(); if (t.length > 1) { S.drawer = { kind: 'search', term: t }; renderDrawer(); layout(); } else if (S.drawer?.kind === 'search') { S.drawer = null; renderDrawer(); layout(); } };
  $('#addDoc').innerHTML = icon('plus'); $('#addCode').innerHTML = icon('plus');
  $('#addDoc').onclick = () => $('#fileDoc').click();
  $('#addCode').onclick = () => newCode();
  $('#navAddDoc').innerHTML = $('#navAddMemo').innerHTML = $('#navAddNet').innerHTML = icon('plus');
  $('#navAddDoc').onclick = () => $('#fileDoc').click();
  $('#navAddMemo').onclick = () => MENUS.Memo()[0][1]();
  $('#navAddNet').onclick = () => newNet();
  $$('#palette .tw').forEach(b => b.onclick = () => { const s = b.closest('section'); s.classList.toggle('shut'); b.setAttribute('aria-expanded', !s.classList.contains('shut')); });
  $('#pname').onclick = e => projectMenu(e.clientX, 56);
  // botão direito também nos espaços vazios
  $('#pname').oncontextmenu = e => { e.preventDefault(); projectMenu(e.clientX, 56); };
  $('#palette').oncontextmenu = e => { if (e.defaultPrevented) return; e.preventDefault(); openMenu(e.clientX, e.clientY, [['Novo código', () => newCode()], ['Livro de códigos (planilha CSV)', () => saveFile(safeName(P.name) + ' - livro de códigos.csv', codebook(), 'text/csv')]]); };
  $('#docbar').oncontextmenu = e => { if (e.defaultPrevented) return; e.preventDefault(); openMenu(e.clientX, e.clientY, [['Importar documento', () => $('#fileDoc').click()]]); };
  // Delete apaga o código escolhido na lista (Ctrl+Z desfaz)
  addEventListener('keydown', e => { if (e.key === 'Delete' && S.mode === 'doc' && S.picked.size && $('#menu').hidden && !e.target.closest('input,textarea,.back')) { e.preventDefault(); removeMany('code', [...S.picked]); } });
  buildSelbar(); selOff();
  $('#fileDoc').onchange = e => { const f = [...e.target.files]; e.target.value = ''; importFiles(f); };
  $('#fileProj').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importProject(f); };
  addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFiles([...e.dataTransfer.files]); } });
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#menu')) closeMenu();
    if (!e.target.closest('.ghost, #selbar, #menu, #drawer')) { selOff(); if (!e.target.closest('.back, .knob')) dropAreas(); }
  }, true);
  const v = $('#viewer');
  v.addEventListener('mouseup', e => { if (e.button === 0) setTimeout(() => { const s = readSelection(); if (s) showSelbar(); else { const q = e.target.closest('.page') && quoteAt(e.clientX, e.clientY); if (q) showDrawer({ kind: 'quote', id: q }); } }, 10); });
  v.addEventListener('touchend', () => setTimeout(showSelbar, 300));
  v.addEventListener('contextmenu', e => {
    const g = e.target.closest('.ghost');
    if (g?.sel) { e.preventDefault(); return areaMenu(e.clientX, e.clientY, g.sel); }
    dropAreas();
    const sel = readSelection(), q = quoteAt(e.clientX, e.clientY);
    e.preventDefault(); selOff();
    if (!sel && !q) return pageMenu(e.clientX, e.clientY);
    if (!sel) return quoteMenu(e.clientX, e.clientY, q);
    const at = { left: e.clientX, bottom: e.clientY };
    openMenu(e.clientX, e.clientY, [
      ['Aberta (código novo)', () => selAction('open', sel, at), false, 'N'], ['Por lista (vários códigos)', () => selAction('code', sel, at), false, 'C'],
      ['In vivo (o próprio texto)', () => selAction('vivo', sel, at), false, 'V'],
      lastCode() && [`Rápida: “${short(lastCode().name, 22)}”`, () => selAction('quick', sel, at), false, 'R'],
      sel.text.length < 60 && ['Automática nesta expressão…', () => codeAuto(sel.text)],
      q && !quote(q).area && ['Ajustar o trecho marcado a esta seleção', () => adjustQuote(q, sel)],
      '-', ['Grifar', () => selAction('mark', sel, at), false, 'G'], ['Comentar', () => selAction('note', sel, at), false, 'A'],
      ['Buscar neste documento', () => { openFind(); $('#findbar input').value = sel.text.slice(0, 80); runFind(); }, false, 'Ctrl+F'],
      ['Copiar com referência', () => copyText(cite({ ...sel }))],
    ]);
  });
  addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA/.test(e.target.tagName);
    if (e.key === 'Escape') { closeMenu(); selOff(); dropAreas(); }
    // atalhos de uma letra com o texto (ou a área) selecionado
    const act = !$('.back') && { g: 'mark', a: 'note', c: 'code', n: 'open', v: 'vivo', ...(lastCode() ? { r: 'quick' } : {}) }[e.key.toLowerCase()];
    if (act && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && S.mode === 'doc' && (selOn() || openQuoteId())) { const b = $(`#selbar [data-a=${act}]`); if (b && !b.disabled) { e.preventDefault(); runTool(act, b.getBoundingClientRect()); } }
    if (e.altKey && !typing && !$('.back') && S.mode === 'doc' && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); stepQuote(e.key === 'ArrowDown' ? 1 : -1); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); }
    if ((e.ctrlKey || e.metaKey) && !typing && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if ((e.ctrlKey || e.metaKey) && !typing && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => S.mode === 'net' ? fit() : S.mode === 'doc' && renderDoc(), 200); });
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (S.mode === 'doc') renderDoc(); }, 150); }).observe(v);
  bindNet();
  await Promise.all(['14px "CQ Nunito"', '600 14px "CQ Nunito"', '13px "CQ Serif"'].map(f => document.fonts.load(f))).catch(() => {});
  addEventListener('pagehide', () => document.activeElement?.blur?.());
  dbh = await openDB();
  navigator.storage?.persist?.().catch(() => {});
  const list = await allProjects();
  let last; try { last = localStorage.getItem('codeqda.last'); } catch (e) {}
  let p = list.find(p => p.id === last) || list.sort((a, b) => b.updated - a.updated)[0];
  if (!p) { p = newProject('Meu projeto'); await put('projects', p.id, p); }
  setProject(p);
  if (!dbh) warnStorage();
  window.__ready = true;
}
// no programa, o menu do navegador (recarregar, inspecionar) não aparece
if (window.__TAURI__) addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
