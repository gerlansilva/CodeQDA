/* CodeQDA na nuvem: entra com a conta Google e guarda os projetos de cada pessoa.
   Cloudflare Worker + KV (DATA). Segredos: SESSION_SECRET. Variáveis: GOOGLE_CLIENT_ID, ORIGINS (separadas por vírgula), ALLOWED (e-mails com acesso, separados por vírgula; vazio = qualquer conta Google).
   Opcional: binding RL (Rate Limiting). */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const MAX = 24 * 1024 * 1024, SESSION_DAYS = 14, ID = /^[\w-]{1,64}$/;
const LIM = { projects: 100, docs: 3000, codes: 20000, quotes: 200000, name: 300, bytes: 400 * 1024 * 1024, files: 3000, login: 1024 * 10 };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };
let certs = null, certsAt = 0;
const allowed = env => (env.ALLOWED || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);   // vazio = qualquer conta Google

async function getCerts(force) {
  if (!certs || force || Date.now() - certsAt > 3600e3) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!r.ok) throw new Error('certs');
    certs = (await r.json()).keys; certsAt = Date.now();
  }
  return certs;
}
export async function verifyGoogle(credential, clientId) {
  const [h, p, sig, extra] = String(credential).split('.');
  if (!h || !p || !sig || extra !== undefined) throw new Error('token');
  const head = JSON.parse(dec.decode(unb64u(h)));
  if (head.alg !== 'RS256') throw new Error('alg');
  let jwk = (await getCerts()).find(k => k.kid === head.kid);
  if (!jwk && Date.now() - certsAt > 60e3) jwk = (await getCerts(true)).find(k => k.kid === head.kid);   // o Google troca as chaves de tempos em tempos
  if (!jwk) throw new Error('chave');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(sig), enc.encode(h + '.' + p))) throw new Error('assinatura');
  const c = JSON.parse(dec.decode(unb64u(p)));
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || c.aud !== clientId || !(c.exp * 1000 > Date.now())
    || typeof c.sub !== 'string' || !c.sub || c.sub.length > 64 || typeof c.email !== 'string' || c.email_verified === false) throw new Error('dados');
  return { sub: c.sub, name: String(c.name || c.email).slice(0, 120), email: c.email.slice(0, 200), verified: c.email_verified === true };
}
const hkey = (secret, use) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, use);
async function issue(env, u) {
  const body = b64u(enc.encode(JSON.stringify({ ...u, exp: Date.now() + SESSION_DAYS * 864e5 })));
  return body + '.' + b64u(await crypto.subtle.sign('HMAC', await hkey(env.SESSION_SECRET, ['sign']), enc.encode(body)));
}
async function whoIs(req, env) {
  try {
    const [body, sig, extra] = (req.headers.get('Authorization') || '').replace(/^Bearer /, '').split('.');
    if (!body || !sig || extra !== undefined || !env.SESSION_SECRET) return null;
    if (!await crypto.subtle.verify('HMAC', await hkey(env.SESSION_SECRET, ['verify']), unb64u(sig), enc.encode(body))) return null;   // comparação em tempo constante
    const u = JSON.parse(dec.decode(unb64u(body)));
    const lista = allowed(env);
    if (lista.length && !lista.includes(String(u.email).toLowerCase())) return null;   // tirar alguém da lista derruba a sessão dela
    return u.exp > Date.now() && typeof u.sub === 'string' && u.sub ? u : null;
  } catch (e) { return null; }
}
/* limite de pedidos: por instância (sempre) e pelo binding RL, se existir */
const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(); let h = hits.get(key);
  if (!h || now - h.t > ms) {
    h = { t: now, n: 0 }; hits.set(key, h);
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > ms) hits.delete(k);
  }
  return ++h.n > max;
}
/* espaço usado por pessoa (o tamanho de cada arquivo fica nos metadados da chave) */
const usage = new Map();
async function used(env, base) {
  const c = usage.get(base); if (c && Date.now() - c.t < 30e3) return c;
  let bytes = 0; const names = new Set();
  for (let cursor; ;) {
    const l = await env.DATA.list({ prefix: base + 'f:', cursor });
    for (const k of l.keys) { names.add(k.name); bytes += Number(k.metadata?.s) || 0; }
    if (l.list_complete) break; cursor = l.cursor;
  }
  const v = { t: Date.now(), bytes, names }; usage.set(base, v); return v;
}
const okProject = (p, pid) => p && typeof p === 'object' && p.id === pid && typeof p.name === 'string' && p.name.length <= LIM.name
  && Number.isFinite(p.updated) && Array.isArray(p.docs) && Array.isArray(p.codes) && Array.isArray(p.quotes)
  && p.docs.length <= LIM.docs && p.codes.length <= LIM.codes && p.quotes.length <= LIM.quotes;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean).includes(origin);
    const cors = ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE', 'Access-Control-Max-Age': '600', Vary: 'Origin' } : {};
    const out = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...HEAD, ...cors } });
    const raw = v => new Response(v, { headers: { 'Content-Type': 'application/json', ...HEAD, ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: { ...HEAD, ...cors } });
    if (!ok) return out({ erro: 'origem' }, 403);
    const path = new URL(req.url).pathname.replace(/\/+$/, '').split('/').slice(1); // ['api', ...]
    const len = Number(req.headers.get('Content-Length') || 0);
    try {
      if (path[0] !== 'api') return out({ erro: 'rota' }, 404);
      if (path[1] === 'login') {
        if (req.method !== 'POST' || path.length !== 2) return out({ erro: 'método' }, 405);
        if (limited('ip:' + (req.headers.get('CF-Connecting-IP') || '?'), 30, 600e3)) return out({ erro: 'muitos pedidos' }, 429);
        if (len > LIM.login) return out({ erro: 'grande' }, 413);
        const { credential } = await req.json(), g = await verifyGoogle(credential, env.GOOGLE_CLIENT_ID), { verified, ...u } = g, lista = allowed(env);
        if (lista.length && !(verified && lista.includes(u.email.toLowerCase()))) return out({ erro: 'acesso' }, 403);
        return out({ token: await issue(env, u), name: u.name, email: u.email });
      }
      const u = await whoIs(req, env); if (!u) return out({ erro: 'entrar' }, 401);
      const write = req.method !== 'GET';
      if (limited((write ? 'w:' : 'r:') + u.sub, write ? 150 : 300, 60e3) || (env.RL && !(await env.RL.limit({ key: u.sub })).success)) return out({ erro: 'muitos pedidos' }, 429);
      if (path[1] !== 'p' || path.length > 5 || (path[3] && (path[3] !== 'f' || path.length !== 5))) return out({ erro: 'rota' }, 404);
      const base = `u:${u.sub}:`, idxKey = base + 'idx', idx = JSON.parse(await env.DATA.get(idxKey) || '[]');
      if (!path[2]) return req.method === 'GET' ? out(idx) : out({ erro: 'método' }, 405);
      const pid = path[2]; if (!ID.test(pid)) return out({ erro: 'id' }, 400);
      if (path[3] === 'f') {
        const did = path[4]; if (!ID.test(did || '')) return out({ erro: 'id' }, 400);
        const key = `${base}f:${pid}:${did}`;
        if (req.method === 'GET') { const v = await env.DATA.get(key); return v ? raw(v) : out({ erro: 'sem arquivo' }, 404); }
        if (req.method === 'PUT') {
          if (len > MAX) return out({ erro: 'grande' }, 413);
          const t = await req.text(), size = Math.max(t.length, len); if (size > MAX) return out({ erro: 'grande' }, 413);
          const now = await used(env, base), had = now.names.has(key);
          if (!had && (now.names.size >= LIM.files || now.bytes + size > LIM.bytes)) return out({ erro: 'espaço' }, 413);
          await env.DATA.put(key, t, { metadata: { s: size } });
          if (!had) { now.bytes += size; now.names.add(key); }
          return out({ ok: true });
        }
        return out({ erro: 'método' }, 405);
      }
      const pkey = `${base}p:${pid}`, at = idx.findIndex(x => x.id === pid);
      if (req.method === 'GET') { const v = await env.DATA.get(pkey); return v ? raw(v) : out({ erro: 'sem projeto' }, 404); }
      if (req.method === 'PUT') {
        if (len > MAX) return out({ erro: 'grande' }, 413);
        const t = await req.text(); if (t.length > MAX) return out({ erro: 'grande' }, 413);
        const { project, base: known } = JSON.parse(t);
        if (!okProject(project, pid) || !(known === undefined || Number.isFinite(known))) return out({ erro: 'formato' }, 400);
        if (at < 0 && idx.length >= LIM.projects) return out({ erro: 'espaço' }, 413);
        if (at >= 0 && typeof known === 'number' && idx[at].updated > known) return out({ erro: 'mais novo', updated: idx[at].updated }, 409);
        const entry = { id: pid, name: project.name, updated: project.updated, docs: project.docs.length, codes: project.codes.length, quotes: project.quotes.length };
        await env.DATA.put(pkey, JSON.stringify({ project })); if (at >= 0) idx[at] = entry; else idx.push(entry);
        await env.DATA.put(idxKey, JSON.stringify(idx)); return out({ ok: true, updated: entry.updated });
      }
      if (req.method === 'DELETE') {
        for (let cursor; ;) { const l = await env.DATA.list({ prefix: `${base}f:${pid}:`, cursor }); for (const k of l.keys) await env.DATA.delete(k.name); if (l.list_complete) break; cursor = l.cursor; }
        usage.delete(base);
        await env.DATA.delete(pkey); await env.DATA.put(idxKey, JSON.stringify(idx.filter(x => x.id !== pid))); return out({ ok: true });
      }
      return out({ erro: 'método' }, 405);
    } catch (e) { return out({ erro: 'falha' }, 400); }
  },
};
