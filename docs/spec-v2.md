# HeyFit v2 — aluno, treinos e mídia

Esta especificação amplia [o MVP inicial](spec.md). A ordem de trabalho é: regra → API/dados → interface → teste. A aplicação continua para uma academia/unidade.

## Experiências

**Admin Matheus Assunção:** gerencia perfis de acesso do aluno, catálogo de exercícios, treinos individuais, solicitações de desconto, campanhas com imagens e acesso com câmera ao vivo.

**Aluno:** entra em `/aluno`, vê aulas de hoje e próximos dias, reserva vagas, consulta seu plano e treino do dia, abre instruções e mídia de cada exercício, marca treino concluído, acompanha pontos e IMC mensal e envia feedback.

**TV:** alterna programação semanal, imagem de campanha e texto da campanha. A mídia é enviada pela academia e exibida a partir do próprio servidor.

## Critérios de aceite

| ID | Critério |
| --- | --- |
| PERF-01 | Admin configura seu nome de exibição e cria ou redefine acesso de aluno; login do aluno usa senha com hash e sessão própria. |
| ALUNO-01 | Aluno só lê e altera seus próprios treinos, reservas, medidas, pontos e feedback. |
| AULA-02 | Reserva vincula aluno a uma ocorrência semanal; vagas não excedem a lotação; cancelar libera vaga. |
| TRE-01 | Admin monta treino 1:1 com dia da semana, foco e exercícios ordenados; cada exercício tem séries, repetições, descanso, máquina, músculos, instruções e mídia opcional. |
| TRE-02 | Concluir treino gera 10 pontos uma vez por treino/dia. O aluno pode rever execuções em GIF/imagem sem pontuar de novo. |
| PTS-01 | Com saldo de 100 pontos, aluno solicita R$ 10 de desconto. Pontos ficam reservados; admin aprova ou rejeita. Aprovar não altera cobrança automaticamente. |
| IMC-01 | Aluno registra peso e altura uma vez por mês (editável no mês) e vê o IMC calculado. Sem categoria, diagnóstico ou prescrição. |
| FDB-01 | Aluno registra nota, músculo de interesse e comentário; admin consulta. Sugestões destacam treinos já atribuídos com o foco informado, sem alterar a prescrição. |
| CAM-01 | Admin pode ligar câmera após gesto explícito; navegador pede permissão. A imagem permanece no dispositivo, sem gravação ou identificação automática. Resultado do acesso aparece sobre a prévia após validação de cadastro. |
| CAM-02 | Acesso mostra foto cadastrada, nome e número da matrícula sob a câmera. Ao validar, o navegador fala a decisão em português com voz feminina quando disponível e oferece botão para repetir. |
| MID-01 | Admin envia PNG, JPEG, WebP ou GIF até 5 MB para campanhas/exercícios e informa titularidade/licença. Arquivo é servido localmente com tipo seguro. |
| TV-02 | Campanha com imagem produz um slide visual e um slide de texto; TV continua atualizando sem recarregar manualmente. |
| TV-03 | A imagem aparece inteira, sem título sobreposto; o texto da campanha fica no slide seguinte. Mudanças de aulas e campanhas são enviadas à TV por eventos do servidor assim que a gravação termina. |
| LIVE-01 | Painel e portal do aluno recebem eventos de alteração e recarregam seus dados sem atualizar a página; formulários em edição preservam a digitação. |
| MOB-01 | Portal do aluno é pensado para tela estreita; painel admin tem navegação inferior e formulários utilizáveis em telefone. |

## Regras e limites

- Acesso com câmera é **assistido**: operador seleciona a pessoa e o backend valida as regras. Não há reconhecimento facial. A câmera requer contexto seguro (localhost ou HTTPS) e permissão do navegador. Nenhum frame é enviado ao servidor.
- Reservas valem para datas futuras que correspondam ao dia semanal da aula. Cada aluno ocupa no máximo uma vaga por aula/data. Desativar aula impede novas reservas, preserva histórico.
- Treino individual é criado pelo admin/professor, nunca gerado autonomamente por dados de saúde. Uma conclusão gera 10 pontos. Reservas e acesso não geram pontos nesta versão.
- Pontos são um incentivo operacional, não moeda. Solicitar desconto reserva 100 pontos; rejeição devolve os pontos. Aprovação exige aplicação manual pelo financeiro.
- IMC = kg / (altura em metros)²; é apenas indicador de rastreio e não diagnóstico. Medidas e feedback só aparecem para o próprio aluno e para o admin autenticado quando necessários à operação.
- Imagens e GIFs devem ser próprios, de domínio público ou licenciados para o uso pretendido; a declaração de licença fica registrada. Não aceitar SVG nem URLs remotas em uploads.
- Dados de saúde e biometria merecem proteção reforçada. Como não há identificação facial, a aplicação não armazena templates biométricos. Antes de uso real, definir política de privacidade, retenção, acesso e base legal para medidas de saúde.

## Fora desta entrega

Reconhecimento facial automático, catraca física, diagnóstico, prescrição automática de exercícios, avaliação clínica, desconto automático na fatura, processamento de pagamentos e envio de notificações.

## Fontes de referência

- [MDN: câmera exige contexto seguro e permissão](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [CDC: IMC é ferramenta de rastreio, não diagnóstico](https://www.cdc.gov/bmi/adult-calculator/)
- [ANPD: dados de saúde e biométricos são sensíveis](https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes/perguntas-frequentes)
