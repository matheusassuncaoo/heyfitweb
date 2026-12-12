# Guia para agentes — HeyFit

1. Leia `docs/spec.md` e `docs/spec-v2.md` antes de alterar comportamento. Atualize critérios de aceite quando uma regra mudar.
2. O projeto usa Node.js 22.5+, `node:sqlite`, JavaScript nativo e HTML/CSS. Evite dependências de runtime e serviços externos sem necessidade demonstrada.
3. Preserve a separação entre API administrativa, API do aluno e endpoint público de TV por token. Nunca exponha dados de outro aluno em respostas do portal.
4. Não implemente reconhecimento facial ou prescrição médica como se estivessem validados. A câmera é prévia local; IMC é cálculo informativo.
5. Mídia deve ter licença documentada. Open Sans está em `public/fonts` com OFL; o código está sob MIT.
6. Rode `npm test` e `node --check` nos arquivos JS alterados. Confira o fluxo no navegador em tela estreita quando modificar a interface.
7. Não inclua banco SQLite, segredos ou mídia enviada pelo usuário no Git. Use `data/` local e `.env.example` como referência.
