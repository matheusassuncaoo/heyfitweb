# HeyFit

MVP de gerenciamento de academia, orientado pela [especificação inicial](docs/spec.md) e pela [especificação v2](docs/spec-v2.md). Reúne operação, experiência do aluno e comunicação em TVs em uma aplicação local.

## O que já funciona

| Visão | Recursos |
| --- | --- |
| Administração | Alunos, planos, matrículas, cobranças, professores, equipe, ponto, aulas, campanhas, telas, perfis, biblioteca de exercícios, treinos individuais, pontos e feedback. |
| Aluno (`/aluno`) | Aulas de hoje e da semana com reserva de vagas, treino do dia e instruções por exercício, registro de conclusão, pontos, solicitação de desconto, IMC mensal e feedback. |
| TV (`/tv?token=...`) | Grade semanal e campanhas com imagem e texto em slides alternados. |

O painel usa carmesim e Open Sans. O portal do aluno foi desenhado para uso no celular; o painel administrativo também tem navegação inferior em telas estreitas.

## Requisitos

- Node.js 22.5 ou superior (usa `node:sqlite`).

## Executar

No PowerShell:

```powershell
$env:ADMIN_EMAIL="admin@academia.com"
$env:ADMIN_PASSWORD="uma-senha-forte-aqui"
$env:ADMIN_NAME="Matheus Assunção"
npm start
```

Abra <http://localhost:3000> para o painel e <http://localhost:3000/aluno> para a visão do aluno. O banco SQLite será criado em `data/heyfit.sqlite` e os uploads em `data/media/`. Opcionalmente defina `PORT`, `HOST`, `DB_PATH` e `MEDIA_DIR`. Por padrão, `HOST=127.0.0.1` limita o acesso a este computador. Datas operacionais usam `America/Cuiaba`. Não há `npm install`.

```powershell
npm test
```

## TVs e acesso

Em **TVs e telas**, crie uma tela e abra o link gerado no navegador da TV. Em **Marketing**, envie uma imagem e informe sua titularidade ou licença. A TV alterna a grade, a imagem inteira e o texto da campanha em slides separados. Alterações de aulas e campanhas chegam por eventos do servidor assim que são salvas; uma consulta periódica reconcilia a programação caso a conexão caia. Painel e portal do aluno também recebem atualizações sem recarregar a página. Para acesso por outro aparelho na mesma rede, inicie o servidor com `HOST=0.0.0.0`, use uma senha administrativa forte e troque `localhost` no link pelo IP do computador que roda o servidor. O link contém um token de leitura; trate-o como privado. A rede e o firewall devem permitir a conexão. O aplicativo não controla fisicamente a televisão.

Em **Acesso e ponto**, ligue a câmera e autorize a permissão do navegador. A prévia é local. Escolha uma pessoa para validar entrada ou saída; o resultado aparece sobre a imagem e uma ficha abaixo mostra foto, nome e número da matrícula. O navegador anuncia a decisão em português e prioriza uma voz feminina quando instalada; **Ouvir mensagem** repete o anúncio. Cadastre a foto em **Alunos**. A identificação é assistida pelo operador: ainda não há reconhecimento facial, gravação de imagem nem integração com catraca. Entradas e saídas da equipe compõem o ponto do dia; esta versão não calcula folha de pagamento. A câmera exige `localhost` ou HTTPS.

## Treinos, aulas e pontos

O administrador cria a conta do aluno em **Perfis e acessos** e define sua senha inicial. Em **Exercícios**, cadastra máquina, músculos, instruções e imagem/GIF opcional. Em **Treinos individuais**, atribui exercícios ordenados a um aluno e a um dia da semana. O aluno pode reservar aulas até a lotação, ver seu treino e marcar uma conclusão por dia, ganhando 10 pontos. Com 100 pontos, pode pedir R$ 10 de desconto; a aprovação é manual e não altera faturas automaticamente.

O aluno registra peso e altura para acompanhar o IMC mensal e pode enviar avaliação, comentário e músculo de interesse. O interesse destaca treinos já atribuídos que tenham o mesmo foco; não prescreve nem altera o treino. IMC é um indicador informativo, sem diagnóstico. Dados de saúde exigem regras de privacidade, retenção e acesso antes de uso real.

## Demonstração local

Para preparar uma base **separada** de apresentação, inicie o servidor com `DB_PATH=./data/demo.sqlite`, `ADMIN_NAME="Matheus Assunção"` e suas credenciais administrativas. Depois execute, em outro terminal PowerShell, com as mesmas variáveis de ambiente:

```powershell
$env:DEMO_SEED="1"
node scripts/seed-demo.js
```

O script só aceita `demo.sqlite`. Ele cria a aluna Camila Demo (`camila.demo@heyfit.local` / `aluno-demo-2026`), um treino de pernas, aula, campanha com arte original e TV de demonstração. O nome do administrador aparece como **Matheus Assunção**. Troque as senhas antes de qualquer exposição em rede.

## Licenças e operação

O código do projeto é MIT ([LICENSE](LICENSE)). A fonte Open Sans é distribuída localmente sob a SIL Open Font License 1.1, com a licença em [`public/fonts/OFL.txt`](public/fonts/OFL.txt). A arte de demonstração foi criada para o projeto e é CC0 ([crédito](public/demo/README.md)). Não há dependências JavaScript de runtime nem imagens externas. Uploads aceitam PNG, JPEG, WebP e GIF até 5 MB com declaração de autoria ou licença; verifique o direito de uso antes de publicar mídia.

O usuário administrativo é criado na primeira execução. O nome de exibição pode ser alterado em **Perfis e acessos**; a senha administrativa permanece no banco até ser alterada por procedimento administrativo. Faça backup do SQLite **e** de `data/media/` antes de atualizar ou mover a instalação. Rode atrás de HTTPS em produção. Consulte [CLOUD.md](CLOUD.md) e [AGENTS.md](AGENTS.md) para operação e contribuição.
