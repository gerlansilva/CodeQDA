/* ---------- tela inicial: os projetos, abrir e criar ---------- */
const homeOpen = () => !$('#home').hidden;
function closeHome() { $('#home').hidden = true; }
async function showHome() {
  closeMenu(); selOff(); document.activeElement?.blur?.();
  await saveChain;
  const h = $('#home'), list = (await allProjects()).sort((a, b) => b.updated - a.updated);
  h.classList.toggle('gate', cloudOn() && !cloudIn());
  if (h.classList.contains('gate')) {
    h.innerHTML = `<div class="body"><div class="hero">${$('#logo > svg').outerHTML}</div><div class="gbtn"></div></div>`;
    const g = h.querySelector('.gbtn'), retry = () => { g.innerHTML = `<button type="button" class="again">${icon('user')}<span>Entrar com Google</span></button>`; g.firstChild.onclick = () => { g.innerHTML = ''; go(); }; };
    const go = () => cloudButton(g, () => showHome()).catch(() => { toast('Não consegui falar com o Google. Verifique a conexão.'); retry(); });
    go(); h.hidden = false; return;
  }
  h.innerHTML = `<aside><div class="mark">${$('#logo > svg').outerHTML}</div><nav><button class="on">${icon('open')}<span>Projetos</span></button></nav></aside>
    <div class="body"><div class="hero">${$('#logo > svg').outerHTML}</div><header><h1>Projetos</h1>${list.length > 6 ? '<input type="search" placeholder="Buscar" aria-label="Buscar projeto">' : ''}${cloudOn() ? `<button data-cloud>${cloudIn() ? avatar() : icon('user')}<span>${cloudIn() ? esc(CS.name.split(' ')[0]) : 'Entrar'}</span></button>` : ''}<button data-open>${icon('open')}<span>Abrir arquivo</span></button><button class="primary" data-new>${icon('plus')}<span>Novo projeto</span></button></header><ul></ul></div>`;
  h.classList.toggle('first', !list.length);
  const ul = h.querySelector('ul');
  const count = (n, ic, one, many) => `<span title="${n} ${n === 1 ? one : many}">${icon(ic)}${n}</span>`;
  const day = t => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ de /g, ' ').replace('.', '');
  for (const p of list) {
    const li = row(`<span class="ic">${icon('open')}</span><span class="t" title="${esc(p.name)}">${esc(p.name)}</span><span class="n">${count(p.docs.length, 'doc', 'documento', 'documentos')}${count(p.codes.length, 'tag', 'código', 'códigos')}${count(p.quotes.length, 'mark', 'trecho', 'trechos')}</span><time>${day(p.updated)}</time>`,
      () => openProject(p.id), (x, y) => homeMenu(x, y, p.id));
    ul.append(li);
  }
  const q = h.querySelector('input');
  if (q) q.oninput = () => [...ul.children].forEach((li, i) => li.hidden = !fold(list[i].name).includes(fold(q.value)));
  h.querySelector('[data-new]').onclick = createProject;
  const cb = h.querySelector('[data-cloud]'); if (cb) avatarFix(cb);
  if (cb) cb.onclick = () => { const r = cb.getBoundingClientRect(); cloudIn() ? cloudMenu(r.left, r.bottom + 4) : cloudLogin(); };
  if (cloudIn()) cloudRows(ul, list);
  h.querySelector('[data-open]').onclick = () => $('#fileProj').click();
  h.hidden = false;
}
async function openProject(id) {
  if (id !== P.id) { const p = await get('projects', id); if (!p) return showHome(); setProject(p); }
  closeHome(); if (S.mode === 'doc') renderDoc();
}
async function createProject() {
  const n = (await ask('Nome do projeto'))?.trim();
  if (!n) return;
  const p = newProject(n); await put('projects', p.id, p); setProject(p); closeHome();
}
async function deleteProject(id) {
  const p = id === P.id ? P : await get('projects', id);
  if (!p || !await sure('Excluir projeto', `“${p.name}”, com documentos, códigos e notas, será apagado deste computador. Não dá para desfazer.`, 'Excluir')) return;
  for (const d of p.docs) { await del('files', d.id); await del('text', d.id); }
  await saveChain; await del('projects', id);
  // o projeto aberto deixou de existir: fica um vazio, que só é gravado se for usado
  if (id === P.id) setProject(newProject('Meu projeto'));
  showHome();
}
function homeMenu(x, y, id) {
  openMenu(x, y, [
    ['Abrir', () => openProject(id)],
    ['Renomear', async () => {
      const p = id === P.id ? P : await get('projects', id), n = (await ask('Nome do projeto', p.name))?.trim();
      if (!n) return;
      if (id === P.id) { P.name = n; persist(); refresh(); } else await put('projects', id, { ...p, name: n, updated: Date.now(), rev: p.rev + 1 });
      showHome();
    }],
    ...(cloudIn() ? [['Excluir da nuvem', () => cloudDelete(id), true]] : []),
    '-', ['Excluir projeto', () => deleteProject(id), true],
  ]);
}
