# Plano de implementação e rastreabilidade

Esta entrega segue a sequência **especificar → implementar → verificar**. Mudanças de regra devem começar em [spec.md](spec.md), receber um teste de comportamento quando houver risco de regressão e só então alterar o código.

| Etapa | Requisitos | Implementação | Verificação |
| --- | --- | --- | --- |
| 1. Base e autenticação | AUTH-01 | `server.js`, `public/index.html` | login inválido, sessão, logout |
| 2. Cadastros | ALU-01, PLA-01 | API e formulários em `public/app.js` | e-mail duplicado, criação e desativação |
| 3. Matrículas | MAT-01 | tabela `subscriptions`, API | sobreposição, preço congelado |
| 4. Financeiro | COB-01, COB-02 | tabela `invoices`, geração, baixa | idempotência, pagamento único |
| 5. Acesso e painel | PRE-01, PAI-01 | check-ins, consultas e interface | bloqueio por atraso, entrada diária, indicadores |

Os cenários automatizados estão em `test/app.test.js` e rodam com `npm test`. O fluxo visual deve ser conferido em navegador após iniciar o servidor: login, cadastro de plano e aluno, matrícula, cobrança, pagamento, entrada e consulta do painel.
