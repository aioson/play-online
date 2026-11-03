---
slug: play-vivo
created_at: 2026-10-01
updated_at: 2026-10-01
source_plans: ["conversational"]
methodology: jtbd
---

# Briefing — Play vivo

## Context

O Play Online publica apps AIOSON numa VPS Linux com PM2 e Caddy. As fases 1 a 6
do plano fasado estão `qa_approved`, e as features posteriores fecharam o modo
hospedagem (`play-online-cloud`, 08/set), a licença por workspace (09/set) e o
banco por app (`banco-do-app`, 01/out). O pulso do projeto está sem feature ativa.

**Por que agora.** Três gatilhos chegaram juntos.

1. **Mercado.** Em abril de 2026 a Anthropic lançou as Routines do Claude Code:
   prompt salvo que roda na nuvem por agenda, chamada de API ou evento do GitHub,
   com o notebook fechado. Ela já tinha tarefas agendadas no desktop e controle
   pelo celular com push pedindo aprovação. A OpenAI oferece tarefas agendadas
   com RRULE e gatilhos de Gmail, Slack e GitHub. Um agente que trabalha sozinho
   no horário virou expectativa de quem usa software com IA
   (`researchs/agent-scheduling-2026/summary.md`).
2. **Ecossistema.** O app de atendimento precisa chamar `/api/cron/process-queue`
   a cada minuto, e hoje isso só existe no `vercel.json` dele. O Business Kit
   precisa de `/api/jobs/process-outbox`. Num VPS com Play Online nenhum dos dois
   drena a própria fila; o mapa do ecossistema marca agendador e worker
   supervisionado como prioridade **alta**
   (`.aioson/docs/integrations/ecossistema-play-online.md:310-311`).
3. **Dívida observada no código.** O Play não tem nenhum lugar onde trabalho de
   fundo sobreviva a um reinício (detalhe abaixo).

**Estado atual do Play Online (leitura do código em 01/out).**

- Só dois laços internos ligam no boot, ambos `setTimeout`/`setInterval` dentro
  do processo do core: a limpeza de auditoria às 03:00 UTC e a retentativa de
  revogação de credencial de IA (`apps/core/src/api/server-boot.ts:32,35`). Se o
  core cai, os dois param. A equipe recusou `node-cron` na fase 1
  (`apps/core/src/audit/retention-cron.ts:3-4`, `spec-aioson-play-online.md:290`).
- O agendador de certificados (`apps/core/src/cert-jobs/scheduler.ts`) e o vigia
  de vencimento (`apps/core/src/cert-jobs/cert-watcher.ts`) são construídos em
  `apps/core/src/api/services.ts:474-497`, mas ninguém chama `start()`. Só rodam
  por clique ou CLI (`apps/core/src/api/routers/certs.ts:70-71`). A decisão
  pré-fechada "HTTPS falhou = HTTP-only com retry até 24 h" depende de uma
  retentativa que não acontece sozinha.
- Deploy roda dentro da requisição com timeout de 15 min
  (`apps/core/src/deploy-queue/queue.ts:104,191`); instalação é disparada sem
  acompanhamento (`apps/core/src/install-wizard/wizard-router.ts:293`); backup
  roda dentro da requisição (`apps/core/src/api/routers/databases.ts:343-377`).
  Um reinício no meio perde o trabalho.
- A política de crash-loop (5 reinícios em 60 s, decisão pré-fechada) guarda a
  contagem só em memória e nada escuta os eventos do PM2 para alimentá-la
  (`apps/core/src/pm2-wrapper/crash-policy.ts:21-57`).
- O schema Prisma não tem modelo genérico de job, agenda, execução, evento ou
  notificação. As únicas filas com retentativa são `CertJob` e
  `PendingAiRevocation`, cada uma para um propósito (`apps/core/prisma/schema.prisma`).
- Não há crontab nem timer do systemd; o instalador só registra serviços systemd
  e o pm2-logrotate (`scripts/install.sh:252-255`).
- Cada app recebe um único processo PM2, que precisa abrir uma porta
  (`apps/core/src/pm2-wrapper/ecosystem-builder.ts:29-47`,
  `apps/core/src/pm2-wrapper/wrapper.ts:58-77`). O worker declarado pelo app
  aparece no painel com `supervised: false` e nunca é iniciado
  (`apps/core/src/api/routers/apps.ts:247-261,781-799`).
- O manifest v2 não tem campo de agenda, fila, worker, webhook ou gatilho
  (`packages/shared/src/manifest/schema-v2.ts:14-32`, com `.passthrough()`).
- O Play Online não envia nada para fora: nem e-mail, nem push, nem Telegram, nem
  WhatsApp. A API do core só escuta em `127.0.0.1:5181`
  (`apps/core/src/api/server.ts:12-14`). Os logs do painel atualizam por polling
  de 5 s (`apps/panel/components/features/LiveLogPane.tsx:9-15`).
- O painel não tem manifest de PWA nem service worker, e a barra lateral tem
  largura fixa sem quebra para celular
  (`apps/panel/components/features/ShellLayout.tsx:15-21`,
  `apps/panel/components/features/Sidebar.tsx:70`).
- O gateway de IA central (feature `gateway-ia-central`, em andamento) atende
  `generate`, `embed` e `memory` com medição por resposta
  (`apps/hosting/src/llm/gateway.ts:57`). Não há agente com ferramentas.
- No modo hospedagem, o `apps/hosting` já roda laços próprios a cada 60 s
  (reconciliador e sincronização de cobrança, `apps/hosting/src/reconciler.ts:60`).

**Estado atual do Play desktop (repositório irmão `C:\dev\aioson-play`, leitura
delegada em 01/out).**

- Existe um cron mínimo nas regras do Canvas de Integração: só `interval:`
  ou `fixed:` em UTC, conferido a cada 30 s, com o último disparo guardado
  em memória (`src-tauri/src/integrations.rs:397-560`).
- O barramento entre apps guarda mensagens só em memória, na mesma máquina; a
  persistência foi abandonada (`src-tauri/src/bus.rs`).
- Fechar a janela encerra o Play: não há bandeja nem início com o sistema
  (`src-tauri/src/lib.rs:375,539`). Tudo que é agendado para quando o app fecha.
- O desktop já supervisiona processos com backoff
  (`src-tauri/src/process_supervisor.rs`), tem relay de sincronização via
  aioson.com por SSE (`src-tauri/src/sync_relay.rs`) e faz deploy por SSH com PM2
  (`src-tauri/deploy-templates/node-pm2.json`).
- Não há celular, push nem túnel. O controle remoto pelo celular foi declarado
  fora de escopo no briefing `play-live-copilot`
  (`.aioson/briefings/play-live-copilot/briefings.md:305`, no repositório do desktop).

**Decisões do dono nesta sessão (01/out/2026, por pergunta estruturada).**

- **D1, quem cria agendamentos inteligentes:** os três: o usuário final de um app
  publicado no Play, o dono do Play e o cliente da hospedagem.
- **D2, fronteira:** todas as camadas. O app declara agendas e workers no
  manifest; o painel ganha uma área de automações do dono; e entram jobs
  genéricos de servidor. Isto revoga de forma consciente a exclusão "cron para o
  usuário" da auditoria de 03/set (`researchs/play-online-gap-audit-2026/summary.md:163`,
  R1-C-2) e reabre parte do Risco 2 da refundação (virar PaaS genérico).
- **D3, celular:** painel instalável com push, Telegram ou WhatsApp, e visão do
  Play local pelo celular. App nativo não foi escolhido.
- **D4, organização:** um briefing guarda-chuva com ondas. Cada onda vira uma
  feature com PRD e plano próprios. Nome `play-vivo`.

A leitura "o cron do Linux é o marca-passo do Play" (uma batida por minuto, não
uma linha de crontab por tarefa) foi confirmada pelo dono na rodada 1 de
refinamento (F1). A referência dele é o Laravel: uma linha de cron apontando
para o `schedule:run` deu inteligência ao sistema, o Horizon processava as
filas e o Supervisor mantinha o Horizon aberto. A ideia é ter esse conjunto
dentro do Play Online, com o PM2 no papel do Supervisor.

**Decisões da rodada 1 de refinamento (01/out/2026).** O primeiro PRD cobre as
Ondas 1 e 2 (F2); jobs de servidor usam uma lista de comandos permitidos (F3);
cada instalação roda as próprias agendas (F4); o cliente da hospedagem é um
dono de Play hospedado (F5); a paridade do desktop vira feature irmã no
repositório do desktop (F7); o protótipo cobre as telas do primeiro PRD mais o
celular (F10); o play-vivo é planejado já e implementado depois de fechar os
QAs abertos (F11).

## Problem

Hoje um app publicado no Play só trabalha quando alguém faz uma requisição HTTP
a ele. Fila que precisa ser drenada a cada minuto, lembrete que sai 24 h antes,
relatório de segunda às 8 h, rotina de IA que resume o dia: nada disso tem onde
morar no Play, nem na VPS nem no desktop. E quando alguma coisa falha, o dono só
descobre abrindo o painel por acaso, ou pela reclamação do cliente.

São quatro trabalhos que hoje ninguém faz:

- **Dono do Play (dev ou agência que opera a VPS).** Quando publico um app na
  minha VPS e fecho o notebook, quero que o Play continue fazendo o trabalho de
  fundo (filas, rotinas, lembretes, IA) e me chame no celular quando algo falhar
  ou precisar da minha aprovação, para eu não descobrir o problema pelo cliente.
- **Dev do app (quem escreve o app no Play desktop).** Quando meu app precisa
  processar uma fila a cada minuto, como o atendimento faz hoje no Vercel, quero
  declarar isso uma vez no manifest e ver funcionar igual no desktop e na VPS,
  para não manter um cron externo por cliente.
- **Usuário final do app (a clínica, a loja, o escritório que usa um sistema
  publicado no Play).** Quando uso o sistema no dia a dia, quero pedir em
  palavras simples "me mande o fechamento toda segunda às 8 h" ou "lembre cada
  paciente 24 h antes", para o sistema trabalhar por mim sem eu ter de voltar a
  ele.
- **Cliente da hospedagem (quem tem um Play em `cliente.play.aioson.com`).**
  Quando não administro servidor nenhum, quero que minhas agendas rodem com a
  mesma confiança de quem tem VPS própria, para não precisar entender de cron.
  Na prática ele é o dono de um Play hospedado: usa as mesmas telas de
  automação e aviso do dono, com limites definidos pelo plano (F5).

A dor comum: **o Play não tem relógio próprio nem memória do que deveria ter
rodado.** O pouco que existe vive dentro de processos que morrem no primeiro
reinício, e nenhuma falha sai da máquina.

## Proposed solution

Hipótese principal (Opção A em `solution-options.md`), em uma frase: **o cron do
Linux bate, o banco do Play lembra.** É o modelo que o dono já usou no Laravel
(F1): uma linha de cron chama o `schedule:run` a cada minuto, o Horizon processa
as filas e o Supervisor mantém os workers de pé. No Play, a batida chama o
`aioson-play tick`, o motor de filas faz o papel do Horizon e o PM2 o do
Supervisor.

1. **Marca-passo.** O instalador registra uma entrada no cron do sistema (ou um
   timer do systemd) que chama `aioson-play tick` uma vez por minuto. A batida
   confere se o core está vivo, religa o que caiu e manda executar o que estiver
   vencido. A lista do que precisa rodar fica no banco do Play, não no crontab.
   Isso mantém a ideia do dono (o próprio Linux mantém o Play vivo) sem herdar o
   que o cron puro não tem: retentativa, histórico, deduplicação, bloqueio de
   sobreposição e limites.
2. **Um motor de execução, quatro origens de agenda.** O mesmo motor atende:
   - o **sistema** (certificados, vigia de vencimento, retenção, backups,
     crash-loop, revogações), que hoje está espalhado e parte dele nunca liga;
   - o **app**, que declara agendas, filas e workers no manifest;
   - o **dono**, que cria automações e jobs de servidor no painel;
   - o **usuário final** do app, que cria agendas dentro dos apps por meio de um
     SDK, cada uma marcada com o identificador do cliente e sujeita a cota. O
     cliente da hospedagem entra como dono de um Play hospedado (F5).
3. **Quatro tipos de alvo.** Uma agenda dispara uma rota HTTP do app com segredo
   gerado na instalação, uma mensagem para a fila de um worker do app, uma
   execução de IA pelo gateway central (medida pela franquia existente) ou um
   comando de servidor de uma lista permitida pelo dono (F3). O vocabulário
   segue os jobs e as filas do Laravel: job despachado para uma fila,
   tentativas e backoff, tempo limite, job único, sem sobreposição e uma lista
   de jobs que falharam, com reprocessamento.
4. **A execução é o objeto principal.** Cada disparo vira um registro com estado
   (na fila, rodando, ok, falhou, retentando, pulada, esperando aprovação,
   cancelada, estourou o tempo), saída, duração e custo de IA. O histórico de
   execuções é a tela central, como nos produtos de referência.
5. **Avisos e celular.** Falhas, crash-loops e pedidos de aprovação saem da
   máquina por push do painel instalável, Telegram ou WhatsApp. Uma aprovação é
   uma espera guardada no banco, com prazo e ação padrão ao expirar.
6. **Local e online juntos.** Cada instalação roda as próprias agendas contra os
   próprios dados (F4); executor único vale só para apps que declararem estado
   ou conta externa compartilhados. O desktop honra a mesma declaração do
   manifest enquanto está aberto, por uma feature irmã no repositório do desktop
   (F7). O celular enxerga o Play local pelo relay do aioson.com, só com conexões
   de saída.

As alternativas que continuam na mesa (uma linha de crontab por agenda, motor de
workflow pronto embarcado, Redis com BullMQ, agendador central no aioson.com)
estão comparadas em `solution-options.md`. A superfície de gestão de cada objeto
está em `expansion-scout.md`.

## Themes

Cada onda tem uma preocupação e pode virar feature própria. A ordem segue as
dependências; as ondas 3 e 2 podem andar em paralelo depois da 1.

**Primeiro PRD (F2):** Ondas 1 e 2 juntas, provadas com o atendimento rodando
`/api/cron/process-queue` numa VPS. O planejamento começa já; a implementação
começa depois de a refundação e o `project-deploy-channel` fecharem o QA (F11).

### Onda 1 — Marca-passo e fila durável

- **Preocupação:** o Play passa a ter relógio e memória do que deve rodar.
- **Candidatos:** batida por minuto pelo cron/systemd; tabela de agendas e de
  execuções no banco do core; retentativa com backoff, deduplicação, trava contra
  sobreposição e política de execução perdida; migração dos laços internos
  (certificados, vigia, retenção, revogação de IA, backups, crash-loop) para o
  motor; tela de execuções do sistema e saúde do marca-passo; instalação do
  marca-passo também nas VPS que já têm o Play, pelo caminho de atualização do
  painel, não só pelo `install.sh` de primeira instalação.
- **Modelo de referência:** o scheduler e as filas do Laravel (F1, F3): uma
  batida por minuto, jobs com tentativas, backoff, tempo limite, job único, sem
  sobreposição e uma lista de jobs que falharam, com reprocessamento.
- **Modo hospedagem (F8):** o contêiner do tenant não tem cron; a batida vem do
  operador (por exemplo, o reconciliador chamando o tick de cada contêiner) ou
  de um laço interno do core. Tenant suspenso não bate e suas agendas ficam
  pausadas com motivo visível; a queda do reconciliador avisa o operador. O
  desenho fica com o @architect, o agente do AIOSON que responde fronteiras
  técnicas, consultado pelo @product no enriquecimento do PRD.
- **Destrava:** todas as outras ondas; corrige a dívida citada em Context.
- **Depende de:** nada novo. Respeita "sem BullMQ na v1" e o mesmo Prisma para
  MariaDB e Postgres.
- **Perguntas:** 5, 6, 7.

### Onda 2 — Agendas, filas e workers declarados pelo app

- **Preocupação:** o contrato do app ganha a capacidade de pedir trabalho de
  fundo, igual no desktop e online (RULE-refound-01).
- **Candidatos:** declaração de agendas (rota + intervalo ou cron + política),
  filas nomeadas e workers sem porta no manifest; segredo por app gerado no
  wizard; worker supervisionado pelo PM2; aba "Agendas" e "Workers" por app com
  pausar, rodar agora e histórico; a paridade no desktop é uma
  feature irmã no repositório `aioson-play`, com o mesmo contrato (F7); até
  ela chegar, o app no desktop roda sem as agendas declaradas e o dev testa
  chamando a rota à mão. Ao desinstalar o app, agendas, filas e workers somem com
  ele, e o histórico de execuções segue a regra pré-fechada da auditoria
  (exclusão definitiva com o registro preservado e `app_id = NULL`), salvo
  decisão diferente do @product.
- **Destrava:** atendimento (`/api/cron/process-queue` a cada minuto e o worker
  do WhatsApp por QR) e Business Kit (`/api/jobs/process-outbox`) numa VPS.
- **Depende de:** Onda 1; decisão D-eco-4 sobre como o manifest declara serviços
  da plataforma.
- **Perguntas:** 2, 3.

### Onda 3 — Avisos e celular

- **Preocupação:** o que acontece no Play chega ao dono onde ele estiver.
- **Candidatos:** canais de aviso (push do painel instalável, Telegram,
  WhatsApp); regras de quais eventos avisam (execução falhou, deploy falhou,
  certificado caiu para HTTP, crash-loop, cota estourada, aprovação pendente);
  caixa de aprovações com prazo; painel instalável e usável a 360 px nas telas de
  saúde, execuções e aprovações. Credenciais de canal (chaves VAPID, token do
  bot, credencial do provedor de WhatsApp) ficam cifradas por instalação, no
  molde da Conexão LLM; no modo hospedagem o operador decide se oferece um bot
  compartilhado ou se cada conta conecta o seu (F12).
- **Destrava:** os itens que a auditoria de 03/set disse que importam
  (notificações de deploy, certificado e crash-loop, R1-C-1); aprovação para as
  ondas 4 e 5.
- **Depende de:** Onda 1 para eventos de execução; identidade visual existente
  (`.aioson/context/identity.md`) e um protótipo das telas de celular, que hoje
  não existe (`CAP-pp-mobile-shell` adiado em `prd-painel-peles.md:70`).
- **Perguntas:** 4, 12.

### Onda 4 — Automações do dono e jobs de servidor

- **Preocupação:** o dono cria as próprias rotinas no painel, sem escrever app.
- **Candidatos:** área "Automações" com criar, editar, duplicar, pausar,
  arquivar e excluir; alvos rota de app, chamada HTTP externa, execução de IA
  pelo gateway e comando de servidor; modelos prontos; jobs de servidor com
  comandos não interativos de uma lista permitida pelo dono, usuário Linux sem
  privilégio, limite de tempo e memória, confirmação por 2FA ao criar ou editar
  e auditoria (F3); a RULE-refound-04 passa a dizer "sem terminal interativo",
  emenda registrada no PRD da Onda 4. Chamadas HTTP bloqueiam endereços
  internos (F6).
- **Destrava:** a camada "automações no painel" e "jobs de servidor" da decisão
  D2.
- **Depende de:** Ondas 1 e 3; emenda da RULE-refound-04 decidida na rodada 1
  (F3).
- **Perguntas:** 8.

### Onda 5 — Agendamentos inteligentes para clientes

- **Preocupação:** quem usa um app cria agendas em linguagem natural, com limite
  e custo controlados. O cliente da hospedagem não entra aqui: ele é dono de um
  Play hospedado e usa a Onda 4, com limites do plano (F5). O cliente final só
  aciona rotas que o app expõe pelo SDK, nunca uma URL livre (F6).
- **Candidatos:** SDK para o app criar, listar, pausar e excluir agendas em nome
  do próprio cliente (identificador externo + chave de deduplicação); conversão
  de linguagem natural em agenda estruturada, confirmada antes de salvar, com
  prévia das próximas execuções; execuções de IA debitadas da franquia pelo
  gateway; cotas por app, por cliente final e por plano de hospedagem; visão
  agregada no painel com pausa por app ou por cliente; um app de referência para
  provar o SDK.
- **Destrava:** os "infinitos usos" que o dono descreveu.
- **Depende de:** Ondas 1, 2 e 3; `gateway-ia-central` concluída; regra para o
  modo hospedagem dormir quando ocioso (pergunta 11).
- **Perguntas:** 9, 10, 11, 14, 19.

### Onda 6 — Local e online juntos

- **Preocupação:** o mesmo app, instalado no desktop e na VPS, roda as próprias
  agendas em cada instalação, contra os próprios dados (F4). Executor único só
  para apps que declararem estado ou conta externa compartilhados (o mesmo
  número de WhatsApp, a mesma lista de clientes).
- **Candidatos:** declaração de estado compartilhado e executor único para
  esses apps; modo sempre ligado no
  desktop (bandeja, iniciar com o sistema); política de execução perdida no
  desktop; celular enxergando o Play local pelo relay do aioson.com; desktop como
  cabine dos Plays online.
- **Depende de:** Ondas 2 e 3. A sincronização desktop↔online está fora de
  escopo no PRD original (`prd-aioson-play-online.md:55`) e precisa ser reaberta
  de forma explícita.
- **Perguntas:** 3, 13.

### Onda 7 — Agentes com ferramentas (pesquisa)

- **Preocupação:** execuções de IA de vários passos que usam ferramentas e
  conectores, como as Routines.
- **Estado:** fora do recorte imediato. O gateway não tem tool use nem streaming,
  e o desktop recusou rodar harnesses de IA no host remoto. Fica registrada para
  quando a Onda 5 provar valor.
- **Perguntas:** 15.

## Risks

**Valor**
- Agendas declaradas pelo app têm demanda comprovada (atendimento e Business
  Kit). Automações do dono e agendamentos inteligentes do cliente final não têm
  nenhuma evidência de uso além da intuição do dono; nenhum cliente foi ouvido.
  Briefing de uma voz só: a viabilidade técnica das ondas 4 a 6 precisa de
  segunda voz durante o enriquecimento do PRD (@product deve consultar @sheldon
  sobre o motor e o modelo de cota).
- Se cada app continuar resolvendo agendamento por conta própria (o atendimento
  já tem `queue-worker.ts`), o motor central pode virar uma segunda forma de
  fazer a mesma coisa.

**Usabilidade**
- Expressão cron confunde quem não é dev. A Onda 5 depende de linguagem natural
  com prévia das próximas execuções; o banco grava UTC (decisão pré-fechada) e a
  tela precisa mostrar o fuso de quem criou.
- Aprovação no celular só funciona se couber em um toque com contexto
  suficiente; uma notificação vaga vira aprovação às cegas.
- Push web no iPhone só funciona com o painel instalado na tela inicial; o fluxo
  de instalação precisa ser ensinado (pergunta 12).

**Viabilidade técnica**
- Modo hospedagem: o contêiner do cliente não tem crontab do host. A batida dos
  tenants precisa vir do operador (o reconciliador de 60 s é o ponto natural).
- Desktop em Windows e macOS não tem cron do Linux e só roda com a janela
  aberta; a Onda 6 exige um modo sempre ligado que hoje não existe.
- Fila no banco com várias execuções concorrentes depende de trava de linha
  (`SKIP LOCKED` exige MariaDB 10.6+ ou MySQL 8); a versão mínima suportada pelo
  instalador precisa ser conferida.
- Workers sem porta exigem mudar o wrapper do PM2, que hoje espera a porta abrir.
- Limite de 512 MB por app (decisão pré-fechada) e VPS pequenas: muitas
  execuções simultâneas disputam memória com os sites.
- Push web exige HTTPS; painéis que caíram no modo só-HTTP (decisão pré-fechada
  de fallback) não recebem push.
- WhatsApp oficial exige verificação de negócio na Meta e modelos aprovados; o
  caminho por QR (não oficial) arrisca banimento do número.

**Viabilidade de negócio, segurança e foco**
- Jobs de servidor executam comando no host: uma sessão roubada do painel vira
  execução de código. A rodada 1 limitou a comandos de uma lista permitida, com
  usuário sem privilégio, 2FA ao criar ou editar e auditoria (F3).
- Aprovar por mensagem de Telegram ou WhatsApp confia no canal, não numa prova
  criptográfica (contraste com o CIBA da Auth0 na pesquisa).
- Cliente final criando agendas de IA sem limite queima a franquia do dono do app
  no gateway; sem cota por cliente, um usuário esgota a conta de todos.
- Rota do app chamada pelo motor recebe dado que pode vir de terceiros (agenda
  criada por cliente final); o padrão de mercado trata esse conteúdo como entrada
  não confiável.
- Requisição forjada a partir da VPS (SSRF): automações e agendas com alvo HTTP
  rodam ao lado da API de administração do Caddy em `127.0.0.1:2019`
  (`apps/core/src/caddy/admin-client.ts:80`) e do core em `127.0.0.1:5181`. Uma
  agenda que aponte para o Caddy reconfigura o proxy de todos os apps. Restrição
  para o PRD (F6): alvos HTTP bloqueiam loopback, faixas privadas e endereços de
  metadados de nuvem, exceto a porta do próprio app; o cliente final nunca
  informa URL livre.
- Foco: a refundação está com QA reprovado, `project-deploy-channel` também, e o
  gateway está na fase 1 de 4. Abrir sete ondas ao mesmo tempo dilui a entrega
  (pergunta 17). Mitigação decidida na rodada 1: planejar já e implementar
  depois de os QAs abertos fecharem (F11).

**Custo de não fazer**
- O atendimento não processa a fila numa VPS e o Business Kit não esvazia o
  outbox: os dois apps-âncora do ecossistema funcionam pela metade fora do
  Vercel.
- Um domínio que caiu para só-HTTP não recebe a retentativa prometida pela
  decisão pré-fechada, porque o agendador não liga no boot.
- Deploy, instalação e backup continuam perdidos a cada reinício.
- O dono continua descobrindo falhas por acaso.
- Com Anthropic e OpenAI normalizando agentes agendados, um Play sem relógio
  parece estático justamente para o público que usa IA para criar apps.

## Identified gaps

### G1 — Trabalho de fundo durável
- **Hoje:** 2 laços internos ligam no boot, 2 nunca ligam; 0 tarefas sobrevivem
  a um reinício do core; nenhuma batida externa.
- **Desejado:** toda tarefa do sistema e dos apps registrada no banco e retomada
  depois de reinício; batida a cada 60 s visível no painel.
- **Medir:** tempo entre o core voltar e a primeira execução pendente rodar;
  execuções perdidas por reinício (meta zero).

### G2 — Contrato de trabalho de fundo do app
- **Hoje:** 0 campos de agenda, fila ou worker no manifest v2; worker com
  `supervised: false`.
- **Desejado:** o atendimento roda `/api/cron/process-queue` a cada minuto numa
  VPS sem `vercel.json`, e o worker do WhatsApp por QR fica de pé com o PWA
  fechado.
- **Medir:** atraso entre o minuto agendado e o início da execução.

### G3 — Avisos para fora da máquina
- **Hoje:** 0 canais de aviso no Play Online.
- **Desejado:** falha de execução, deploy, certificado ou crash-loop chega ao
  celular do dono.
- **Medir:** tempo entre o evento e a entrega do aviso (meta a definir pelo
  @product).

### G4 — Painel no celular
- **Hoje:** barra lateral fixa, sem quebra a 360 px; sem PWA.
- **Desejado:** saúde, execuções e aprovações usáveis a 360 px com alvos de toque
  de 44 px; painel instalável.

### G5 — Desktop
- **Hoje:** cron só com intervalo ou horário fixo em UTC, estado em memória, só
  com a janela aberta.
- **Desejado:** a mesma declaração do manifest roda no desktop, com política de
  execução perdida explícita.

### G6 — Cotas
- **Hoje:** a única cota é a franquia de IA por (conta, app) no gateway.
- **Desejado:** limites de quantidade de agendas, intervalo mínimo, concorrência
  e orçamento de IA por app, por cliente final e por plano de hospedagem.

### G7 — Autoridade visual das telas novas
- **Hoje:** a identidade existe (`.aioson/context/identity.md`, Design-DNA Tinta
  & Ouro, oito peles da `painel-peles`), mas nenhuma das telas novas (execuções,
  automações, aprovações, avisos, versão de celular) tem protótipo, e o shell
  mobile foi adiado sem dono.
- **Rota (F10):** protótipo conduzido pelo @refiner antes da aprovação, com as
  telas do primeiro PRD (Execuções, Agendas e Workers do app, saúde do
  marca-passo) mais a tela "Precisa de você" no celular, partindo da identidade
  existente. As telas das ondas 3 a 5 ganham protótipo no ciclo delas.
- **Para o PRD:** os estados de cada tela (vazia, falhou, pulada, esperando
  aprovação, cota estourada, só-HTTP sem push) precisam virar critérios de aceite
  observáveis, não parágrafos.

### G8 — Agentes
- **Hoje:** o gateway atende `generate`, `embed` e `memory`; não há tool use,
  streaming nem laço de agente.
- **Desejado:** fora do recorte imediato (Onda 7).

### G9 — Retenção do histórico de execuções
- **Hoje:** não decidida; o registro de execução é imutável e cresce sem fim.
- **Desejado:** prazo de retenção definido pelo @product no primeiro PRD;
  padrão sugerido de 90 dias, como a auditoria, com prazo menor possível para
  execuções de cliente final (F9).
- **Medir:** linhas de execução por mês por app numa VPS pequena.

## Sources

Artefatos consultados nesta sessão (leitura dirigida, salvo indicado):

- Código do `aioson-play-online` (levantamento delegado, somente leitura):
  `apps/core/src/api/server-boot.ts`, `apps/core/src/api/services.ts`,
  `apps/core/src/audit/retention-cron.ts`, `apps/core/src/cert-jobs/{scheduler,cert-watcher,policy}.ts`,
  `apps/core/src/deploy-queue/queue.ts`, `apps/core/src/install-wizard/wizard-router.ts`,
  `apps/core/src/api/routers/{apps,databases,certs}.ts`, `apps/core/src/pm2-wrapper/{ecosystem-builder,wrapper,crash-policy}.ts`,
  `apps/core/prisma/schema.prisma`, `apps/core/src/api/server.ts`,
  `packages/shared/src/manifest/schema-v2.ts`, `apps/hosting/src/llm/gateway.ts`,
  `apps/hosting/src/reconciler.ts`, `apps/panel/lib/nav-items.ts`,
  `apps/panel/components/features/{LiveLogPane,ShellLayout,Sidebar}.tsx`,
  `scripts/install.sh`.
- Código e documentos do `aioson-play` desktop (levantamento delegado, somente
  leitura): `src-tauri/src/{integrations,bus,lib,process_supervisor,sync_relay}.rs`,
  `src/services/notifications.ts`, `src-tauri/deploy-templates/node-pm2.json`,
  `.aioson/docs/integrations/ai-app-integration.md`,
  `.aioson/briefings/play-live-copilot/briefings.md`.
- Planejamento deste repositório: `.aioson/docs/integrations/ecossistema-play-online.md`
  (§6, §7, §9), `researchs/play-online-gap-audit-2026/summary.md` (§5),
  `.aioson/context/prd-play-online-refoundation.md` (RULE-refound-01, RULE-refound-04),
  `.aioson/context/prd-painel-peles.md` (`CAP-pp-mobile-shell`),
  `.aioson/context/done/play-online-cloud/prd-play-online-cloud.md` (`CAP-cloud-idle-sleep`),
  `.aioson/context/prd-gateway-ia-central.md` (título e escopo),
  `.aioson/context/spec-aioson-play-online.md:290`,
  `.aioson/context/requirements-aioson-play-online.md:512`,
  `.aioson/context/architecture-aioson-play-online.md:319,1325`,
  `.aioson/plans/aioson-play-online/manifest.md` (decisões pré-fechadas),
  `.aioson/briefings/play-online-studio/briefings.md` (rascunho, Fase D fora do MVP).
- Pesquisa web (01/out/2026, 4 buscas, páginas oficiais abertas), persistida em
  `researchs/agent-scheduling-2026/summary.md`: code.claude.com (routines,
  desktop-scheduled-tasks, remote-control, whats-new 2026-w16), learn.chatgpt.com
  (automations, cloud), trigger.dev, docs.n8n.io, windmill.dev,
  developers.cloudflare.com (agents schedule e human-in-the-loop), inngest.com,
  docs.temporal.io, auth0.com. Duas páginas da OpenAI retornaram 403 e não
  sustentam nenhuma afirmação.

### Source Inventory

Nenhum pack de `plans/` foi usado (`source_plans` é só a conversa). Os SHA-256
abaixo foram calculados com `sha256sum` sobre os arquivos no disco em 01/out/2026;
`briefing:sources` só emite `fingerprint` para packs de diretório.

| SRC | Path | Type | Role | Fingerprint | Purpose | Usage |
|---|---|---|---|---|---|---|
| SRC-01 | researchs/agent-scheduling-2026/summary.md | research | market baseline | sha256:acdaa4e23f5895c841a28a6a4fd1f2cc2acc0222709f89a501300b610b55371a | padrões de agendamento, fila, aprovação e celular em 2026; alimenta Context, Proposed solution, Risks e as opções | consulted |
| SRC-02 | researchs/play-online-gap-audit-2026/summary.md | research | prior decision | sha256:1300fc2c3ae6040c14ee3fbd544f17741d642a912042000300df43674bf4fee0 | exclusão "cron para o usuário" (R1-C-2) e o que importa (R1-C-1); revogada em parte pela D2 | consulted |

O mapa do ecossistema (`.aioson/docs/integrations/ecossistema-play-online.md`,
`sha256:95c2fe55e0ed9c63e4e542f0901828188da531cb73620a822540758bb1898a9a` em
01/out) foi consultado nas §6, §7 e §9, mas fica fora do inventário porque o
inventário só aceita arquivos sob `plans/` ou `researchs/`.

### Source Promise Map

| PROM | Resumo | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | O Play Online instalado numa VPS roda apps criados no local como sites, sistemas e SaaS | conversa direta (dono, 01/out/2026) | mensagem de ativação, "apps criados no local possam rodar online como sites, sistemas, saas" | base já entregue pelo plano fasado; ponto de partida, não escopo novo | not_applicable |
| PROM-02 | O mesmo app roda no Play local e no Play Online | conversa direta (dono, 01/out/2026) | mensagem de ativação, "apps implementando tanto no play local" | contrato único de trabalho de fundo (Onda 2) e executor único (Onda 6) | required |
| PROM-03 | O dono monitora o Play pelo celular | conversa direta (dono, 01/out/2026) + D3 | mensagem de ativação, "podendo ser monitorado pelo mobile"; resposta à pergunta "Celular" | painel instalável com push e Telegram/WhatsApp (Onda 3); Play local visível (Onda 6) | required |
| PROM-04 | O Play Online oferece opções de cron | conversa direta (dono, 01/out/2026) | mensagem de ativação, "play online com opções de cron" | agendas do sistema, do app, do dono e do cliente sobre um motor só (Ondas 1, 2, 4, 5) | required |
| PROM-05 | Filas de processamento | conversa direta (dono, 01/out/2026) | mensagem de ativação, "imagine fila de processamentos" | fila durável no banco (Onda 1) e filas/workers do app (Onda 2) | required |
| PROM-06 | Clientes criam agendamentos inteligentes com infinitos usos | conversa direta (dono, 01/out/2026) + D1 | mensagem de ativação, "clientes poderiam criar agendamentos inteligentes com infinitos usos"; resposta à pergunta "Cliente" | três públicos: usuário final e cliente da hospedagem (Onda 5), dono (Onda 4) | required |
| PROM-07 | O cron do próprio Linux mantém o Play vivo | conversa direta (dono, 01/out/2026) | mensagem de ativação, "usando o cron do próprio linux para manter todo o sistema do play vivo" | marca-passo de uma batida por minuto com fila no banco (Onda 1); interpretação aberta na pergunta 5 | required |
| PROM-08 | Preparar o Play para o futuro dos agentes que as empresas de IA estão lançando | conversa direta (dono, 01/out/2026) | mensagem de ativação, "lançamentos de anthropic, openai" e "ficar preparado para o futuro" | padrões de mercado aplicados nas Ondas 1 a 5; agentes com ferramentas em pesquisa (Onda 7) | deferred |
| PROM-09 | Criar quantos planos e passadas forem necessários | conversa direta (dono, 01/out/2026) + D4 | mensagem de ativação, "quantidade de planos e passadas que forem necessárias"; resposta à pergunta "Escopo" | guarda-chuva com sete ondas; cada onda vira feature com PRD e plano próprios | required |
| PROM-10 | Fronteira com todas as camadas: capacidade do app, automações no painel e jobs genéricos de servidor | conversa direta (dono, 01/out/2026), decisão D2 | resposta "Todas as opções" à pergunta "Fronteira" | revoga R1-C-2 em parte; jobs de servidor dependem da pergunta 1 | required |
| PROM-11 | Canais de celular: painel instalável com push, Telegram/WhatsApp e Play local visível; sem app nativo | conversa direta (dono, 01/out/2026), decisão D3 | resposta à pergunta "Celular" | app nativo fora do recorte | required |

## Open questions

1. [decision-required] Os jobs genéricos de servidor (D2) executam comando sem
   terminal interativo. Eles cabem em RULE-refound-04 ("o painel não embute
   IDE/terminal de desenvolvimento") ou a regra precisa ser emendada, e quem
   registra a revogação parcial do congelamento do PaaS na refundação?
   - Resolvida na rodada 1 (F3): comandos não interativos de uma lista
     permitida, usuário sem privilégio, limites, 2FA e auditoria, no espírito
     dos jobs e filas do Laravel; a regra passa a dizer "sem terminal
     interativo", emenda escrita pelo @product no PRD da Onda 4.
2. [decision-required] D-eco-4: como o manifest declara agendas, filas e workers:
   campos novos no schema v2, bloco `platform` em pass-through ou só
   documentação?
   - Dono: @product com segunda voz do @architect. Caminho: decidir antes do PRD
     da Onda 2, porque o segundo app já depende disso.
3. [decision-required] Para apps que compartilham estado ou conta externa entre
   desktop e VPS, quem executa a agenda: só a VPS, quem estiver de pé (com trava
   de executor) ou o dono escolhe por agenda? No caso comum cada instalação roda
   as suas (F4).
   - Dono: o dono. Caminho: escolher antes do PRD da Onda 6.
4. [decision-required] WhatsApp por qual caminho: API oficial da Meta (exige
   verificação e modelos aprovados), provedor como Twilio, ou QR não oficial como
   o atendimento usa (risco de banimento)?
   - Dono: o dono. Caminho: comparar custo e risco no PRD da Onda 3; Telegram e
     push podem sair primeiro.
5. [research-able] O marca-passo usa o cron do sistema ou um timer do systemd? O
   instalador já usa systemd; imagens mínimas e o catálogo da Hostinger podem não
   trazer `cron`. A leitura "uma batida por minuto, lista no banco" foi
   confirmada pelo dono na rodada 1 (F1), no modelo `schedule:run` do Laravel.
   - Dono: @architect. Caminho: conferir as imagens suportadas pelo
     `install.sh`.
6. [decision-required] Granularidade mínima: 1 minuto (o que o cron dá e o que o
   atendimento precisa) basta, ou alguma agenda exige segundos (o que obriga a um
   laço interno além da batida)?
   - Dono: @product. Default proposto: 1 minuto.
7. [decision-required] Política padrão para execução perdida (pular, recuperar
   uma vez, rodar todas) e para sobreposição (pular, enfileirar, cancelar a
   anterior).
   - Dono: @product. Default proposto: recuperar uma vez e pular sobreposição,
     configurável por agenda.
8. [decision-required] Jobs de servidor rodam como qual usuário Linux, com que
   limite de tempo e memória? A lista de comandos permitidos e o 2FA ao criar ou
   editar já foram decididos na rodada 1 (F3).
   - Dono: o dono, com revisão do @pentester no PRD da Onda 4.
9. [decision-required] Cotas padrão por camada: o dono tem limite? Quantas
   agendas e qual intervalo mínimo por app, por cliente final e por plano de
   hospedagem? Cota de hospedagem é cobrada pelo aioson.com?
   - Dono: o dono. Caminho: tabela de cotas no PRD da Onda 5.
10. [research-able] Quem paga a IA de um agendamento inteligente (dono do app ou
    cliente final) e por qual operação do gateway passa a conversão de linguagem
    natural em agenda?
    - Dono: @product com a feature `gateway-ia-central`. Caminho: ler o ledger
      por (conta, app) e RULE-gic-14 quando o gateway fechar.
11. [decision-required] Modo hospedagem: um tenant com agenda ativa nunca dorme,
    ou o operador acorda o tenant na hora da agenda (`CAP-cloud-idle-sleep`
    adiado)?
    - Dono: o dono. Caminho: decidir antes do PRD da Onda 5.
12. [testable] O push web funciona no iPhone e no Android com o painel instalado
    na tela inicial, a partir do domínio do dono?
    - Dono: design + dev. Caminho: protótipo com service worker e um aviso de
      teste, 1 a 2 dias.
13. [research-able] O relay SSE do aioson.com que o desktop já usa para
    sincronizar aguenta status e aprovações do Play local para o celular, e o que
    falta para o desktop ficar ligado (bandeja, iniciar com o sistema)?
    - Dono: @architect do desktop. Caminho: ler `src-tauri/src/sync_relay.rs` e o
      protocolo de sync no repositório do desktop.
14. [decision-required] Qual app prova o SDK de agendamentos para clientes: um
    app próprio de referência no Catálogo ou o atendimento?
    - Dono: o dono.
15. [out-of-scope] Agentes de vários passos com ferramentas (Onda 7). Parqueado
    até o gateway ganhar tool use e a Onda 5 provar valor.
16. [out-of-scope] App nativo Android/iOS. Não escolhido em 01/out.
17. [decision-required] Prioridade frente ao que está aberto: a refundação está
    com QA reprovado, `project-deploy-channel` também, e o gateway está na fase 1
    de 4. A Onda 1 começa já, ou depois de fechar esses?
    - Resolvida na rodada 1 (F11): planejar já (PRD e plano das Ondas 1 e 2);
      implementar depois de a refundação e o `project-deploy-channel` fecharem
      o QA.
18. [out-of-scope] E-mail como canal de aviso. Não escolhido em 01/out; a
    "Conexão SMTP do operador" segue como recomendação do mapa do ecossistema
    (§7).
19. [testable] Usuários finais criariam agendas por conta própria? Hoje não há
    nenhuma evidência além da intuição do dono.
    - Dono: o dono com o @product. Caminho: conversar com 3 a 5 clientes do
      atendimento ou de outro app publicado, mostrando duas agendas de exemplo
      em linguagem natural, antes do PRD da Onda 5.

## Additional files

- `solution-options.md`: cinco formatos de motor comparados, com a Opção A
  recomendada e o mapa de objetos dela.
- `expansion-scout.md`: mapa de possibilidades, mapa da superfície de gestão de
  cada objeto (agenda, execução, fila, worker, automação, job de servidor, canal,
  aprovação, cota) e o recorte provável de cada onda.
