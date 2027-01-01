# Nuvem do CodeQDA (login com o Google)

Cada pessoa entra com a conta Google e os projetos ficam guardados na conta dela, para continuar de onde parou em qualquer navegador. Sem entrar, o programa funciona só no navegador, como antes.

## Peças
- `worker.js`: Cloudflare Worker que confere o login do Google e guarda os projetos no KV (cada pessoa só enxerga o que é dela).
- `teste-worker.mjs`: testes do Worker (`node teste-worker.mjs`).
- `app/nuvem.js` e `app/nuvem-config.js`: o lado do programa. Com `CLOUD.api` e `CLOUD.client` vazios, nada da nuvem aparece.

## Para ligar
1. No Google Cloud Console, crie um ID de cliente OAuth do tipo "Aplicativo da Web" e coloque o endereço do seu site em "Origens JavaScript autorizadas".
2. No Cloudflare, crie um KV chamado `codeqda-nuvem` e publique `worker.js` com: binding `DATA` (o KV), variáveis `GOOGLE_CLIENT_ID`, `ORIGINS` e `ALLOWED` (e-mails com acesso, separados por vírgula; vazio libera qualquer conta Google) (o endereço do seu site) e o segredo `SESSION_SECRET` (texto aleatório longo).
3. Preencha `app/nuvem-config.js` com o endereço do Worker e o ID de cliente e publique o app.

## Limites do plano gratuito do KV
1.000 gravações por dia e 25 MB por valor. Os arquivos (PDF, DOCX) são enviados uma vez só, e o projeto só depois de 5 s sem alterações. Um único PDF acima de cerca de 17 MB não sobe.
