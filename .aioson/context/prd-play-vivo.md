---
feature: play-vivo
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: .aioson/briefings/play-vivo/prototype.html
prototype_status: current
prototype_feature: play-vivo
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — Play vivo (Ondas 1 e 2: marca-passo, motor durável e trabalho de fundo dos apps)

## Vision

Um app publicado no Play passa a trabalhar sozinho. O cron do Linux bate uma vez
por minuto, o banco do Play lembra o que precisa rodar, e cada agenda, fila e
worker que o app declarou no manifest roda na VPS ou no Play hospedado, com
histórico, retentativa e limites, sem cron externo e sem Vercel. O dono vê na
pauta do relógio o que rodou em cada minuto e resolve no painel o que precisa
dele.

Este é o primeiro PRD do programa `play-vivo` (decisão F2 da rodada 1): cobre a
fundação (Onda 1) e o contrato de trabalho de fundo do app (Onda 2), nos Plays em
VPS própria e nos hospedados. Avisos fora da máquina, celular, automações do dono,
jobs de servidor, agendamentos inteligentes de clientes, execução no desktop e
agentes ficam para os PRDs das ondas seguintes.

## Problem and users

Hoje um app no Play só trabalha quando alguém faz uma requisição HTTP a ele. O
Play não tem relógio próprio nem memória do que deveria ter rodado:

- só dois laços em memória ligam no boot (`apps/core/src/api/server-boot.ts:32,35`),
  e morrem com o processo do core;
- o agendador de certificados e o vigia de vencimento são construídos mas nunca
  ligados (`apps/core/src/api/services.ts:474-497`), então a retentativa de 24 h
  prometida pela decisão pré-fechada do HTTPS não acontece sozinha;
- o worker declarado pelo app aparece com `supervised: false` e nunca sobe
  (`apps/core/src/api/routers/apps.ts:247-261,781-799`);
- o manifest v2 não tem campo de agenda, fila ou worker
  (`packages/shared/src/manifest/schema-v2.ts:14-32`);
- o app de atendimento precisa chamar `/api/cron/process-queue` a cada minuto e
  o Business Kit precisa de `/api/jobs/process-outbox`; nenhum dos dois drena a
  própria fila num Play (`.aioson/docs/integrations/ecossistema-play-online.md:310-311`).

| Ator | Momento | Progresso desejado |
|---|---|---|
| Dono do Play em VPS própria | publicou o app e fechou o notebook | o trabalho de fundo continua e o painel mostra o que falhou e o que pede decisão |
| Dono de um Play hospedado (decisão F5) | não administra servidor | as mesmas agendas rodam com a mesma confiança, com a batida vinda do operador |
| Dev do app (escreve no Play desktop) | o app precisa de fila a cada minuto | declarar uma vez no manifest e ver funcionar em qualquer Play Online |
| Operador da hospedagem | mantém a frota de tenants | bater o relógio de cada tenant ativo e saber quando a batida parou |
| Usuário final do app | usa o sistema publicado | lembretes, filas e rotinas do app funcionam sem ele voltar ao app (beneficiário indireto) |

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-pv-heartbeat | Uma entrada do agendador do sistema chama o Play a cada minuto; cada batida confere o core, registra a batida e dispara o que venceu; a tela Marca-passo mostra batendo, atrasado ou parado, a última batida, as batidas perdidas, o teste de batida e o comando de reparo | sistema a cada minuto; dono no painel | required | PROM-07 e decisão F1 (marca-passo, modelo `schedule:run` do Laravel) |
| CAP-pv-hosted-heartbeat | Cada Play hospedado ativo recebe a batida do operador; tenant suspenso não bate e suas agendas ficam pausadas com motivo; o operador vê quando a batida dos tenants parou | reconciliador do operador | required | decisão do dono em 01/out (VPS e hospedado juntos) e F8 |
| CAP-pv-run-engine | Agendas, filas e execuções ficam guardadas no banco do Play; cada disparo vira uma execução com estado, saída, duração e tentativa; retentativa com backoff, deduplicação por minuto, política de sobreposição, política de execução perdida e tempo limite; nada se perde num reinício | motor, a cada batida | required | PROM-04, PROM-05; a dívida citada em Problem |
| CAP-pv-system-tasks | As tarefas internas do Play rodam no mesmo motor e aparecem como tarefas do sistema, com pausar, retomar e rodar agora | sistema; dono no Marca-passo | required | retentativa de certificado e vigia hoje nunca ligam |
| CAP-pv-runs-screen | A tela Execuções mostra a pauta do relógio, quatro blocos de resumo, a lista filtrável de execuções e o detalhe de cada uma, com retentar, cancelar e copiar saída | dono no painel | required | protótipo aprovado; histórico é a tela central (pesquisa `agent-scheduling-2026`) |
| CAP-pv-attention | O bloco "Precisa de você" reúne falhas definitivas ainda não resolvidas, workers parados por crash-loop e domínios em só-HTTP, cada um com a ação que o resolve | dono no painel | required | protótipo aprovado (bloco dominante em ouro) e achado do walkthrough de primeiro contato (ver logs antes de religar) |
| CAP-pv-manifest-declarations | O manifest do app pode declarar agendas, filas e workers; a instalação e a atualização validam a declaração e aplicam o que mudou; a desinstalação apaga as declarações e preserva o histórico | dev do app; instalação, atualização, desinstalação | required | PROM-02, decisão D-eco-4 tomada neste PRD |
| CAP-pv-app-schedules | O Play chama cada rota agendada na porta do próprio app com um segredo do app; a aba Agendas mostra próxima e última execução e permite rodar agora, pausar, retomar e ajustar fuso e políticas | motor; dono no painel | required | PROM-04; atendimento e Business Kit |
| CAP-pv-app-queues | O app publica itens numa fila declarada e o Play entrega cada item ao consumidor declarado com tentativas; a aba Filas mostra profundidade e falhas definitivas e permite pausar e retomar o consumo, reprocessar, descartar e esvaziar | app; motor; dono no painel | required | PROM-05; protótipo aprovado |
| CAP-pv-app-workers | O worker declarado sobe sem porta junto com o app, é reiniciado quando cai e é parado pela regra de crash-loop; a aba Workers permite reiniciar, religar, parar e ver os logs | PM2; dono no painel | required | worker do WhatsApp por QR do atendimento; hoje `supervised: false` |
| CAP-pv-app-limits | Cada app tem limites de quantidade de agendas, intervalo mínimo e execuções simultâneas, editáveis com validação; agenda que passa do limite fica pausada pelo limite, com motivo | dono no painel | required | protótipo aprovado; lacuna G6 do briefing |

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence or rationale |
|---|---|---|---|
| PROM-01 | not_applicable | — | Base já entregue pelo plano fasado (Phases 1-6 `qa_approved`); ponto de partida do programa, não escopo novo |
| PROM-02 | required | CAP-pv-manifest-declarations / AC-pv-24, AC-pv-25, AC-pv-26 | O contrato de declaração é um só para desktop e online (RULE-pv-09); a execução das agendas declaradas no Play desktop sai na feature irmã do repositório do desktop (decisão F7), registrada como dependência em Out of scope |
| PROM-03 | deferred | — | Decisão do usuário F2 na rodada 1: monitorar pelo celular é a Onda 3; o protótipo aprovado inclui só a prévia da tela "Precisa de você" no celular como direção (decisão F10); o bloco no painel desktop entra aqui como CAP-pv-attention |
| PROM-04 | required | CAP-pv-heartbeat, CAP-pv-run-engine, CAP-pv-app-schedules, CAP-pv-system-tasks / AC-pv-01, AC-pv-08, AC-pv-27, AC-pv-15 | Agendas do sistema e do app sobre um motor só; agendas do dono e do cliente final ficam para as Ondas 4 e 5 |
| PROM-05 | required | CAP-pv-run-engine, CAP-pv-app-queues, CAP-pv-app-workers / AC-pv-33, AC-pv-37 | Fila durável no banco e filas e workers declarados pelo app |
| PROM-06 | deferred | — | Decisão do usuário F2 na rodada 1: agendamentos inteligentes do usuário final (Onda 5) e automações do dono (Onda 4) ficam para as próximas passadas; o cliente da hospedagem é dono de Play hospedado (decisão F5) |
| PROM-07 | required | CAP-pv-heartbeat, CAP-pv-hosted-heartbeat / AC-pv-01, AC-pv-02, AC-pv-03, AC-pv-06 | Marca-passo de uma batida por minuto com a lista no banco, confirmado pelo dono na rodada 1 (decisão F1) |
| PROM-08 | deferred | — | Agentes com ferramentas são a Onda 7, em pesquisa; os padrões de mercado aplicáveis (histórico como tela central, política de execução perdida, retentativa) já entram neste PRD |
| PROM-09 | not_applicable | — | Decisão do usuário D4 no briefing e F2 na rodada 1: promessa de processo, cumprida pela divisão em ondas; este PRD é a primeira passada e não descreve comportamento de produto para ela |
| PROM-10 | deferred | — | Decisão do usuário F2 e F3 na rodada 1: a camada "capacidade declarada pelo app" entra aqui (CAP-pv-manifest-declarations, CAP-pv-app-schedules); automações do dono e jobs de servidor com lista de comandos permitidos (decisão F3) são a Onda 4 |
| PROM-11 | deferred | — | Decisão do usuário F2 na rodada 1: push, Telegram e WhatsApp são a Onda 3; credenciais de canal seguem a recomendação aceita F12 quando a onda chegar |

Decisões aceitas da rodada 1 (`refinement-feedback.applied-round1.json`, autoridade
`binding`) e onde cada uma entra:

| Decisão | Seleção | Destino neste PRD |
|---|---|---|
| F1 | marca-passo | CAP-pv-heartbeat, RULE-pv-01 |
| F2 | ondas-1-2 | recorte inteiro do PRD; Out of scope |
| F3 | comandos-permitidos | Out of scope (Onda 4) |
| F4 | cada-instancia | RULE-pv-09; Out of scope (executor único) |
| F5 | dono-hospedado | Users; CAP-pv-hosted-heartbeat |
| F6 | recomendação aceita | RULE-pv-02, AC-pv-31 |
| F7 | irmao-no-desktop | Out of scope e dependência |
| F8 | recomendação aceita | CAP-pv-hosted-heartbeat, RULE-pv-10 |
| F9 | recomendação aceita | RULE-pv-06, AC-pv-18 |
| F10 | primeiro-prd-mais-celular | Prototype contract |
| F11 | planejar-ja | Open questions (sequência de implementação) |
| F12 | recomendação aceita | Out of scope (Onda 3) |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-pv-heartbeat | `scripts/install.sh` registra só serviços systemd e o pm2-logrotate (`:252-255`), é idempotente (`:43`) e re-rodar é o caminho de upgrade (`:578`); `scripts/systemd/` não tem timer; não há crontab; `scripts/uninstall.sh:75-89` desliga as unidades systemd do painel | new | Instalar uma entrada de um minuto no agendador do sistema pela primeira instalação e pela re-execução do instalador, e removê-la no desinstalador; tela Marca-passo nova |
| CAP-pv-hosted-heartbeat | `apps/hosting/src/reconciler.ts:60,201-207` já percorre os tenants a cada 60 s; `Tenant.status` tem `suspended` (`apps/hosting/prisma/schema.prisma:45,74`) | extend | O passe do reconciliador também bate o relógio de cada tenant ativo e expõe ao operador a hora da última batida entregue |
| CAP-pv-run-engine | Nenhum modelo genérico de agenda ou execução em `apps/core/prisma/schema.prisma`; as únicas filas com retentativa são `CertJob` (`:929`) e `PendingAiRevocation` (`:1032`); backoff só em `apps/core/src/cert-jobs/policy.ts:16-25`; `node-cron` recusado (`apps/core/src/audit/retention-cron.ts:3-4`) e "sem BullMQ na v1" (`requirements-aioson-play-online.md:512`) | new | Agendas, execuções e itens de fila persistidos no banco do core, pelo mesmo Prisma para MariaDB e Postgres; a política de backoff existente serve de modelo, sem dependência nova de infraestrutura |
| CAP-pv-system-tasks | `RetentionCron` e `PendingAiRevocationWorker` são laços em memória ligados no boot (`apps/core/src/api/server-boot.ts:32,35`); `CertJobScheduler` e `CertWatcher` construídos e nunca ligados (`apps/core/src/api/services.ts:474-497`), só rodam por `apps/core/src/api/routers/certs.ts:70-71` e `apps/core/src/cli/commands/cert-refresh.ts:27-28` | extend | As quatro tarefas passam a rodar pelo motor, ganham histórico e controles; a retentativa de certificado e o vigia passam a rodar sozinhos |
| CAP-pv-runs-screen | `apps/panel/lib/nav-items.ts:30-38` não tem item de trabalho de fundo; logs por polling de 5 s (`apps/panel/components/features/LiveLogPane.tsx:9-15`) | new | Tela Execuções e item de navegação na seção "Trabalho de fundo", com a composição do protótipo aprovado |
| CAP-pv-attention | Não existe agregador de pendências no painel (`apps/panel/lib/nav-items.ts:30-38`, `apps/panel/app/`); o estado só-HTTP vive em `AppDomain` e `CertJob` (`apps/core/prisma/schema.prisma:870,929`) e só aparece no card do domínio | new | Bloco "Precisa de você" no topo de Execuções, alimentado pelo motor, pelos workers e pelos certificados |
| CAP-pv-manifest-declarations | `manifestV2Schema` aceita só os campos de `schema-v2.ts:14-32` com `.passthrough()`; o core só confere slug e versão (`apps/core/src/lifecycle/manifest.ts:13-23`); `readDeclaredWorker` lê `runtime.worker` por pass-through (`apps.ts:781-799`); a desinstalação apaga a linha do app e preserva a auditoria (`apps/core/src/lifecycle/uninstall.ts:12-13`); o validador compartilhado recusa versão de manifest que não conhece com a mensagem "update Play Online or downgrade the manifest" (`packages/shared/src/manifest/validator.ts:42-48`), então um Play ainda não atualizado recusa um manifest "2.1" com essa mensagem | extend | Campos opcionais `schedules`, `queues` e `workers` validados pelo esquema compartilhado; validação na instalação e na atualização; aplicação das mudanças na atualização; limpeza na desinstalação com histórico preservado |
| CAP-pv-app-schedules | Nenhuma chamada agendada a app existe em `apps/core/src/`; a instalação gera segredos de `.env` declarados pelo app pelo parser `SECRET`/`required` (`apps/core/src/install-wizard/env-example-parser.ts`); o `rotate-secret` da CLI só gira o `INTERNAL_API_SECRET` do core (`apps/core/src/cli/commands/rotate-secret.ts:13`), então não existe segredo do Play por app | new | Segredo de trabalho de fundo por app, gerado pelo Play na instalação e entregue ao app por variável de ambiente; chamada agendada à rota declarada na porta do app; aba Agendas no detalhe do app |
| CAP-pv-app-queues | O schema do core não tem modelo de fila de app (`apps/core/prisma/schema.prisma`); o atendimento mantém a fila no próprio banco e só a drena pela rota `/api/cron/process-queue` (`.aioson/docs/integrations/ecossistema-play-online.md:311`) | new | Fila declarada hospedada pelo Play, com entrega ao consumidor, tentativas, falhas definitivas e aba Filas |
| CAP-pv-app-workers | Um processo PM2 por app que precisa abrir porta (`apps/core/src/pm2-wrapper/ecosystem-builder.ts:29-47`, `wrapper.ts:58-77`); `CrashPolicy` existe (`crash-policy.ts:21-57`) mas nada alimenta `recordRestart` (`wrapper.ts:16,163`) | extend | Processo secundário sem espera de porta, iniciado e parado junto com o app; crash-loop alimentado pelos reinícios reais; aba Workers |
| CAP-pv-app-limits | A única cota existente é a franquia de IA por (conta, app) no hosting (`apps/hosting/prisma/schema.prisma:192-210`); limite de memória de 512 MB por app (decisão pré-fechada) | new | Limites de trabalho de fundo por app, editáveis no painel e aplicados pelo motor |

## MVP scope

- Marca-passo de um minuto na VPS própria, instalado na primeira instalação e na
  re-execução do instalador, com tela própria e comando de reparo.
- Batida dos Plays hospedados pelo operador, com regra para tenant suspenso.
- Motor durável com retentativa, deduplicação, sobreposição, execução perdida,
  tempo limite e retenção de 90 dias do histórico.
- Quatro tarefas internas migradas para o motor: retentativa de certificado,
  vigia de vencimento, retenção da auditoria e revogação de credencial de IA,
  mais a nova retenção do histórico de execuções.
- Tela Execuções com pauta do relógio, blocos de resumo, lista e detalhe.
- Bloco "Precisa de você" no painel.
- Declaração de agendas, filas e workers no manifest, com abas Agendas, Filas e
  Workers no detalhe do app e gaveta de Limites.

## Out of scope

| Fora deste PRD | Onde vive | Motivo |
|---|---|---|
| Push do painel instalável, Telegram, WhatsApp e tela de celular | Onda 3 | decisão F2; a prévia do protótipo é direção (F10) |
| Automações do dono e jobs de servidor com lista de comandos permitidos | Onda 4 | decisão F2 e F3; exige emenda escrita da RULE-refound-04 |
| Agendamentos inteligentes do usuário final, SDK de agendas e cotas por cliente final | Onda 5 | decisão F2; depende de `gateway-ia-central` e do teste de demanda (pergunta 19 do briefing) |
| Execução das agendas declaradas no Play desktop | feature irmã no repositório `aioson-play` | decisão F7; até lá o app no desktop roda sem as agendas e o dev chama a rota à mão. Dependência: antes de um app ser publicado com manifest "2.1", o Play desktop precisa aceitar essa versão, ainda que ignore os campos novos (pergunta aberta 6) |
| Executor único entre desktop e VPS e modo sempre ligado no desktop | Onda 6 | decisão F4: cada instalação roda as próprias agendas |
| Agentes com ferramentas | Onda 7 | pesquisa |
| Backup agendado do banco do app | feature futura de backup e restauração | a linha "Backup do banco do Atendimento" do protótipo é dado ilustrativo (desvio registrado) |
| Gatilhos de serviços externos (Gmail, Slack, GitHub), agendas com segundos, editor visual de workflows, API pública | fora do programa por ora | o Play não tem conectores desses serviços; granularidade mínima é um minuto |
| Papéis além da conta dona no painel | fora deste PRD | o painel só emite sessão de dona (`OwnerSession`); o estado "sem permissão" do protótipo não é alcançável hoje (desvio registrado) |

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-pv-01 | Tudo que o motor deve rodar sobrevive a um reinício do core: a lista do que vence fica no banco e a batida externa é a garantia; um laço em memória pode adiantar trabalho, nunca ser o único gatilho | invariant | CAP-pv-run-engine | decisão F1 |
| RULE-pv-02 | O Play só chama a rota declarada na porta do próprio app, no endereço local da VPS ou do contêiner; não segue redirecionamento para outro host e nunca alcança outro serviço local, como a API de administração do Caddy (`127.0.0.1:2019`) ou a API do core (`127.0.0.1:5181`) | invariant | CAP-pv-app-schedules, CAP-pv-app-queues | recomendação aceita F6 |
| RULE-pv-03 | Todo horário é gravado em UTC; a tela mostra o horário no fuso da agenda, e o fuso padrão de exibição é o de Brasília | rule | feature-wide | decisão pré-fechada "UTC sempre no DB" |
| RULE-pv-04 | Agenda, fila e worker declarados pertencem ao manifest: o painel pausa, retoma e ajusta, mas não cria nem exclui | rule | CAP-pv-app-schedules, CAP-pv-app-queues, CAP-pv-app-workers | protótipo aprovado |
| RULE-pv-05 | Mudança de estado e ação destrutiva pedem confirmação por modal do design system que nomeia ação, objeto e consequência; nunca diálogo nativo do navegador | rule | feature-wide | `.aioson/rules/status-change-confirmation.md` |
| RULE-pv-06 | Execução é imutável; a retenção apaga execuções com mais de 90 dias; desinstalar o app apaga agendas, filas e workers e preserva as execuções com o app desvinculado | rule | CAP-pv-run-engine, CAP-pv-manifest-declarations | recomendação aceita F9; decisão pré-fechada "hard delete + audit preservado" |
| RULE-pv-07 | Crash-loop é 5 reinícios em 60 s: o worker é parado e o dono decide | rule | CAP-pv-app-workers | decisão pré-fechada |
| RULE-pv-08 | Execuções simultâneas de um app não passam do limite de execuções simultâneas dele, que convive com o limite de 512 MB de memória do app | rule | CAP-pv-app-limits | decisão pré-fechada "resource limit 512MB" |
| RULE-pv-09 | O contrato do app é o mesmo no desktop e online: as declarações são opcionais, um app sem elas funciona como hoje, e cada instalação roda as próprias agendas contra os próprios dados | invariant | CAP-pv-manifest-declarations | RULE-refound-01; decisão F4 |
| RULE-pv-10 | Tenant suspenso não recebe batida; as agendas dele aparecem pausadas com o motivo "instalação suspensa" e voltam pela política de execução perdida quando o tenant é retomado | rule | CAP-pv-hosted-heartbeat | recomendação aceita F8 |
| RULE-pv-11 | A granularidade mínima é um minuto; nenhuma agenda dispara mais de uma vez no mesmo minuto | invariant | CAP-pv-run-engine | pergunta 6 do briefing, padrão adotado |
| RULE-pv-13 | Um app só publica nas próprias filas declaradas e só recebe as chamadas das próprias agendas; o segredo de trabalho de fundo de um app não abre a fila nem dispara a rota de outro app, e o painel nunca exibe esse segredo | invariant | CAP-pv-app-schedules, CAP-pv-app-queues | isolamento entre apps de clientes diferentes na mesma VPS; RULE-pv-02 |
| RULE-pv-12 | Toda ação do dono que muda o estado de agenda, fila, worker, tarefa do sistema ou limite (rodar agora, pausar, retomar, ajustar, retentar, cancelar, reprocessar, descartar, esvaziar, reiniciar, parar, editar limites) grava uma entrada na auditoria da instalação, com o autor, o objeto e a ação | rule | feature-wide | padrão existente da auditoria do painel (`apps/panel/lib/audit-emit.ts`), retenção de 90 dias |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-pv-01 | Uma ou mais batidas faltaram e a política da agenda é "pular" | As execuções que deveriam ter rodado aparecem como perdidas, nada é recuperado | AC-pv-10 |
| BR-pv-02 | Batidas faltaram e a política é "recuperar uma vez" (padrão) | As perdidas aparecem como perdidas e uma única execução de recuperação roda na volta | AC-pv-10 |
| BR-pv-03 | Batidas faltaram e a política é "rodar todas" | Cada execução perdida roda, em ordem | AC-pv-10 |
| BR-pv-04 | Chega a hora e a execução anterior da mesma agenda ainda está rodando, política "pular" (padrão) | A nova execução é registrada como pulada | AC-pv-11 |
| BR-pv-05 | Mesma condição, política "enfileirar" | A nova execução espera a anterior terminar e roda em seguida | AC-pv-11 |
| BR-pv-06 | A execução falha e ainda há tentativas | Estado "retentando", com a próxima tentativa no backoff (1 min, 5 min, 30 min) | AC-pv-12 |
| BR-pv-07 | A execução falha na última tentativa | Estado "falhou" e um item da agenda em "Precisa de você" | AC-pv-12, AC-pv-20 |
| BR-pv-08 | A execução passa do tempo limite da agenda | Estado "estourou o tempo", que conta como falha para a retentativa | AC-pv-13 |
| BR-pv-09 | O core reinicia com uma execução rodando | A execução é registrada como falha por interrupção e segue a política de retentativa | AC-pv-09 |
| BR-pv-10 | A rota do app responde fora da faixa 2xx ou não responde | A execução falha com o código ou o erro na saída | AC-pv-28 |
| BR-pv-11 | A declaração do manifest é inválida na instalação ou na atualização | A operação é recusada com a mensagem que nomeia o campo; numa atualização, a versão anterior continua rodando | AC-pv-25 |
| BR-pv-12 | Uma atualização do app remove uma agenda, fila ou worker declarado | O objeto some do painel e o histórico fica | AC-pv-26 |
| BR-pv-13 | O app declara mais agendas do que o máximo dele ou uma agenda mais frequente que o intervalo mínimo | As excedentes ficam "pausadas pelo limite", com o motivo na linha | AC-pv-40 |
| BR-pv-14 | O worker atinge 5 reinícios em 60 s | O worker para e "Precisa de você" pede religar ou manter parado, com os logs a um toque | AC-pv-38, AC-pv-21 |
| BR-pv-15 | O tenant hospedado está suspenso | Sem batida; agendas pausadas com "instalação suspensa" | AC-pv-06 |
| BR-pv-16 | A causa de um item de "Precisa de você" desaparece (a próxima execução da mesma agenda termina bem, o worker volta a rodar, o domínio recebe o certificado) ou o dono escolhe "Manter parado" | O item some do bloco; uma falha nova da mesma agenda reabre um único item, sem duplicar | AC-pv-21 |
| BR-pv-17 | O Play é hospedado e a batida do operador parou | O Marca-passo mostra que a batida vem do operador e orienta a falar com ele, sem comando de linha | AC-pv-47 |

## User flows

**F1 — Primeira instalação e upgrade.** O dono roda o instalador numa VPS nova ou
re-roda numa VPS que já tem o Play. Ao final, o Marca-passo mostra "Batendo" e a
primeira batida em até um minuto. Se o agendador do sistema não puder ser
configurado, o instalador para com a mensagem e o comando de reparo.

**F2 — O app pede, o Play executa.** O dev declara no manifest que
`processar-fila` chama `/api/cron/process-queue` a cada minuto. O dono instala o
app. A aba Agendas mostra a agenda ativa com a próxima execução; a pauta ganha uma
nota por minuto. Se a rota responder erro, a execução aparece como falha com o
código na saída e é retentada.

**F3 — Algo falhou.** O outbox do Business Kit falha três vezes. A linha em
Execuções ganha a faixa de falha e "Precisa de você" mostra "processar-outbox
falhou 3 vezes" com "Retentar" e "Ver saída". Retentar põe uma execução nova na
fila e tira o item do bloco quando ela termina bem.

**F4 — Worker em crash-loop.** O worker do WhatsApp cai cinco vezes em 60 s. O
Play o para e "Precisa de você" mostra "whatsapp-qr parou" com "Religar", "Manter
parado" e "Ver logs". O dono lê nos logs que a sessão expirou, relê o QR no app e
religa; a confirmação diz que o Play para de novo se cair outra vez.

**F5 — Marca-passo parado.** A batida para por 7 minutos. A tela Marca-passo mostra
"Parado há 7 min", quantas execuções esperam e o comando de reparo para copiar.
Quando a batida volta, as agendas atrasadas rodam pela política de cada uma e a
tela confirma quantas foram recuperadas e quantas puladas.

**F6 — Fila com falhas.** A fila `outbox` tem dois itens em falha definitiva. Na aba
Filas o dono reprocessa os dois ou descarta um com confirmação; esvaziar a fila
pede confirmação destrutiva.

**F7 — Play hospedado.** O operador mantém o reconciliador rodando; cada tenant
ativo recebe a batida. Ao suspender um tenant, as agendas dele aparecem pausadas
com "instalação suspensa"; ao retomar, voltam pela política de execução perdida.

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pv-01 | CAP-pv-heartbeat | Numa VPS recém-instalada, a entrada do agendador do sistema existe e chama o Play a cada minuto; a tela Marca-passo mostra "Batendo" com a hora da última batida e essa hora avança a cada minuto; se o agendador do sistema não puder ser configurado, o instalador para com a mensagem e o comando de reparo | teste focado do instalador + smoke no bench VPS |
| AC-pv-02 | CAP-pv-heartbeat | Re-rodar o instalador numa VPS que já tinha o Play sem marca-passo instala a entrada, e re-rodar de novo não a duplica | teste focado do instalador (idempotência) + smoke no bench VPS |
| AC-pv-03 | CAP-pv-heartbeat | Com a entrada removida, a tela passa a "Atrasado" depois de 2 minutos sem batida e a "Parado há N min" depois de 5, mostrando quantas execuções esperam e o comando de reparo com botão de copiar | teste focado dos limiares + smoke de browser no painel real |
| AC-pv-04 | CAP-pv-heartbeat | Rodar o comando de reparo reinstala a entrada; quando a batida volta, a tela mostra quantas execuções atrasadas foram recuperadas e quantas puladas | teste focado + smoke de browser no painel real |
| AC-pv-05 | CAP-pv-heartbeat | "Testar batida agora" registra uma batida imediata e mostra a hora e o tempo de resposta do core; batidas perdidas nas últimas 24 h aparecem listadas com o horário e o motivo conhecido | teste focado + smoke de browser no painel real |
| AC-pv-06 | CAP-pv-hosted-heartbeat | Num Play hospedado ativo, as agendas rodam a cada minuto com a batida entregue pelo operador; ao suspender o tenant, as agendas aparecem pausadas com "instalação suspensa" e nenhuma execução nova surge; ao retomar, voltam pela política de execução perdida (RULE-pv-10) | teste focado do reconciliador + smoke no bench de hospedagem |
| AC-pv-07 | CAP-pv-hosted-heartbeat | A CLI do operador mostra, por tenant, a hora da última batida entregue, e indica os tenants ativos sem batida há mais de 5 minutos | teste focado da CLI do hosting |
| AC-pv-08 | CAP-pv-run-engine | Toda agenda vencida gera exatamente uma execução por minuto, com estado, início, duração, tentativa e saída registrados no banco | teste focado do motor (deduplicação por minuto) |
| AC-pv-09 | CAP-pv-run-engine | Reiniciar o core com uma execução rodando não perde nada: ela aparece como falha por interrupção e é retentada pela política; as agendas que venceram durante a parada seguem a política de execução perdida (RULE-pv-01) | teste de integração com reinício + smoke no bench VPS |
| AC-pv-10 | CAP-pv-run-engine | Com batidas faltando, as políticas "pular", "recuperar uma vez" e "rodar todas" produzem exatamente o comportamento de BR-pv-01, BR-pv-02 e BR-pv-03 | teste focado por política |
| AC-pv-11 | CAP-pv-run-engine | Com a execução anterior ainda rodando, a política "pular" registra a nova como pulada e "enfileirar" a roda logo após a anterior | teste focado por política |
| AC-pv-12 | CAP-pv-run-engine | Uma execução que falha é retentada em 1 min, 5 min e 30 min até 3 tentativas; a última falha fica como "falhou" | teste focado com relógio controlado |
| AC-pv-13 | CAP-pv-run-engine | Uma execução que passa do tempo limite da agenda (padrão de 60 s, máximo de 15 min) é interrompida e registrada como "estourou o tempo" | teste focado |
| AC-pv-14 | CAP-pv-run-engine | Nenhuma agenda dispara mais de uma vez no mesmo minuto, mesmo com duas batidas chegando juntas (RULE-pv-11) | teste focado de concorrência |
| AC-pv-15 | CAP-pv-system-tasks | Um domínio que caiu em só-HTTP recebe as tentativas de certificado nos tempos da política existente (1 min, 5 min, 30 min, 1 h, 6 h, 24 h) sem clique do dono, e cada tentativa aparece como execução da tarefa "Retentativa de certificado"; os certificados que já tinham tentativa marcada antes da atualização do Play seguem no horário marcado, sem recomeçar a contagem | teste focado + smoke no bench VPS |
| AC-pv-16 | CAP-pv-system-tasks | O vigia de vencimento, a retenção da auditoria e a revogação de credencial de IA rodam pelo motor nos horários de hoje e aparecem como tarefas do sistema com o histórico de execuções; as revogações de credencial de IA pendentes antes da atualização continuam sendo tentadas no mesmo prazo de 24 h | teste focado por tarefa |
| AC-pv-17 | CAP-pv-system-tasks | Pausar e retomar uma tarefa do sistema pede confirmação; pausada, ela não gera execuções; "Rodar agora" gera uma execução imediata; nenhuma tarefa do sistema pode ser criada ou excluída pelo painel | smoke de browser no painel real |
| AC-pv-18 | CAP-pv-system-tasks | A retenção apaga execuções com mais de 90 dias e mantém as mais novas (RULE-pv-06) | teste focado da retenção |
| AC-pv-19 | CAP-pv-runs-screen | A tela Execuções abre com a pauta do relógio dos últimos 60 minutos (um risco por batida, um vão por batida perdida, uma nota por execução colorida pelo estado), os totais da última hora e uma linha que explica a pauta; tocar numa nota abre o detalhe daquela execução | smoke de browser no painel real |
| AC-pv-20 | CAP-pv-runs-screen | Abaixo da pauta aparecem quatro blocos, com "Precisa de você" dominante: Marca-passo, Agendas dos apps e Filas, cada um levando à tela que resume | smoke de browser no painel real |
| AC-pv-21 | CAP-pv-attention | "Precisa de você" lista falhas definitivas ainda não resolvidas, workers parados por crash-loop e domínios em só-HTTP; cada item tem a ação que o resolve ("Retentar", "Religar", "Manter parado", "Ver logs", "Ver tarefa") e some quando a causa desaparece ou o dono escolhe "Manter parado" (BR-pv-16); uma agenda que volta a falhar reabre um único item; sem itens, mostra que nada precisa do dono | smoke de browser no painel real |
| AC-pv-22 | CAP-pv-runs-screen | A lista filtra por estado, origem (agenda de app ou tarefa do sistema), app e texto da agenda, rota ou saída; mostra "Mostrando N de M", carrega mais 20 de cada vez e, quando execuções novas chegam, mostra o aviso "N execuções novas · mostrar" sem redesenhar a lista sob o cursor | smoke de browser no painel real |
| AC-pv-23 | CAP-pv-runs-screen | O detalhe da execução mostra origem, app, alvo, início no fuso de exibição e em UTC (RULE-pv-03), duração, tentativa, políticas e a saída; permite "Retentar agora" em falha, "Cancelar execução" com confirmação quando rodando ou na fila, e "Copiar saída"; a saída é guardada até um limite fixo por execução e, quando cortada, o detalhe avisa que o trecho final foi mantido | smoke de browser no painel real + teste focado do corte |
| AC-pv-24 | CAP-pv-manifest-declarations | Um manifest com `manifest_schema_version` "2.1" e os campos opcionais `schedules`, `queues` e `workers` é aceito; um manifest "2.0" sem eles continua instalando e funcionando como hoje; um worker declarado em `runtime.worker` por manifests 2.0 continua reconhecido (RULE-pv-09) | testes do esquema compartilhado + teste de instalação |
| AC-pv-25 | CAP-pv-manifest-declarations | Uma declaração inválida (rota sem barra inicial, expressão de agenda inválida, nome repetido, consumidor inexistente) recusa a instalação com a mensagem que nomeia o campo; numa atualização, a recusa mantém a versão anterior rodando | testes do esquema + teste de atualização |
| AC-pv-26 | CAP-pv-manifest-declarations | A atualização aplica o que mudou na declaração (agenda nova aparece, removida some, alterada muda) e a desinstalação apaga agendas, filas e workers do app, mantendo as execuções dele no histórico com o app desvinculado (RULE-pv-06) | teste de atualização e de desinstalação |
| AC-pv-27 | CAP-pv-app-schedules | Uma agenda declarada chama a rota na porta do app no horário, com o segredo de trabalho de fundo do app no cabeçalho; o app recebe esse segredo por variável de ambiente que o Play injeta na instalação, igual na VPS e no Play hospedado, e pode recusar a chamada sem ele; o painel nunca exibe o segredo (RULE-pv-13) | teste de integração com app de exemplo + smoke com o atendimento no bench |
| AC-pv-28 | CAP-pv-app-schedules | Resposta fora da faixa 2xx ou ausência de resposta registra a execução como falha com o código ou o erro na saída | teste focado |
| AC-pv-29 | CAP-pv-app-schedules | A aba Agendas lista nome, rota, quando (texto e expressão), fuso, próxima execução, último estado e estado da agenda; "Rodar agora" põe uma execução na fila que aparece na pauta no minuto atual | smoke de browser no painel real |
| AC-pv-30 | CAP-pv-app-schedules | Pausar e retomar pedem confirmação que nomeia a rota; pausada, a agenda não gera execuções e "Rodar agora" fica desabilitado; o ajuste muda o fuso e as políticas de execução perdida e de sobreposição, e o horário declarado fica só para leitura; agenda declarada não tem criar nem excluir no painel (RULE-pv-04, RULE-pv-05) | smoke de browser no painel real + teste focado |
| AC-pv-31 | CAP-pv-app-schedules | Uma rota que redireciona para outro host, ou uma declaração que tenta alcançar outro serviço local, não é seguida: a execução falha com o motivo na saída e nenhuma requisição chega ao destino (RULE-pv-02) | teste focado de segurança |
| AC-pv-32 | CAP-pv-app-schedules | Num app sem agendas declaradas, a aba mostra o estado vazio com um exemplo de declaração | smoke de browser no painel real |
| AC-pv-33 | CAP-pv-app-queues | Um item publicado pelo app na fila declarada é entregue ao consumidor declarado, que é uma rota do app (recebe um item por chamada) ou um worker do app (pega os itens da fila); falhando, é retentado até 3 vezes e depois vai para as falhas definitivas da fila | teste de integração com app de exemplo |
| AC-pv-34 | CAP-pv-app-queues | A aba Filas mostra, por fila, consumidor, itens esperando, estado e as falhas definitivas com horário, item e erro | smoke de browser no painel real |
| AC-pv-35 | CAP-pv-app-queues | Pausar e retomar o consumo pedem confirmação; pausada, a fila aceita itens e não entrega; "Reprocessar falhas" devolve as falhas para a fila; "Descartar" pede confirmação e remove só aquele item; "Esvaziar" pede confirmação destrutiva e apaga os itens esperando; toda confirmação é modal do design system (RULE-pv-05) | smoke de browser no painel real + teste focado |
| AC-pv-36 | CAP-pv-app-queues | Num app sem filas declaradas, a aba mostra o estado vazio | smoke de browser no painel real |
| AC-pv-37 | CAP-pv-app-workers | O worker declarado sobe sem abrir porta quando o app inicia, para quando o app para, e é reiniciado pelo PM2 quando cai | teste focado do wrapper + smoke com o atendimento no bench |
| AC-pv-38 | CAP-pv-app-workers | Com 5 reinícios em 60 s, o worker fica "parado por crash-loop", a fila consumida por ele mostra "worker fora" e "Precisa de você" ganha o item de decisão (RULE-pv-07) | teste focado da política alimentada por reinícios reais |
| AC-pv-39 | CAP-pv-app-workers | A aba Workers mostra comando, memória, reinícios e estado; "Reiniciar" ou "Religar" e "Parar" pedem confirmação; "Logs" abre as últimas linhas do worker | smoke de browser no painel real |
| AC-pv-40 | CAP-pv-app-limits | A gaveta Limites edita máximo de agendas (1 a 50, nunca abaixo das declaradas), intervalo mínimo (1, 5 ou 15 min) e execuções simultâneas (1 a 10), com validação no campo e mensagem específica; agendas além do limite ficam "pausadas pelo limite" com o motivo | smoke de browser no painel real + teste focado |
| AC-pv-41 | CAP-pv-app-limits | As execuções simultâneas de um app nunca passam do limite dele; as excedentes esperam na fila (RULE-pv-08) | teste focado de concorrência |
| AC-pv-42 | CAP-pv-runs-screen | Execuções, Marca-passo e as abas do app mostram estados de carregando, vazio, erro de leitura com "Tentar de novo" e sem resultado de filtro, cada um com texto que explica o que fazer | smoke de browser no painel real |
| AC-pv-43 | CAP-pv-runs-screen | A 360 px de largura, as telas se recompõem (navegação em faixa, linhas empilhadas, gavetas em tela cheia) sem rolagem horizontal, e todo alvo de toque mede ao menos 44 px | smoke visual com inspeção em viewport de 360 px |
| AC-pv-44 | CAP-pv-runs-screen | Com movimento reduzido no sistema, a pauta e os indicadores param num quadro visível e legível; o anel de foco aparece em todo controle focável; modais e gavetas prendem o foco e fecham com Esc | medição visual + teste de acessibilidade |
| AC-pv-46 | CAP-pv-app-queues | Publicar com o segredo de outro app, ou numa fila que o app não declarou, é recusado e nenhum item entra; a chamada agendada de um app nunca chega à porta de outro (RULE-pv-13) | teste focado de isolamento |
| AC-pv-47 | CAP-pv-hosted-heartbeat | Num Play hospedado, o Marca-passo mostra que a batida vem do operador; quando ela para, a tela mostra "Atrasado" ou "Parado" e orienta a falar com o operador, sem o comando de reparo de linha de comando | smoke de browser no Play hospedado do bench |
| AC-pv-48 | CAP-pv-heartbeat | O desinstalador do painel remove a entrada do agendador do sistema; depois dele, nenhuma chamada ao Play sai do agendador | teste focado do desinstalador |
| AC-pv-49 | CAP-pv-runs-screen | Com 90 dias de histórico de uma agenda de um minuto (cerca de 130 mil execuções), a primeira página da lista e cada mudança de filtro aparecem em até 2 s no bench VPS | medição no bench VPS (smoke de desempenho) |
| AC-pv-45 | CAP-pv-run-engine | Cada ação do dono listada em RULE-pv-12 aparece na auditoria da instalação com autor, objeto e ação; esvaziar uma fila registra também quantos itens foram apagados | teste focado da emissão de auditoria |

## Success metrics

| Métrica | Como medir | Janela | Meta proposta |
|---|---|---|---|
| Atendimento processa a fila numa VPS sem `vercel.json` | atraso entre o minuto agendado e o início de `processar-fila`, a partir do histórico | 24 h no bench VPS | 95% das execuções começam em até 60 s |
| Nada se perde num reinício | execuções esperadas versus registradas num ciclo com reinício do core durante uma execução | teste no bench | zero execução sem registro |
| Certificado volta sozinho | domínio forçado a só-HTTP recebe as tentativas da política sem clique | teste no bench | todas as tentativas registradas nos tempos da política |
| Falha chega ao dono | tempo entre a falha definitiva e o item em "Precisa de você" | teste no bench | até uma batida |

As metas são propostas, sem linha de base medida; o bench VPS foi apagado em
2026-09-30 e precisa ser reconstruído antes da medição.

## Prototype contract

- status: current
- feature: play-vivo
- prototype: .aioson/briefings/play-vivo/prototype.html
- manifest: .aioson/briefings/play-vivo/prototype-manifest.md
- identity: .aioson/context/identity.md
- Evidência do protótipo: medição visual `pass` (precisão 100/100, 9 rotas), walkthrough `walkthrough-prototipo.json` 84/84.

Telas e interações que vinculam este PRD: Execuções (pauta do relógio, blocos,
lista, filtros, detalhe), Marca-passo (estados, batidas perdidas, tarefas do
sistema), detalhe do app com abas Agendas, Filas, Workers e Execuções, gaveta de
Limites, gaveta de ajuste da agenda, modais de confirmação e o tour. As interações
do manifesto (`rodar-agenda-agora`, `pausar-agenda`, `retomar-agenda`,
`ajustar-agenda`, `filtrar-execucoes`, `abrir-detalhe-execucao`,
`retentar-execucao`, `cancelar-execucao`, `pausar-tarefa-sistema`,
`rodar-tarefa-sistema`, `reparar-marca-passo`, `pausar-fila`,
`reprocessar-falhas-fila`, `descartar-falha-fila`, `esvaziar-fila`,
`reiniciar-worker`, `parar-worker`, `ver-logs-antes-de-religar`,
`editar-limites-app`, `trocar-tema`) mapeiam para AC-pv-17 e AC-pv-19 a AC-pv-44.
A interação `resolver-item-celular` fica deferred para a Onda 3, junto com a
prévia do celular (desvio abaixo); a mesma resolução no painel desktop está em
AC-pv-21.

Desvios aprovados:

| Desvio | No protótipo | Neste PRD | Motivo |
|---|---|---|---|
| Tela inicial | o logo e a abertura levam a Execuções | a tela inicial do painel continua Apps; Execuções entra na navegação em "Trabalho de fundo" | trocar a home do painel é decisão fora deste programa |
| Prévia do celular | rota `#/celular` com push e Telegram ilustrados | não entra; fica para a Onda 3 | a própria tela se declara direção (decisão F10) |
| Estado "sem permissão" | Execuções mostra o estado para conta de funcionário | não alcançável: o painel só tem sessão de dona | papéis no painel estão fora do PRD |
| Backup diário | tarefa "Backup do banco do Atendimento" listada | não entra | dado ilustrativo; backup agendado é feature própria |
| Tour | 5 passos no primeiro acesso | o painel real não precisa do tour; a linha explicativa da pauta fica | o tour serve para validar o protótipo |
| Relógio simulado | um minuto a cada 8 s | um minuto real | simulação de demonstração |
| Consumidor de fila | a fila `outbox` aparece "consumida por agenda processar-outbox" | o consumidor de uma fila é uma rota ou um worker do app; o outbox do Business Kit continua drenado pela agenda dentro do próprio app | dado ilustrativo do protótipo |
| Marca-passo hospedado | só o caso da VPS própria, com comando de reparo | estado adicional para Play hospedado, sem comando de linha (AC-pv-47) | decisão do dono de incluir a hospedagem, posterior à aprovação do protótipo |

## Visual identity

identity: .aioson/context/identity.md (`identity_status: project`, Design-DNA v1
Tinta & Ouro, pele Aioson). Ela governa tokens, vozes tipográficas, profundidade
por borda e as assinaturas; a pauta do relógio aplica a assinatura Pauta (D-02).
Ouro marca a decisão humana ("Precisa de você"), cobre o Play, pátina o que rodou
bem e prata o pausado. As oito peles da `painel-peles` continuam valendo, então
toda cor nova usa os slots existentes.

## Open questions

| # | Pergunta | Classificação | Dono | Bloqueia este PRD |
|---|---|---|---|---|
| 1 | O agendador do sistema é o cron ou um timer do systemd, conforme as imagens que o instalador suporta | research-able | @planner, com segunda voz do @architect se preciso | não: o comportamento observável é o mesmo |
| 2 | O app publica itens na fila por qual interface local, e com qual credencial | research-able | @planner | não: AC-pv-33 fixa o comportamento |
| 3 | A versão do contrato "2.1" precisa de mudança na validação de publicação do aioson.com | research-able | @planner | não: dependência a confirmar no plano |
| 4 | Sequência de implementação: o dono decidiu planejar já e implementar depois de a refundação e o `project-deploy-channel` fecharem o QA (decisão F11) | decidida | dono | não |
| 5 | O bench VPS precisa ser reconstruído para os smokes e as métricas | decidida pela evidência | @dev / @qa | não |
| 6 | O parser de manifest do Play desktop aceita um manifest "2.1" ou recusa versão desconhecida como o validador do Play Online | research-able | @planner, no repositório `aioson-play` | não para este PRD; bloqueia a publicação de apps "2.1" até a resposta |
| 7 | O app de atendimento (outro repositório) precisa declarar `processar-fila` e o worker do WhatsApp no manifest e conferir o segredo de trabalho de fundo; até lá, os ACs de agenda e worker são provados com um app de exemplo e a primeira métrica de sucesso fica sem medição | decidida pela evidência | dev do atendimento, coordenado pelo @planner | não |

Decisões de produto tomadas neste PRD, para o @sheldon desafiar:

- **D-eco-4 (formato da declaração):** campos opcionais `schedules`, `queues` e
  `workers` no esquema compartilhado, com `manifest_schema_version` "2.1" aceito
  ao lado de "2.0"; o `runtime.worker` de manifests 2.0 continua reconhecido.
  Escolhido sobre o bloco `platform` em pass-through porque valida na instalação
  (AC-pv-25) e dá ao dev mensagem de erro; e sobre "só documentação" porque sem
  esquema o painel não tem o que mostrar.
- **Padrões do motor:** um minuto de granularidade, "recuperar uma vez" para
  execução perdida, "pular" para sobreposição, 3 tentativas com backoff de 1 min,
  5 min e 30 min, tempo limite padrão de 60 s com máximo de 15 min, retenção de
  90 dias.
- **Limiares do marca-passo:** "Atrasado" depois de 2 minutos sem batida,
  "Parado" depois de 5.
