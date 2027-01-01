// Ataques contra o Worker da nuvem (rodam sem rede: Google e KV são simulados). Uso: node teste-seguranca.mjs
import worker from './worker.js';
const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const kp = await gen(), evil = await gen();
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256' };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => String(u).includes('oauth2/v3/certs') ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, o);
const b = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
async function google({ sub = 'ana', aud = 'CID', iss = 'accounts.google.com', exp = Date.now() / 1000 + 3600, key = kp.privateKey, alg = 'RS256', kid = 'k1', verified = true, drop = [] } = {}) {
  const h = b({ alg, kid }), claims = { iss, aud, exp, sub, name: 'Ana', email: sub + '@x.com', email_verified: verified };
  for (const d of drop) delete claims[d];
  const p = b(claims), sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p))).toString('base64url');
  return h + '.' + p + '.' + sig;
}
const store = new Map(), meta = new Map();
const env = { GOOGLE_CLIENT_ID: 'CID', SESSION_SECRET: 's3cret-muito-longo-e-aleatorio', ORIGINS: 'https://codeqda.pages.dev', DATA: {
  get: async k => store.get(k) ?? null, put: async (k, v, o) => { store.set(k, v); if (o?.metadata) meta.set(k, o.metadata); }, delete: async k => { store.delete(k); meta.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name, metadata: meta.get(name) })), list_complete: true }) } };
const O = 'https://codeqda.pages.dev';
let ip = 0;
const call = (m, path, body, token, origin = O, headers = {}) => worker.fetch(new Request('https://w.dev' + path, { method: m, headers: { ...(origin === null ? {} : { Origin: origin }), 'CF-Connecting-IP': '1.1.1.' + (++ip), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
let falhas = 0; const t = (nome, cond) => { console.log(cond ? 'ok   ' : 'FALHA', nome); if (!cond) falhas++; };
const st = async (...a) => (await call(...a)).status;
const login = async c => call('POST', '/api/login', { credential: c });

console.log('— login com token do Google forjado —');
t('assinado com outra chave (mesmo kid)', await st('POST', '/api/login', { credential: await google({ key: evil.privateKey }) }) === 400);
t('alg none sem assinatura', (await login(b({ alg: 'none', kid: 'k1' }) + '.' + b({ iss: 'accounts.google.com', aud: 'CID', exp: 9e9, sub: 'x', email: 'x@x' }) + '.')).status === 400);
t('alg HS256 (confusão de algoritmo)', (await login(await google({ alg: 'HS256' }))).status === 400);
t('kid desconhecido', (await login(await google({ kid: 'zzz' }))).status === 400);
t('aud de outro app', (await login(await google({ aud: 'OUTRO' }))).status === 400);
t('emissor falso', (await login(await google({ iss: 'https://evil.com' }))).status === 400);
t('expirado', (await login(await google({ exp: 1 }))).status === 400);
t('sem exp', (await login(await google({ drop: ['exp'] }))).status === 400);
t('sem sub', (await login(await google({ drop: ['sub'] }))).status === 400);
t('e-mail não verificado', (await login(await google({ verified: false }))).status === 400);
t('token com segmento a mais', (await login((await google()) + '.x')).status === 400);
t('lixo no lugar do token', (await login('lixo')).status === 400);
t('corpo sem credential', (await call('POST', '/api/login', {})).status === 400);
t('corpo não é JSON', (await call('POST', '/api/login', 'não json')).status === 400);
t('corpo gigante no login', (await call('POST', '/api/login', 'x'.repeat(20000), null, O, { 'Content-Length': '20000' })).status === 413);
t('GET no login', (await call('GET', '/api/login')).status === 405);

console.log('— sessão —');
const A = await (await login(await google({ sub: 'ana' }))).json(), B = await (await login(await google({ sub: 'beto' }))).json();
t('login válido devolve sessão', !!A.token && !!B.token);
const [body, sig] = A.token.split('.');
const forge = o => b({ ...JSON.parse(Buffer.from(body, 'base64url')), ...o }) + '.' + sig;
t('trocar o sub mantendo a assinatura', await st('GET', '/api/p', undefined, forge({ sub: 'beto' })) === 401);
t('estender a validade mantendo a assinatura', await st('GET', '/api/p', undefined, forge({ exp: Date.now() + 9e12 })) === 401);
t('assinatura vazia', await st('GET', '/api/p', undefined, body + '.') === 401);
t('sem assinatura', await st('GET', '/api/p', undefined, body) === 401);
t('assinatura de outro segredo', await st('GET', '/api/p', undefined, body + '.' + b(Buffer.alloc(32))) === 401);
t('cabeçalho Authorization vazio', await st('GET', '/api/p', undefined, '') === 401);
t('sessão com 1 segmento extra', await st('GET', '/api/p', undefined, A.token + '.x') === 401);
t('token do Google não vale como sessão', await st('GET', '/api/p', undefined, await google()) === 401);
const velho = b({ sub: 'ana', name: 'Ana', email: 'a@x', exp: Date.now() - 1000 });
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const velhoOk = velho + '.' + Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(velho))).toString('base64url');
t('sessão assinada certa, mas vencida', await st('GET', '/api/p', undefined, velhoOk) === 401);

console.log('— origem (CORS) —');
for (const [nome, o] of [['origem estranha', 'https://evil.com'], ['subdomínio parecido', 'https://codeqda.pages.dev.evil.com'], ['subdomínio do site', 'https://x.codeqda.pages.dev'], ['http', 'http://codeqda.pages.dev'], ['com barra', 'https://codeqda.pages.dev/'], ['null', 'null'], ['vazia', '']])
  t('GET com origem ' + nome + ' barrado', await st('GET', '/api/p', undefined, A.token, o) === 403);
t('sem cabeçalho Origin barrado', await st('GET', '/api/p', undefined, A.token, null) === 403);
t('OPTIONS de origem estranha barrado', await st('OPTIONS', '/api/p', undefined, null, 'https://evil.com') === 403);
const r0 = await call('GET', '/api/p', undefined, A.token, 'https://evil.com');
t('origem estranha não recebe Allow-Origin', !r0.headers.get('Access-Control-Allow-Origin'));
const r1 = await call('GET', '/api/p', undefined, A.token);
t('origem certa recebe só a própria origem', r1.headers.get('Access-Control-Allow-Origin') === O);
t('cabeçalhos de proteção presentes', r1.headers.get('X-Content-Type-Options') === 'nosniff' && r1.headers.get('Cache-Control') === 'no-store' && /frame-ancestors 'none'/.test(r1.headers.get('Content-Security-Policy')));

console.log('— acesso a dados de outra pessoa —');
const proj = { id: 'p1', name: 'Tese', updated: 1000, docs: [{}], codes: [{}], quotes: [] };
await call('PUT', '/api/p/p1/f/d1', { text: 'segredo da Ana' }, A.token);
await call('PUT', '/api/p/p1', { project: proj, base: 0 }, A.token);
t('Beto não lista', (await (await call('GET', '/api/p', undefined, B.token)).json()).length === 0);
t('Beto não lê o projeto', await st('GET', '/api/p/p1', undefined, B.token) === 404);
t('Beto não lê o arquivo', await st('GET', '/api/p/p1/f/d1', undefined, B.token) === 404);
t('Beto não apaga o projeto da Ana', await st('DELETE', '/api/p/p1', undefined, B.token) === 200 && await st('GET', '/api/p/p1', undefined, A.token) === 200);
t('Beto grava com o mesmo id sem mexer na Ana', await st('PUT', '/api/p/p1', { project: { ...proj, name: 'do Beto' }, base: 0 }, B.token) === 200 && (await (await call('GET', '/api/p/p1', undefined, A.token)).json()).project.name === 'Tese');
for (const id of ['..', '%2e%2e', '..%2Fu:beto:p:p1', 'a:b', 'a%3Ab', 'a/b', 'a%2Fb', 'a b', 'a'.repeat(65), '%00', 'p1%00x', '__proto__x.y', 'p1;x'])
  t('id malicioso recusado: ' + id.slice(0, 20), [400, 404].includes(await st('GET', '/api/p/' + id, undefined, A.token)) && [400, 404].includes(await st('PUT', '/api/p/x/f/' + id, { text: 'x' }, A.token)));
t('projeto da Ana intacto depois dos ataques', (await (await call('GET', '/api/p/p1', undefined, A.token)).json()).project.name === 'Tese');

console.log('— métodos e rotas —');
t('DELETE em arquivo não apaga o projeto', await st('DELETE', '/api/p/p1/f/d1', undefined, A.token) === 405 && await st('GET', '/api/p/p1', undefined, A.token) === 200);
t('POST em projeto', await st('POST', '/api/p/p1', {}, A.token) === 405);
t('PATCH em projeto', await st('PATCH', '/api/p/p1', {}, A.token) === 405);
t('PUT na lista', await st('PUT', '/api/p', {}, A.token) === 405);
t('rota fora de /api', await st('GET', '/outra', undefined, A.token) === 404);
t('rota desconhecida', await st('GET', '/api/admin', undefined, A.token) === 404);
t('subrota desconhecida', await st('GET', '/api/p/p1/x/d1', undefined, A.token) === 404);
t('caminho longo demais', await st('GET', '/api/p/p1/f/d1/extra', undefined, A.token) === 404);

console.log('— dados malformados —');
const put = body => call('PUT', '/api/p/p2', body, A.token);
t('project ausente', (await put({ base: 0 })).status === 400);
t('project é texto', (await put({ project: 'x' })).status === 400);
t('id do projeto diferente do caminho', (await put({ project: { ...proj, id: 'p1' } })).status === 400);
t('nome não é texto', (await put({ project: { ...proj, id: 'p2', name: { a: 1 } } })).status === 400);
t('nome gigante', (await put({ project: { ...proj, id: 'p2', name: 'x'.repeat(301) } })).status === 400);
t('updated em texto', (await put({ project: { ...proj, id: 'p2', updated: '9999' } })).status === 400);
t('docs não é lista', (await put({ project: { ...proj, id: 'p2', docs: { length: 1 } } })).status === 400);
t('base em texto', (await put({ project: { ...proj, id: 'p2' }, base: '0' })).status === 400);
t('corpo não é JSON', (await put('{{{')).status === 400);
t('corpo é lista', (await put([1, 2])).status === 400);
t('corpo nulo', (await put('null')).status === 400);
t('__proto__ no projeto não polui nada', (await put('{"project":{"id":"p2","name":"n","updated":1,"docs":[],"codes":[],"quotes":[],"__proto__":{"admin":true}}}')).status === 200 && ({}).admin === undefined);
const e = await (await put('{{{')).json();
t('erro não vaza detalhes', JSON.stringify(e) === '{"erro":"falha"}' || Object.keys(e).join() === 'erro' && !/at |stack|Error/.test(JSON.stringify(e)));

console.log('— tamanho e espaço —');
t('Content-Length acima do limite', (await call('PUT', '/api/p/p3/f/d1', 'x', A.token, O, { 'Content-Length': String(25 * 1024 * 1024) })).status === 413);
t('arquivo acima do limite', (await call('PUT', '/api/p/p3/f/d1', 'x'.repeat(24 * 1024 * 1024 + 1), A.token)).status === 413);
const C = await (await login(await google({ sub: 'cris' }))).json();
store.set('u:cris:f:z:z1', 'x'); meta.set('u:cris:f:z:z1', { s: 399 * 1024 * 1024 });
t('estoura o espaço da pessoa', (await call('PUT', '/api/p/p3/f/d1', 'x'.repeat(2 * 1024 * 1024), C.token)).status === 413);
t('cabe dentro do espaço', (await call('PUT', '/api/p/p3/f/d2', 'pequeno', C.token)).status === 200);
const D = await (await login(await google({ sub: 'dora' }))).json();
store.set('u:dora:idx', JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ id: 'q' + i, updated: 1 }))));
t('limite de 100 projetos por pessoa', (await call('PUT', '/api/p/novo', { project: { ...proj, id: 'novo' }, base: 0 }, D.token)).status === 413);
t('atualizar projeto existente continua valendo', (await call('PUT', '/api/p/q5', { project: { ...proj, id: 'q5' }, base: 1 }, D.token)).status === 200);

console.log('— abuso de volume —');
const E = await (await login(await google({ sub: 'eva' }))).json();
let n429 = 0; for (let i = 0; i < 320; i++) if (await st('GET', '/api/p', undefined, E.token) === 429) n429++;
t('leituras em excesso levam 429 (' + n429 + ')', n429 >= 15);
t('outra pessoa não é afetada', await st('GET', '/api/p', undefined, B.token) === 200);
let l429 = 0; const bad = JSON.stringify({ credential: 'x' });
for (let i = 0; i < 40; i++) if ((await worker.fetch(new Request('https://w.dev/api/login', { method: 'POST', headers: { Origin: O, 'CF-Connecting-IP': '9.9.9.9' }, body: bad }), env)).status === 429) l429++;
t('tentativas de login em excesso levam 429 (' + l429 + ')', l429 >= 9);

console.log('— lista de e-mails permitidos —');
const envL = { ...env, ALLOWED: ' Ana@X.com , outra@x.com ' };
const callL = (m, path, body, token) => worker.fetch(new Request('https://w.dev' + path, { method: m, headers: { Origin: O, 'CF-Connecting-IP': '2.2.2.' + (++ip), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), envL);
t('e-mail da lista entra (sem distinguir maiúsculas)', (await callL('POST', '/api/login', { credential: await google({ sub: 'ana' }) })).status === 200);
t('e-mail fora da lista é recusado', (await callL('POST', '/api/login', { credential: await google({ sub: 'beto' }) })).status === 403);
t('e-mail parecido é recusado', (await callL('POST', '/api/login', { credential: await google({ sub: 'ana2' }) })).status === 403);
t('e-mail da lista mas não verificado é recusado', [400, 403].includes((await callL('POST', '/api/login', { credential: await google({ sub: 'ana', verified: false }) })).status));
t('sessão antiga de quem saiu da lista deixa de valer', (await callL('GET', '/api/p', undefined, B.token)).status === 401);
t('sessão de quem está na lista continua valendo', (await callL('GET', '/api/p', undefined, A.token)).status === 200);
console.log(falhas ? falhas + ' falha(s)' : 'tudo certo'); process.exit(falhas ? 1 : 0);
