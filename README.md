<p align="center"><img src="src-tauri/icons/128x128.png" width="96" alt="Ícone do CodeQDA"></p>

<h1 align="center">CodeQDA</h1>

<p align="center">Análise qualitativa interpretativa para pesquisadores das Ciências Humanas.<br>Mac e Windows · sem conta · sem inteligência artificial · os dados ficam no seu computador</p>

<p align="center"><a href="https://github.com/gerlansilva/CodeQDA/releases"><b>Baixar</b></a> · <a href="docs/manual/README.md"><b>Manual</b></a> · <a href="docs/manual/CodeQDA-manual.pdf"><b>Manual em PDF</b></a> · <a href="docs/manual/CodeQDA-manual.html"><b>Manual em HTML</b></a></p>

![Uma entrevista codificada: documento ao centro, códigos à esquerda e etiquetas na margem](docs/manual/img/tela.png)

Você lê o material, marca trechos, dá nomes a eles, escreve o que foi pensando e desenha as ligações num mapa que pode ir para o artigo. O programa não impõe um método nem sugere interpretações: quem analisa é você.

> As imagens usam duas entrevistas **fictícias**, criadas para ilustrar a ferramenta.

## O que ele faz

### Codificar

Sete modos (aberta, por lista, in vivo, rápida, automática, grifo e comentário), pela barra, pelo botão direito ou por uma tecla. Codifica texto e também áreas do PDF, como tabelas e figuras. Um trecho pode ser marcado como **contraponto**, quando tensiona o código em vez de confirmá-lo.

![Menu do botão direito sobre um trecho selecionado](docs/manual/img/menu-selecao.png)

### Organizar os códigos

Arraste um código sobre outro para criar um subcódigo, reúna códigos em grupos, junte, separe e compare. Cada coluna da tela **Códigos** mostra a definição e os trechos.

![Tela Códigos, com uma coluna por código](docs/manual/img/codigos.png)

### Escrever

Comentários em trechos, códigos e documentos, e um **Caderno** onde o texto da análise cita os trechos já com a referência.

![Caderno com a folha de escrita e os trechos ao lado](docs/manual/img/caderno.png)

### Mapear

Você escolhe o que entra e dá nome às relações (*favorece*, *dificulta*, *contradiz*…). A figura sai em PNG (300 dpi) ou SVG, em largura de página ou de coluna, colorida ou em tons de cinza.

![Mapa de códigos com subcódigos e relações nomeadas](docs/manual/img/mapa.png)

### Conferir e levar embora

Listas com filtro, matriz de códigos por documento e busca no projeto inteiro. Exporta um capítulo em Word, o livro de códigos, os trechos em planilha ou texto e uma cópia completa do projeto.

![Matriz de códigos por documento](docs/manual/img/matriz.png)

## Instalar

Os instaladores ficam na página [**Releases**](https://github.com/gerlansilva/CodeQDA/releases). Se ela estiver vazia, a primeira versão ainda não foi publicada.

| Sistema | Arquivo | Na primeira abertura |
|---|---|---|
| **Mac** (Intel e Apple Silicon, macOS 11 ou mais novo) | `.dmg` | Arraste para Aplicativos. Se o macOS bloquear, vá em **Ajustes do Sistema › Privacidade e Segurança › Abrir Mesmo Assim** |
| **Windows** (64 bits) | `setup.exe` | Se aparecer o SmartScreen, clique em **Mais informações › Executar assim mesmo** |

Os avisos aparecem porque a assinatura do programa é gratuita.

## Começar em cinco passos

1. Crie um projeto na tela de início.
2. Importe um PDF, DOCX, TXT ou MD pelo **+** de *Material*.
3. Selecione um trecho e aperte `N` para criar um código.
4. Abra **Mapas**, crie um mapa e traga os códigos.
5. Clique em **Salvar** e guarde o arquivo `.codeqda.json`.

## Manual

| | |
|---|---|
| [Instalação](docs/manual/01-instalacao.md) | [Memos e caderno](docs/manual/06-memos-caderno.md) |
| [Conhecendo a tela](docs/manual/02-tela.md) | [Mapas e figuras](docs/manual/07-mapas.md) |
| [Projetos e documentos](docs/manual/03-projetos-documentos.md) | [Gerenciar e buscar](docs/manual/08-gerenciar-busca.md) |
| [Codificação](docs/manual/04-codificacao.md) | [Salvar e exportar](docs/manual/09-salvar-exportar.md) |
| [Códigos, subcódigos e grupos](docs/manual/05-codigos.md) | [Dados e problemas comuns](docs/manual/10-dados-problemas.md) |
| [Atalhos, glossário e como citar](docs/manual/11-atalhos-glossario.md) | |

## Seus dados

Os documentos não são enviados a nenhum servidor. O arquivo salvo (`.codeqda.json`) leva os documentos inteiros, **sem senha e sem criptografia**: use pseudônimos e guarde-o como guardaria as próprias entrevistas.

## O que ainda não faz

- Trabalho em equipe e comparação entre codificadores.
- Áudio e vídeo.
- Importar ou exportar projetos do ATLAS.ti, NVivo ou MAXQDA.
- Reconhecer o texto de páginas digitalizadas (OCR).

## Para desenvolver

A interface está em `app/` (HTML, CSS e JavaScript, sem etapa de compilação) e o programa de computador usa [Tauri 2](https://tauri.app).

```bash
npm install
npm run tauri dev
```

Os instaladores são gerados pelo GitHub Actions (`.github/workflows/build.yml`).

## Autoria e licença

Gerlan Silva da Silva, doutorando em Educação (UFSCar).

[PolyForm Noncommercial 1.0.0](LICENSE.md): você pode usar, estudar, modificar e compartilhar o CodeQDA para fins **não comerciais**, incluindo pesquisa e ensino. O uso comercial, inclusive a venda, não é permitido. O código é disponível, mas esta não é uma licença de software livre no sentido da *Open Source Initiative*.

Usa [pdf.js](https://mozilla.github.io/pdf.js/), [mammoth.js](https://github.com/mwilliamson/mammoth.js), ícones [Phosphor](https://phosphoricons.com) e as fontes Nunito e Source Serif 4, cada um com a própria licença (veja [`app/licencas/`](app/licencas/)).
