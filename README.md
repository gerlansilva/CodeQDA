# CodeQDA

Ferramenta de análise qualitativa interpretativa: importar PDF, DOCX e TXT, grifar trechos e áreas, codificar, escrever memos e montar mapas. Funciona sem internet e sem conta; os dados ficam no seu computador.

## Instalar

Baixe o instalador em **Releases**.

- **Mac** (Intel e Apple Silicon): abra o `.dmg` e arraste o CodeQDA para Aplicativos. Como a assinatura é gratuita, na primeira vez o macOS bloqueia a abertura: vá em **Ajustes do Sistema › Privacidade e Segurança** e clique em **Abrir Mesmo Assim**.
- **Windows:** execute o `setup.exe`. Se aparecer o aviso do SmartScreen, clique em **Mais informações › Executar assim mesmo**.

## Desenvolver

A interface está em `app/` (HTML, CSS e JavaScript, sem etapa de compilação). O programa de computador usa Tauri 2.

```
npm install
npm run tauri dev
```

## Componentes de terceiros

pdf.js, mammoth.js, ícones Phosphor e as fontes Nunito e Source Serif 4. As licenças estão em `app/licencas/`.
