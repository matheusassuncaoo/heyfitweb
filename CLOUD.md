# HeyFit em ambiente cloud

## Preparação

- Use Node.js 22.5 ou superior. Não há instalação de pacotes.
- Defina `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mínimo 12 caracteres), `ADMIN_NAME`, `DB_PATH`, `PORT` e `HOST` conforme o ambiente.
- Monte um volume persistente para `data/` (banco e mídia). Faça backup periódico do SQLite e da pasta de mídia.
- Para exposição externa, use HTTPS em proxy reverso. A câmera do navegador precisa de HTTPS fora de localhost.

## Operação

- `npm start` inicia o servidor; `npm test` executa os testes.
- `HOST=127.0.0.1` é o padrão seguro. Use `HOST=0.0.0.0` somente atrás de rede/proxy controlado.
- O endereço da TV contém um token de leitura. Desative a TV se o link for exposto.
- Configure retenção e acesso para medidas de saúde e feedback antes de usar dados reais.

## Restrições atuais

Uma instância e um arquivo SQLite são adequados para piloto pequeno. A aplicação não inclui orquestração de múltiplas réplicas, gateway de pagamento, biometria ou controle físico de TV/catraca.
