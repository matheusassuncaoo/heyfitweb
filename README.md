# HeyFit

MVP de gerenciamento de academia, orientado pela [especificação](docs/spec.md). Reúne alunos, planos, matrículas, cobranças, profissionais, ponto, aulas, marketing e telas em um painel.

## Requisitos

- Node.js 22.5 ou superior (usa `node:sqlite`).

## Executar

No PowerShell:

```powershell
$env:ADMIN_EMAIL="admin@academia.com"
$env:ADMIN_PASSWORD="uma-senha-forte-aqui"
npm start
```

Abra <http://localhost:3000>. O banco SQLite será criado em `data/heyfit.sqlite`. Opcionalmente defina `PORT`, `HOST` e `DB_PATH`. Por padrão, `HOST=127.0.0.1` limita o acesso a este computador. Datas operacionais usam `America/Cuiaba`. Não há `npm install`.

```powershell
npm test
```

## TVs e acesso

Em **TVs e telas**, crie uma tela e abra o link gerado no navegador da TV. Para acesso por outro aparelho na mesma rede, inicie o servidor com `HOST=0.0.0.0`, use uma senha administrativa forte e troque `localhost` no link pelo IP do computador que roda o servidor. O navegador da TV atualiza a programação a cada minuto e alterna aulas e campanhas a cada oito segundos. O link contém um token de leitura; trate-o como privado. A rede e o firewall devem permitir a conexão. O aplicativo não controla fisicamente a televisão.

Em **Acesso e ponto**, escolha uma pessoa e simule reconhecimento facial para liberar entrada ou saída. É apenas uma validação de regras: não usa câmera nem armazena dados biométricos. Entradas e saídas da equipe compõem o ponto do dia; esta versão não calcula folha de pagamento.

## Licenças e operação

O código do projeto é MIT ([LICENSE](LICENSE)). A fonte Open Sans é distribuída localmente sob a SIL Open Font License 1.1, com a licença em [`public/fonts/OFL.txt`](public/fonts/OFL.txt). Não há dependências JavaScript de terceiros ou imagens externas.

O usuário administrativo é criado na primeira execução. Após isso, sua senha continua no banco até ser alterada diretamente por um procedimento administrativo. Faça backup do arquivo SQLite antes de atualizar ou mover a instalação. Rode atrás de HTTPS em produção.
