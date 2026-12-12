# HeyFit

MVP de gerenciamento de academia, orientado pela [especificação](docs/spec.md).

## Requisitos

- Node.js 22.5 ou superior (usa `node:sqlite`).

## Executar

No PowerShell:

```powershell
$env:ADMIN_EMAIL="admin@academia.com"
$env:ADMIN_PASSWORD="uma-senha-forte-aqui"
npm start
```

Abra <http://localhost:3000>. O banco SQLite será criado em `data/heyfit.sqlite`. Opcionalmente defina `PORT` e `DB_PATH`. Datas operacionais usam `America/Cuiaba`. Não há `npm install`.

```powershell
npm test
```

O usuário administrativo é criado na primeira execução. Após isso, sua senha continua no banco até ser alterada diretamente por um procedimento administrativo. Faça backup do arquivo SQLite antes de atualizar ou mover a instalação. Rode atrás de HTTPS em produção.
