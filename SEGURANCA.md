# CodeQDA: segurança e sincronização com o GitHub

## Corrigido
| Falha | Efeito possível | Correção |
|---|---|---|
| Cor, imagem e identificadores de um projeto importado entravam no HTML sem verificação | Um arquivo .codeqda.json preparado por outra pessoa podia rodar código no programa e ler o token | app/security.js valida o projeto antes de usar |
| Programa de Mac e Windows sem política de conteúdo (csp: null) | O código injetado teria mais liberdade | Política de conteúdo no tauri.conf.json e no index.html: só scripts do próprio programa e conexão externa só com api.github.com |

## Continua valendo (cuidado seu)
- O token fica guardado sem criptografia no navegador ou no programa. Use só em computador seu; dê validade ao token.
- Sites em usuario.github.io dividem o mesmo armazenamento: outro site seu no mesmo endereço pode ler o token.
  Publique o CodeQDA web em endereço próprio (por exemplo um endereço .pages.dev, enviando só a pasta app)
  ou use o programa instalado.
- O histórico do Git guarda o que foi apagado. Excluir um projeto não o remove do histórico.
- Entrevistas e dados de participantes: confira o TCLE e o comitê de ética antes de enviar ao GitHub.
- O build (.github/workflows/build.yml) usa ações de terceiros por etiqueta (@v0, @stable), com permissão de escrita.
  Fixar por código do commit reduz o risco. Não alterei.
- O pdf.js incluído (3.11.174) tem uma falha conhecida (CVE-2024-4367); o programa já a desativa
  com isEvalSupported: false. Atualizar a biblioteca é recomendável.

## Como ligar
1. No GitHub, crie um repositório **privado** (ex.: codeqda-projetos).
2. Settings > Developer settings > Fine-grained tokens: acesso só a esse repositório,
   permissão Contents: Read and write, com data de validade.
3. No CodeQDA, clique na nuvem e informe usuario/repositorio e o token. Repita em cada aparelho.

Cada projeto vira uma pasta em codeqda/ com projeto.json, codigos.csv, documentos/ e texto/.
O envio acontece alguns segundos depois de cada mudança. Arquivos muito grandes (perto de 100 MB) não passam.

## Testado
Num GitHub simulado, com dois navegadores: envio, recebimento, conflito, exclusão, renomear,
recusa de repositório público e de token errado, e arquivo malicioso.
Não testado: o GitHub de verdade e o programa compilado para Mac e Windows.
