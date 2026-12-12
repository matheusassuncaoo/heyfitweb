# HeyFit — especificação do MVP

## 1. Objetivo

Permitir que uma academia pequena opere sua base de alunos, planos, matrículas, cobranças manuais e entradas em um único painel. O MVP é para uma unidade e um administrador. Não processa cartão, Pix ou envio de mensagens.

## 2. Papéis e fluxos

**Administrador:** entra com e-mail e senha, consulta indicadores, cadastra planos e alunos, matricula alunos, registra pagamentos e entradas.

1. Criar um plano com nome, preço mensal e duração em meses.
2. Cadastrar aluno com nome, e-mail e telefone.
3. Matricular aluno em plano com data inicial. A matrícula termina após a duração do plano; a primeira cobrança é criada automaticamente.
4. Gerar as demais cobranças vencíveis até a data atual. Registrar recebimento manualmente.
5. Registrar entrada de aluno apto, no máximo uma vez por dia.

## 3. Requisitos e critérios de aceite

| ID | Requisito | Critério de aceite |
| --- | --- | --- |
| AUTH-01 | Login administrativo | Credenciais inválidas retornam 401; sessão é cookie HttpOnly. |
| ALU-01 | Gerir alunos | Criar, listar, editar e desativar; e-mail único, inclusive para inativos. |
| PLA-01 | Gerir planos | Criar, listar, editar e desativar; preço em centavos e duração de 1 a 36 meses. |
| MAT-01 | Matricular aluno | Só aluno e plano ativos; não permite matrículas com datas sobrepostas. |
| COB-01 | Cobranças mensais | Uma cobrança por mês da matrícula; geração repetida não duplica; valor é congelado ao gerar. |
| COB-02 | Baixa manual | Só cobrança pendente pode ser marcada paga; guarda data de pagamento. |
| PRE-01 | Registrar entrada | Só aluno ativo com matrícula vigente e sem cobrança vencida pendente; uma entrada por dia. |
| PAI-01 | Painel | Exibe alunos ativos, matrículas vigentes, cobranças vencidas, recebido no mês e entradas hoje. |

## 4. Regras de negócio

- Datas usam `YYYY-MM-DD` no fuso local da academia (`America/Cuiaba`). Valores monetários são inteiros em centavos; interface usa BRL.
- Uma matrícula começa em `start_date`, termina no dia anterior ao mesmo dia após `duration_months`, e pode ter apenas uma matrícula vigente por aluno. Nova matrícula pode começar depois do fim da anterior.
- A data de vencimento de cada mensalidade preserva o dia inicial quando possível; meses curtos usam o último dia do mês.
- A primeira cobrança surge na matrícula. `POST /api/billing/generate` cria, de forma idempotente, cobranças adicionais até hoje. Nenhuma é criada após o fim da matrícula.
- Qualquer cobrança pendente do aluno com vencimento anterior a hoje impede entrada, inclusive de matrícula antiga. Cobrança do próprio dia ainda permite entrada.
- Desativar aluno ou plano não apaga histórico. Matrículas existentes permanecem consultáveis.
- Pagamento é apenas registro administrativo. Não existe integração bancária nem promessa de conciliação automática.

## 5. Dados e API

Entidades: `admins`, `sessions`, `members`, `plans`, `subscriptions`, `invoices`, `checkins`. Chaves estrangeiras e restrições de unicidade protegem vínculos, cobrança mensal e entrada diária.

Endpoints JSON: `POST /api/login`, `POST /api/logout`, `GET /api/me`, `GET /api/dashboard`, `GET|POST /api/members`, `PATCH /api/members/:id`, `GET|POST /api/plans`, `PATCH /api/plans/:id`, `GET|POST /api/subscriptions`, `GET /api/invoices`, `PATCH /api/invoices/:id/pay`, `POST /api/billing/generate`, `GET|POST /api/checkins`.

Erros seguem `{ "error": "mensagem" }` com 400 para dados inválidos, 401 para sessão ausente, 404 para item inexistente e 409 para conflito de negócio.

## 6. Fora do MVP

Autoatendimento do aluno, vários funcionários ou unidades, catraca, aulas, agenda, avaliações físicas, integração com gateway de pagamento, notificações e relatórios contábeis.

## 7. Verificação

Testes de API cobrem autenticação, matrícula, cobranças idempotentes, pagamento, elegibilidade e entrada duplicada. Validação manual cobre o fluxo no navegador em desktop e tela estreita.
