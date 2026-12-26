'use strict';
/* Rede: os nós são as coisas do projeto; as linhas saem dos dados */
const NS = 'http://www.w3.org/2000/svg';
const SUGGESTED = ['está associado a', 'é parte de', 'é causa de', 'contradiz', 'é exemplo de', 'favorece', 'dificulta'];
let cam = { x: 0, y: 0, k: 1 }, curNet = null;
const net = () => byId(P.nets, S.net);
const thing = (type, id) => type === 'code' ? code(id) : type === 'quote' ? quote(id) : type === 'memo' ? byId(P.memos, id) : doc(id);
const has = (n, type, id) => n.items.some(i => i.id === id);
function dropFromNets(type, id) { for (const n of P.nets) n.items = n.items.filter(i => i.id !== id); }

/** Vizinhos diretos de uma coisa, segundo os dados. */
function neighbours(type, id) {
  const out = [];
  const add = (t, i) => out.push({ type: t, id: i });
  if (type === 'code') {
    const c = code(id);
    if (c.parent) add('code', c.parent);
    P.codes.filter(s => s.parent === id).forEach(s => add('code', s.id));
    P.links.filter(l => l.code === id).forEach(l => add('quote', l.quote));
    P.relations.forEach(r => { if (r.from === id) add('code', r.to); if (r.to === id) add('code', r.from); });
    memosOf('code', id).forEach(m => add('memo', m.id));
  } else if (type === 'quote') {
    codesOf(id).forEach(c => add('code', c.id)); memosOf('quote', id).forEach(m => add('memo', m.id));
  } else if (type === 'memo') {
    const t = byId(P.memos, id).target; if (t) add(t.type, t.id);
  } else if (type === 'doc') {
    P.quotes.filter(q => q.doc === id).forEach(q => { add('quote', q.id); codesOf(q.id).forEach(c => add('code', c.id)); });
    memosOf('doc', id).forEach(m => add('memo', m.id));
  }
  return out.filter((x, i) => thing(x.type, x.id) && out.findIndex(y => y.id === x.id) === i);
}
function edges(n) {
  const out = [], inN = id => n.items.some(i => i.id === id);
  for (const l of P.links) if (inN(l.quote) && inN(l.code)) out.push({ kind: 'cod', a: l.code, b: l.quote, label: codingName(l.code, l.quote) });
  for (const c of P.codes) if (c.parent && inN(c.id) && inN(c.parent)) out.push({ kind: 'sub', a: c.id, b: c.parent });
  for (const r of P.relations) if (inN(r.from) && inN(r.to)) out.push({ kind: 'rel', a: r.from, b: r.to, id: r.id, label: r.type, note: r.note });
  for (const m of P.memos) if (m.target && inN(m.id) && inN(m.target.id)) out.push({ kind: 'memo', a: m.id, b: m.target.id });
  for (const i of n.items) if (i.type === 'quote' && inN(quote(i.id)?.doc)) out.push({ kind: 'doc', a: quote(i.id).doc, b: i.id });
  if (n.cooc) {
    const cs = n.items.filter(i => i.type === 'code').map(i => i.id);
    const of = id => P.links.filter(l => l.code === id).map(l => quote(l.quote));
    const sets = new Map(cs.map(id => [id, of(id)]));
    cs.forEach((a, i) => cs.slice(i + 1).forEach(b => { const k = sets.get(a).filter(q => sets.get(b).some(o => overlaps(q, o))).length; if (k) out.push({ kind: 'co', a, b, label: `${k}×` }); }));
  }
  return out;
}

/** "Ver em rede": abre a rede já criada para isto ou pergunta o que deve entrar nela. */
function seeNet(type, id) {
  $('#toast').hidden = true;
  const n = P.nets.find(n => n.seed === type + ':' + id);
  if (!n) {
    const t = thing(type, id);
    const title = type === 'code' ? t.name : type === 'doc' ? baseName(t.name) : short(type === 'quote' ? t.text : (t.title || t.text || 'nota'), 60);
    const form = type === 'doc' ? 'tree' : 'radial', focus = type === 'doc' ? null : id;
    // nada entra sozinho: vai só o que foi clicado; o resto o pesquisador traz no próprio mapa
    return createNet({ title, items: [{ type, id }], form, focus, seed: type + ':' + id });
  }
  openNet(n.id);
}
function openNet(id) {
  S.net = id; S.mode = 'net'; S.drawer = null;
  selOff();
  commit(); fit(); 
}
function newNet() { createNet(); }
/** Cria o mapa e vai direto para o desenho, sem caixa no meio. */
function createNet({ title = '', items = [], form = 'tree', focus = null, seed = null } = {}) {
  let k = P.nets.length + 1; while (P.nets.some(n => n.title === `Mapa ${k}`)) k++;
  const n = { id: uid(), seed, title: title || `Mapa ${k}`, items, form, focus, hideText: items.filter(i => i.type === 'quote').length > 15, off: items.some(i => i.type === 'code') ? ['doc'] : [] };
  P.nets.push(n); S.net = n.id; arrange(n); openNet(n.id);
}
/** Traz itens para o mapa aberto. Enquanto nada foi arrastado à mão, o desenho se arruma sozinho. */
function bring(list, at) {
  const n = net(), wasEmpty = !n.items.length, added = addToNet(list, at);
  if (!added) return toast('Já está no mapa.');
  if (wasEmpty && list.some(i => i.type === 'code')) n.off = ['doc'];
  if (!n.manual && !at) arrange(n);
  if (at) n.manual = true;
  commit(); if (wasEmpty || !at) fit();
}
async function renameNet(id) { const n = byId(P.nets, id), t = (await ask('Nome do mapa', n.title))?.trim(); if (t) { n.title = t; commit(); } }

/* ---------- identificação e tamanho dos nós ---------- */
const FONT = "'CQ Nunito', system-ui, sans-serif", SERIF = "'CQ Serif', Georgia, serif";
function wrap(text, width, font, maxLines) {
  measure.font = font;
  const lines = []; let line = '';
  for (let word of String(text).split(/\s+/)) {
    while (measure.measureText(word).width > width) {
      let i = word.length; while (i > 1 && measure.measureText(word.slice(0, i)).width > width) i--;
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, i)); word = word.slice(i);
    }
    const t = line ? line + ' ' + word : word;
    if (measure.measureText(t).width > width && line) { lines.push(line); line = word; } else line = t;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{2}$/, '') + '…'; }
  return lines;
}
const widest = (lines, font) => { measure.font = font; return Math.max(0, ...lines.map(s => measure.measureText(s).width)); };
function box(it, o = curNet || {}) {
  if (it.type === 'code') {
    const c = code(it.id), sub = !!c.parent, f = sub ? `600 13px ${FONT}` : `700 15px ${FONT}`, l = wrap(c.name + (o.counts ? ` (${quotesOfCode(it.id).length})` : ''), 180, f, 4);
    return sub ? { w: widest(l, f) + 46, h: l.length * 17 + 17, lines: l, sub } : { w: Math.max(120, widest(l, f) + 60), h: l.length * 19 + 27, lines: l, sub };
  }
  if (it.type === 'quote') {
    const q = quote(it.id);
    if (o.hideText) { const t = `${qid(q)} · ${place(q)}`, k = codesOf(q.id).length; return { w: widest([t], `12px ${FONT}`) + 26 + (k > 1 ? k * 11 + 4 : 0), h: 32, lines: [t] }; }
    if (q.area) { const r = Math.min(220 / q.area.w, 150 / q.area.h), iw = q.area.w * r, ih = q.area.h * r; return { w: 244, h: ih + 36, img: { w: iw, h: ih }, lines: [] }; }
    const l = wrap(q.text, 216, `13px ${SERIF}`, 5); return { w: 248, h: l.length * 19 + 50, lines: l };
  }
  if (it.type === 'memo') { const m = byId(P.memos, it.id); const l = wrap(m.text || m.title || '(nota vazia)', 180, `13px ${FONT}`, 4), head = m.title && m.text ? short(m.title, 24) : 'comentário'; return { w: 214, h: l.length * 17 + 46, lines: l, head }; }
  const l = wrap(baseName(doc(it.id).name), 180, `600 13px ${FONT}`, 3); return { w: 204, h: l.length * 17 + 20, lines: l };
}

/* ---------- arrumação ---------- */
function arrange(n) {
  if (!n.items.length) return;
  curNet = n;
  const sizes = new Map(n.items.map(i => [i.id, box(i, n)])), es = edges(n);
  const adj = new Map(n.items.map(i => [i.id, []]));
  es.forEach(e => { adj.get(e.a).push(e.b); adj.get(e.b).push(e.a); });
  if (n.form === 'tree') return columns(n, sizes, adj);
  if (n.items.filter(i => i.type === 'quote').length > 12 && n.items.filter(i => i.type === 'code').length > 2) return clusters(n, sizes, adj, es);
  for (const i of n.items) delete i.g;
  // radial: o foco no centro e cada passo num anel
  const center = n.items.find(i => i.id === n.focus) || [...n.items].sort((a, b) => adj.get(b.id).length - adj.get(a.id).length)[0];
  const seen = new Set([center.id]), rings = [[center.id]], kids = new Map();
  const child = (p, k) => (kids.get(p) || kids.set(p, []).get(p)).push(k);
  while (seen.size < n.items.length) {
    const next = [];
    for (const id of rings[rings.length - 1]) for (const o of adj.get(id)) if (!seen.has(o)) { seen.add(o); next.push(o); child(id, o); }
    if (!next.length) { const left = n.items.find(i => !seen.has(i.id)); seen.add(left.id); next.push(left.id); child(center.id, left.id); }
    rings.push(next);
  }
  const weight = id => (kids.get(id) || []).reduce((a, k) => a + weight(k), 0) || 1;
  const angle = new Map([[center.id, 0]]);
  const spread = (id, a0, a1) => {
    const ks = kids.get(id) || [], tot = ks.reduce((a, k) => a + weight(k), 0); let a = a0;
    for (const k of ks) { const d = (a1 - a0) * weight(k) / tot; angle.set(k, a + d / 2); spread(k, a, a + d); a += d; }
  };
  spread(center.id, -Math.PI, Math.PI);
  let r = 0;
  const pos = new Map(n.items.map(i => [i.id, i]));
  rings.forEach((ring, k) => {
    if (k) { const need = ring.reduce((a, id) => a + Math.hypot(sizes.get(id).w, sizes.get(id).h) * .85, 0) / (2 * Math.PI); r = Math.max(r + 240, need); }
    for (const id of ring) { const i = pos.get(id); i.x = Math.cos(angle.get(id)) * r * 1.2; i.y = Math.sin(angle.get(id)) * r * .85; }
  });
  separate(n.items, sizes, center.id);
}
/** Cada trecho e nota fica sob um código só; o bloco tem até três colunas. */
function piles(n, sizes, adj) {
  const S_ = id => sizes.get(id), codes = n.items.filter(i => i.type === 'code'), placed = new Set();
  const take = id => {
    const out = [];
    // trecho com vários códigos fica no que tem menos trechos, para nenhum parecer vazio
    const load = cid => n.items.filter(x => x.type === 'quote' && adj.get(cid).includes(x.id)).length;
    const mineFirst = x => !codes.some(c => c.id !== id && adj.get(c.id).includes(x.id) && load(c.id) < load(id));
    for (const q of n.items.filter(x => x.type === 'quote' && !placed.has(x.id) && adj.get(id).includes(x.id) && mineFirst(x))) {
      out.push(q); placed.add(q.id);
      for (const m of n.items.filter(x => x.type === 'memo' && !placed.has(x.id) && adj.get(q.id).includes(x.id))) { out.push(m); placed.add(m.id); }
    }
    for (const m of n.items.filter(x => x.type === 'memo' && !placed.has(x.id) && adj.get(id).includes(x.id))) { out.push(m); placed.add(m.id); }
    return out;
  };
  const cols = list => list.length > 9 ? 3 : list.length > 4 ? 2 : 1;
  const wide = list => { const w = Math.max(0, ...list.map(m => S_(m.id).w)); return list.length ? cols(list) * w + (cols(list) - 1) * 14 : 0; };
  const pile = (list, cx, top, owner) => {
    if (!list.length) return top;
    const k = cols(list), w = Math.max(...list.map(m => S_(m.id).w)), ys = Array(k).fill(top), left = cx - wide(list) / 2;
    for (const m of list) { const c = ys.indexOf(Math.min(...ys)), s = S_(m.id); m.x = left + c * (w + 14) + w / 2; m.y = ys[c] + s.h / 2; m.g = owner; ys[c] += s.h + 14; }
    return Math.max(...ys);
  };
  return { codes, placed, take, wide, pile };
}
/** Árvore: categorias lado a lado, subcódigos abaixo e, sob cada código, os seus trechos e notas. */
function columns(n, sizes, adj) {
  const S_ = id => sizes.get(id), { codes, placed, take, wide, pile } = piles(n, sizes, adj);
  const here = id => codes.some(i => i.id === id), GAP = 110;
  const kidsOf = i => codes.filter(c => code(c.id).parent === i.id);
  // mede de cima para baixo: cada código ocupa a largura do que está sob ele
  const plan = i => {
    placed.add(i.id);
    const mine = take(i.id), kids = kidsOf(i).map(plan);
    if (kids.length && mine.length) kids.unshift({ stack: mine, w: wide(mine), owner: i.id });
    const stack = kids.length ? [] : mine;
    const under = kids.length ? kids.reduce((a, k) => a + k.w, 0) + GAP * (kids.length - 1) : wide(stack);
    return { i, kids, stack, under, w: Math.max(S_(i.id).w, under) };
  };
  let low = 0;
  const put = (t, left, top) => {
    const cx = left + t.w / 2;
    if (!t.i) { low = Math.max(low, pile(t.stack, cx, top, t.owner)); return; }
    const h = S_(t.i.id).h; t.i.x = cx; t.i.y = top + h / 2;
    const below = top + h + 120;
    if (t.kids.length) { let x = cx - t.under / 2; for (const k of t.kids) { put(k, x, below); x += k.w + GAP; } }
    low = Math.max(low, top + h, pile(t.stack, cx, top + h + 56, t.i.id));
  };
  for (const i of n.items) delete i.g;
  const roots = codes.filter(i => !code(i.id).parent || !here(code(i.id).parent)).map(plan);
  const lay = max => {
    let x = 0, top = 0, width = 0; low = 0;
    for (const t of roots) {
      if (x && x + t.w > max) { x = 0; top = low + 120; }
      put(t, x, top); width = Math.max(width, x + t.w); x += t.w + GAP * 1.5;
    }
    return Math.min(1.6 / width, 1 / (low || 1));
  };
  let best = 3600, score = 0;
  for (const max of [1400, 1800, 2200, 2800, 3600, 4600]) { const k = lay(max); if (k > score * 1.02) { score = k; best = max; } }
  lay(best);
  const rest = n.items.filter(i => !placed.has(i.id));
  const width = Math.max(0, ...roots.map(t => t.i.x + t.w / 2));
  const total = rest.reduce((a, i) => a + S_(i.id).w + 24, -24);
  let rx = Math.max(0, (width - total) / 2);
  for (const i of rest) { const s = S_(i.id); i.x = rx + s.w / 2; i.y = (roots.length ? low + 90 : 0) + s.h / 2; rx += s.w + 24; }
}
/** Mapa cheio em círculo: código em cima, trechos num bloco embaixo; o que se relaciona fica perto. */
function clusters(n, sizes, adj, es) {
  const { codes, placed, take, wide, pile } = piles(n, sizes, adj);
  for (const i of n.items) delete i.g;
  codes.forEach(i => placed.add(i.id));
  const unit = (head, list) => {
    const s = sizes.get(head.id), h = pile(list, 0, 0, head.id);
    return { id: head.id, head, list, w: Math.max(s.w, wide(list)), h: s.h + (list.length ? 44 + h : 0), x: 0, y: 0 };
  };
  const units = codes.map(i => unit(i, take(i.id)));
  for (const i of n.items.filter(i => !placed.has(i.id))) units.push(unit(i, []));
  const owner = new Map(units.flatMap(u => [u.head, ...u.list].map(i => [i.id, u])));
  // ligações entre conjuntos: subcódigo puxa mais que relação, e esta mais que trecho em comum
  const pull = new Map();
  for (const e of es) {
    const a = owner.get(e.a), b = owner.get(e.b); if (!a || !b || a === b) continue;
    const key = [a.id, b.id].sort().join();
    pull.set(key, { a, b, k: Math.max(pull.get(key)?.k || 0, e.kind === 'sub' ? 1 : e.kind === 'rel' ? .6 : .25) });
  }
  // ponto de partida: famílias em volta de um círculo, sempre igual para o mesmo projeto
  const root = u => { let c = u.head.type === 'code' && code(u.id); while (c && c.parent && owner.has(c.parent)) c = code(c.parent); return c ? c.id : u.id; };
  const order = [...units].sort((a, b) => units.indexOf(owner.get(root(a))) - units.indexOf(owner.get(root(b))));
  const ring = Math.sqrt(units.reduce((a, u) => a + (u.w + 90) * (u.h + 90), 0)) * .55;
  order.forEach((u, i) => { const t = i / order.length * 2 * Math.PI; u.x = Math.cos(t) * ring * 1.5; u.y = Math.sin(t) * ring * .95; });
  const apart = () => {
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j];
      const ox = (a.w + b.w) / 2 + 70 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 + 60 - Math.abs(a.y - b.y);
      if (ox <= 0 || oy <= 0) continue;
      const axis = ox / 1.5 < oy ? 'x' : 'y', d = ((axis === 'x' ? ox : oy) + 1) / 2, dir = b[axis] >= a[axis] ? 1 : -1;
      a[axis] -= dir * d; b[axis] += dir * d;
    }
  };
  for (let step = 0; step < 260; step++) {
    const heat = 1 - step / 260;
    for (const { a, b, k } of pull.values()) { const f = .03 * k * heat, dx = (b.x - a.x) * f, dy = (b.y - a.y) * f; a.x += dx; a.y += dy; b.x -= dx; b.y -= dy; }
    for (const u of units) { u.x *= 1 - .008 * heat; u.y *= 1 - .016 * heat; }
    apart();
  }
  for (let i = 0; i < 80; i++) apart();
  for (const u of units) {
    const h = sizes.get(u.id).h, top = u.y - u.h / 2;
    u.head.x = u.x; u.head.y = top + h / 2;
    pile(u.list, u.x, top + h + 44, u.id);
  }
}
/** Afasta caixas sobrepostas. */
function separate(items, sizes, fixed) {
  for (let pass = 0; pass < 300; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j], A = sizes.get(a.id), B = sizes.get(b.id);
      const ox = (A.w + B.w) / 2 + 20 - Math.abs(a.x - b.x), oy = (A.h + B.h) / 2 + 20 - Math.abs(a.y - b.y);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      const axis = ox < oy ? 'x' : 'y', d = (axis === 'x' ? ox : oy) + 1, dir = b[axis] >= a[axis] ? 1 : -1;
      const fa = a.id === fixed ? 0 : b.id === fixed ? 1 : .5;
      a[axis] -= dir * d * fa; b[axis] += dir * d * (1 - fa);
    }
    if (!moved) break;
  }
}

/* ---------- desenho ---------- */
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e); return e;
}
function textLines(g, lines, x, y, lh, attrs) { lines.forEach((l, i) => el('text', { x, y: y + i * lh, ...attrs }, g).textContent = l); }
/** ponto na borda da caixa na direção de outro ponto */
function border(it, s, to) {
  const dx = to.x - it.x, dy = to.y - it.y;
  if (!dx && !dy) return { x: it.x, y: it.y };
  const k = 1 / Math.max(Math.abs(dx) / (s.w / 2), Math.abs(dy) / (s.h / 2));
  return { x: it.x + dx * k, y: it.y + dy * k };
}
/** Caminho entre dois nós que desvia dos outros cartões. */
function route(a, b, A, B, others, skew) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  let best = null;
  for (const off of [0, 40, -40, 80, -80, 130, -130, 190, -190, 260, -260, 350, -350]) {
    const c = { x: (a.x + b.x) / 2 + nx * (off + skew), y: (a.y + b.y) / 2 + ny * (off + skew) };
    const p = border(a, A, c), q = border(b, B, c);
    let hits = 0;
    for (let i = 1; i < 24; i++) {
      const t = i / 24, u = 1 - t, x = u * u * p.x + 2 * u * t * c.x + t * t * q.x, y = u * u * p.y + 2 * u * t * c.y + t * t * q.y;
      for (const [o, s] of others) if (Math.abs(x - o.x) < s.w / 2 + 3 && Math.abs(y - o.y) < s.h / 2 + 3) { hits++; break; }
    }
    if (!best || hits < best.hits) best = { p, q, c, hits, off: off + skew };
    if (!hits) break;
  }
  const { p, q, c, off } = best;
  return { d: off ? `M${p.x} ${p.y}Q${c.x} ${c.y} ${q.x} ${q.y}` : `M${p.x} ${p.y}L${q.x} ${q.y}`, mx: .25 * p.x + .5 * c.x + .25 * q.x, my: .25 * p.y + .5 * c.y + .25 * q.y,
    at: t => ({ x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t * t * q.y }) };
}
/* Cada origem de linha tem traço próprio, para continuar legível em preto e branco. */
const EDGE = {
  cod:  { color: '#8c909c', width: 1.6, name: 'trecho codificado' },
  sub:  { color: '#8c909c', width: 2.2, name: 'subcódigo' },
  rel:  { color: '#8b8f9c', width: 1.8, arrow: true, name: 'relação que você nomeou' },
  memo: { color: '#c59a2e', width: 1.6, dash: '2 5', name: 'comentário' },
  co:   { color: '#2563b0', width: 1.8, dash: '2 4', name: 'coocorrência (calculada)' },
  doc:  { color: '#a8a49c', width: 1.2, name: 'trecho do documento' },
};
const GRAY = { cod: '#777', sub: '#555', rel: '#000', memo: '#555', co: '#666', doc: '#aaa' };
function drawNet(root, n, opt = {}) {
  const o = { ...n, ...opt }, gray = o.gray;
  curNet = o;
  const sizes = new Map(n.items.map(i => [i.id, box(i, o)])), pos = new Map(n.items.map(i => [i.id, i]));
  const tone = k => gray ? GRAY[k] : EDGE[k].color;
  // codificação e subcódigo levam a cor do código, para se ler a família de longe
  const inkOf = e => gray || !['cod', 'sub'].includes(e.kind) ? tone(e.kind) : code(e.kind === 'sub' ? e.b : e.a).color;
  const defs = el('defs', {}, root);
  for (const k of ['rel']) {
    const m = el('marker', { id: `ar-${k}-${gray ? 'g' : 'c'}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, markerUnits: 'userSpaceOnUse', orient: 'auto' }, defs);
    el('path', { d: 'M0 0 10 5 0 10z', fill: tone(k) }, m);
  }
  const lines = el('g', {}, root), nodes = el('g', {}, root), labels = el('g', {}, root);
  const pairs = {}, placedLabels = [];
  const groups = {};
  for (const i of n.items) if (i.g && pos.has(i.g) && code(i.g) && P.links.some(l => l.quote === i.id && l.code === i.g)) (groups[i.g] ||= []).push(i);
  const grouped = new Set(Object.values(groups).flat().map(i => i.id));
  for (const [cid, list] of Object.entries(groups)) {
    const col = gray ? '#666' : code(cid).color, p = pos.get(cid);
    const x0 = Math.min(...list.map(i => i.x - sizes.get(i.id).w / 2)) - 12, x1 = Math.max(...list.map(i => i.x + sizes.get(i.id).w / 2)) + 12;
    const y0 = Math.min(...list.map(i => i.y - sizes.get(i.id).h / 2)) - 12, y1 = Math.max(...list.map(i => i.y + sizes.get(i.id).h / 2)) + 12;
    const g = el('g', { class: 'edge', 'data-a': cid, 'data-b': list[0].id, 'data-kind': 'cod' }, lines), from = p.y + sizes.get(cid).h / 2, mid = (x0 + x1) / 2;
    el('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 24, fill: col, 'fill-opacity': .07 }, g);
    if (!n.off?.includes('cod')) el('path', { d: `M${p.x} ${from} C${p.x} ${(from + y0) / 2} ${mid} ${(from + y0) / 2} ${mid} ${y0}`, fill: 'none', stroke: col, 'stroke-width': 1.8, 'stroke-opacity': .65 }, g);
    if (!n.off?.includes('cod')) {
      const hit = el('path', { d: `M${p.x} ${from} C${p.x} ${(from + y0) / 2} ${mid} ${(from + y0) / 2} ${mid} ${y0}`, fill: 'none', stroke: 'transparent', 'stroke-width': 16, class: 'hit' }, g);
      const menu = ev => {
        ev.preventDefault(); ev.stopPropagation();
        const one = i => edgeMenu(ev.clientX, ev.clientY, { kind: 'cod', a: cid, b: i.id, label: codingName(cid, i.id) });
        if (list.length === 1) return one(list[0]);
        openMenu(ev.clientX, ev.clientY, list.map(i => [`Relação com ${qid(quote(i.id))}…`, (x, y) => codingPicker(x, y, cid, i.id)]));
      };
      hit.onclick = menu; hit.oncontextmenu = menu;
      // o nome da ligação fica no alto do trecho, já que o bloco tem uma linha só
      for (const i of list) {
        const name = codingName(cid, i.id);
        if (!name) continue;
        const w = widest([name], `600 12px ${FONT}`) + 16, y = i.y - sizes.get(i.id).h / 2;
        const lg = el('g', { class: 'label' }, labels);
        el('rect', { x: i.x - w / 2 - 4, y: y - 12, width: w + 8, height: 24, rx: 12, fill: '#fff', stroke: col }, lg);
        el('text', { x: i.x, y: y + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, 'font-family': FONT, fill: gray ? '#222' : '#5b6070' }, lg).textContent = name;
        const own = ev => { ev.preventDefault(); ev.stopPropagation(); edgeMenu(ev.clientX, ev.clientY, { kind: 'cod', a: cid, b: i.id, label: name }); };
        lg.onclick = own; lg.oncontextmenu = own;
        placedLabels.push({ x: i.x, y, w });
      }
    }
  }
  for (const e of edges(n)) {
    if (n.off?.includes(e.kind)) continue;
    // trecho dentro de um bloco não puxa linhas: os outros códigos dele aparecem como bolinhas
    if (e.kind === 'cod' && grouped.has(e.b)) continue;
    const a = pos.get(e.a), b = pos.get(e.b), st = EDGE[e.kind];
    const key = [e.a, e.b].sort().join(), k = (pairs[key] = (pairs[key] || 0) + 1) - 1;
    const others = n.items.filter(i => i.id !== e.a && i.id !== e.b).map(i => [i, sizes.get(i.id)]);
    if (e.kind === 'sub' && P.relations.some(x => (x.from === e.a && x.to === e.b) || (x.from === e.b && x.to === e.a))) continue;
    let r = route(a, b, sizes.get(e.a), sizes.get(e.b), others, k * 44 * (e.a < e.b ? 1 : -1));
    // pai em cima e filho embaixo: curva suave na vertical
    if (e.kind === 'sub' || e.kind === 'cod') {
      const [t, u] = a.y <= b.y ? [e.a, e.b] : [e.b, e.a], p = pos.get(t), c = pos.get(u), y0 = p.y + sizes.get(t).h / 2, y1 = c.y - sizes.get(u).h / 2;
      if (y1 - y0 > 20) r = { ...r, d: `M${p.x} ${y0} C${p.x} ${(y0 + y1) / 2} ${c.x} ${(y0 + y1) / 2} ${c.x} ${y1}` };
    }
    // dois códigos na mesma linha com outro no meio: a relação passa por cima, sem cortar o vizinho
    if (e.kind === 'rel' && Math.abs(a.y - b.y) < 20 && n.items.some(i => Math.abs(i.y - a.y) < 20 && (i.x - a.x) * (i.x - b.x) < 0)) {
      const y0 = a.y - sizes.get(e.a).h / 2, y1 = b.y - sizes.get(e.b).h / 2, top = Math.min(y0, y1) - 62, mid = (a.x + b.x) / 2;
      r = { d: `M${a.x} ${y0} C${a.x} ${top} ${b.x} ${top} ${b.x} ${y1}`, mx: mid, my: (y0 + y1) / 8 + top * .75 };
    }
    const g = el('g', { class: 'edge', 'data-a': e.a, 'data-b': e.b, 'data-kind': e.kind }, lines);
    el('path', { d: r.d, fill: 'none', stroke: inkOf(e), 'stroke-linecap': 'round', 'stroke-width': st.width, ...(['cod', 'sub'].includes(e.kind) ? { 'stroke-opacity': .65 } : {}), ...(st.dash ? { 'stroke-dasharray': st.dash } : {}), ...(st.arrow ? { 'marker-end': `url(#ar-${e.kind}-${gray ? 'g' : 'c'})` } : {}) }, g);
    const hit = el('path', { d: r.d, fill: 'none', stroke: 'transparent', 'stroke-width': 16, class: 'hit' }, g);
    const menu = ev => { ev.preventDefault(); ev.stopPropagation(); edgeMenu(ev.clientX, ev.clientY, e); };
    hit.oncontextmenu = menu; hit.onclick = menu;
    if (e.label) {
      const text = e.label + (e.note && !opt.forExport ? ' *' : ''), w = widest([text], `600 12px ${FONT}`) + 16;
      let { mx, my } = r;
      // o nome anda pela linha até achar um lugar sem caixa nem outro nome
      const busy = (x, y) => placedLabels.some(l => Math.abs(l.x - x) < (l.w + w) / 2 + 6 && Math.abs(l.y - y) < 26) || n.items.some(i => Math.abs(i.x - x) < (sizes.get(i.id).w + w) / 2 && Math.abs(i.y - y) < sizes.get(i.id).h / 2 + 12);
      if (r.at) { const free = [.5, .4, .6, .32, .68, .25, .75, .18, .82].map(r.at).find(p => !busy(p.x, p.y)); if (free) ({ x: mx, y: my } = free); }
      // rótulos não se sobrepõem uns aos outros
      while (placedLabels.some(l => Math.abs(l.x - mx) < (l.w + w) / 2 && Math.abs(l.y - my) < 24)) my += 25;
      placedLabels.push({ x: mx, y: my, w });
      const lg = el('g', { class: 'label' }, labels);
      el('rect', { x: mx - w / 2 - 4, y: my - 12, width: w + 8, height: 24, rx: 12, fill: '#fff', stroke: gray ? '#999' : '#e4e3ea' }, lg);
      el('text', { x: mx, y: my + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, 'font-family': FONT, fill: gray ? '#222' : '#5b6070' }, lg).textContent = text;
      if (e.note) el('title', {}, lg).textContent = e.note;
      lg.onclick = menu; lg.oncontextmenu = menu;
    }
  }
  for (const it of n.items) {
    const s = sizes.get(it.id), g = el('g', { class: 'node' + (it.id === S.node ? ' sel' : ''), 'data-id': it.id, 'data-type': it.type, transform: `translate(${it.x} ${it.y})` }, nodes);
    const x = -s.w / 2, y = -s.h / 2, ink = { 'font-family': FONT, fill: '#14253b' };
    if (it.type === 'code') {
      const c = code(it.id), col = gray ? '#222' : c.color, big = !s.sub;
      el('rect', { x, y, width: s.w, height: s.h, rx: Math.min(s.h / 2, 24), fill: '#fff', stroke: big || it.id === n.focus ? col : gray ? '#999' : '#d3d2dc', 'stroke-width': it.id === n.focus ? 4 : big ? 2.6 : 1.3, class: 'frame' }, g);
      el('circle', { cx: x + (big ? 22 : 17), cy: 0, r: big ? 7 : 4.5, fill: col }, g);
      textLines(g, s.lines, big ? 12 : 9, y + (big ? 27 : 20), big ? 19 : 17, { ...ink, 'text-anchor': 'middle', 'font-size': big ? 15 : 13, 'font-weight': big ? 700 : 600 });
    } else if (it.type === 'quote') {
      const q = quote(it.id);
      el('rect', { x, y, width: s.w, height: s.h, rx: o.hideText ? 16 : 18, fill: '#fff', stroke: gray ? '#999' : '#dcdbe4', 'stroke-width': it.id === n.focus ? 2.5 : 1.3, class: 'frame' }, g);
      if (o.hideText) {
        const cs = codesOf(q.id), dots = cs.length > 1 ? cs.length * 11 + 4 : 0;
        textLines(g, s.lines, -dots / 2, 4, 16, { ...ink, 'text-anchor': 'middle', 'font-size': 12 });
        if (dots) cs.forEach((c, j) => el('title', {}, el('circle', { cx: x + s.w - 15 - (cs.length - 1 - j) * 11, cy: 0, r: 4, fill: gray ? '#555' : c.color }, g)).textContent = c.name);
      }
      else {
        if (s.img) el('image', { x: -s.img.w / 2, y: y + 8, width: s.img.w, height: s.img.h, href: q.img, ...(gray ? { style: 'filter:grayscale(1)' } : {}) }, g);
        else textLines(g, s.lines, x + 16, y + 24, 19, { ...ink, 'font-family': SERIF, 'font-size': 13 });
        const id = qid(q), w = widest([id], `700 11px ${FONT}`) + 16;
        el('rect', { x: x + 12, y: y + s.h - 28, width: w, height: 19, rx: 9.5, fill: gray ? '#eee' : '#f1e6f5' }, g);
        el('text', { x: x + 12 + w / 2, y: y + s.h - 14.5, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, 'font-family': FONT, fill: gray ? '#222' : '#7a2e8e' }, g).textContent = id;
        el('text', { x: x + 18 + w, y: y + s.h - 14.5, 'font-size': 11, 'font-family': FONT, fill: '#6b7080' }, g).textContent = `${place(q)} · ${short(baseName(doc(q.doc).name), 18)}`;
        codesOf(q.id).forEach((c, j) => el('title', {}, el('circle', { cx: x + s.w - 18 - j * 14, cy: y + s.h - 18.5, r: 5, fill: gray ? '#555' : c.color }, g)).textContent = c.name);
      }
    } else if (it.type === 'memo') {
      // balão: canto de cima à esquerda reto, como uma fala
      const R = 18, X = x + s.w, Y = y + s.h;
      el('path', { d: `M${x} ${y} H${X - R} Q${X} ${y} ${X} ${y + R} V${Y - R} Q${X} ${Y} ${X - R} ${Y} H${x + R} Q${x} ${Y} ${x} ${Y - R} Z`, fill: gray ? '#f1f1f1' : '#fff4d1', stroke: gray ? '#444' : '#ead393', 'stroke-width': 1.3, class: 'frame' }, g);
      el('text', { x: x + 16, y: y + 22, 'font-size': 11, 'font-weight': 700, 'font-family': FONT, fill: gray ? '#333' : '#8a6410' }, g).textContent = s.head;
      textLines(g, s.lines, x + 16, y + 41, 17, { ...ink, 'font-size': 13 });
    } else {
      el('rect', { x, y, width: s.w, height: s.h, rx: 16, fill: gray ? '#f1f1f1' : '#f4f3f8', stroke: gray ? '#444' : '#c6c5d2', class: 'frame' }, g);
      textLines(g, s.lines, x + 14, y + 22, 17, { ...ink, 'font-size': 13, 'font-weight': 600 });
    }
    if (opt.forExport) continue;
    el('title', {}, g).textContent = it.type === 'quote' ? quote(it.id).text : it.type === 'code' ? (code(it.id).def || code(it.id).name) : it.type === 'memo' ? byId(P.memos, it.id).text : doc(it.id).name;
    const h = el('circle', { class: 'handle', cx: s.w / 2, cy: 0, r: 9, fill: '#7a2e8e', stroke: '#fff', 'stroke-width': 2 }, g);
    h.dataset.handle = it.id;
  }
  curNet = n;
}
/** Passar o mouse num nó realça só o que se liga a ele. */
function spotlight(id) {
  const svg = $('#netSvg'); svg.classList.toggle('dim', !!id);
  if (!id) return;
  const near = new Set([id]);
  svg.querySelectorAll('.edge').forEach(e => { const on = e.dataset.a === id || e.dataset.b === id; e.classList.toggle('lit', on); if (on) { near.add(e.dataset.a); near.add(e.dataset.b); } });
  svg.querySelectorAll('.node').forEach(e => e.classList.toggle('lit', near.has(e.dataset.id)));
}
function renderLegend(n) {
  const box_ = $('#legend'); box_.innerHTML = '';
  const kinds = [...new Set(edges(n).map(e => e.kind))];
  const ids = n.items.filter(i => i.type === 'code').map(i => quotesOfCode(i.id).map(q => q.id));
  const hasCo = ids.some((a, i) => ids.slice(i + 1).some(b => a.some(q => b.includes(q))));
  if (hasCo && !kinds.includes('co')) kinds.push('co');
  for (const k of Object.keys(EDGE)) {
    if (!kinds.includes(k)) continue;
    const st = EDGE[k], b = document.createElement('button'), on = k === 'co' ? !!n.cooc : !n.off?.includes(k);
    b.className = on ? '' : 'off'; b.setAttribute('aria-pressed', on);
    b.innerHTML = `<svg width="30" height="8"><line x1="1" y1="4" x2="29" y2="4" stroke="${st.color}" stroke-width="${st.width + .4}" ${st.dash ? `stroke-dasharray="${st.dash}"` : ''}/></svg>${st.name}`;
    b.onclick = () => { if (k === 'co') n.cooc = !n.cooc; else { n.off ||= []; n.off = on ? [...n.off, k] : n.off.filter(x => x !== k); } commit(); };
    box_.append(b);
  }
}
function renderNet() {
  const n = net(), svg = $('#netSvg');
  if (!n) return;
  n.items = n.items.filter(i => thing(i.type, i.id));
  const bar = $('#netBar'); bar.innerHTML = '';
  const btn = (ic, label, fn) => { const b = document.createElement('button'); b.innerHTML = icon(ic) + label; b.onclick = e => { const r = b.getBoundingClientRect(); e.stopPropagation(); fn(r.left, r.bottom + 4); }; bar.append(b); return b; };
  const h = document.createElement('input'); h.className = 'maptitle'; h.value = n.title; h.title = 'Renomear'; h.setAttribute('aria-label', 'Nome do mapa');
  h.onchange = () => { n.title = h.value.trim() || n.title; h.value = n.title; commit(); }; h.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') h.blur(); }; bar.append(h);
  btn('arrange', 'Arrumar', (x, y) => openMenu(x, y, [['Em círculo', () => doArrange('radial')], ['Em colunas', () => doArrange('tree')]]));
  btn('eye', 'Exibir', (x, y) => openMenu(x, y, [
    [(n.hideText ? '' : '✓ ') + 'Texto dos trechos', () => { n.hideText = !n.hideText; arrange(n); commit(); fit(); }],
    [(n.counts ? '✓ ' : '') + 'Quantidade de trechos nos códigos', () => { n.counts = !n.counts; commit(); }],
    ['Ver tudo', fit],
  ]));
  btn('export', 'Figura', () => figureDialog());
  svg.innerHTML = '';
  const g = el('g', { id: 'world', transform: `translate(${cam.x} ${cam.y}) scale(${cam.k})` }, svg);
  drawNet(g, n);
  svg.classList.remove('dim');
  if (!n.items.length) el('text', { x: svg.clientWidth / 2, y: svg.clientHeight / 2, 'text-anchor': 'middle', class: 'hint' }, svg).textContent = 'Escolha ao lado o que entra no mapa: clique ou arraste';
  $('#legend').hidden = !n.items.length;
  renderLegend(n);
}
/** Arrastar um código leva junto o bloco de trechos dele. */
function moveItem(it, dx, dy) { for (const i of net().items) if (i === it || i.g === it.id) { i.x += dx; i.y += dy; } }
function doArrange(form) { const n = net(); n.form = form; n.manual = false; n.items.forEach(i => delete i.g); arrange(n); commit(); fit(); }
function bounds(n) {
  curNet = n;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of n.items) { const s = box(i); x0 = Math.min(x0, i.x - s.w / 2); y0 = Math.min(y0, i.y - s.h / 2); x1 = Math.max(x1, i.x + s.w / 2); y1 = Math.max(y1, i.y + s.h / 2); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function fit() {
  const n = net(), svg = $('#netSvg'); if (!n) return;
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!n.items.length) cam = { x: W / 2, y: H / 2, k: 1 };
  else { curNet = n; const drawn = $('#world')?.getBBox(), b = drawn?.width ? { x: drawn.x, y: drawn.y, w: drawn.width, h: drawn.height } : bounds(n), free = H - ($('#legend')?.offsetHeight || 0) - 20, k = Math.min(1.2, (W - 50) / b.w, (free - 30) / b.h); cam = { k, x: W / 2 - (b.x + b.w / 2) * k, y: free / 2 - (b.y + b.h / 2) * k }; }
  $('#world')?.setAttribute('transform', `translate(${cam.x} ${cam.y}) scale(${cam.k})`);
}
const toWorld = (cx, cy) => { const r = $('#netSvg').getBoundingClientRect(); return { x: (cx - r.left - cam.x) / cam.k, y: (cy - r.top - cam.y) / cam.k }; };
function addToNet(list, at) {
  const n = net(); let added = 0;
  for (const x of list) {
    if (has(n, x.type, x.id) || !thing(x.type, x.id)) continue;
    const c = at || toWorld($('#netSvg').getBoundingClientRect().left + $('#netSvg').clientWidth / 2, $('#netSvg').getBoundingClientRect().top + $('#netSvg').clientHeight / 2);
    n.items.push({ type: x.type, id: x.id, x: c.x + added * 30, y: c.y + added * 40 }); added++;
  }
  if (added) separate(n.items, new Map(n.items.map(i => [i.id, box(i)])), null);
  return added;
}
function bringMenu(x, y) {
  const n = net(), codes = P.codes.map(c => ({ type: 'code', id: c.id })), quotes = P.quotes.map(q => ({ type: 'quote', id: q.id }));
  const options = [
    ...(codes.length ? [{ label: 'Todos os códigos', value: codes }] : []),
    ...(quotes.length ? [{ label: 'Todos os códigos e trechos', value: [...codes, ...quotes] }] : []),
    ...P.groups.map(g => ({ label: 'Grupo: ' + g.name, value: g.codes.map(id => ({ type: 'code', id })) })),
    ...P.codes.map(c => ({ label: codePath(c), value: [{ type: 'code', id: c.id }] })),
    ...[...P.quotes].sort(orderQ).map(q => ({ label: `${qid(q)}  ${short(q.text, 50)}`, value: [{ type: 'quote', id: q.id }] })),
    ...P.memos.map(m => ({ label: 'Nota: ' + memoName(m), value: [{ type: 'memo', id: m.id }] })),
    ...P.docs.map(d => ({ label: 'Documento: ' + baseName(d.name), value: [{ type: 'doc', id: d.id }] })),
  ].filter(o => o.value.some(i => !has(n, i.type, i.id)));
  if (!options.length) return toast(P.codes.length ? 'Tudo já está no mapa.' : 'Ainda não há códigos para trazer.');
  picker(x, y, { placeholder: 'trazer', options, onPick: bring });
}
function nodeMenu(x, y, type, id) {
  const n = net();
  const linked = ['Trazer ligados', () => { const list = neighbours(type, id).filter(i => !has(n, i.type, i.id)); if (!list.length) return toast('Tudo o que está ligado já está no mapa.'); bring(list, n.manual ? { ...n.items.find(i => i.id === id) } : null); }];
  const link = ['Ligar a…', (x, y) => picker(x, y, { placeholder: 'ligar a', options: n.items.filter(i => i.id !== id).map(i => ({ label: short(i.type === 'code' ? code(i.id).name : i.type === 'quote' ? quote(i.id).text : i.type === 'memo' ? byId(P.memos, i.id).title || 'nota' : doc(i.id).name, 50), value: i })), onPick: o => connect({ type, id }, o, x, y) })];
  const out = ['Tirar do mapa (continua no projeto)', () => { n.items = n.items.filter(i => i.id !== id); commit(); }];
  const extra = {
    code: [['Ver trechos', () => showDrawer({ kind: 'code', id })], linked, link, ['Comentar', () => memoFor('code', id)], ['Cor', (x, y) => colorMenu(x, y, id)], ['Renomear', () => renameCode(id)], ['Novo subcódigo', () => newCode(id)], ['Juntar com…', (x, y) => picker(x, y, { placeholder: 'juntar em', options: codeOptions([id]), onPick: to => mergeCodes(id, to) })]],
    quote: [['Abrir no documento', () => goTo(id)], ['Ver códigos', () => showDrawer({ kind: 'quote', id })], linked, link, ['Comentar', () => annotate(id)], ['Copiar com referência', () => copyText(cite(quote(id)))], ...(type === 'quote' ? codesOf(id).map(c => [`Relação com “${short(c.name, 26)}”…`, (x, y) => codingPicker(x, y, c.id, id)]) : [])],
    memo: [['Abrir nota', () => showDrawer({ kind: 'memo', id })], linked, link],
    doc: [['Abrir documento', () => { S.doc = id; S.mode = 'doc'; S.rendered = null; refresh(); }], linked],
  }[type];
  openMenu(x, y, [...extra, '-', out]);
}
function connect(a, b, x, y) {
  if (a.type !== 'code' && b.type === 'code') [a, b] = [b, a];
  if (a.type === 'code' && b.type === 'quote') {
    if (linkOf(b.id, a.id)) return codingPicker(x, y, a.id, b.id);
    applyCode(b.id, a.id); commit(); return toast('Trecho codificado');
  }
  if (b.type === 'memo') [a, b] = [b, a];
  if (a.type === 'memo' && b.type !== 'memo') { byId(P.memos, a.id).target = { type: b.type, id: b.id }; commit(); return; }
  if (a.type === 'code' && b.type === 'code') return relationPicker(x, y, type => { P.relations.push({ id: uid(), from: a.id, to: b.id, type }); commit(); });
  toast('Essas duas coisas não se ligam. Ligue por um código ou uma nota.');
}
function relationPicker(x, y, done) {
  const names = [...new Set([...SUGGESTED, ...P.relations.map(r => r.type)])];
  picker(x, y, { options: names.map(n => ({ label: n, value: n })), placeholder: 'nome da relação', onPick: done, onNew: done });
}
/** Nome da ligação entre um código e um trecho. "tensiona" é o mesmo que marcar como contraponto. */
const CODING_NAMES = ['exemplifica', 'ilustra', 'tensiona'];
function codingName(cid, qid_) { const l = linkOf(qid_, cid); return l?.contra ? 'tensiona' : l?.rel; }
function codingPicker(x, y, cid, qid_) {
  const names = [...new Set([...CODING_NAMES, ...P.links.map(l => l.rel).filter(Boolean)])];
  const set = t => {
    const l = linkOf(qid_, cid); t = t.trim();
    if (!l || !t) return;
    delete l.rel; delete l.contra;
    if (fold(t) === 'tensiona') l.contra = true; else l.rel = t;
    commit();
  };
  picker(x, y, { options: names.map(n => ({ label: n, value: n })), placeholder: 'nome da relação', onPick: set, onNew: set });
}
function edgeMenu(x, y, e) {
  if (e.kind === 'rel') {
    const r = byId(P.relations, e.id);
    return openMenu(x, y, [['Justificativa…', async () => { const t = await modal('Por que esta relação?', `<textarea>${esc(r.note || '')}</textarea>`, 'Guardar'); if (t !== null) { r.note = t.trim(); commit(); } }], ['Renomear relação', (x, y) => relationPicker(x, y, t => { r.type = t; commit(); })], ['Inverter', () => { [r.from, r.to] = [r.to, r.from]; commit(); }], ['Remover relação', () => { P.relations = P.relations.filter(o => o.id !== r.id); commit(); }, true]]);
  }
  if (e.kind === 'cod') openMenu(x, y, [['Nomear relação…', (x, y) => codingPicker(x, y, e.a, e.b)],
    ...(e.label ? [['Tirar o nome', () => { const l = linkOf(e.b, e.a); delete l.rel; delete l.contra; commit(); }]] : []),
    '-', ['Tirar este código do trecho', () => { P.links = P.links.filter(l => !(l.code === e.a && l.quote === e.b)); commit(); }, true]]);
  if (e.kind === 'sub') openMenu(x, y, [['Nomear relação…', (x, y) => relationPicker(x, y, type => { P.relations.push({ id: uid(), from: e.a, to: e.b, type }); commit(); })],
    '-', ['Deixar de ser subcódigo', () => { code(e.a).parent = null; commit(); }, true]]);
  if (e.kind === 'co') showDrawerBoth(e.a, e.b);
  if (e.kind === 'memo') openMenu(x, y, [['Desligar nota', () => { byId(P.memos, e.a).target = null; commit(); }, true]]);
}
function bindNet() {
  const svg = $('#netSvg');
  let act = null;
  svg.onpointerdown = e => {
    if (e.button !== 0) return;
    closeMenu();
    const h = e.target.closest('.handle'), node = e.target.closest('.node');
    if (h) act = { kind: 'link', from: net().items.find(i => i.id === h.dataset.handle) };
    else if (node) { const it = net().items.find(i => i.id === node.dataset.id), w = toWorld(e.clientX, e.clientY); act = { kind: 'move', it, node, dx: it.x - w.x, dy: it.y - w.y }; }
    else if (!e.target.closest('.edge')) act = { kind: 'pan', dx: cam.x - e.clientX, dy: cam.y - e.clientY };
    else return;
    act.sx = e.clientX; act.sy = e.clientY;
    try { svg.setPointerCapture(e.pointerId); } catch (er) {}
  };
  svg.onpointerover = e => { if (!act) spotlight(e.target.closest('.node')?.dataset.id); };
  svg.onpointerleave = () => spotlight(null);
  svg.onpointermove = e => {
    if (!act) return;
    if (Math.hypot(e.clientX - act.sx, e.clientY - act.sy) > 4) act.moved = true;
    if (!act.moved) return;
    const w = toWorld(e.clientX, e.clientY);
    if (act.kind === 'pan') { cam.x = e.clientX + act.dx; cam.y = e.clientY + act.dy; $('#world').setAttribute('transform', `translate(${cam.x} ${cam.y}) scale(${cam.k})`); }
    if (act.kind === 'move') { net().manual = true; delete act.it.g; moveItem(act.it, w.x + act.dx - act.it.x, w.y + act.dy - act.it.y); renderNet(); }
    if (act.kind === 'link') { act.line ||= el('line', { stroke: '#7a2e8e', 'stroke-width': 2, 'stroke-dasharray': '5 4', 'pointer-events': 'none' }, $('#world')); act.line.setAttribute('x1', act.from.x); act.line.setAttribute('y1', act.from.y); act.line.setAttribute('x2', w.x); act.line.setAttribute('y2', w.y); }
  };
  svg.onpointerup = e => {
    const a = act; act = null; if (!a) return;
    if (a.kind === 'move') { if (a.moved) commit(); else { S.node = a.it.id; svg.querySelectorAll('.node').forEach(g => g.classList.toggle('sel', g.dataset.id === S.node)); } }
    if (a.kind === 'pan' && !a.moved) { S.node = null; svg.querySelectorAll('.node.sel').forEach(g => g.classList.remove('sel')); }
    if (a.kind === 'link') {
      a.line?.remove();
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.node');
      if (t && t.dataset.id !== a.from.id) connect({ type: a.from.type, id: a.from.id }, { type: t.dataset.type, id: t.dataset.id }, e.clientX, e.clientY);
    }
  };
  svg.ondblclick = e => {
    const node = e.target.closest('.node');
    // o primeiro clique pode redesenhar o nó; localiza pelo ponto
    const t = node || document.elementFromPoint(e.clientX, e.clientY)?.closest('.node'); if (!t) return;
    const { id, type } = t.dataset;
    if (type === 'quote') goTo(id); else if (type === 'code') showDrawer({ kind: 'code', id }); else if (type === 'memo') showDrawer({ kind: 'memo', id });
  };
  svg.oncontextmenu = e => {
    e.preventDefault();
    const t = e.target.closest('.node');
    if (t) nodeMenu(e.clientX, e.clientY, t.dataset.type, t.dataset.id);
    else openMenu(e.clientX, e.clientY, [['Trazer…', bringMenu], ['Arrumar em círculo', () => doArrange('radial')], ['Arrumar em colunas', () => doArrange('tree')], ['Ver tudo', fit]]);
  };
  svg.onwheel = e => {
    e.preventDefault();
    const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.max(.15, Math.min(3, cam.k * Math.exp(-e.deltaY * .0015)));
    cam.x = mx - (mx - cam.x) * k / cam.k; cam.y = my - (my - cam.y) * k / cam.k; cam.k = k;
    $('#world').setAttribute('transform', `translate(${cam.x} ${cam.y}) scale(${cam.k})`);
  };
  addEventListener('keydown', e => {
    if (S.mode !== 'net' || !S.node || !net() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const it = net().items.find(i => i.id === S.node); if (!it) return;
    const step = e.shiftKey ? 40 : 8, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) { e.preventDefault(); moveItem(it, ...move); net().manual = true; commit(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); net().items = net().items.filter(i => i !== it); S.node = null; commit(); toast('Tirado do mapa. Continua no projeto.'); }
  });
  svg.ondragover = e => e.preventDefault();
  svg.ondrop = e => {
    e.preventDefault();
    const d = e.dataTransfer.getData('text/codeqda'); if (!d) return;
    bring([JSON.parse(d)], toWorld(e.clientX, e.clientY));
  };
}
