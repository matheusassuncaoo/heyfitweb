# HeyFit — especificação do MVP

## 1. Objetivo

Permitir que uma academia pequena opere alunos, profissionais, ponto e acesso, aulas, marketing e TVs em um único painel. O MVP é para uma unidade e um administrador. Não processa cartão, Pix ou envio de mensagens.

## 2. Papéis e fluxos

**Administrador:** entra com e-mail e senha, consulta indicadores, cadastra planos e alunos, matricula alunos, registra pagamentos, profissionais, entradas, aulas, campanhas e telas.

1. Criar um plano com nome, preço mensal e duração em meses.
2. Cadastrar aluno com nome, e-mail e telefone.
3. Matricular aluno em plano com data inicial. A matrícula termina após a duração do plano; a primeira cobrança é criada automaticamente.
4. Gerar as demais cobranças vencíveis até a data atual. Registrar recebimento manualmente.
5. Simular reconhecimento facial para autorizar entrada ou saída de aluno ou profissional. A validação usa cadastro e regras de acesso, sem câmera ou biometria.
6. Montar a grade semanal de aulas e campanhas, cadastrar uma TV e abrir seu link em um navegador de TV. O conteúdo se atualiza automaticamente.

## 3. Requisitos e critérios de aceite

| ID | Requisito | Critério de aceite |
| --- | --- | --- |
| AUTH-01 | Login administrativo | Credenciais inválidas retornam 401; sessão é cookie HttpOnly. |
| ALU-01 | Gerir alunos | Criar, listar, editar e desativar; e-mail único, inclusive para inativos. |
| PLA-01 | Gerir planos | Criar, listar, editar e desativar; preço em centavos e duração de 1 a 36 meses. |
| MAT-01 | Matricular aluno | Só aluno e plano ativos; não permite matrículas com datas sobrepostas. |
| COB-01 | Cobranças mensais | Uma cobrança por mês da matrícula; geração repetida não duplica; valor é congelado ao gerar. |
| COB-02 | Baixa manual | Só cobrança pendente pode ser marcada paga; guarda data de pagamento. |
| PRE-01 | Registrar entrada e saída | Só aluno ativo com matrícula vigente e sem cobrança vencida pendente entra; saída exige presença registrada. |
| PAI-01 | Painel | Exibe alunos ativos, matrículas vigentes, cobranças vencidas, recebido no mês e entradas hoje. |
| PRO-01 | Gerir profissionais | Cadastrar, editar, desativar e listar professores/personal trainers e equipe separadamente. E-mail único. |
| PON-01 | Ponto da equipe | Entrada e saída de profissional ativo geram registros com hora; painel mostra quem está dentro e horas fechadas no dia. |
| AUL-01 | Grade de aulas | Criar, editar, desativar e listar aulas recorrentes por dia da semana, horário, sala, lotação e professor. |
| MKT-01 | Campanhas | Criar, editar, ativar/desativar anúncios textuais com intervalo de exibição e prioridade. |
| TV-01 | Telas | Criar TV com modo anúncios, aulas ou misto e link com token; tela consulta programação atual e alterna conteúdo automaticamente. |

## 4. Regras de negócio

- Datas usam `YYYY-MM-DD` no fuso local da academia (`America/Cuiaba`). Valores monetários são inteiros em centavos; interface usa BRL.
- Uma matrícula começa em `start_date`, termina no dia anterior ao mesmo dia após `duration_months`, e pode ter apenas uma matrícula vigente por aluno. Nova matrícula pode começar depois do fim da anterior.
- A data de vencimento de cada mensalidade preserva o dia inicial quando possível; meses curtos usam o último dia do mês.
- A primeira cobrança surge na matrícula. `POST /api/billing/generate` cria, de forma idempotente, cobranças adicionais até hoje. Nenhuma é criada após o fim da matrícula.
- Qualquer cobrança pendente do aluno com vencimento anterior a hoje impede entrada, inclusive de matrícula antiga. Cobrança do próprio dia ainda permite entrada.
- Desativar aluno, profissional, plano, aula ou campanha não apaga histórico.
- Acesso é um estado de entrada/saída: não há duas entradas ou duas saídas consecutivas para a mesma pessoa. Saída permanece liberada para quem já está dentro mesmo que o cadastro tenha sido desativado.
- A simulação de Face ID é uma ação explícita na interface que seleciona uma pessoa e pede a validação ao servidor. Não captura foto, template facial nem dado biométrico.
- O ponto é derivado dos eventos de entrada/saída de profissionais; horas do dia somam apenas pares fechados. Não calcula folha ou horas extras.
- Aulas são recorrentes por dia da semana, sem reserva de vagas nesta versão. O professor precisa estar ativo ao criar a aula.
- Aulas ativas não podem se sobrepor para o mesmo professor ou sala. Desativar um professor também desativa suas aulas, preservando o histórico.
- A TV roda uma página web em navegador compatível. Seu token aleatório dá acesso apenas à programação pública da tela. A instalação física, descoberta de dispositivos e controle do sistema operacional da TV ficam fora do produto.
- Pagamento é apenas registro administrativo. Não existe integração bancária nem promessa de conciliação automática.

## 5. Dados e API

Entidades: `admins`, `sessions`, `members`, `plans`, `subscriptions`, `invoices`, `checkins`, `staff`, `access_events`, `classes`, `campaigns`, `screens`. Chaves estrangeiras e restrições de unicidade protegem vínculos e cobrança mensal.

Endpoints JSON: `POST /api/login`, `POST /api/logout`, `GET /api/me`, `GET /api/dashboard`, `GET|POST /api/members`, `PATCH /api/members/:id`, `GET|POST /api/plans`, `PATCH /api/plans/:id`, `GET|POST /api/subscriptions`, `GET /api/invoices`, `PATCH /api/invoices/:id/pay`, `POST /api/billing/generate`, `GET|POST /api/checkins`, `GET|POST /api/staff`, `PATCH /api/staff/:id`, `GET|POST /api/access`, `GET /api/timeclock`, `GET|POST /api/classes`, `PATCH /api/classes/:id`, `GET|POST /api/campaigns`, `PATCH /api/campaigns/:id`, `GET|POST /api/screens`, `PATCH /api/screens/:id`, `GET /api/tv/:token` (público somente com token).

Erros seguem `{ "error": "mensagem" }` com 400 para dados inválidos, 401 para sessão ausente, 404 para item inexistente e 409 para conflito de negócio.

## 6. Fora do MVP

Autoatendimento do aluno, várias unidades ou administradores, biometria real, integração com catraca, reservas de aula, avaliações físicas, integração com gateway de pagamento, notificações, controle remoto de hardware de TV e relatórios contábeis.

## 7. Verificação

Testes de API cobrem autenticação, matrícula, cobranças idempotentes, pagamento, elegibilidade, entrada/saída, ponto, grade, campanhas e token de TV. Validação manual cobre o fluxo no navegador em desktop e tela estreita.
