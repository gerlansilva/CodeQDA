'use strict';
/* Nuvem: entrar com a conta Google e continuar de onde parou em qualquer navegador. */
const cloudOn = () => !!(CLOUD.api && CLOUD.client) && !window.__TAURI__;
const CK = 'codeqda.cloud', CV = 'codeqda.cloud.ver', CF = 'codeqda.cloud.files';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let CS = lsGet(CK, null), cloudStatus = 'ok', pushTimer = 0, pushing = false, pushAgain = false;
const cloudIn = () => cloudOn() && !!CS;

async function cloud(method, path, body) {
  const r = await fetch(CLOUD.api + '/api' + path, { method, headers: { ...(CS ? { Authorization: 'Bearer ' + CS.token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && CS) { CS = null; lsSet(CK, null); cloudRefresh(); toast('A sessão terminou. Entre de novo.'); showHome(); }
  if (!r.ok) throw Object.assign(new Error(j.erro || 'nuvem'), { status: r.status, body: j });
  return j;
}
function cloudState(s) { cloudStatus = s; cloudRefresh(); }
function cloudRefresh() {
  const acts = $('#acts'); if (!acts || !cloudOn()) return;
  let b = $('#cloudBtn');
  if (!b) { b = document.createElement('button'); b.id = 'cloudBtn'; b.dataset.t = 'cloud'; b.onclick = () => { const r = b.getBoundingClientRect(); cloudIn() ? cloudMenu(r.right, r.bottom) : cloudLogin(); }; acts.prepend(b); }
  b.innerHTML = cloudIn() ? avatar() : icon('user'); avatarFix(b);
  b.className = cloudIn() ? cloudStatus : '';
  b.title = !cloudIn() ? 'Entrar para guardar na nuvem' : CS.name + ' · ' + ({ sync: 'Guardando na nuvem…', wait: 'Vai guardar na nuvem em instantes', err: 'Não consegui guardar na nuvem. Tento de novo na próxima alteração.', ok: 'Guardado na nuvem' }[cloudStatus]);
  b.setAttribute('aria-label', b.title);
}
function cloudInit() { cloudRefresh(); if (cloudIn()) cloudPush(); }
function cloudMenu(x, y) {
  openMenu(x, y, [[CS.name + ' · ' + CS.email, () => {}], '-', ['Guardar agora', () => cloudPush()], ['Sair', cloudLogout]]);
}
function cloudLogout() { CS = null; lsSet(CK, null); cloudRefresh(); toast('Você saiu. Os projetos continuam neste navegador.'); showHome(); }

const loadGIS = () => window.google?.accounts?.id ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = rej; document.head.append(s); });
const pictureOf = jwt => { try { const u = JSON.parse(decodeURIComponent(escape(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))).picture; return /^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(u) ? u : ''; } catch (e) { return ''; } };
const avatar = () => CS?.picture ? `<img class="av" src="${esc(CS.picture)}" alt="" referrerpolicy="no-referrer">` : icon('user');
function avatarFix(el) { const i = el.querySelector('img.av'); if (i) i.onerror = () => i.replaceWith(Object.assign(document.createElement('span'), { innerHTML: icon('user') }).firstChild); }
async function cloudButton(el, done) {
  await loadGIS();
  google.accounts.id.initialize({ client_id: CLOUD.client, callback: async r => {
    try {
      const j = await cloud('POST', '/login', { credential: r.credential });
      CS = { token: j.token, name: j.name, email: j.email, picture: pictureOf(r.credential) }; lsSet(CK, CS); cloudRefresh(); done(); cloudPush();
    } catch (e) { toast(e.status === 403 ? 'Esta conta não tem acesso.' : 'Não foi possível entrar.'); }
  } });
  google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'pt-BR' });
}
async function cloudLogin() {
  const back = document.createElement('div'); back.className = 'back';
  back.innerHTML = '<div class="modal" role="dialog" aria-label="Entrar"><h3>Entrar</h3><div class="gbtn"></div><div class="acts"><button data-no>Cancelar</button></div></div>';
  document.body.append(back);
  const close = () => back.remove();
  back.querySelector('[data-no]').onclick = close; back.onpointerdown = e => { if (e.target === back) close(); };
  try { await cloudButton(back.querySelector('.gbtn'), () => { close(); toast('Você entrou'); if (!$('#home').hidden) showHome(); }); }
  catch (e) { close(); toast('Não consegui falar com o Google. Verifique a conexão.'); }
}

/* guardar: os arquivos uma vez só, o projeto a cada alteração (com espera de 5 s) */
function cloudSoon() {
  if (!cloudIn() || !P || !(P.docs.length || P.codes.length)) return;
  clearTimeout(pushTimer); pushTimer = setTimeout(cloudPush, 5000); cloudState('wait');
}
async function cloudPush() {
  if (!cloudIn() || !P || !(P.docs.length || P.codes.length)) return;
  if (pushing) { pushAgain = true; return; }
  pushing = true; cloudState('sync'); clearTimeout(pushTimer);
  try {
    await saveChain;
    const snap = JSON.parse(JSON.stringify(P)); if (!Number.isFinite(snap.updated)) snap.updated = Date.now(); const sent = lsGet(CF, {}), mine = sent[snap.id] || (sent[snap.id] = []);
    for (const d of snap.docs) {
      if (mine.includes(d.id)) continue;
      const f = await get('files', d.id), text = await get('text', d.id);
      if (!f || !text) continue;
      await cloud('PUT', `/p/${snap.id}/f/${d.id}`, { type: f.type, data: await b64(f), text });
      mine.push(d.id); lsSet(CF, sent);
    }
    const ver = lsGet(CV, {}), r = await cloud('PUT', `/p/${snap.id}`, { project: snap, base: ver[snap.id] ?? 0 });
    ver[snap.id] = r.updated; lsSet(CV, ver); cloudState('ok');
  } catch (e) {
    if (e.status === 409) { cloudState('err'); cloudConflict(P.id); }
    else cloudState('err');
  } finally { pushing = false; if (pushAgain) { pushAgain = false; cloudSoon(); } }
}
async function cloudConflict(id) {
  if (await modal('Versão mais nova na nuvem', '<p>Este projeto foi alterado em outro navegador. Para não perder nada, a nuvem não foi substituída.</p>', 'Abrir a da nuvem')) cloudPull(id);
}

/* abrir da nuvem */
async function cloudPull(id) {
  try {
    toast('Abrindo da nuvem…');
    const project = clean((await cloud('GET', `/p/${id}`)).project), sent = lsGet(CF, {}), mine = sent[id] || (sent[id] = []);
    for (const d of project.docs) {
      if (!(await get('files', d.id) && await get('text', d.id))) {
        const f = await cloud('GET', `/p/${id}/f/${d.id}`);
        await put('files', d.id, new Blob([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], { type: /^[\w.+-]+\/[\w.+-]+$/.test(f.type) ? f.type : 'application/octet-stream' })); await put('text', d.id, f.text);
      }
      TEXT[d.id] = await get('text', d.id); if (!mine.includes(d.id)) mine.push(d.id);
    }
    lsSet(CF, sent); const ver = lsGet(CV, {}); ver[id] = project.updated; lsSet(CV, ver);
    await put('projects', id, project); setProject(project); closeHome(); cloudState('ok'); toast('Projeto aberto');
  } catch (e) { toast('Não consegui abrir da nuvem.'); }
}
async function cloudRows(ul, local) {
  let list; try { list = await cloud('GET', '/p'); } catch (e) { return; }
  const ver = lsGet(CV, {}), day = t => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ de /g, ' ').replace('.', '');
  const count = (n, ic, one, many) => (n = Number(n) || 0, `<span title="${n} ${n === 1 ? one : many}">${icon(ic)}${n}</span>`);
  for (const c of list.sort((a, b) => b.updated - a.updated)) {
    const mine = local.find(p => p.id === c.id);
    if (mine && (ver[c.id] ?? 0) >= c.updated) continue;        // já tenho a versão mais nova
    const li = row(`<span class="ic">${icon('cloud')}</span><span class="t" title="${esc(c.name)}">${esc(c.name)}</span><span class="n">${count(c.docs, 'doc', 'documento', 'documentos')}${count(c.codes, 'tag', 'código', 'códigos')}${count(c.quotes, 'mark', 'trecho', 'trechos')}</span><time>${day(Number(c.updated) || 0)}</time>`,
      () => cloudPull(c.id), (x, y) => cloudRowMenu(x, y, c.id));
    li.classList.add('cloudrow'); li.title = mine ? 'Versão mais nova na nuvem' : 'Só na nuvem'; ul.append(li); $('#home').classList.remove('first');
  }
}
function cloudRowMenu(x, y, id) {
  openMenu(x, y, [['Abrir da nuvem', () => cloudPull(id)], '-', ['Excluir da nuvem', () => cloudDelete(id), true]]);
}
async function cloudDelete(id) {
  if (!await sure('Excluir da nuvem', 'A cópia na nuvem será apagada. Se o projeto estiver neste navegador, ele continua aqui.', 'Excluir')) return;
  try { await cloud('DELETE', `/p/${id}`); const v = lsGet(CV, {}); delete v[id]; lsSet(CV, v); const s = lsGet(CF, {}); delete s[id]; lsSet(CF, s); toast('Excluído da nuvem'); showHome(); } catch (e) { toast('Não consegui excluir da nuvem.'); }
}
