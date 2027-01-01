import worker, { verifyGoogle } from './worker.js';
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign','verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256' };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => String(u).includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, o);
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
async function google(sub, aud = 'CID', exp = Date.now()/1000 + 3600) {
  const h = b({ alg: 'RS256', kid: 'k1' }), p = b({ iss: 'accounts.google.com', aud, exp, sub, name: 'Ana', email: sub + '@x.com', email_verified: true });
  const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))).toString('base64url');
  return h + '.' + p + '.' + sig;
}
const store = new Map();
const env = { GOOGLE_CLIENT_ID: 'CID', SESSION_SECRET: 's3cret', ORIGINS: 'https://codeqda.pages.dev', DATA: {
  get: async k => store.get(k) ?? null, put: async (k, v) => void store.set(k, v), delete: async k => void store.delete(k),
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }) } };
const O = 'https://codeqda.pages.dev';
const call = (m, path, body, token, origin = O) => worker.fetch(new Request('https://w.dev' + path, { method: m, headers: { Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
let falhas = 0; const t = (nome, cond) => { console.log(cond ? 'ok   ' : 'FALHA', nome); if (!cond) falhas++; };
t('origem estranha barrada', (await call('GET', '/api/p', undefined, null, 'https://evil.com')).status === 403);
t('sem login = 401', (await call('GET', '/api/p')).status === 401);
t('token de outro aud recusado', (await call('POST', '/api/login', { credential: await google('a', 'OUTRO') })).status === 400);
t('token expirado recusado', (await call('POST', '/api/login', { credential: await google('a', 'CID', 1) })).status === 400);
const A = await (await call('POST', '/api/login', { credential: await google('ana') })).json();
const B = await (await call('POST', '/api/login', { credential: await google('beto') })).json();
t('login devolve sessão', !!A.token && A.name === 'Ana');
const proj = { id: 'p1', name: 'Tese', updated: 1000, docs: [{}], codes: [{}, {}], quotes: [] };
t('guarda arquivo', (await call('PUT', '/api/p/p1/f/d1', { type: 'text/plain', data: 'QQ==', text: 'oi' }, A.token)).status === 200);
t('guarda projeto', (await call('PUT', '/api/p/p1', { project: proj, base: 0 }, A.token)).status === 200);
const lista = await (await call('GET', '/api/p', undefined, A.token)).json();
t('lista mostra 1 projeto com contagens', lista.length === 1 && lista[0].codes === 2 && lista[0].docs === 1);
t('Beto não vê o projeto da Ana', (await (await call('GET', '/api/p', undefined, B.token)).json()).length === 0);
t('Beto não abre o projeto da Ana', (await call('GET', '/api/p/p1', undefined, B.token)).status === 404);
t('lê projeto', (await (await call('GET', '/api/p/p1', undefined, A.token)).json()).project.name === 'Tese');
t('lê arquivo', (await (await call('GET', '/api/p/p1/f/d1', undefined, A.token)).json()).text === 'oi');
t('conflito: base antiga dá 409', (await call('PUT', '/api/p/p1', { project: { ...proj, updated: 900 }, base: 500 }, A.token)).status === 409);
t('atualiza com base certa', (await call('PUT', '/api/p/p1', { project: { ...proj, updated: 2000 }, base: 1000 }, A.token)).status === 200);
t('id inválido recusado', (await call('GET', '/api/p/..%2Fx', undefined, A.token)).status === 400);
t('token adulterado recusado', (await call('GET', '/api/p', undefined, A.token.slice(0, -2) + 'xx')).status === 401);
t('exclui projeto e arquivos', (await call('DELETE', '/api/p/p1', undefined, A.token)).status === 200 && (await call('GET', '/api/p/p1/f/d1', undefined, A.token)).status === 404 && (await (await call('GET', '/api/p', undefined, A.token)).json()).length === 0);
console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
