<p align="center"><img src="src-tauri/icons/128x128.png" width="96" alt="Ícone do CodeQDA"></p>

<h1 align="center">CodeQDA</h1>

<p align="center">Análise qualitativa interpretativa para pesquisadores das ciências humanas.<br>Mac e Windows · sem conta · sem inteligência artificial · os dados ficam no seu computador.</p>

![Codificação de uma entrevista, com os códigos na margem](docs/img/codificacao.png)

> As imagens usam uma entrevista **fictícia**, criada para ilustrar a ferramenta.

## Sumário

- [Para que serve](#para-que-serve)
- [Instalar](#instalar)
- [Projetos](#projetos)
- [Documentos](#documentos)
- [Codificar](#codificar)
- [Códigos e subcódigos](#códigos-e-subcódigos)
- [Memos e caderno](#memos-e-caderno)
- [Mapas](#mapas)
- [Gerenciar e buscar](#gerenciar-e-buscar)
- [Salvar e exportar](#salvar-e-exportar)
- [Atalhos](#atalhos)
- [O que ainda não faz](#o-que-ainda-não-faz)
- [Para desenvolver](#para-desenvolver)
- [Licença](#licença)

## Para que serve

O CodeQDA acompanha o caminho de uma análise: ler o material, marcar o que chama atenção, nomear essas marcas com códigos, escrever o que se pensa sobre elas e relacionar as ideias num mapa. Ele não impõe um método nem gera interpretações: quem analisa é você.

| Conceito | O que é |
|---|---|
| **Documento** | O material analisado (PDF, DOCX ou TXT) |
| **Trecho** | Uma passagem de texto ou uma área da página que você marcou |
| **Código** | O nome que você dá a uma ideia e aplica a trechos |
| **Subcódigo** | Um código que é caso ou aspecto de outro |
| **Grupo** | Um conjunto de códigos para filtrar, sem hierarquia |
| **Memo** | Seu texto: dúvida, interpretação ou decisão de análise |
| **Relação** | Uma afirmação sua sobre dois itens: *favorece*, *contradiz*, *dificulta*… |
| **Mapa** | O desenho dos itens que você escolheu e das ligações entre eles |

## Manual

O [manual ilustrado](docs/manual/README.md) explica cada tela e cada função, do primeiro projeto à figura para o artigo. Há também a [versão em PDF](docs/manual/CodeQDA-manual.pdf).

## Instalar

Os instaladores ficam na página [**Releases**](https://github.com/gerlansilva/CodeQDA/releases).

| Sistema | Arquivo | Na primeira abertura |
|---|---|---|
| **Mac** (Intel e Apple Silicon, macOS 11 ou mais novo) | `.dmg` | Arraste para Aplicativos. Se o macOS bloquear, vá em **Ajustes do Sistema › Privacidade e Segurança › Abrir Mesmo Assim** |
| **Windows** (64 bits) | `setup.exe` | Se aparecer o SmartScreen, clique em **Mais informações › Executar assim mesmo** |

Os avisos aparecem porque a assinatura do programa é gratuita.

## Projetos

O programa abre na tela de início. Crie um projeto, abra um arquivo salvo ou continue um que já existe. O botão direito sobre o projeto permite renomear e excluir.

![Tela de início com a lista de projetos](docs/img/inicio.png)

Para voltar à tela de início, clique no nome do projeto, no topo, e escolha **Tela inicial**.

## Documentos

- Importe **PDF, DOCX, TXT ou MD** pelo botão **+** de *Material* ou arrastando o arquivo para a janela.
- Guarde os dados de cada documento (autor, ano, participante) pelo botão direito.
- Busque uma palavra dentro do documento com `Ctrl+F` (`Cmd+F` no Mac).

## Codificar

Selecione o texto e use a barra acima do documento, o botão direito ou uma tecla.

| Modo | Tecla | O que faz |
|---|---|---|
| Aberta | `N` | Cria um código novo para o trecho |
| Por lista | `C` | Aplica um ou vários códigos existentes |
| In vivo | `V` | Usa o próprio texto como nome do código |
| Rápida | `R` | Repete o último código usado |
| Automática | — | Busca uma expressão e codifica as ocorrências que você confirmar |
| Grifar | `G` | Marca o trecho sem código |
| Comentar | `A` | Escreve um memo sobre o trecho |

Também dá para **arrastar um código** até o trecho na margem. Pelo botão direito de um trecho, é possível marcá-lo como **contraponto** a um código.

### Áreas do PDF

Para codificar uma figura, uma tabela ou uma página digitalizada, arraste a partir de um espaço sem texto e desenhe o retângulo. Depois, clique nele com o botão direito. As bolinhas dos cantos ajustam o tamanho. Para começar o retângulo sobre o texto, segure `Alt` (`Option` no Mac).

![Área de uma tabela selecionada, com o menu de codificação](docs/img/area.png)

## Códigos e subcódigos

A tela **Códigos** mostra cada código principal numa coluna, com seus trechos, definição e memos.

![Tela Códigos, com uma coluna por código](docs/img/codigos.png)

| Para | Faça |
|---|---|
| Transformar em subcódigo | Arraste um código para cima de outro |
| Voltar a ser principal | Arraste o subcódigo até o quadro **código principal**, no fim da lista |
| Criar uma categoria | Menu do projeto (logo) › **Agrupar em categoria…** |
| Reunir códigos sem hierarquia | Botão direito no código › **Grupos…**; depois, arraste outros códigos até o grupo. Um código pode estar em vários grupos |
| Juntar dois códigos | Botão direito no código › **Juntar com…** |
| Trocar a cor | Clique na bolinha colorida |

## Memos e caderno

- Cada documento, trecho e código tem um campo de comentário no painel da direita.
- A tela **Caderno** reúne as notas e permite escrever um texto longo, inserindo trechos como citação.

## Mapas

Crie um mapa e escolha o que entra nele: códigos, trechos, documentos ou memos. As linhas de hierarquia, codificação e comentário aparecem sozinhas; as relações você nomeia.

Clique em uma linha para dar nome a ela: entre códigos (*favorece*, *contradiz*…), entre código e subcódigo, ou entre código e trecho (*exemplifica*, *ilustra*, *tensiona*). A ligação *tensiona* é o contraponto.

![Mapa de códigos com subcódigos e relações](docs/img/mapa.png)

- **Arrumar** organiza em círculo ou em colunas; depois você pode mover as caixas à mão.
- **Exibir** mostra ou esconde o texto dos trechos e a quantidade de trechos por código.
- **Figura** gera a imagem para artigo: PNG (300 dpi) ou SVG, em largura de página (16 cm) ou de coluna (8 cm), colorida ou em tons de cinza, com quadro dos trechos.

## Gerenciar e buscar

A tela **Gerenciar** lista documentos, códigos, trechos e notas em tabelas, com filtro e seleção múltipla. A **Matriz** cruza códigos e documentos.

![Tela Gerenciar com a lista de trechos](docs/img/gerenciar.png)

A caixa **Buscar no projeto**, no topo, procura em todo o material analisado.

## Salvar e exportar

O trabalho é guardado automaticamente no programa. O botão **Salvar** (`Ctrl+S`) grava o projeto inteiro num arquivo `.codeqda.json`, para cópia de segurança ou para levar a outro computador. A bolinha amarela indica alterações que ainda não estão no arquivo.

| Exportação | Formato |
|---|---|
| Cópia do projeto | `.codeqda.json` |
| Capítulo com trechos e livro de códigos | `.docx` (Word) |
| Livro de códigos | `.csv` |
| Trechos por código | `.md` |
| Trechos | `.csv` |
| Figura do mapa | `.png` ou `.svg` |

## Atalhos

No Mac, use `Cmd` no lugar de `Ctrl`.

| Tecla | Ação |
|---|---|
| `N` `C` `V` `R` `G` `A` | Codificar, grifar e comentar o que está selecionado |
| `Ctrl+S` | Salvar o projeto em arquivo |
| `Ctrl+Z` / `Ctrl+Y` | Desfazer / refazer |
| `Ctrl+F` | Buscar no documento |
| `Alt+↓` / `Alt+↑` | Ir ao trecho seguinte / anterior |
| `Ctrl` + clique em códigos | Ver trechos que têm vários códigos |
| `Esc` | Fechar menu ou desfazer a seleção |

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

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md). Você pode usar, estudar, modificar e compartilhar o CodeQDA para fins **não comerciais**, incluindo pesquisa e ensino. O uso comercial, inclusive a venda, não é permitido. O código é disponível, mas esta não é uma licença de software livre no sentido da *Open Source Initiative*.

Os componentes de terceiros mantêm as próprias licenças.

## Componentes de terceiros

[pdf.js](https://mozilla.github.io/pdf.js/), [mammoth.js](https://github.com/mwilliamson/mammoth.js), ícones [Phosphor](https://phosphoricons.com) e as fontes Nunito e Source Serif 4. As licenças das fontes e dos ícones estão em [`app/licencas/`](app/licencas/).

## Autoria

Gerlan Silva da Silva, doutorando em Educação (UFSCar).
