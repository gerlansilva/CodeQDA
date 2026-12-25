'use strict';
/* Sincronização com um repositório privado do GitHub. Cada projeto é uma pasta em codeqda/:
   projeto.json, codigos.csv, documentos/ (originais) e texto/ (texto extraído). */
(() => {
  const CFG = 'codeqda.gh.cfg', KEY = 'codeqda.gh', ROOT = 'codeqda/';
  const _put = put, _del = del, _open = openDB, _home = showHome;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let cfg = read(CFG, null), status = cfg ? 'off' : 'login', timer, started = false;
  const load = () => ({ p: {}, delP: [], ...read(KEY, {}) });
  const edit = fn => { const s = load(); fn(s); write(KEY, s); };
  const touch = id => edit(s => { const m = s.p[id] ||= {}; m.dirty = true; m.n = (m.n || 0) + 1; });

  /* ---------- API do GitHub ---------- */
  async function gh(path, method = 'GET', body) {
    // o token só é enviado para api.github.com
    const r = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { authorization: 'Bearer ' + cfg.token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    });
    if (!r.ok) throw Object.assign(new Error('github ' + r.status), { status: r.status });
    return r.json();
  }
  async function checkRepo() {
    const r = await gh('');
    if (!r.private) throw Object.assign(new Error('público'), { status: 'public' });
    return r.default_branch;
  }
  const bytes64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
  const readBlob = async sha => bytes64((await gh('/git/blobs/' + sha)).content);
  const readText = async sha => new TextDecoder().decode(await readBlob(sha));
  const textBlob = async s => (await gh('/git/blobs', 'POST', { content: s, encoding: 'utf-8' })).sha;
  const fileBlob = async f => (await gh('/git/blobs', 'POST', { content: await b64(f), encoding: 'base64' })).sha;

  async function snapshot() {
    let ref;
    try { ref = await gh('/git/ref/heads/' + cfg.branch); }
    catch (e) {
      if (e.status !== 404 && e.status !== 409) throw e;
      // repositório recém-criado, sem nenhum commit
      await gh('/contents/' + ROOT + 'LEIA-ME.md', 'PUT', { message: 'CodeQDA: cria a pasta', content: btoa('# Projetos do CodeQDA\n') });
      ref = await gh('/git/ref/heads/' + cfg.branch);
    }
    const commit = await gh('/git/commits/' + ref.object.sha);
    const tree = await gh(`/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw new Error('repositório grande demais');
    const files = new Map(tree.tree.filter(e => e.type === 'blob' && e.path.startsWith(ROOT)).map(e => [e.path, e.sha]));
    const projects = new Map();
    for (const [path, sha] of files) {
      const m = /^codeqda\/([^/]*--([a-z0-9]+))\/projeto\.json$/.exec(path);
      if (m) projects.set(m[2], { id: m[2], dir: ROOT + m[1] + '/', sha });
    }
    return { head: ref.object.sha, tree: commit.tree.sha, files, projects };
  }

  /* ---------- baixar ---------- */
  const find = (snap, prefix) => [...snap.files].find(([p]) => p.startsWith(prefix));
  async function download(snap, r) {
    const p = clean(JSON.parse(await readText(r.sha)));
    if (p.id !== r.id) throw new Error('projeto não confere com a pasta');
    for (const d of p.docs) {   // primeiro os arquivos, depois o projeto
      if (!await get('files', d.id)) {
        const f = find(snap, `${r.dir}documentos/${d.id}-`);
        if (!f) throw new Error('falta o arquivo de ' + d.name);
        const type = d.type === 'pdf' ? 'application/pdf' : 'application/octet-stream';
        await _put('files', d.id, new Blob([await readBlob(f[1])], { type }));
      }
      if (!await get('text', d.id)) {
        const t = snap.files.get(`${r.dir}texto/${d.id}.json`);
        if (!t) throw new Error('falta o texto de ' + d.name);
        await _put('text', d.id, JSON.parse(await readText(t)));
      }
    }
    return p;
  }
  async function adopt(snap, r) {
    const p = await download(snap, r);
    await _put('projects', p.id, p);
    edit(s => { s.p[p.id] = { sha: r.sha }; });
    return p;
  }
  async function dropLocal(id) {
    const p = await get('projects', id);
    for (const d of p?.docs || []) { await _del('files', d.id); await _del('text', d.id); }
    await _del('projects', id);
    edit(s => { delete s.p[id]; });
  }

  /* Alterado aqui e em outro aparelho: a versão daqui vira uma cópia, nada se perde. */
  async function conflict(snap, r, id) {
    await saveChain;
    const local = await get('projects', id);
    const remote = r ? await download(snap, r) : null;
    if (remote && JSON.stringify(remote) === JSON.stringify(local)) return edit(s => { s.p[id] = { sha: r.sha }; });
    const copy = JSON.parse(JSON.stringify(local)), map = {};
    for (const d of copy.docs) {
      const nid = map[d.id] = uid();
      const f = await get('files', d.id), t = await get('text', d.id);
      if (f) await _put('files', nid, f);
      if (t) { await _put('text', nid, t); TEXT[nid] = t; }
    }
    let s = JSON.stringify(copy);
    for (const [a, b] of Object.entries(map)) s = s.split(`"${a}"`).join(`"${b}"`).split(`:${a}"`).join(`:${b}"`);
    const np = JSON.parse(s);
    np.id = uid(); np.name += ' (deste aparelho)';
    await _put('projects', np.id, np); touch(np.id);
    if (remote) await adopt(snap, r); else await dropLocal(id);
    if (P && P.id === id) setProject(np);
    toast('O projeto mudou em outro aparelho. A sua versão foi guardada como cópia “(deste aparelho)”.', 10000);
  }

  async function pull(snap) {
    for (const r of snap.projects.values()) {
      const { p, delP } = load(), m = p[r.id];
      if (delP.includes(r.id)) continue;
      const local = await get('projects', r.id);
      if (!local) await adopt(snap, r);
      else if (!m || m.sha !== r.sha) {
        if (!m || m.dirty) await conflict(snap, r, r.id);
        else {
          await saveChain;
          const np = await adopt(snap, r);
          if (P && P.id === r.id) { const mode = S.mode, home = homeOpen(); setProject(np); if (!home) go(mode); }
        }
      }
    }
    // apagados em outro aparelho
    for (const [id, m] of Object.entries(load().p)) {
      if (!m.sha || snap.projects.has(id) || !await get('projects', id)) continue;
      if (m.dirty) await conflict(snap, null, id);
      else { await dropLocal(id); if (P && P.id === id) setProject(newProject('Meu projeto')); }
    }
    // o que só existe neste navegador sobe
    for (const p of await allProjects()) if (!snap.projects.has(p.id) && !load().p[p.id]) touch(p.id);
  }

  /* ---------- enviar: um commit por sincronização ---------- */
  const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'projeto';
  const fileName = s => s.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-80);
  function csv(p) { const cur = P; P = p; try { return '\ufeff' + codebook(); } finally { P = cur; } }

  async function push(snap) {
    const changes = new Map(), done = [], { p: state, delP } = load();
    const folder = id => [...snap.files.keys()].filter(path => new RegExp(`^codeqda/[^/]*--${id}/`).test(path));
    for (const id of delP) for (const path of folder(id)) changes.set(path, null);
    for (const [id, m] of Object.entries(state)) {
      if (!m.dirty) continue;
      const p = await get('projects', id);
      if (!p) { edit(s => { delete s.p[id]; }); continue; }
      const dir = `${ROOT}${slug(p.name)}--${id}/`, old = folder(id), keep = new Set();
      const add = async (path, make) => {
        keep.add(path);
        if (snap.files.has(path)) return;
        const moved = old.find(o => o.slice(o.indexOf('/', ROOT.length)) === path.slice(path.indexOf('/', ROOT.length)));
        changes.set(path, moved ? snap.files.get(moved) : await make());   // renomear não reenvia o arquivo
      };
      for (const d of p.docs) {
        const f = await get('files', d.id), t = await get('text', d.id);
        if (!f || !t) throw new Error('falta o arquivo de ' + d.name);
        await add(`${dir}documentos/${d.id}-${fileName(d.name)}`, () => fileBlob(f));
        await add(`${dir}texto/${d.id}.json`, () => textBlob(JSON.stringify(t)));
      }
      const sha = await textBlob(JSON.stringify(p, null, 1));
      changes.set(dir + 'projeto.json', sha); keep.add(dir + 'projeto.json');
      changes.set(dir + 'codigos.csv', await textBlob(csv(p))); keep.add(dir + 'codigos.csv');
      for (const path of old) if (!keep.has(path)) changes.set(path, null);
      done.push([id, sha, m.n]);
    }
    if (changes.size) {
      const tree = await gh('/git/trees', 'POST', {
        base_tree: snap.tree,
        tree: [...changes].map(([path, sha]) => ({ path, mode: '100644', type: 'blob', sha })),
      });
      const commit = await gh('/git/commits', 'POST', { message: 'CodeQDA: salvamento', tree: tree.sha, parents: [snap.head] });
      // sem forçar: se outro aparelho gravou antes, o GitHub recusa e tudo recomeça
      await gh('/git/refs/heads/' + cfg.branch, 'PATCH', { sha: commit.sha, force: false });
    }
    edit(s => {
      s.delP = s.delP.filter(id => !delP.includes(id));
      for (const [id, sha, n] of done) if (s.p[id]) { s.p[id].sha = sha; s.p[id].dirty = s.p[id].n !== n; }
    });
  }

  const FAIL = { 401: 'Token recusado pelo GitHub.', 403: 'O token não tem permissão de escrita (ou o limite do GitHub foi atingido).',
    404: 'Repositório não encontrado para este token.', public: 'O repositório é público. Use um privado.' };
  async function run() {
    if (!cfg) return;
    setStatus('busy');
    try {
      await saveChain;
      await checkRepo();
      for (let i = 0; ; i++) {
        const snap = await snapshot();
        await pull(snap);
        try { await push(i ? await snapshot() : snap); break; }
        catch (e) { if (i >= 2 || e.status !== 422) throw e; }
      }
      const pending = Object.values(load().p).some(m => m.dirty);
      setStatus(pending ? 'busy' : 'ok');
      if (pending) schedule();
    } catch (e) {
      console.warn('sincronização', e.message);
      setStatus([401, 404, 'public'].includes(e.status) ? 'login' : 'off');
      if (FAIL[e.status]) toast(FAIL[e.status], 9000);
      else if (!e.status && navigator.onLine) toast('Não sincronizou: ' + e.message, 9000);
    }
  }
  // um envio por vez, também entre abas
  const sync = () => navigator.locks ? navigator.locks.request('codeqda-sync', run) : run();
  function schedule(ms = 8000) { if (!cfg) return; clearTimeout(timer); timer = setTimeout(sync, ms); }

  put = async function (store, key, val) {
    await _put(store, key, val);
    if (store === 'projects' && cfg) { touch(key); setStatus('busy'); schedule(); }
  };
  del = async function (store, key) {
    await _del(store, key);
    if (store === 'projects' && cfg) { edit(s => { if (s.p[key]?.sha) s.delP.push(key); delete s.p[key]; }); schedule(); }
  };

  /* ---------- conectar e botão ---------- */
  const CLOUD = '<svg viewBox="0 0 256 256" width="20" height="20" fill="currentColor"><path d="M160,40A88.09,88.09,0,0,0,81.29,88.67,64,64,0,1,0,72,216h88a88,88,0,0,0,0-176Zm0,160H72a48,48,0,0,1,0-96c1.1,0,2.2,0,3.29.11A88,88,0,0,0,72,128a8,8,0,0,0,16,0,72,72,0,1,1,72,72Z"/></svg>';
  const TITLES = { ok: 'Salvo no GitHub', busy: 'Enviando…', off: 'Não sincronizado: salvo só neste aparelho', login: 'Conectar ao GitHub' };
  function paint(b) { b.dataset.s = status; b.title = TITLES[status]; b.setAttribute('aria-label', TITLES[status]); }
  function setStatus(s) { status = s; document.querySelectorAll('.cloud').forEach(paint); }
  function button(parent, before) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cloud'; b.innerHTML = CLOUD + '<i></i>'; paint(b);
    b.onclick = () => {
      if (!cfg) return connect();
      const r = b.getBoundingClientRect();
      openMenu(r.left, r.bottom + 6, [['Sincronizar agora', () => sync()], ['Trocar token ou repositório', connect], ['Desconectar do GitHub', disconnect]]);
    };
    parent.insertBefore(b, before || null);
  }
  async function connect() {
    const repo = (await modal('Repositório privado', `<input type="text" placeholder="usuário/repositório" aria-label="Repositório" value="${esc(cfg?.repo || '')}">`, 'Avançar'))?.trim();
    if (!repo) return;
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(repo)) return toast('Escreva como usuário/repositório.', 5000);
    const token = (await modal('Token do GitHub', '<input type="password" autocomplete="off" placeholder="github_pat_…" aria-label="Token">', 'Conectar'))?.trim();
    if (!token) return;
    const before = cfg;
    cfg = { repo, token };
    try { cfg.branch = await checkRepo(); }
    catch (e) { cfg = before; return toast(FAIL[e.status] || 'Não foi possível falar com o GitHub.', 8000); }
    if (before?.repo !== repo) write(KEY, null);   // outro repositório, outra história
    write(CFG, cfg);
    await sync(); if (homeOpen()) await showHome();
  }
  async function disconnect() {
    await sync();
    cfg = null; write(CFG, null); setStatus('login');
    toast('Token apagado deste aparelho. Os projetos continuam aqui e no GitHub.', 7000);
  }

  showHome = async function () {
    await _home();
    const head = document.querySelector('#home header');
    if (started && head && !head.querySelector('.cloud')) button(head, head.querySelector('[data-open]'));
  };
  openDB = async function () {
    dbh = await _open();
    started = true;
    const acts = document.querySelector('#acts');
    button(acts, acts.firstChild);
    addEventListener('online', () => sync());
    document.addEventListener('visibilitychange', () => { if (!document.querySelector('.back')) sync(); });
    if (cfg) await sync();
    return dbh;
  };
})();
