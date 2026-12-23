'use strict';
/* Os tipos de codificação e os menus */

/* ---------- em que trecho agir: a seleção na tela ou o trecho aberto ao lado ---------- */
function target() {
  const sel = S.mode === 'doc' ? readSelection() || (selOn() && S.sel) || null : null;
  if (sel) return { get: () => sameRange(sel)?.id, make: () => ensureQuote(sel).id, text: sel.text, done: endSelection };
  const q = S.drawer?.kind === 'quote' && quote(S.drawer.id);
  return q ? { get: () => q.id, make: () => q.id, text: q.text, done: () => {} } : null;
}
function withTarget(fn) {
  const t = target();
  if (!t) return toast('Selecione primeiro um trecho no documento.');
  fn(t);
}

/* ---------- tipos de codificação ---------- */
/** Aberta: um código novo, com nome, cor e o que ele quer dizer. */
function codeOpen(t) {
  t ||= target();
  if (!t) return toast('Selecione primeiro um trecho no documento.');
  const q = t.make ? t.make : null; let color = COLORS[P.codes.filter(c => !c.parent).length % COLORS.length];
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = `<div class="modal opencode" role="dialog" aria-label="Codificação aberta"><h3>Codificação aberta</h3><p class="quoted">${esc(short(t.text, 120))}</p>
    <label class="field"><i></i><input type="text" data-n placeholder="nome do código" aria-label="Nome do código" autocomplete="off"></label>
    <div class="sw"></div><button type="button" class="more-def">+ definição</button><textarea data-d hidden placeholder="o que este código quer dizer" aria-label="Definição"></textarea>
    <div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>Codificar</button></div></div>`;
  document.body.append(back);
  const sw = back.querySelector('.sw'), name = back.querySelector('[data-n]');
  for (const c of COLORS) {
    const b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.title = c; b.setAttribute('aria-label', 'Cor ' + c); if (c === color) b.className = 'on';
    b.onclick = () => { color = c; tint(); sw.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); name.focus(); }; sw.append(b);
  }
  const tint = () => back.querySelector('.modal').style.setProperty('--cc', color); tint();
  const more = back.querySelector('.more-def');
  more.onclick = () => { const d = back.querySelector('[data-d]'); d.hidden = false; more.remove(); d.focus(); };
  const close = () => back.remove();
  const ok = () => {
    const n = name.value.trim(); if (!n) return name.focus();
    const had = P.codes.some(c => fold(c.name) === fold(n) && !c.parent), c = addCode(n);
    if (!had) { c.color = color; c.def = back.querySelector('[data-d]').value.trim(); }
    applyCode(q(), c.id); close(); t.done(); commit();
  };
  back.querySelector('[data-no]').onclick = () => { close(); t.done(); };
  back.querySelector('[data-ok]').onclick = ok;
  back.onkeydown = e => { if (e.key === 'Escape') { close(); t.done(); } if (e.key === 'Enter' && e.target === name) ok(); };
  name.focus();
}
/** Por lista: marca um ou vários códigos que já existem (ou cria na hora). */
function codeByList(x, y) { withTarget(t => { selOff(); tagPicker(x, y, t.get, t.make, t.done); }); }
/** In vivo: as palavras do participante viram o código. */
function codeVivo() { withTarget(t => { const c = addCode(short(t.text, 80)); applyCode(t.make(), c.id); t.done(); commit(); }); }
/** Rápida: repete o último código usado. */
const lastCode = () => code(S.lastCode) || P.codes[P.codes.length - 1];
function codeQuick() {
  const c = lastCode();
  if (!c) return toast('Ainda não há código para repetir.');
  withTarget(t => { applyCode(t.make(), c.id); t.done(); commit(); toast(`Codificado com “${c.name}”`); });
}
/** Automática: todas as ocorrências de uma palavra ou expressão. */
function occurrences(term, ids, unit) {
  const t = fold(term), out = [];
  for (const id of ids) (TEXT[id] || []).forEach((pg, p) => {
    const tx = pg.text, plain = [...tx].map(ch => ch === '\n' ? ' ' : (ch.length === 1 ? fold(ch)[0] || ch : ch)).join('');
    for (let i = plain.indexOf(t); i >= 0; i = plain.indexOf(t, i + t.length)) {
      let a = i, b = i + t.length;
      if (unit === 'sentence') {
        const before = tx.slice(0, i), m = [...before.matchAll(/(?<!\b(?:et al|p|pp|cf|ex|Dr|Dra|Prof|Profa|vol|v|n|fig|org|ed|\p{Lu}))[.!?…]["”)]?\s+|\n\s*\n/gu)].pop();
        a = m ? m.index + m[0].length : 0;
        const n = /(?<!\b(?:et al|p|pp|cf|ex|Dr|Dra|Prof|Profa|vol|v|n|fig|org|ed|\p{Lu}))[.!?…]["”)]?(?=\s|$)|\n\s*\n/u.exec(tx.slice(b));
        b = n ? b + n.index + n[0].trimEnd().length : tx.length;
      }
      while (a < b && /\s/.test(tx[a])) a++;
      const last = out[out.length - 1];
      if (last && last.doc === id && last.start.p === p && a >= last.start.o && b <= last.end.o) continue;
      out.push({ doc: id, start: { p, o: a }, end: { p, o: b }, text: sliceText(id, { p, o: a }, { p, o: b }) });
    }
  });
  return out;
}
async function codeAuto(term = '') {
  if (!P.docs.length) return toast('Importe um documento primeiro.');
  for (const d of P.docs) TEXT[d.id] ||= await get('text', d.id);
  const sel = target();
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = `<div class="modal wide" role="dialog" aria-label="Codificação automática"><h3>Codificação automática</h3>
    <input type="text" data-t placeholder="palavra ou expressão" aria-label="Palavra ou expressão" value="${esc(term || (sel && sel.text.length < 60 ? sel.text : ''))}">
    <input type="text" data-c placeholder="código" list="codeNames" aria-label="Código"><datalist id="codeNames">${P.codes.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist>
    <div class="forms"><label><input type="radio" name="scope" value="one" checked> Este documento</label><label><input type="radio" name="scope" value="all"> Todos</label></div>
    <div class="forms"><label><input type="radio" name="unit" value="sentence" checked> A frase inteira</label><label><input type="radio" name="unit" value="word"> Só a expressão</label></div>
    <div class="forms"><button data-all>Marcar todos</button><button data-none>Nenhum</button></div><div class="found"></div><div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>Codificar</button></div></div>`;
  document.body.append(back);
  const $b = s => back.querySelector(s);
  let hits = [];
  const draw = () => {
    const t = $b('[data-t]').value.trim();
    hits = t.length > 1 ? occurrences(t, $b('[name=scope]:checked').value === 'all' ? P.docs.map(d => d.id) : [S.doc], $b('[name=unit]:checked').value) : [];
    // o pesquisador lê e desmarca o que não serve antes de codificar
    $b('.found').innerHTML = hits.map((h, i) => `<label><input type="checkbox" data-i="${i}" checked><span>${esc(short(h.text, 180))}</span><small>${place(h)}</small></label>`).join('');
    count();
  };
  const count = () => { const n = back.querySelectorAll('[data-i]:checked').length; $b('[data-ok]').textContent = n ? `Codificar (${n})` : 'Codificar'; $b('[data-ok]').disabled = !n; };
  back.onchange = e => e.target.dataset.i === undefined ? draw() : count();
  $b('[data-t]').oninput = draw;
  for (const [k, on] of [['[data-all]', true], ['[data-none]', false]]) $b(k).onclick = () => { back.querySelectorAll('[data-i]').forEach(i => i.checked = on); count(); };
  $b('[data-no]').onclick = () => back.remove();
  back.onkeydown = e => { if (e.key === 'Escape') back.remove(); };
  $b('[data-ok]').onclick = () => {
    const name = $b('[data-c]').value.trim() || $b('[data-t]').value.trim(), c = addCode(name);
    const chosen = [...back.querySelectorAll('[data-i]:checked')].map(i => hits[+i.dataset.i]);
    chosen.forEach(h => applyCode(ensureQuote(h).id, c.id));
    back.remove(); endSelection(); commit(); toast(`${chosen.length} trecho(s) codificados com “${c.name}”`);
  };
  draw();
  $b('[data-t]').focus();
}
/** Agrupar em categoria (codificação axial): os códigos marcados passam a ficar sob um código maior. */
function groupCodes(preset = []) {
  if (!P.codes.length) return toast('Ainda não há códigos.');
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = `<div class="modal" role="dialog" aria-label="Agrupar em categoria"><h3>Agrupar em categoria</h3><input type="text" data-n placeholder="nome da categoria" aria-label="Nome da categoria">
    <div class="found">${[...P.codes].sort((a, b) => codePath(a).localeCompare(codePath(b), 'pt')).map(c => `<label><input type="checkbox" value="${c.id}"${preset.includes(c.id) ? ' checked' : ''}><span class="dot" style="background:${c.color}"></span><span>${esc(codePath(c))}</span></label>`).join('')}</div>
    <div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>Agrupar</button></div></div>`;
  document.body.append(back);
  const name = back.querySelector('[data-n]');
  const ok = () => {
    const ids = [...back.querySelectorAll('.found input:checked')].map(i => i.value), n = name.value.trim();
    if (!n) return name.focus();
    if (!ids.length) return toast('Marque ao menos um código.');
    const cat = addCode(n);
    for (const id of ids) if (id !== cat.id && !descendants(id).includes(cat.id)) code(id).parent = cat.id;
    back.remove(); commit(); toast(`${ids.length} código(s) em “${cat.name}”`);
  };
  back.querySelector('[data-no]').onclick = () => back.remove();
  back.querySelector('[data-ok]').onclick = ok;
  back.onkeydown = e => { if (e.key === 'Escape') back.remove(); if (e.key === 'Enter' && e.target === name) ok(); };
  name.focus();
}

/* ---------- menus: abrem pela logo, pelo menu lateral e pelo botão direito ---------- */
/* itens: [rótulo, função, perigo, atalho, desligado] */
const MENUS = {
  Projeto: () => [
    ['Tela inicial', showHome],
    ['Projetos…', (x, y) => projectMenu(x, y)],
    ['Gerenciador', () => go('manage')],
    ['Matriz códigos × documentos', () => { MG.matrix = true; go('manage'); }],
    '-',
    ['Salvar cópia do projeto', exportProject],
    ['Capítulo em Word (.docx)', saveChapter],
    ['Exportar…', (x, y) => exportMenu(x, y)],
    '-',
    ['Desfazer', undo, false, 'Ctrl+Z', !undoStack.length],
    ['Refazer', redo, false, 'Ctrl+Y', !redoStack.length],
  ],
  Documento: () => {
    const d = doc(S.doc);
    return [
      ['Importar documento', () => $('#fileDoc').click()],
      ['Gerenciar documentos', () => { MG.tab = 'docs'; MG.matrix = false; go('manage'); }],
      '-',
      ['Buscar neste documento', () => openFind(), false, 'Ctrl+F', !d],
      ['Ver códigos deste documento', () => showDrawer({ kind: 'docCodes', id: d.id }), false, '', !d],
      ['Ver trechos deste documento', () => showDrawer({ kind: 'docQuotes', id: d.id }), false, '', !d],
      ['Dados (autor, ano, participante)…', () => docData(d.id), false, '', !d],
      ['Comentar o documento', () => memoFor('doc', d.id), false, '', !d],
      ['Renomear', () => renameDoc(d.id), false, '', !d],
      '-',
      ['Excluir documento', () => deleteDoc(d.id), true, '', !d],
    ];
  },
  Codificar: () => [
    ['Aberta (código novo)', () => codeOpen(), false, 'N'],
    ['Por lista (vários códigos)', (x, y) => codeByList(x, y), false, 'C'],
    ['In vivo (o próprio texto)', codeVivo, false, 'V'],
    [lastCode() ? `Rápida: “${short(lastCode().name, 22)}”` : 'Rápida (último código)', codeQuick, false, 'R', !P.codes.length],
    ['Automática (buscar e codificar)…', () => codeAuto(), false, '', !P.docs.length],
    '-',
    ['Só grifar (sem código)', () => withTarget(t => { t.make(); t.done(); commit(); }), false, 'G'],
    ['Comentar o trecho', () => withTarget(t => { const id = t.make(); t.done(); annotate(id); }), false, 'A'],
  ],
  Código: () => [
    ['Novo código', () => newCode()],
    ['Agrupar em categoria…', () => groupCodes(), false, '', !P.codes.length],
    ['Gerenciar códigos', () => { MG.tab = 'codes'; MG.matrix = false; go('manage'); }],
    ['Gerenciar trechos', () => { MG.tab = 'quotes'; MG.matrix = false; go('manage'); }],
    '-',
    ['Livro de códigos (planilha CSV)', () => saveFile(safeName(P.name) + ' - livro de códigos.csv', codebook(), 'text/csv'), false, '', !P.codes.length],
  ],
  Rede: () => [
    ['Novo mapa', newNet],
    ['Trazer para o mapa…', () => bringMenu(innerWidth / 2 - 120, 120), false, '', !(S.mode === 'net' && net())],
    ['Figura do mapa (artigo)…', figureDialog, false, '', !(S.mode === 'net' && net()?.items.length)],
    ...(P.nets.length ? ['-', ...P.nets.map(n => [short(n.title, 34), () => openNet(n.id)])] : []),
  ],
  Memo: () => [
    ['Nova nota', () => newMemo()],
    ['Gerenciar o caderno', () => { MG.tab = 'memos'; MG.matrix = false; go('manage'); }],
    ['Escrever', () => go('write')],
  ],
};
