'use strict';
/* Estado, armazenamento, desfazer e utilidades */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/* cores de código: distinguíveis entre si e nenhuma é o laranja da marca, reservado às ações */
const COLORS = ['#0e7c86', '#2563b0', '#c2571a', '#b23a6f', '#a8741a', '#3d7a34', '#c0392b', '#5b6b82', '#8a5a3c', '#6b7d1f'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let P = null;                 // projeto aberto
const TEXT = {};              // docId -> páginas [{w,h,items:[{s,o,x,y,w,h}], text}]
const MEM = { files: {}, text: {}, projects: {} };  // reserva se não houver IndexedDB
let dbh = null, undoStack = [], redoStack = [], lastSnap = '', storageBroken = false;

function openDB() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('codeqda', 1);
      r.onupgradeneeded = () => ['projects', 'files', 'text'].forEach(n => r.result.createObjectStore(n));
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
function idb(store, mode, fn) {
  return new Promise((res, rej) => {
    const t = dbh.transaction(store, mode), rq = fn(t.objectStore(store));
    t.oncomplete = () => res(rq.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
async function put(store, key, val) {
  MEM[store][key] = val;
  if (!dbh) return warnStorage();
  try { await idb(store, 'readwrite', s => s.put(val, key)); } catch (e) { warnStorage(); }
}
async function get(store, key) {
  if (dbh) { try { const v = await idb(store, 'readonly', s => s.get(key)); if (v !== undefined) return v; } catch (e) {} }
  return MEM[store][key];
}
async function del(store, key) {
  delete MEM[store][key];
  if (dbh) try { await idb(store, 'readwrite', s => s.delete(key)); } catch (e) {}
}
async function allProjects() {
  if (dbh) { try { return await idb('projects', 'readonly', s => s.getAll()); } catch (e) {} }
  return Object.values(MEM.projects);
}
function warnStorage() {
  storageBroken = true;
  toast('Não foi possível salvar neste navegador. Exporte uma cópia do projeto.', 8000);
}

const newProject = name => ({ id: uid(), name, created: Date.now(), updated: Date.now(), rev: 0,
  docs: [], quotes: [], codes: [], links: [], memos: [], relations: [], nets: [], groups: [], view: {} });

let saveChain = Promise.resolve(), savedRev = 0, savedId = null;
function persist() {
  P.updated = Date.now(); P.rev++;
  const copy = JSON.parse(JSON.stringify(P));
  saveChain = saveChain.then(async () => {
    const stored = await get('projects', copy.id);
    if (stored && stored.id === savedId && stored.rev !== savedRev) toast('Este projeto foi alterado em outra aba. Recarregue a página.', 8000);
    else { await put('projects', copy.id, copy); savedRev = copy.rev; }
  });
  try { localStorage.setItem('codeqda.last', P.id); } catch (e) {}
  if (typeof cloudSoon === 'function') cloudSoon();
}
const snap = () => JSON.stringify([P.docs, P.quotes, P.codes, P.links, P.memos, P.relations, P.nets, P.groups]);
/** Registra uma mudança: guarda o estado anterior para desfazer, salva e redesenha. */
function commit(redraw = true) {
  if (S.batch) return;
  const now = snap();
  if (now !== lastSnap) { undoStack.push(lastSnap); if (undoStack.length > 100) undoStack.shift(); redoStack = []; lastSnap = now; persist(); }
  if (redraw) refresh();
}
function restore(json) {
  [P.docs, P.quotes, P.codes, P.links, P.memos, P.relations, P.nets, P.groups] = JSON.parse(json);
  lastSnap = json; persist();
  if (S.doc && !P.docs.some(d => d.id === S.doc)) S.doc = P.docs[0]?.id || null;
  if (S.net && !P.nets.some(n => n.id === S.net)) S.net = null;
  S.rendered = null; refresh();
}
function undo() { if (undoStack.length) { redoStack.push(lastSnap); restore(undoStack.pop()); } }
function redo() { if (redoStack.length) { undoStack.push(lastSnap); restore(redoStack.pop()); } }

/* Consultas */
const byId = (list, id) => list.find(x => x.id === id);
const code = id => byId(P.codes, id);
const quote = id => byId(P.quotes, id);
const doc = id => byId(P.docs, id);
const codesOf = q => P.links.filter(l => l.quote === q).map(l => code(l.code)).filter(Boolean);
function descendants(cid) { const out = [cid]; for (const c of P.codes) if (c.parent === cid) out.push(...descendants(c.id)); return out; }
const orderQ = (a, b) => P.docs.indexOf(doc(a.doc)) - P.docs.indexOf(doc(b.doc)) || a.start.p - b.start.p || a.start.o - b.start.o;
function quotesOfCode(cid) { const ids = new Set(descendants(cid)); const q = new Set(P.links.filter(l => ids.has(l.code)).map(l => l.quote)); return P.quotes.filter(x => q.has(x.id)).sort(orderQ); }
const memosOf = (type, id) => P.memos.filter(m => m.target && m.target.type === type && m.target.id === id);
/** Como o documento é nomeado numa citação: participante, autor e ano, ou o nome do arquivo. */
const refName = d => d.meta?.participant || (d.meta?.author ? [d.meta.author, d.meta.year].filter(Boolean).join(', ') : baseName(d.name));
/** Página no PDF; parágrafo nos textos, que não têm página. */
function place(q) {
  if (doc(q.doc)?.type !== 'pdf') {
    const pg = TEXT[q.doc]?.[0];
    if (pg) return '§ ' + pg.text.slice(0, q.start.o).split('\n').length;
  }
  return `p. ${q.start.p + 1}${q.end.p !== q.start.p ? '–' + (q.end.p + 1) : ''}`;
}
const ref = q => doc(q.doc) ? `${refName(doc(q.doc))}, ${place(q)}` : '?';
const cite = q => q.area ? `[imagem ${qid(q)}] (${ref(q)})` : `“${q.text}” (${ref(q)})`;
/** Número estável de um trecho: documento:ordem de criação, como “1:3”. */
function qid(q) {
  const d = doc(q.doc);
  if (!d) return '?';
  if (!d.num) d.num = 1 + Math.max(0, ...P.docs.map(x => x.num || 0));
  if (!q.n) q.n = 1 + Math.max(0, ...P.quotes.filter(x => x.doc === q.doc).map(x => x.n || 0));
  return d.num + ':' + q.n;
}
const short = (s, n = 60) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

/* Ícones */
/* Ícones: Phosphor Icons, licença MIT */
const PATHS = {
  cloud: '<path d="M160,40A88.09,88.09,0,0,0,81.29,88.67,64,64,0,1,0,72,216h88a88,88,0,0,0,0-176Zm0,160H72a48,48,0,0,1,0-96c1.1,0,2.2,0,3.29.11A88,88,0,0,0,72,128a8,8,0,0,0,16,0,72,72,0,1,1,72,72Z"/>',
  user: '<path d="M230.92,212c-15.23-26.33-38.7-45.21-66.09-54.16a72,72,0,1,0-73.66,0C63.78,166.78,40.31,185.66,25.08,212a8,8,0,1,0,13.85,8c18.84-32.56,52.14-52,89.07-52s70.23,19.44,89.07,52a8,8,0,1,0,13.85-8ZM72,96a56,56,0,1,1,56,56A56.06,56.06,0,0,1,72,96Z"/>',
  panel: '<path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,56H80V200H40ZM216,200H96V56H216V200Z"/>',
  split: '<path d="M229.66,189.66l-32,32a8,8,0,0,1-11.32,0l-32-32a8,8,0,0,1,11.32-11.32L184,196.69V139.31l-56-56-56,56v57.38l18.34-18.35a8,8,0,0,1,11.32,11.32l-32,32a8,8,0,0,1-11.32,0l-32-32a8,8,0,0,1,11.32-11.32L56,196.69V136a8,8,0,0,1,2.34-5.66L120,68.69V24a8,8,0,0,1,16,0V68.69l61.66,61.65A8,8,0,0,1,200,136v60.69l18.34-18.35a8,8,0,0,1,11.32,11.32Z"/>',
  minus: '<path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128Z"/>',
  unlink: '<path d="M198.63,57.37a32,32,0,0,0-45.19-.06L141.79,69.52a8,8,0,0,1-11.58-11l11.72-12.29a1.59,1.59,0,0,1,.13-.13,48,48,0,0,1,67.88,67.88,1.59,1.59,0,0,1-.13.13l-12.29,11.72a8,8,0,0,1-11-11.58l12.21-11.65A32,32,0,0,0,198.63,57.37ZM114.21,186.48l-11.65,12.21a32,32,0,0,1-45.25-45.25l12.21-11.65a8,8,0,0,0-11-11.58L46.19,141.93a1.59,1.59,0,0,0-.13.13,48,48,0,0,0,67.88,67.88,1.59,1.59,0,0,0,.13-.13l11.72-12.29a8,8,0,1,0-11.58-11ZM216,152H192a8,8,0,0,0,0,16h24a8,8,0,0,0,0-16ZM40,104H64a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16Zm120,80a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V192A8,8,0,0,0,160,184ZM96,72a8,8,0,0,0,8-8V40a8,8,0,0,0-16,0V64A8,8,0,0,0,96,72Z"/>',
  category: '<path d="M160,112h48a16,16,0,0,0,16-16V48a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16V64H128a24,24,0,0,0-24,24v32H72v-8A16,16,0,0,0,56,96H24A16,16,0,0,0,8,112v32a16,16,0,0,0,16,16H56a16,16,0,0,0,16-16v-8h32v32a24,24,0,0,0,24,24h16v16a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V160a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16v16H128a8,8,0,0,1-8-8V88a8,8,0,0,1,8-8h16V96A16,16,0,0,0,160,112ZM56,144H24V112H56v32Zm104,16h48v48H160Zm0-112h48V96H160Z"/>',
  merge: '<path d="M192,40v64a8,8,0,0,1-2.34,5.66L136,163.31v49.38l18.34-18.35a8,8,0,0,1,11.32,11.32l-32,32a8,8,0,0,1-11.32,0l-32-32a8,8,0,0,1,11.32-11.32L120,212.69V163.31L66.34,109.66A8,8,0,0,1,64,104V40a8,8,0,0,1,16,0v60.69l48,48,48-48V40a8,8,0,0,1,16,0Z"/>',
  contra: '<path d="M213.66,181.66l-32,32a8,8,0,0,1-11.32-11.32L188.69,184H48a8,8,0,0,1,0-16H188.69l-18.35-18.34a8,8,0,0,1,11.32-11.32l32,32A8,8,0,0,1,213.66,181.66Zm-139.32-64a8,8,0,0,0,11.32-11.32L67.31,88H208a8,8,0,0,0,0-16H67.31L85.66,53.66A8,8,0,0,0,74.34,42.34l-32,32a8,8,0,0,0,0,11.32Z"/>',
  open: '<path d="M245,110.64A16,16,0,0,0,232,104H216V88a16,16,0,0,0-16-16H130.67L102.94,51.2a16.14,16.14,0,0,0-9.6-3.2H40A16,16,0,0,0,24,64V208h0a8,8,0,0,0,8,8H211.1a8,8,0,0,0,7.59-5.47l28.49-85.47A16.05,16.05,0,0,0,245,110.64ZM93.34,64,123.2,86.4A8,8,0,0,0,128,88h72v16H69.77a16,16,0,0,0-15.18,10.94L40,158.7V64Zm112,136H43.1l26.67-80H232Z"/>',
  docadd: '<path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-40-64a8,8,0,0,1-8,8H136v16a8,8,0,0,1-16,0V160H104a8,8,0,0,1,0-16h16V128a8,8,0,0,1,16,0v16h16A8,8,0,0,1,160,152Z"/>',
  net: '<path d="M152,128a24,24,0,1,1-24-24A24,24,0,0,1,152,128Z" opacity="0.2"/><path d="M200,152a31.84,31.84,0,0,0-19.53,6.68l-23.11-18A31.65,31.65,0,0,0,160,128c0-.74,0-1.48-.08-2.21l13.23-4.41A32,32,0,1,0,168,104c0,.74,0,1.48.08,2.21l-13.23,4.41A32,32,0,0,0,128,96a32.59,32.59,0,0,0-5.27.44L115.89,81A32,32,0,1,0,96,88a32.59,32.59,0,0,0,5.27-.44l6.84,15.4a31.92,31.92,0,0,0-8.57,39.64L73.83,165.44a32.06,32.06,0,1,0,10.63,12l25.71-22.84a31.91,31.91,0,0,0,37.36-1.24l23.11,18A31.65,31.65,0,0,0,168,184a32,32,0,1,0,32-32Zm0-64a16,16,0,1,1-16,16A16,16,0,0,1,200,88ZM80,56A16,16,0,1,1,96,72,16,16,0,0,1,80,56ZM56,208a16,16,0,1,1,16-16A16,16,0,0,1,56,208Zm56-80a16,16,0,1,1,16,16A16,16,0,0,1,112,128Zm88,72a16,16,0,1,1,16-16A16,16,0,0,1,200,200Z"/>',
  memo: '<path d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128ZM84,116a12,12,0,1,0,12,12A12,12,0,0,0,84,116Zm88,0a12,12,0,1,0,12,12A12,12,0,0,0,172,116Zm60,12A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Zm-16,0A88,88,0,1,0,51.81,172.06a8,8,0,0,1,.66,6.54L40,216,77.4,203.53a7.85,7.85,0,0,1,2.53-.42,8,8,0,0,1,4,1.08A88,88,0,0,0,216,128Z"/>',
  export: '<path d="M216,112v96a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V112A16,16,0,0,1,56,96H80a8,8,0,0,1,0,16H56v96H200V112H176a8,8,0,0,1,0-16h24A16,16,0,0,1,216,112ZM93.66,69.66,120,43.31V136a8,8,0,0,0,16,0V43.31l26.34,26.35a8,8,0,0,0,11.32-11.32l-40-40a8,8,0,0,0-11.32,0l-40,40A8,8,0,0,0,93.66,69.66Z"/>',
  undo: '<path d="M232,144a64.07,64.07,0,0,1-64,64H80a8,8,0,0,1,0-16h88a48,48,0,0,0,0-96H51.31l34.35,34.34a8,8,0,0,1-11.32,11.32l-48-48a8,8,0,0,1,0-11.32l48-48A8,8,0,0,1,85.66,45.66L51.31,80H168A64.07,64.07,0,0,1,232,144Z"/>',
  redo: '<path d="M170.34,130.34,204.69,96H88a48,48,0,0,0,0,96h88a8,8,0,0,1,0,16H88A64,64,0,0,1,88,80H204.69L170.34,45.66a8,8,0,0,1,11.32-11.32l48,48a8,8,0,0,1,0,11.32l-48,48a8,8,0,0,1-11.32-11.32Z"/>',
  read: '<path d="M208,72V184a8,8,0,0,1-8,8H176V104L136,64H80V40a8,8,0,0,1,8-8h80Z" opacity="0.2"/><path d="M213.66,66.34l-40-40A8,8,0,0,0,168,24H88A16,16,0,0,0,72,40V56H56A16,16,0,0,0,40,72V216a16,16,0,0,0,16,16H168a16,16,0,0,0,16-16V200h16a16,16,0,0,0,16-16V72A8,8,0,0,0,213.66,66.34ZM168,216H56V72h76.69L168,107.31v84.53c0,.06,0,.11,0,.16s0,.1,0,.16V216Zm32-32H184V104a8,8,0,0,0-2.34-5.66l-40-40A8,8,0,0,0,136,56H88V40h76.69L200,75.31Zm-56-32a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h48A8,8,0,0,1,144,152Zm0,32a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h48A8,8,0,0,1,144,184Z"/>',
  board: '<path d="M237.66,153,153,237.66a8,8,0,0,1-11.31,0L42.34,138.34A8,8,0,0,1,40,132.69V40h92.69a8,8,0,0,1,5.65,2.34l99.32,99.32A8,8,0,0,1,237.66,153Z" opacity="0.2"/><path d="M243.31,136,144,36.69A15.86,15.86,0,0,0,132.69,32H40a8,8,0,0,0-8,8v92.69A15.86,15.86,0,0,0,36.69,144L136,243.31a16,16,0,0,0,22.63,0l84.68-84.68a16,16,0,0,0,0-22.63Zm-96,96L48,132.69V48h84.69L232,147.31ZM96,84A12,12,0,1,1,84,72,12,12,0,0,1,96,84Z"/>',
  write: '<path d="M80,40V216H48a8,8,0,0,1-8-8V48a8,8,0,0,1,8-8Z" opacity="0.2"/><path d="M184,112a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16h64A8,8,0,0,1,184,112Zm-8,24H112a8,8,0,0,0,0,16h64a8,8,0,0,0,0-16Zm48-88V208a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V48A16,16,0,0,1,48,32H208A16,16,0,0,1,224,48ZM48,208H72V48H48Zm160,0V48H88V208H208Z"/>',
  manage: '<path d="M88,104v96H32V104Z" opacity="0.2"/><path d="M224,48H32a8,8,0,0,0-8,8V192a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A8,8,0,0,0,224,48ZM40,112H80v32H40Zm56,0H216v32H96ZM216,64V96H40V64ZM40,160H80v32H40Zm176,32H96V160H216v32Z"/>',
  plus: '<path d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z"/>',
  x: '<path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/>',
  mark: '<path d="M253.66,106.34a8,8,0,0,0-11.32,0L192,156.69,107.31,72l50.35-50.34a8,8,0,1,0-11.32-11.32L96,60.69A16,16,0,0,0,93.18,79.5L72,100.69a16,16,0,0,0,0,22.62L76.69,128,18.34,186.34a8,8,0,0,0,3.13,13.25l72,24A7.88,7.88,0,0,0,96,224a8,8,0,0,0,5.66-2.34L136,187.31l4.69,4.69a16,16,0,0,0,22.62,0l21.19-21.18A16,16,0,0,0,203.31,168l50.35-50.34A8,8,0,0,0,253.66,106.34ZM93.84,206.85l-55-18.35L88,139.31,124.69,176ZM152,180.69,83.31,112,104,91.31,172.69,160Z"/>',
  tag: '<path d="M243.31,136,144,36.69A15.86,15.86,0,0,0,132.69,32H40a8,8,0,0,0-8,8v92.69A15.86,15.86,0,0,0,36.69,144L136,243.31a16,16,0,0,0,22.63,0l84.68-84.68a16,16,0,0,0,0-22.63Zm-96,96L48,132.69V48h84.69L232,147.31ZM96,84A12,12,0,1,1,84,72,12,12,0,0,1,96,84Z"/>',
  open_code: '<path d="M243.31,136,144,36.69A15.86,15.86,0,0,0,132.69,32H40a8,8,0,0,0-8,8v92.69A15.86,15.86,0,0,0,36.69,144L136,243.31a16,16,0,0,0,22.63,0l84.68-84.68a16,16,0,0,0,0-22.63Zm-96,96L48,132.69V48h84.69L232,147.31ZM96,84A12,12,0,1,1,84,72,12,12,0,0,1,96,84Z"/>',
  list: '<path d="M224,128a8,8,0,0,1-8,8H128a8,8,0,0,1,0-16h88A8,8,0,0,1,224,128ZM128,72h88a8,8,0,0,0,0-16H128a8,8,0,0,0,0,16Zm88,112H128a8,8,0,0,0,0,16h88a8,8,0,0,0,0-16ZM82.34,42.34,56,68.69,45.66,58.34A8,8,0,0,0,34.34,69.66l16,16a8,8,0,0,0,11.32,0l32-32A8,8,0,0,0,82.34,42.34Zm0,64L56,132.69,45.66,122.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Zm0,64L56,196.69,45.66,186.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Z"/>',
  vivo: '<path d="M100,56H40A16,16,0,0,0,24,72v64a16,16,0,0,0,16,16h60v8a32,32,0,0,1-32,32,8,8,0,0,0,0,16,48.05,48.05,0,0,0,48-48V72A16,16,0,0,0,100,56Zm0,80H40V72h60ZM216,56H156a16,16,0,0,0-16,16v64a16,16,0,0,0,16,16h60v8a32,32,0,0,1-32,32,8,8,0,0,0,0,16,48.05,48.05,0,0,0,48-48V72A16,16,0,0,0,216,56Zm0,80H156V72h60Z"/>',
  quick: '<path d="M215.79,118.17a8,8,0,0,0-5-5.66L153.18,90.9l14.66-73.33a8,8,0,0,0-13.69-7l-112,120a8,8,0,0,0,3,13l57.63,21.61L88.16,238.43a8,8,0,0,0,13.69,7l112-120A8,8,0,0,0,215.79,118.17ZM109.37,214l10.47-52.38a8,8,0,0,0-5-9.06L62,132.71l84.62-90.66L136.16,94.43a8,8,0,0,0,5,9.06l52.8,19.8Z"/>',
  auto: '<path d="M152,112a8,8,0,0,1-8,8H120v24a8,8,0,0,1-16,0V120H80a8,8,0,0,1,0-16h24V80a8,8,0,0,1,16,0v24h24A8,8,0,0,1,152,112Zm77.66,117.66a8,8,0,0,1-11.32,0l-50.06-50.07a88.11,88.11,0,1,1,11.31-11.31l50.07,50.06A8,8,0,0,1,229.66,229.66ZM112,184a72,72,0,1,0-72-72A72.08,72.08,0,0,0,112,184Z"/>',
  group: '<path d="M160,112h48a16,16,0,0,0,16-16V48a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16V64H128a24,24,0,0,0-24,24v32H72v-8A16,16,0,0,0,56,96H24A16,16,0,0,0,8,112v32a16,16,0,0,0,16,16H56a16,16,0,0,0,16-16v-8h32v32a24,24,0,0,0,24,24h16v16a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V160a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16v16H128a8,8,0,0,1-8-8V88a8,8,0,0,1,8-8h16V96A16,16,0,0,0,160,112ZM56,144H24V112H56v32Zm104,16h48v48H160Zm0-112h48V96H160Z"/>',
  arrange: '<path d="M172,76a44,44,0,1,0-44,44A44.05,44.05,0,0,0,172,76Zm-44,28a28,28,0,1,1,28-28A28,28,0,0,1,128,104Zm60,24a44,44,0,1,0,44,44A44.05,44.05,0,0,0,188,128Zm0,72a28,28,0,1,1,28-28A28,28,0,0,1,188,200ZM68,128a44,44,0,1,0,44,44A44.05,44.05,0,0,0,68,128Zm0,72a28,28,0,1,1,28-28A28,28,0,0,1,68,200Z"/>',
  bring: '<path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm48-88a8,8,0,0,1-8,8H136v32a8,8,0,0,1-16,0V136H88a8,8,0,0,1,0-16h32V88a8,8,0,0,1,16,0v32h32A8,8,0,0,1,176,128Z"/>',
  eye: '<path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"/>',
  copy: '<path d="M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z"/>',
  area: '<path d="M152,40a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16h32A8,8,0,0,1,152,40Zm-8,168H112a8,8,0,0,0,0,16h32a8,8,0,0,0,0-16ZM208,48V72a8,8,0,0,0,16,0V48a16,16,0,0,0-16-16H184a8,8,0,0,0,0,16Zm8,56a8,8,0,0,0-8,8v32a8,8,0,0,0,16,0V112A8,8,0,0,0,216,104ZM40,152a8,8,0,0,0,8-8V112a8,8,0,0,0-16,0v32A8,8,0,0,0,40,152Zm32,56H48V184a8,8,0,0,0-16,0v24a16,16,0,0,0,16,16H72a8,8,0,0,0,0-16ZM72,32H48A16,16,0,0,0,32,48V72a8,8,0,0,0,16,0V48H72a8,8,0,0,0,0-16ZM240,208H224V192a8,8,0,0,0-16,0v16H192a8,8,0,0,0,0,16h16v16a8,8,0,0,0,16,0V224h16a8,8,0,0,0,0-16Z"/>',
  back: '<path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"/>',
  search: '<path d="M192,112a80,80,0,1,1-80-80A80,80,0,0,1,192,112Z" opacity="0.2"/><path d="M229.66,218.34,179.6,168.28a88.21,88.21,0,1,0-11.32,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>',
  pencil: '<path d="M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69A15.86,15.86,0,0,0,104,219.31L227.31,96a16,16,0,0,0,0-22.63ZM92.69,208H48V163.31l88-88L180.69,120ZM192,108.68,147.31,64l24-24L216,84.68Z"/>',
  trash: '<path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z"/>',
  palette: '<path d="M200.77,53.89A103.27,103.27,0,0,0,128,24h-1.07A104,104,0,0,0,24,128c0,43,26.58,79.06,69.36,94.17A32,32,0,0,0,136,192a16,16,0,0,1,16-16h46.21a31.81,31.81,0,0,0,31.2-24.88,104.43,104.43,0,0,0,2.59-24A103.28,103.28,0,0,0,200.77,53.89Zm13,93.71A15.89,15.89,0,0,1,198.21,160H152a32,32,0,0,0-32,32,16,16,0,0,1-21.31,15.07C62.49,194.3,40,164,40,128a88,88,0,0,1,87.09-88h.9a88.35,88.35,0,0,1,88,87.25A88.86,88.86,0,0,1,213.81,147.6ZM140,76a12,12,0,1,1-12-12A12,12,0,0,1,140,76ZM96,100A12,12,0,1,1,84,88,12,12,0,0,1,96,100Zm0,56a12,12,0,1,1-12-12A12,12,0,0,1,96,156Zm88-56a12,12,0,1,1-12-12A12,12,0,0,1,184,100Z"/>',
  doc: '<path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-32-80a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,136Zm0,32a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,168Z"/>',
  caret: '<path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z"/>',
};
const icon = n => `<svg class="i" viewBox="0 0 256 256" aria-hidden="true">${PATHS[n]}</svg>`;

/* Menu, diálogos e avisos */
/** O ícone de cada opção sai do próprio rótulo, para todos os menus ficarem iguais. */
const MENU_ICONS = [[/tela inicial/i, 'open'], [/^comentar/i, 'memo'], [/capítulo/i, 'doc'], [/^dados/i, 'doc'], [/^separar/i, 'split'], [/^tirar|^desligar|^deixar de ser/i, 'unlink'], [/diminuir/i, 'minus'], [/^abrir cópia/i, 'open'], [/categoria/i, 'category'], [/juntar/i, 'merge'], [/contraponto|tensionar/i, 'contra'], [/^excluir|^tirar|^desligar|^deixar/i, 'trash'], [/renomear/i, 'pencil'], [/^cor/i, 'palette'], [/anotar|\bnota\b|memo|justificativa|definição/i, 'memo'],
  [/figura do mapa/i, 'export'], [/mapa|ligar|ligados|trazer/i, 'net'], [/^aberta|novo código|subcódigo/i, 'open_code'], [/por lista|codificar…|outros códigos/i, 'list'], [/in vivo/i, 'vivo'], [/rápida/i, 'quick'], [/automática/i, 'auto'],
  [/buscar/i, 'search'], [/grifar/i, 'mark'], [/área|áreas/i, 'area'], [/categoria|juntar|mover/i, 'group'], [/gerenci|mais opções/i, 'manage'], [/importar/i, 'docadd'], [/desfazer/i, 'undo'], [/refazer/i, 'redo'],
  [/copiar|copia/i, 'copy'], [/exportar|cópia|planilha|csv|texto\)/i, 'export'], [/projeto/i, 'open'], [/trechos|códigos|ver |abrir/i, 'eye'], [/colunas|círculo/i, 'arrange'], [/aumentar/i, 'plus'], [/escrever|nova nota/i, 'write'], [/documento|material/i, 'doc']];
function openMenu(x, y, items) {
  const m = $('#menu'); m.innerHTML = ''; delete m.dataset.bar; m.classList.remove('pop'); delete m.dataset.side;
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(document.createElement('hr')); continue; }
    if (it.el) { m.append(it.el); continue; }
    const [label, fn, danger, key, off] = it, b = document.createElement('button');
    b.innerHTML = icon(MENU_ICONS.find(([re]) => re.test(label.replace(/“[^”]*”/g, '')))?.[1] || 'net') + `<span>${esc(label)}</span>${key ? `<kbd>${key}</kbd>` : ''}`;
    if (danger) b.className = 'danger';
    b.disabled = !!off;
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => { closeMenu(); fn(x, y); };
    m.append(b);
  }
  m.hidden = false;
  if (y < 130) m.dataset.bar = '1';
  placeAt(m, x, y);
}
function placeAt(el, x, y) {
  el.style.left = Math.max(6, Math.min(x, innerWidth - el.offsetWidth - 6)) + 'px';
  el.style.top = Math.max(6, Math.min(y, innerHeight - el.offsetHeight - 6)) + 'px';
}
function closeMenu() { $('#menu').hidden = true; }
/** Lista filtrável dentro do menu; Enter aceita o item marcado ou cria um novo. */
function picker(x, y, { options, placeholder, onPick, onNew }) {
  const box = document.createElement('div'), inp = document.createElement('input'), list = document.createElement('div');
  inp.placeholder = placeholder; box.append(inp, list);
  let shown = [], sel = 0;
  const choose = i => { closeMenu(); const o = shown[i]; if (o.isNew) onNew(o.value); else onPick(o.value); };
  const draw = () => {
    const t = inp.value.trim();
    shown = options.filter(o => fold(o.label).includes(fold(t)));
    if (t && onNew && !options.some(o => fold(o.label) === fold(t))) shown.push({ label: `Criar “${t}”`, value: t, isNew: true });
    sel = Math.max(0, Math.min(sel, shown.length - 1));
    list.innerHTML = '';
    shown.forEach((o, i) => {
      const b = document.createElement('button'); b.textContent = o.label; if (i === sel) b.className = 'sel';
      b.onclick = () => choose(i); list.append(b);
    });
  };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { sel++; draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel--; draw(); e.preventDefault(); }
    if (e.key === 'Enter' && shown.length) { e.preventDefault(); choose(sel); }
  };
  draw();
  openMenu(x, y, [{ el: box }]);
  inp.focus();
}
function modal(title, bodyHTML, okLabel = 'OK', danger = false) {
  return new Promise(res => {
    const back = document.createElement('div'); back.className = 'back';
    back.innerHTML = `<div class="modal" role="dialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${bodyHTML}<div class="acts"><button data-no>Cancelar</button><button class="primary" data-ok>${esc(okLabel)}</button></div></div>`;
    document.body.append(back);
    const field = back.querySelector('input,textarea');
    const done = v => { back.remove(); res(v); };
    back.querySelector('[data-no]').onclick = () => done(null);
    back.querySelector('[data-ok]').onclick = () => done(field ? field.value : true);
    back.onpointerdown = e => { if (e.target === back) done(null); };
    back.onkeydown = e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter' && e.target.tagName === 'INPUT') done(field.value); };
    (field || back.querySelector('[data-ok]')).focus();
    if (field && field.select) field.select();
  });
}
const ask = (title, value = '') => modal(title, `<input type="text" value="${esc(value)}">`);
const sure = (title, text, ok) => modal(title, `<p>${esc(text)}</p>`, ok, true);
let toastT;
const $$ = s => [...document.querySelectorAll(s)];
function toast(msg, ms = 3000) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); toast('Copiado'); }
  catch (e) { modal('Copiar', `<textarea>${esc(s)}</textarea>`, 'Fechar'); }
}
const baseName = s => s.replace(/\.(pdf|docx|txt|md)$/i, '');
