---
feature: vps-app-databases
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: .aioson/briefings/vps-app-databases/prototype.html
prototype_status: current
prototype_feature: vps-app-databases
identity: .aioson/context/identity.md
identity_status: project
---

# PRD: o dono da VPS vê, corrige, copia e restaura o banco de cada app, sem porta aberta na internet

## Vision

Numa VPS com o motor Docker, todo app que usa banco grava os dados num banco que vive num contêiner
só dele, sem porta publicada. Isso vale para o app publicado pelo Play Desktop e para o app instalado
pelo painel, do Catálogo ou do Repositório. Hoje esse banco é invisível. Depois desta feature, o dono abre
o banco do app de três jeitos:

- pela Bancada do painel;
- pelo gerenciador de bancos do Play no computador;
- por um programa como o DBeaver.

Em nenhum deles o banco fica alcançável pela internet, e nenhum processo fica rodando à toa numa VPS
de 1 GB. O dono também faz, baixa e restaura cópias do banco. A página Serviços passa a dizer o que
de fato roda numa VPS Docker e o que é da plataforma.

O que torna isto mais que "um cliente SQL no painel" é a faixa de alcance de cada banco: a internet
fica sempre fechada, a Bancada entra por dentro da VPS e o Play entra por um túnel que só existe
enquanto ele está aberto. A credencial que sai para fora é sempre limitada àquele banco.

## Problem and users

**Pessoa dona da VPS** (leiga; publica apps pelo Play Desktop). Também quem dá suporte a ela e o
próprio dono do produto ao testar.

**JTBD:** quando meu app está no ar e algo parece errado nos dados (um cadastro sumiu, um campo veio
vazio, quero conferir o que o app gravou), quero ver e corrigir o banco desse app do jeito que eu já
sei, pelo painel, pelo gerenciador de bancos do Play ou pelo programa que eu uso, sem depender de
SSH, linha de comando ou de alguém que entenda de Docker.

**Evidência observada em 01/12/2026** (VPS Locaweb de 1 GB, Ubuntu 24.04, Play Online v0.1.0-rc.3 no
motor Docker, app "Teste CRUD" com PostgreSQL publicado pelo "Do Play"; SRC-001): nenhuma das três
portas de entrada chega ao banco; "Baixar dump" aponta para o banco errado; Serviços manda rodar um
instalador inútil e não explica o MariaDB da plataforma; não há restauração, e a cópia da remoção fica
presa no disco.

**Contorno atual:** nenhum que um leigo consiga fazer (SSH como root, `docker exec … psql`, ou ler a
senha no `.env` do app).

**Custo de não fazer:** o primeiro app real em produção fica sem suporte aos dados.

## Decisões do dono

Todas vieram da rodada 1 de refinamento, aplicada e vinculante; a tabela "Decisões aprovadas na
revisão" abaixo liga cada uma ao seu PROM, CAP e AC. A decisão de alcance (F1) depende da prova da
Open question 1.

As alternativas recusadas e o motivo de cada uma estão em
`.aioson/briefings/vps-app-databases/solution-options.md` e no arquivo da rodada 1.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-vad-catalog | A Bancada lista o banco de cada app do motor Docker com o app dono, o motor, a versão, o tamanho e o estado. O banco da plataforma fica de fora, com uma frase que diz por quê | Dono abre Dados › Bancada | required | PROM-01, PROM-09; o catálogo descarta hoje os bancos `container`, que no motor Docker nascem por qualquer canal (Do Play, Catálogo, Repositório) |
| CAP-vad-reach | O painel e o túnel do Play chegam ao banco de um app sem publicar porta, sem recriar contêiner e sem deixar processo residente | Toda abertura de banco pela Bancada ou pelo Play | required | PROM-10, PROM-13; F1 |
| CAP-vad-workbench-user | Cada banco ganha, na primeira abertura, um usuário limitado a ele, com leitura e escrita, que a Bancada, o Play e os programas de fora usam. O dono troca a senha dele, e ele some com o app | Primeira abertura; "Trocar senha"; remoção do app | required | PROM-11, PROM-12; F3, F5, F11 |
| CAP-vad-workbench-session | No banco de um app, a Bancada entrega o que a `bancos-gerenciados` já entrega: árvore, consultas, edição de células, lacre de escrita de 10 minutos, consultas salvas e limites de resultado | Dono consulta ou corrige dados | required | PROM-02 |
| CAP-vad-app-credential | O dono vê uma vez o usuário e a senha que o app usa, depois de confirmar com o autenticador ou a senha, com aviso quando é o administrador do banco | Dono pede "Mostrar credencial do app" | required | PROM-04; F4 |
| CAP-vad-pg-owner-split | Um app novo com PostgreSQL nasce com o dono do servidor separado do usuário do app, e a senha do dono do servidor nunca é mostrada | Primeira publicação ou instalação de um app com PostgreSQL, por qualquer canal | required | PROM-11; F4 |
| CAP-vad-copies | O dono faz, lista e baixa cópias do banco do app, feitas dentro do contêiner certo. O cartão do banco no app mostra a origem certa e abre a Bancada | Dono pede uma cópia; abre o cartão do banco no app | required | PROM-03; defeitos de `dumpTargets` e do cartão |
| CAP-vad-removed-copies | A cópia feita ao remover um app aparece numa lista própria, fica guardada até o dono apagar e pode ser baixada pelo painel e pelo túnel | Remoção de um app; dono abre a lista | required | PROM-03; F6 |
| CAP-vad-restore | O dono restaura o banco de um app a partir de uma cópia feita pelo Play, com uma cópia automática antes, o app e os workers dele parados durante a troca e confirmação forte | Dono pede "Restaurar" | required | PROM-03; F7 |
| CAP-vad-services-docker | Numa VPS com o motor Docker, a página Serviços mostra a plataforma e cada app com o contêiner, os workers, o banco e o Redis, com estado e memória lidos na hora, e explica o banco da plataforma e por que o Auth não está no ar | Dono abre Serviços | required | PROM-08, PROM-09; F8, F10 |
| CAP-vad-tunnel-api | A API do túnel dá ao Play Desktop o que ele precisa para abrir o banco e baixar cópias: campos novos em `GET /data`, pedir acesso, listar, fazer e baixar cópias, inclusive as de apps removidos, com códigos de erro próprios | Play Desktop pelo túnel | required | PROM-05, PROM-06, PROM-17; F2, F6, F13 |
| CAP-vad-contract | O contrato com o Play Desktop fica versionado aqui, igual ao original, e recebe só acréscimos mais a exceção do §7, com o mesmo texto nos dois repositórios | Antes da release que muda a API | required | PROM-15, PROM-20; F2, F12, F14 |

### Ordem de entrega (F9)

Uma feature, três fatias verticais nessa ordem. A ordem fina dentro de cada fatia é do `@planner`.

1. **Fatia 1:** CAP-vad-reach, CAP-vad-catalog, CAP-vad-workbench-user, CAP-vad-workbench-session,
   CAP-vad-app-credential, CAP-vad-pg-owner-split, CAP-vad-copies, CAP-vad-removed-copies,
   CAP-vad-tunnel-api e CAP-vad-contract.
2. **Fatia 2:** CAP-vad-services-docker.
3. **Fatia 3:** CAP-vad-restore.

### Repositório de cada critério (`target_repo`)

Todo `AC-vad-*` deste PRD tem `target_repo: C:\dev\aioson-play-online`. O texto do contrato (§4, §6,
§7 e §8) é o único item que existe igual nos dois repositórios (AC-vad-30). O lado do Play Desktop
(botões em "Bancos e dados", encaminhamento `ssh -L` por banco, ciclo de vida do acesso, alvo de banco
"VPS" no gerenciador, mensagens dos códigos) tem `target_repo: C:\dev\aioson-play` e vira feature
própria lá depois do contrato aprovado (PROM-07).

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-vad-catalog / AC-vad-01, AC-vad-02 | SRC-001 "O que a pessoa precisa conseguir", item 1 |
| PROM-02 | required | CAP-vad-workbench-session / AC-vad-08, AC-vad-09 | SRC-001 item 1; reuso da `bancos-gerenciados` |
| PROM-03 | required | CAP-vad-copies, CAP-vad-removed-copies, CAP-vad-restore / AC-vad-14, AC-vad-15, AC-vad-17, AC-vad-18, AC-vad-19, AC-vad-20, AC-vad-21 | SRC-001 item 1; F6, F7 |
| PROM-04 | required | CAP-vad-app-credential / AC-vad-10, AC-vad-11 | SRC-001 item 1; F4 |
| PROM-05 | required | CAP-vad-tunnel-api / AC-vad-26, AC-vad-27 | SRC-001 item 2. Aqui entram o contrato e a API; o botão "Abrir no Bancos" é do `aioson-play` (PROM-07) |
| PROM-06 | required | CAP-vad-tunnel-api / AC-vad-26, AC-vad-28 | SRC-001 item 2. A API entrega endereço, usuário e senha; "Usar em outro programa" é do `aioson-play` |
| PROM-07 | deferred | — | SRC-001 "Fora deste briefing", item 2: a implementação no Play Desktop vira feature própria no `aioson-play` depois do contrato aprovado. Decisão do usuário registrada no próprio pedido |
| PROM-08 | required | CAP-vad-services-docker / AC-vad-22, AC-vad-23 | SRC-001 item 3; F8, F10 |
| PROM-09 | required | CAP-vad-catalog, CAP-vad-services-docker / AC-vad-02, AC-vad-24 | SRC-001 "O que o teste mostrou", item 3 |
| PROM-10 | required | CAP-vad-reach / AC-vad-04, AC-vad-05 | SRC-001 "Regras que não mudam", item 1; RULE-vad-01 |
| PROM-11 | required | CAP-vad-workbench-user, CAP-vad-pg-owner-split / AC-vad-06, AC-vad-07, AC-vad-13, AC-vad-27 | SRC-001 "Regras que não mudam", item 2; RULE-vad-02 |
| PROM-12 | required | CAP-vad-workbench-user, CAP-vad-tunnel-api / AC-vad-06, AC-vad-29 | SRC-001 "Regras que não mudam", item 3; F11; RULE-vad-03 |
| PROM-13 | required | CAP-vad-reach / AC-vad-05 | SRC-001 "Regras que não mudam", item 4; RULE-vad-04 |
| PROM-14 | required | CAP-vad-catalog / AC-vad-03 | SRC-001 "Regras que não mudam", item 5; RULE-vad-17 |
| PROM-15 | required | CAP-vad-contract / AC-vad-30, AC-vad-31 | SRC-001 "Regras que não mudam", item 6; SRC-002 linhas 4-6 e 272 |
| PROM-16 | not_applicable | — | Regra de processo para o `@dev` (commit na `main`, sem branch), não comportamento do produto. Decisão do usuário registrada no pedido (SRC-001 "Regras que não mudam", item 7) e mantida pelo briefing aprovado |
| PROM-17 | required | CAP-vad-tunnel-api / AC-vad-26, AC-vad-27, AC-vad-28, AC-vad-29 | SRC-001 "Decisões em aberto", item 5; `target_repo` na seção acima |
| PROM-18 | required | CAP-vad-catalog / AC-vad-32 | Protótipo aprovado e dono desta feature (Prototype contract) |
| PROM-19 | not_applicable | — | O primeiro acesso do Auth é do projeto `aioson-auth` (SRC-001 "Fora deste briefing", item 1). Decisão do usuário registrada no pedido. O estado do Auth em Serviços entra em AC-vad-24 |
| PROM-20 | already-satisfied | CAP-vad-contract / AC-vad-30 | O briefing aprovado entregou opções, recomendação, mapa com arquivo:linha, riscos, protótipo e a mudança no contrato (`contrato.md`); o texto do contrato vira entrega em AC-vad-30 |

### Decisões aprovadas na revisão (rodada 1)

Fonte vinculante: `.aioson/briefings/vps-app-databases/refinement-report.md` (`Status: applied`,
`Approved review authority: binding`, source hash `75890856…`, applied hash `96fcbda4…`, igual ao
`briefings.md` atual), arquivo `refinement-feedback.applied-round1.json`.

| Decisão | Seleção | PROM | CAP / AC |
|---|---|---|---|
| F1 | `reach-container-ip` | PROM-10, PROM-13 | CAP-vad-reach / AC-vad-04, AC-vad-05; Open question 1 |
| F2 | `secret-api-exception` | PROM-05, PROM-06, PROM-12, PROM-15 | CAP-vad-tunnel-api, CAP-vad-contract / AC-vad-27, AC-vad-29, AC-vad-31 |
| F3 | `mysql-app-user-legacy-root-new` | PROM-11, PROM-12 | CAP-vad-workbench-user / AC-vad-07; RULE-vad-07 |
| F4 | `pg-show-with-warning-split-new` | PROM-04, PROM-11 | CAP-vad-app-credential, CAP-vad-pg-owner-split / AC-vad-11, AC-vad-13 |
| F5 | `cred-own-user-rw` | PROM-02, PROM-06, PROM-11 | CAP-vad-workbench-user / AC-vad-06 |
| F6 | `removed-own-list-keep` | PROM-03 | CAP-vad-removed-copies / AC-vad-17, AC-vad-18; RULE-vad-10 |
| F7 | `restore-safe-owner` | PROM-03 | CAP-vad-restore / AC-vad-19, AC-vad-20, AC-vad-21; RULE-vad-08, RULE-vad-09 |
| F8 | `services-engine-view` | PROM-08, PROM-09 | CAP-vad-services-docker / AC-vad-22, AC-vad-25 |
| F9 | `slices-one-feature` | PROM-03, PROM-08 | Ordem de entrega acima |
| F10 | `redis-list-only` (adiado: abrir o Redis pela Bancada) | PROM-08 | CAP-vad-services-docker / AC-vad-23; Deferred |
| F11 | recomendação aceita | PROM-02, PROM-12 | CAP-vad-workbench-user / AC-vad-06; RULE-vad-06 |
| F12 | recomendação aceita | PROM-15 | CAP-vad-contract / AC-vad-31 |
| F13 | recomendação aceita | PROM-12, PROM-17 | CAP-vad-tunnel-api / AC-vad-29, AC-vad-33; RULE-vad-14 |
| F14 | recomendação aceita | PROM-15 | CAP-vad-contract / AC-vad-30 |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-vad-catalog | `apps/core/src/sql-workbench/database-catalog.ts:208`: `recordEntry` devolve `null` para qualquer `kind` fora de `play_server`, `installed_server` e `external`, então nenhum `app_databases.kind='container'` aparece. Essa linha nasce por três caminhos no motor Docker: a publicação "Do Play" (`apps/core/src/play-channel/publish.ts:347`) e, desde a ponte do Play Desktop, a instalação pelo painel e pelo Repositório, que trocam o provisionamento por `DockerLifecycleBacking` (`apps/core/src/docker/lifecycle-backing.ts:18-43,62-68`; ligado em `apps/core/src/api/services.ts:491-506,544`, PostgreSQL 16 ou MySQL 8.4). A tela da Bancada usa os componentes de `apps/panel/components/features/workbench/` | extend | Uma origem nova, "Banco de app (contêiner)", com app dono, motor, versão, tamanho e estado, para o banco de qualquer app do motor Docker, seja qual for o canal que o instalou; o banco da plataforma continua oculto, agora com o motivo à vista |
| CAP-vad-reach | O contêiner `aioson-app-<slug>-db` roda só na rede `aioson-app-<slug>`, sem `-p` (`apps/core/src/docker/app-backing-services.ts:109-123`); a rede é uma ponte comum (`apps/core/src/docker/app-engine.ts:182-188`). Todo contêiner da plataforma, o core e a API do túnel inclusive, roda com `--network host` (`scripts/vps/install-docker-engine.sh:593-598,670,679-690`), e o `daemon.json` continua só com `journald` e `live-restore` (`:523`). O resolvedor só sabe abrir contêiner com porta publicada e cai em `container_unpublished` (`apps/core/src/sql-workbench/connection-resolver.ts:113-115`) | extend | Resolver o endereço interno do contêiner a cada abertura e conectar por ele, sem publicar porta |
| CAP-vad-workbench-user | Os usuários `aioson_wb_*` só nascem no servidor do próprio Play, com `serverKey='play'` fixo (`apps/core/src/sql-workbench/workbench-users.ts:23,55-57`). No PostgreSQL o usuário do app é o `POSTGRES_USER` (superusuário); no MySQL o usuário do app já é limitado ao banco e o root é aleatório e não guardado (`app-backing-services.ts:102-104`). A publicação e a instalação pelo painel passam pelo mesmo `ensureDatabase` (`app-backing-services.ts:79-127`; `lifecycle-backing.ts:62`) | extend | Criar e trocar a senha de um usuário limitado ao banco dentro do contêiner do app; no MySQL existente, usar o usuário do app com "Trocar senha" desligado; no MySQL novo, por qualquer canal, guardar o root cifrado |
| CAP-vad-workbench-session | Árvore, consultas, edição de células, lacre de escrita de 10 minutos (`apps/core/src/sql-workbench/write-grants.ts:5-18`), limites de resultado (`apps/core/src/sql-workbench/result-limits.ts:1-8`) e conexão aberta e fechada por comando (`apps/core/src/sql-workbench/drivers/session.ts:4-7`) já valem para qualquer chave do catálogo | reuse | Nenhum comportamento novo; o mesmo conjunto passa a valer para os bancos de app em contêiner |
| CAP-vad-app-credential | A senha do app só existe no `.env` do app, em texto, modo `0600`, gravado por troca atômica (`apps/core/src/lifecycle/runners/env-writer.ts:16-22`), e é relida por `docker inspect` (`app-backing-services.ts:96`). Os padrões de reautenticação e de senha mostrada uma vez existem em `apps/panel/components/features/workbench/ReauthDialog.tsx` e `ServerUsersPanel.tsx:345-384` | extend | "Mostrar credencial do app" com confirmação, aviso de administrador no PostgreSQL e linha de auditoria sem o valor |
| CAP-vad-pg-owner-split | A publicação e a instalação pelo painel (Catálogo e Repositório) criam o banco pelo mesmo `ensureDatabase`, com `POSTGRES_USER` igual ao usuário do app (`apps/core/src/docker/app-backing-services.ts:101-103`; `apps/core/src/docker/lifecycle-backing.ts:62`) | extend | Nos apps novos, de qualquer canal, criar o dono do servidor separado do usuário que vai no `DATABASE_URL`; os apps existentes não mudam |
| CAP-vad-copies | O serviço de dumps grava em `<installRoot>/dumps`, guarda 7 dias e abre download por 15 minutos (`apps/core/src/dumps/dump-service.ts:11-21,141-152`; `apps/core/src/dumps/download-route.ts:8-12`). Para uma linha `app_databases` que não seja `external` nem `installed_server`, `dumpTargets` manda o dump para o servidor do Play (`apps/core/src/app-database/app-database-service.ts:779`). O cartão do banco trata `container` como `play_server` (`app-database-service.ts:969-973`). A trava de operação da VPS é uma só para publicar, instalar, atualizar, remover e limpar imagens (`apps/core/src/operations/operation-store.ts:20`); a limpeza de imagens roda como tarefa do sistema (`apps/core/src/api/services.ts:755-768`), e a recusa já sabe qual operação segura a trava (`operation-store.ts:234`) | extend | Dump dentro do contêiner do app, cartão com a origem certa e a chave que o catálogo conhece, conferência de espaço e de memória antes de copiar; a cópia entra na mesma trava e, recusada, diz qual operação está em andamento |
| CAP-vad-removed-copies | Remover um app no motor Docker, pelo Play ou pelo painel e de qualquer canal (`apps/core/src/play-channel/panel-actions.ts:41-58`), copia para uma pasta `<stateDir>/backups/<slug>-XXXXXX` de nome aleatório, sem data (`apps/core/src/play-channel/remove.ts:92`): o banco como `database.sql`, o Redis como `redis.rdb` e o SQLite como `sqlite.tar` com os arquivos `-wal` e `-journal` (`remove.ts:149,158,179`). Um recibo `removal-backup.json` deixa a remoção ser retomada sem copiar de novo (`remove.ts:77-110`). `backup_path` é o arquivo quando só há um e a pasta quando há mais (`remove.ts:100`), e sai pela API (`apps/core/src/play-api/routes/apps.ts:44-46`). As remoções anteriores a esta mudança gravaram `<slug>-<data ISO>` com `<banco>.sql`. O painel mostra o caminho cru na VPS depois da remoção (`apps/panel/lib/uninstall-notice.ts:16-37`; `apps/panel/i18n/messages/pt-BR.json:536`), e o modal só avisa da cópia para apps "Do Play" (`apps/core/src/api/routers/apps.ts:232-237`). Não há lista nem download, e a pasta não tem prazo | extend | Lista "Cópias de apps removidos" que reconhece as duas formas de pasta e tira a data da própria cópia, não do nome; download pelo painel e pelo túnel; apagar só pelo dono; nunca apagar sozinha; o aviso do modal e a mensagem depois da remoção apontam para a lista em vez do caminho na VPS, para qualquer app do motor Docker |
| CAP-vad-restore | Não existe restauração em nenhum dos dois repositórios; há só comentários em `apps/core/src/dumps/sql-dump.ts:14,17`. Um app do motor Docker pode ter workers, cada um num contêiner próprio na rede do app (`apps/core/src/docker/worker-engine.ts:36-48`), e parar o app pelo Play já para os workers antes e os liga depois (`apps/core/src/play-channel/apps-view.ts:80-95`) | new | Restaurar de uma cópia do Play com cópia automática antes, o app e os workers dele parados (nenhum processo do app escreve no banco durante a troca), confirmação forte e volta ao estado anterior se falhar. O serviço de dumps foi inspecionado: ele só sabe gravar e baixar |
| CAP-vad-services-docker | A página Serviços mostra os servidores `apt` + `systemd` (`apps/core/src/db-servers/systemd.ts:14-17,37`) e a frase `services.servers.form.legacy` (`apps/panel/i18n/messages/pt-BR.json:736`) quando `installForm` vale `legacy_vps` (`apps/panel/components/features/services/DatabaseServersSection.tsx:56-58`), o que sempre acontece no Docker (`apps/core/src/db-servers/install-form.ts:13-16`). O motor é conhecido por `AIOSON_RUNTIME_ENGINE` (`apps/core/src/cli/config.ts:66,81-85`). O Auth é lido por `/health` e `/ready` (`apps/core/src/auth-service/monitor.ts:179-200,294`). No motor Docker, cada contêiner de um app leva o rótulo `aioson.app=<slug>` e um papel: o app, `database`, `redis` ou `worker`, este com limite de memória próprio (`apps/core/src/docker/app-backing-services.ts:116-117`; `apps/core/src/docker/worker-engine.ts:41-45`). A plataforma tem `aioson-db`, `aioson-proxy`, `aioson-core`, `aioson-play-api`, `aioson-panel` (`scripts/vps/install-docker-engine.sh:636-694`), mais `aioson-auth` e `aioson-portal`, que o core cria quando o dono escolhe o endereço (`apps/core/src/caddy/platform-addresses.ts:33-34`) | extend | Visão própria quando o motor é Docker: plataforma (com a API do túnel) e apps (com os workers de cada um), memória lida na hora, Auth com o motivo, banco da plataforma explicado, sem a seção de servidores nem o conselho do `install.sh`. A visão atual continua onde o motor não é Docker |
| CAP-vad-tunnel-api | A API escuta em `127.0.0.1:3004`, prefixo `/api/play-desktop/v1`, com Bearer comparado por hash (`apps/core/src/play-api/server.ts:26-28,51-55`; `apps/core/src/play-api/credential.ts:10,18-25`). Ela roda num contêiner próprio, `aioson-play-api`, que só monta as operações (leitura) e os uploads e fala com o core por `PlayCoreClient` (`scripts/vps/install-docker-engine.sh:679-690`); as pastas de cópias (`<installRoot>/dumps`, `<stateDir>/backups`) não estão montadas nela, e com o core fora do ar (troca de versão) ela responde 503 `unknown` (`apps/core/src/play-api/server.ts:72-75`). `GET /data` mudou para `apps/core/src/play-api/routes/data.ts`, ainda devolve só `{kind, name, app_id}` (`apps/core/src/play-channel/apps-view.ts:33-37`) e esconde o que o app não possui (`apps-view.ts:105-133`); não há rota de banco. As operações assíncronas já existem (`apps/core/src/play-api/routes/operations.ts`) | extend | Campos opcionais em `GET /data`; rotas de acesso, de cópias e de cópias de apps removidos; códigos de erro novos; auditoria. O download em fluxo precisa chegar às cópias sem dar à API escrita nessas pastas (pelo core ou por montagem só de leitura; a escolha é do `@planner`) |
| CAP-vad-contract | O contrato não tem cópia versionada neste repositório (a pasta de integrações em `.aioson/docs/` não tem o arquivo); a cópia mais nova é `researchs/play-online-vps-contract-2026-11-29/play-online-vps-contract.md`, numa pasta que o git ignora só nesta máquina (`.git/info/exclude:26`; a regra saiu do `.gitignore` versionado), e já está atrás do original, que continua no commit `d6eda7d6` do `aioson-play` (sha256 `58879e3b…` contra `c70a5df3…` da cópia, conferido em 02/12). O §7 proíbe senha de banco em resposta da API (SRC-002 `:256-264`) | new | Versionar o original aqui, igual byte a byte, e acrescentar §4, §6 e §8 com a única exceção no §7. Não há outro documento de contrato versionado neste repositório |

## MVP scope

Entram as 12 capacidades do Feature Capability Map, nas três fatias da Ordem de entrega: Bancada para
os bancos de app em contêiner, de qualquer canal (com tudo o que a `bancos-gerenciados` já entrega), usuário da Bancada por banco,
credencial do app, dono do servidor separado nos PostgreSQL novos, cópias e cópias de apps removidos,
Serviços no Docker, restauração, API do túnel e contrato versionado.

### Mudanças no contrato

Proposta completa em `.aioson/briefings/vps-app-databases/contrato.md`; o `schema` continua `1`. Entram
os campos opcionais de `GET /data` (AC-vad-26), as rotas de acesso e de cópias, inclusive a lista das
cópias de apps removidos, cuja forma é do `@planner` (AC-vad-27, AC-vad-28), os códigos de erro novos
(sem `database_moved`, F12), a exceção única do §7, o ciclo de vida do acesso e o limite de acessos
simultâneos (AC-vad-31). Restaurar pelo Play fica fora: restaurar é só pelo painel.

## Out of scope

- A implementação no Play Desktop: botões em "Bancos e dados", encaminhamento por banco, ciclo de vida
  do túnel, alvo "VPS" no gerenciador (PROM-07, feature do `aioson-play`).
- Abrir a porta do banco para a internet, como a "porta externa" do Dokploy (fere PROM-10).
- Restaurar a partir de um arquivo enviado pelo dono (F7).
- Restaurar uma cópia de app removido (F6).
- O co-administrador restaurar ou apagar cópias de apps removidos (F7, F6).
- SQLite dos apps na Bancada (o gerenciador do Play Desktop não fala SQLite).
- O primeiro acesso do Auth ("Token do instalador"), que é do `aioson-auth` (PROM-19).
- Limite de memória nos contêineres de banco e de Redis (registrado como observação; é do motor).
- Mudar o usuário dos apps PostgreSQL que já existem.

## Deferred

- Abrir o Redis dos apps pela Bancada de Redis (F10). Serviços já lista o Redis de cada app.
- Restaurar pelo Play Desktop (rota a mais, se o dono pedir depois).
- Restaurar uma cópia de app removido ao publicar de novo um app com o mesmo nome (alternativa de F6
  não selecionada).

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-vad-01 | Nenhum banco de app publica porta nem escuta fora da rede do próprio app; da internet, só o proxy em 80 e 443 responde | invariant | CAP-vad-reach | PROM-10; RULE-pdvb-01 |
| RULE-vad-02 | Nada que sai do painel ou da API entrega a senha do administrador de um banco nem a do banco da plataforma. A senha do app só sai pela confirmação de "Mostrar credencial do app" e, nos MySQL existentes, pela rota de acesso | invariant | feature-wide | PROM-11; F3 |
| RULE-vad-03 | Segredo nunca vai para registro, argumento de processo, URL ou tela sem pedido explícito. A resposta que carrega senha leva `Cache-Control: no-store` e não é registrada pelo core nem pelo proxy | invariant | feature-wide | PROM-12; F2 |
| RULE-vad-04 | Nada fica rodando à toa: nenhum ouvinte, repasse ou medição em segundo plano por banco; o estado e a memória de Serviços são lidos quando a página abre | invariant | CAP-vad-reach, CAP-vad-services-docker | PROM-13 |
| RULE-vad-05 | O endereço interno do contêiner é consultado a cada abertura, nunca guardado | rule | CAP-vad-reach | F1 |
| RULE-vad-06 | O usuário da Bancada é criado de forma idempotente, com a senha entrando pela entrada padrão, e passa a enxergar as tabelas e sequências que as migrações do app criarem depois | rule | CAP-vad-workbench-user | F11 |
| RULE-vad-07 | Num contêiner MySQL que já existia antes desta feature, a credencial da Bancada é o usuário do app, e "Trocar senha" fica desligado | rule | CAP-vad-workbench-user | F3 |
| RULE-vad-08 | Só o dono do painel restaura uma cópia e apaga uma cópia de app removido; o co-administrador vê e baixa | rule | CAP-vad-restore, CAP-vad-removed-copies | F6, F7 |
| RULE-vad-09 | Só uma cópia feita pelo Play pode ser restaurada, sempre com uma cópia automática antes e o app e os workers dele parados durante a troca | rule | CAP-vad-restore | F7; `worker-engine.ts:36-48` |
| RULE-vad-10 | Uma cópia de app removido nunca é apagada sozinha | invariant | CAP-vad-removed-copies | F6 |
| RULE-vad-11 | As cópias comuns de um banco ficam 7 dias e o link de download vale 15 minutos | rule | CAP-vad-copies | `dump-service.ts:20`; `download-route.ts` |
| RULE-vad-12 | Uma cópia ou restauração por vez na VPS, na mesma trava das publicações, instalações, atualizações, remoções e limpezas de imagem; outra operação em curso recusa com `operation_busy`, e a recusa diz qual operação está em andamento | rule | CAP-vad-copies, CAP-vad-restore, CAP-vad-tunnel-api | SRC-002 §6; `operation-store.ts:20,234` |
| RULE-vad-13 | O banco da plataforma nunca aparece na Bancada e nunca tem credencial para o dono | invariant | CAP-vad-catalog, CAP-vad-services-docker | PROM-09, PROM-11 |
| RULE-vad-14 | Cada pedido de acesso, download de cópia, restauração e revelação de credencial deixa uma linha de auditoria com quem, quando, qual banco e por qual porta de entrada, sem nenhum segredo | rule | feature-wide | F13 |
| RULE-vad-15 | O contrato muda só por acréscimo, com uma única exceção no §7, e o texto é idêntico nos dois repositórios | rule | CAP-vad-contract | PROM-15; F2 |
| RULE-vad-16 | A visão Docker de Serviços vale quando `AIOSON_RUNTIME_ENGINE=docker`; nos outros motores a página continua como está | rule | CAP-vad-services-docker | F8 |
| RULE-vad-18 | Dono e co-administrador usam a Bancada, liberam a escrita, veem a credencial do app e trocam a senha da Bancada, cada um com a própria reautenticação; as únicas exceções são as de RULE-vad-08 | rule | CAP-vad-workbench-session, CAP-vad-app-credential, CAP-vad-workbench-user | Protótipo aprovado; F5 da `bancos-gerenciados` (`dono-coadmin-reauth`) |
| RULE-vad-17 | Todo texto novo existe em pt-BR e en, em linguagem simples, sem sigla inventada; rotas e identificadores em inglês | rule | feature-wide | PROM-14 |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-vad-01 | É a primeira abertura de um banco pela Bancada ou pelo Play | O Play cria o usuário da Bancada; a tela diz "Preparando o acesso…" e abre o banco quando termina | AC-vad-06 |
| BR-vad-02 | A criação do usuário da Bancada falha | A tela diz a causa em palavras simples e oferece "Tentar de novo"; os dados do app não são tocados | AC-vad-06 |
| BR-vad-03 | O contêiner do banco está parado | A Bancada mostra "O banco de {app} está parado" com "Ver em Serviços"; a API responde `database_stopped`; as cópias antigas continuam baixáveis | AC-vad-12, AC-vad-28 |
| BR-vad-04 | O core ou o `sshd` não alcançam o endereço do contêiner | A Bancada mostra a falha com "Tentar de novo"; a API responde `database_unreachable` | AC-vad-12, AC-vad-28 |
| BR-vad-05 | O banco é um MySQL que existia antes desta feature | A credencial da Bancada é o usuário do app e "Trocar senha" aparece desligado, com o motivo | AC-vad-07 |
| BR-vad-06 | O usuário do app PostgreSQL é o administrador do banco | "Mostrar credencial do app" avisa antes e depois de mostrar | AC-vad-11 |
| BR-vad-07 | O código do autenticador ou a senha estão errados | Nada é mostrado; a mensagem aparece junto do campo; a auditoria registra a tentativa sem valor | AC-vad-10 |
| BR-vad-08 | Não há espaço em disco para a cópia | Recusa com `disk_low`, dizendo quanto precisa e quanto há; nada é criado | AC-vad-16 |
| BR-vad-09 | A memória livre não basta para copiar sem empurrar a VPS para o swap | Recusa com `memory_low`; nada roda | AC-vad-16 |
| BR-vad-10 | Já há outra operação em curso na VPS: cópia, restauração, publicação, instalação, atualização, remoção ou limpeza de imagens | Recusa com `operation_busy` e um texto que nomeia a operação, como "Já há uma cópia em andamento" ou "Já há uma limpeza de imagens em andamento" | AC-vad-16 |
| BR-vad-11 | A restauração falha no meio | O Play põe de volta a cópia feita logo antes e liga o app; a mensagem nomeia as duas cópias. Se a volta também falhar, o app fica parado e a mensagem diz isso | AC-vad-21 |
| BR-vad-12 | Quem está no painel é o co-administrador | "Restaurar" e "Apagar" (de cópia de app removido) não aparecem; a tela diz que só o dono faz isso | AC-vad-20, AC-vad-18 |
| BR-vad-13 | A senha da Bancada foi trocada enquanto o Play usava o acesso | O próximo pedido do Play recebe `credential_rotated` e um acesso novo | AC-vad-07, AC-vad-28 |
| BR-vad-14 | O app foi removido, pelo Play ou pelo painel | O usuário da Bancada some com o contêiner; a API responde `database_not_found` ou `app_not_found`; a cópia da remoção vai para "Cópias de apps removidos" | AC-vad-17, AC-vad-28 |
| BR-vad-15 | O endereço interno mudou porque o contêiner reiniciou | Um novo pedido de acesso devolve o endereço novo; não há código de erro próprio | AC-vad-27 |
| BR-vad-16 | O motor da VPS não é Docker | A página Serviços continua com a visão atual | AC-vad-25 |
| BR-vad-17 | O Auth não está no ar | Sem endereço escolhido, o contêiner do Auth não existe (RULE-pdvb-15): Serviços diz "O Auth liga quando ganha um endereço", diz se algum app pede login e oferece "Dar um endereço", que leva a Configurações. Com endereço e o contêiner parado, Serviços diz o motivo e oferece "Ligar" | AC-vad-24 |
| BR-vad-18 | Um app novo com MySQL é publicado | O root é guardado cifrado, sem linha no registro, e o usuário da Bancada é próprio | AC-vad-07 |
| BR-vad-20 | Falta espaço ou memória para a cópia de antes de uma restauração | A restauração é recusada antes de parar o app, com `disk_low` ou `memory_low`; nada muda | AC-vad-19 |
| BR-vad-19 | A leitura do tamanho do banco não responde a tempo | O tamanho aparece como "sem leitura" no painel e `size_bytes: null` na API; nada mais muda | AC-vad-01, AC-vad-26 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-vad-01 | CAP-vad-catalog | Numa VPS Docker com um app PostgreSQL publicado pelo canal "Do Play" e um app MySQL instalado pelo painel (Catálogo ou Repositório), Dados › Bancada lista os dois sob "Bancos dos apps", cada um com o nome do app, o motor com a versão, o tamanho (ou "sem leitura", BR-vad-19) e o estado. Sem nenhum app com banco, a Bancada mostra "Nenhum app com banco ainda" e diz que o banco aparece quando um app que usa banco for publicado. Interação do protótipo: `abrir-banco-do-app` | teste automatizado do catálogo + smoke na bancada `docker/dev-vps` |
| AC-vad-02 | CAP-vad-catalog | O banco da plataforma (`aioson-db`) não aparece na Bancada; o rodapé da árvore diz que ele fica protegido e "Por quê?" explica que guarda o painel e o Auth (RULE-vad-13) Interação do protótipo: `ver-motivo-banco-da-plataforma` | teste automatizado do catálogo + smoke visual |
| AC-vad-03 | CAP-vad-catalog | Todo texto novo desta feature existe em `pt-BR.json` e `en.json`, sem chave faltando, e as rotas e identificadores novos estão em inglês (RULE-vad-17) | teste automatizado de paridade das mensagens |
| AC-vad-04 | CAP-vad-reach | Com a Bancada aberta num banco de app, `docker port aioson-app-<slug>-db` continua vazio e uma varredura de fora da VPS encontra só 22, 80 e 443 (RULE-vad-01) | inspeção na bancada + varredura externa na VPS Locaweb |
| AC-vad-05 | CAP-vad-reach | Depois de abrir e fechar a Bancada num banco e pedir acesso pela API, a lista de processos e de contêineres da VPS é a mesma de antes: nenhum ouvinte, repasse ou contêiner novo ficou rodando, e nenhum contêiner de banco foi recriado (RULE-vad-04) Isto vale sob a decisão F1; a Open question 1 diz o que muda se a prova falhar. | comparação de `ps` e `docker ps` antes e depois, na bancada |
| AC-vad-06 | CAP-vad-workbench-user | Na primeira abertura de um banco PostgreSQL, a Bancada mostra "Preparando o acesso…" e cria um usuário limitado àquele banco, com leitura e escrita, que enxerga uma tabela criada depois por uma migração do app. A senha não aparece em `ps`, no registro do contêiner nem no registro do core. Uma falha mostra a causa com "Tentar de novo" (RULE-vad-06, BR-vad-01, BR-vad-02) Interação do protótipo: `preparar-acesso-da-bancada` | teste automatizado de criação idempotente + inspeção de `ps` e do `journald` na bancada |
| AC-vad-07 | CAP-vad-workbench-user | "Trocar senha" gera uma senha nova para o usuário da Bancada sem afetar o app, e o próximo acesso do Play recebe `credential_rotated` (BR-vad-13). Num MySQL que já existia, a Bancada usa o usuário do app e "Trocar senha" aparece desligado com o motivo (RULE-vad-07). Um app MySQL publicado ou instalado depois desta feature, por qualquer canal, tem o root guardado cifrado e um usuário próprio da Bancada (BR-vad-18). Remover o app apaga a credencial guardada da Bancada daquele banco junto com o contêiner (BR-vad-14). Interação do protótipo: `trocar-senha-da-bancada` | teste automatizado dos três casos + smoke na bancada |
| AC-vad-08 | CAP-vad-workbench-session | No banco de um app, o dono abre uma tabela pela árvore, roda um `SELECT` e vê as linhas; um `UPDATE` em somente leitura é recusado; depois de liberar a escrita (nome do banco + senha), edita uma célula, aplica, e o valor novo aparece na grade e persiste ao abrir de novo Interação do protótipo: `abrir-tabela`, `executar-consulta`, `recusar-escrita-em-somente-leitura`, `liberar-escrita`, `editar-celula-e-aplicar`, `devolver-somente-leitura` | teste automatizado da bancada sobre um contêiner de teste + walkthrough no painel |
| AC-vad-09 | CAP-vad-workbench-session | As consultas salvas e os limites de resultado da `bancos-gerenciados` valem igual no banco de um app, e o lacre volta a somente leitura sozinho depois de 10 minutos | teste automatizado (reuso dos testes existentes com a origem nova) |
| AC-vad-10 | CAP-vad-app-credential | "Mostrar credencial do app" pede o código do autenticador (6 números, com máscara) ou a senha; com o código errado, nada é mostrado e a mensagem aparece junto do campo (BR-vad-07); com o certo, mostra usuário, senha mascarada com "Revelar" e "Copiar", e banco, sem endereço de conexão. Fechar apaga a senha da tela, e a auditoria registra quem pediu, sem o valor Dono e co-administrador podem pedir, cada um com a própria confirmação (RULE-vad-18). Interação do protótipo: `mostrar-credencial-do-app` | teste automatizado do fluxo + walkthrough no painel |
| AC-vad-11 | CAP-vad-app-credential | Num app PostgreSQL cujo usuário é o administrador do banco, o aviso "o usuário do app é o administrador deste banco" aparece no cartão e no modal (BR-vad-06) | teste automatizado + smoke visual |
| AC-vad-12 | CAP-vad-catalog | Com o contêiner do banco parado, a Bancada mostra "O banco de {app} está parado" com "Ver em Serviços"; com o banco inalcançável, mostra a falha com "Tentar de novo" (BR-vad-03, BR-vad-04) | teste automatizado dos dois estados + smoke na bancada parando o contêiner |
| AC-vad-13 | CAP-vad-pg-owner-split | Um app PostgreSQL publicado ou instalado depois desta feature, pelo "Do Play", pelo Catálogo ou pelo Repositório, tem no `DATABASE_URL` um usuário que não é superusuário, e o dono do servidor tem senha que nenhuma tela ou rota mostra. Um app publicado ou instalado antes não muda. As migrações e o seed do app rodam com esse usuário, e o app sobe e grava normalmente. | teste automatizado da publicação e da instalação pelo painel + inspeção de `pg_roles` na bancada |
| AC-vad-14 | CAP-vad-copies | "Fazer cópia agora" na aba Cópias e "Baixar cópia" no cartão do banco no app fazem o dump dentro do contêiner do banco do app (nunca no banco da plataforma); a cópia aparece na lista com data, motivo e tamanho, e "Baixar" entrega o arquivo por um link de 15 minutos (RULE-vad-11) Sem cópias, a aba mostra "Nenhuma cópia ainda". Interação do protótipo: `fazer-copia`, `baixar-copia` | teste automatizado de `dumpTargets` com `kind: 'container'` + smoke na bancada abrindo o arquivo baixado |
| AC-vad-15 | CAP-vad-copies | O cartão do banco no app mostra "Banco do app (contêiner)" com o motor e a versão, e "Abrir na Bancada" abre exatamente esse banco Interação do protótipo: `abrir-banco-pelo-app` | teste automatizado do cartão + walkthrough no painel |
| AC-vad-16 | CAP-vad-copies | Sem espaço, a cópia é recusada com `disk_low` dizendo quanto precisa e quanto há; com pouca memória, com `memory_low`; com outra operação em curso, com `operation_busy` e um texto que nomeia essa operação (uma limpeza de imagens em curso diz "limpeza de imagens", não "cópia ou atualização"). Em nenhum caso fica arquivo pela metade (RULE-vad-12, BR-vad-08, BR-vad-09, BR-vad-10) | teste automatizado das três recusas, a de `operation_busy` com a trava segura por uma limpeza de imagens e por uma instalação |
| AC-vad-17 | CAP-vad-removed-copies | Depois de remover um app do motor Docker, pelo Play ou pelo painel e de qualquer canal, a cópia aparece em "Cópias de apps removidos" com o nome do app, a data da cópia e o tamanho, e continua lá depois de 7 dias (RULE-vad-10). A entrada mostra os arquivos que a remoção copiou, cada um baixável: o banco (`.sql`), o Redis (`.rdb`) e o SQLite (`.tar` com os arquivos `-wal` e `-journal`, quando houver). A lista inclui as remoções feitas antes desta versão, cujas pastas têm a data no nome, e as feitas depois, cujas pastas não têm. Na VPS Docker, o modal de remoção de qualquer app diz que a cópia vai para essa lista, e a mensagem de remoção concluída aponta para ela em vez de mostrar o caminho na VPS. Sem nenhuma, a lista mostra "Nenhuma cópia de app removido". | teste automatizado com relógio avançado e com as duas formas de pasta + walkthrough removendo um app "Do Play" e um do Catálogo |
| AC-vad-18 | CAP-vad-removed-copies | O dono baixa uma cópia de app removido pelo painel e apaga digitando o nome do app; o co-administrador baixa mas não vê "Apagar" (RULE-vad-08, BR-vad-12) Interação do protótipo: `baixar-copia-de-app-removido`, `apagar-copia-de-app-removido` | teste automatizado das permissões + walkthrough com os dois papéis |
| AC-vad-19 | CAP-vad-restore | O dono escolhe uma cópia feita pelo Play, lê os quatro avisos, digita o nome do banco e confirma com o código ou a senha. O painel mostra as etapas "Copiando o banco atual", "Parando o app", "Restaurando" e "Ligando o app". "Parando o app" para também os workers do app, e nenhum contêiner do app escreve no banco durante "Restaurando"; "Ligando o app" liga os workers de volta. No fim o banco tem os dados da cópia, o app e os workers voltam no ar, e a cópia "antes de restaurar" aparece na lista (RULE-vad-09). Antes de parar o app, o Play confere espaço e memória para a cópia de antes; sem eles, recusa com `disk_low` ou `memory_low`, e nada muda (BR-vad-20). Interação do protótipo: `restaurar-copia` | teste automatizado da restauração sobre um contêiner de teste, com um app que tem worker + smoke na bancada conferindo os dados e `docker ps` durante a troca |
| AC-vad-20 | CAP-vad-restore | O co-administrador não vê "Restaurar" e lê que só o dono restaura; uma chamada direta de restauração com a sessão dele é recusada (RULE-vad-08, BR-vad-12) Interação do protótipo: `negar-restauracao-ao-coadmin`, `trocar-papel` | teste automatizado da autorização |
| AC-vad-21 | CAP-vad-restore | Quando a restauração falha no meio, o Play põe de volta a cópia feita logo antes e liga o app, e a mensagem nomeia as duas cópias; se a volta também falhar, o app fica parado e a mensagem diz isso (BR-vad-11) | teste automatizado com falha injetada |
| AC-vad-22 | CAP-vad-services-docker | Numa VPS Docker, Serviços mostra "Plataforma" (proxy, painel, core, API do Play, Auth, portal e banco da plataforma) e "Apps" (cada app com o contêiner, cada worker que ele tiver, o banco e o Redis), cada linha com estado e memória lidos ao abrir a página, e a memória total em uso com o swap. Todo contêiner com o rótulo `aioson.app` ou `org.aioson.platform` que `docker ps --all` mostra cai numa dessas linhas. A página não mostra a seção de servidores de banco nem a frase "rode o install.sh de novo". Enquanto lê, a página mostra "Lendo os contêineres…". Interação do protótipo: `ler-servicos-de-novo` | teste automatizado da visão + smoke na bancada |
| AC-vad-23 | CAP-vad-services-docker | O Redis de cada app aparece com estado e memória, ou "não usa"; o banco de cada app tem "Abrir na Bancada" Interação do protótipo: `abrir-banco-pelos-servicos` | teste automatizado + walkthrough |
| AC-vad-24 | CAP-vad-services-docker | O banco da plataforma tem "Por que não aparece na Bancada?" com a explicação; o Auth sem endereço diz que liga quando ganhar um, se algum app pede login, e "Dar um endereço" abre o cartão de endereços da plataforma em Configurações; o Auth com endereço e parado diz o motivo em palavras simples, e "Ligar" põe o contêiner no ar (BR-vad-17). Interação do protótipo: `ligar-auth` | teste automatizado dos dois estados e dos textos + smoke na bancada com e sem endereço do Auth |
| AC-vad-25 | CAP-vad-services-docker | Numa instalação cujo motor não é Docker, Serviços continua igual a hoje (BR-vad-16, RULE-vad-16); com a leitura do Docker falhando, a página diz "O Docker não respondeu a tempo" com "Tentar de novo" | teste automatizado nos dois motores |
| AC-vad-26 | CAP-vad-tunnel-api | `GET /data` traz, para cada banco `postgresql` ou `mysql`, os campos opcionais `key`, `engine_version`, `size_bytes` (ou `null`), `state` e `can_open`; um cliente que ignora campo desconhecido continua funcionando `can_open` só é `true` para um banco `postgresql` ou `mysql` em contêiner que está no ar. | teste automatizado da rota + teste de compatibilidade com a resposta antiga |
| AC-vad-27 | CAP-vad-tunnel-api | `POST /databases/{key}/access` com o Bearer devolve endereço interno, porta, banco, usuário e senha do usuário da Bancada, motor e versão, com `Cache-Control: no-store`. A senha nunca é a do administrador nem a do banco da plataforma, e só é a do app nos MySQL existentes (RULE-vad-02). Depois de o contêiner reiniciar, um novo pedido devolve o endereço novo, porque ele é consultado a cada pedido (RULE-vad-05, BR-vad-15) Interações do protótipo de referência (tela do `aioson-play`) que esta rota sustenta: `play-usar-em-outro-programa`, `play-abrir-no-bancos` | teste automatizado da rota + smoke na bancada com `ssh -L` manual até o endereço devolvido |
| AC-vad-28 | CAP-vad-tunnel-api | As rotas de cópia listam, fazem (como operação assíncrona) e baixam em fluxo as cópias de um banco e as de apps removidos. Os erros seguem o contrato: `database_not_found`, `database_stopped`, `database_unreachable`, `credential_rotated`, `backup_not_found`, além de `operation_busy`, `disk_low`, `memory_low`, `app_not_found` e `credential_invalid` | teste automatizado de cada código de erro |
| AC-vad-29 | CAP-vad-tunnel-api | Depois de pedir acesso e baixar uma cópia pela API, nenhum registro do core, do proxy ou do `journald` contém a senha nem o conteúdo da cópia, e a auditoria tem uma linha por ação com quem, quando, qual banco e a porta de entrada (RULE-vad-03, RULE-vad-14) | teste automatizado + busca da senha nos registros da bancada |
| AC-vad-30 | CAP-vad-contract | `.aioson/docs/integrations/play-online-vps-contract.md` existe neste repositório, versionado no git, com o mesmo `sha256` do original no `aioson-play`, e traz no §4, §6, §7 e §8 as mudanças de 01/12 descritas no MVP scope | inspeção do `sha256` nos dois repositórios |
| AC-vad-31 | CAP-vad-contract | As mudanças do contrato são só acréscimos mais a exceção do §7, que vale só para a resposta de `POST /databases/{key}/access` e lista as suas condições; o texto diz o ciclo de vida do acesso e o limite de acessos simultâneos por banco, ou que não há limite (RULE-vad-15) | inspeção do diff do contrato |
| AC-vad-32 | CAP-vad-catalog | As telas entregues seguem o protótipo aprovado em layout, estados e interações (faixa de alcance, árvore por app, abas Consultar, Cópias e Credencial, modais de liberar escrita, credencial e restauração, cópias de apps removidos, Serviços), salvo os desvios registrados no Prototype contract Abaixo de 900 px, a árvore fica acima do espaço de trabalho, a faixa de alcance vira uma coluna, e as tabelas largas rolam dentro da própria caixa, sem rolar a página de lado. Interação do protótipo: `trocar-tema` | smoke visual do painel comparado ao protótipo |
| AC-vad-33 | CAP-vad-tunnel-api | Revelar a credencial do app, liberar a escrita, restaurar e apagar uma cópia de app removido deixam linha de auditoria sem segredo, como os pedidos da API (RULE-vad-14) | teste automatizado da auditoria |
| AC-vad-34 | CAP-vad-catalog | Os estados da Bancada e de Serviços (preparando, vazio, falha, parado) são anunciados a leitores de tela (`aria-busy`, `role="status"` ou `role="alert"`); os modais prendem o foco e fecham com `Esc`; as animações de estado param num quadro visível sob `prefers-reduced-motion` | teste automatizado de acessibilidade + walkthrough |

## User flows

Os estados e textos de cada passo estão nos ACs citados e no protótipo.

1. **Ver e corrigir um dado (fatia 1):** Bancada › banco do app → "Preparando o acesso…" na primeira
   vez → tabela pela árvore → `UPDATE` recusado em somente leitura → "Liberar escrita" (nome do banco
   + senha, 10 minutos) → editar célula → aplicar → volta sozinho a somente leitura (AC-vad-06,
   AC-vad-08, AC-vad-09).
2. **Ver a credencial do app:** aba Credencial → "Mostrar credencial do app" → código do autenticador
   → usuário, senha mascarada e banco, com aviso de administrador quando for o caso → fechar apaga a
   senha da tela (AC-vad-10, AC-vad-11).
3. **Fazer e baixar uma cópia:** aba Cópias → "Fazer cópia agora" → andamento → cópia na lista →
   "Baixar" por um link de 15 minutos; recusas por disco, memória ou operação em curso dizem por quê
   (AC-vad-14, AC-vad-16).
4. **Cópia de app removido:** remover um app → a mensagem aponta para "Cópias de apps removidos" →
   baixar cada arquivo, ou apagar digitando o nome do app, só o dono (AC-vad-17, AC-vad-18).
5. **Restaurar (fatia 3):** "Restaurar" → quatro avisos, nome do banco e código → etapas (o app e
   os workers param, o banco é trocado, os dois voltam) → "Pronto" com a cópia anterior nomeada;
   recusa antes de parar o app sem espaço ou memória; volta à cópia anterior se falhar (AC-vad-19 a
   AC-vad-21).
6. **Serviços no Docker (fatia 2):** memória com swap, plataforma separada dos apps, Auth com motivo
   e "Ligar" ou "Dar um endereço", banco da plataforma explicado, workers, banco e Redis de cada app
   (AC-vad-22 a AC-vad-25).
7. **Pelo Play Desktop:** o fluxo é da feature do `aioson-play`; aqui ele vive nas rotas (AC-vad-27,
   AC-vad-28).

## Success metrics

- Na VPS Locaweb com o app Teste CRUD, o dono, sem SSH, abre o banco na Bancada, corrige uma linha,
  faz e baixa uma cópia e restaura essa cópia, com os dados conferidos no app depois. Medido pelo
  `@qa` no smoke de cada fatia.
- Zero portas novas visíveis de fora da VPS e zero processos residentes novos depois de usar a
  Bancada e a API (AC-vad-04, AC-vad-05).
- Zero ocorrências da senha da Bancada, da senha do app ou do root nos registros do core, do proxy e
  do `journald` depois do smoke (AC-vad-29).
- A página Serviços de uma VPS Docker não tem nenhum texto que mande rodar o `install.sh` e mostra
  todo contêiner do Play que `docker ps` mostra, classificado como plataforma ou app.

## Prototype contract

- status: current
- feature: vps-app-databases
- prototype: .aioson/briefings/vps-app-databases/prototype.html
- manifest: .aioson/briefings/vps-app-databases/prototype-manifest.md
- manifest status: approved
- identity: .aioson/context/identity.md

O protótipo é a autoridade de layout, estados e interações das telas do painel: a faixa de alcance, a
árvore "Bancos dos apps", as abas Consultar, Cópias e Credencial, os modais de liberar escrita, de
credencial, de trocar senha e de restaurar, as cópias de apps removidos, Serviços no Docker e o cartão
do banco no app. As interações estão listadas em `## Core interactions` do manifesto, e o walkthrough
`.aioson/briefings/vps-app-databases/walkthrough-prototipo.json` passou 102 de 102 passos.

Estados do protótipo que este PRD mantém: loading (preparando o acesso, fazendo cópia, lendo Serviços, restaurando), empty (nenhum app com banco, sem cópias), error (falha ao preparar, disco cheio, Docker sem resposta), parado, success (restaurado) e permission-denied (co-administrador diante de restaurar e de apagar cópia de app removido).

Ele não prova alcance, túnel, criação de usuário no contêiner, dump, restauração real nem a API.

Desvios aprovados e acréscimos:

- **"Play Desktop · Bancos e dados" é só referência.** Aquela tela é do `aioson-play` (PROM-07) e não é
  entregue aqui; serve para o contrato nascer com o que ela precisa.
- **Falha da restauração (BR-vad-11, AC-vad-21) não está no protótipo.** É um estado novo que o PRD
  acrescenta, porque "cópia automática antes" só protege o dono se ela voltar quando a troca falha. A
  tela segue o padrão das etapas do modal de restauração.
- **Recusa por memória (`memory_low`, BR-vad-09)** também não está no protótipo; usa o mesmo aviso da
  recusa por disco.
- **Consultas salvas** não aparecem no protótipo, mas são herdadas da `bancos-gerenciados` sem mudança
  (CAP-vad-workbench-session).
- **Os números do protótipo** (memórias, tamanhos, datas) são de exemplo; os reais vêm da VPS.
- **Linhas a mais em Serviços (revisão de 02/12).** O protótipo nasceu antes dos workers em
  contêiner e da API do túnel em contêiner próprio. "Apps" ganha uma linha por worker, no mesmo
  formato da linha do Redis (nome, estado, memória), e só quando o app tem worker. "Plataforma"
  ganha a linha da API do Play. Fora isso, o layout do protótipo fica igual (AC-vad-22).
- **Texto de `operation_busy` (revisão de 02/12).** O protótipo diz "Já há uma cópia ou atualização
  em andamento". A trava agora também é segura por instalações, remoções e limpezas de imagem, então o
  texto nomeia a operação que está rodando, no mesmo aviso (BR-vad-10, AC-vad-16).
- **Remoção no painel (revisão de 02/12).** Na VPS Docker, todo app removido pelo painel ganha cópia.
  O aviso do modal e a mensagem depois da remoção apontam para "Cópias de apps removidos", não para
  o caminho na VPS (AC-vad-17).
- **Auth sem endereço (revisão de 02/12).** O protótipo liga o Auth sem domínio. Na VPS Docker o
  contêiner do Auth só nasce quando o dono escolhe um endereço (RULE-pdvb-15,
  `apps/core/src/caddy/platform-addresses.ts:1-10`), então "Ligar" sem endereço não teria o que
  ligar. Sem endereço, a linha mostra "Dar um endereço", que leva ao cartão de endereços em
  Configurações (`apps/panel/components/features/PlatformAddressesCard.tsx`). `ligar-auth` continua
  valendo para o Auth com endereço e parado (BR-vad-17, AC-vad-24).

Nenhuma referência histórica foi usada.

## Visual identity

identity: .aioson/context/identity.md (project)

O Design-DNA v1 Tinta & Ouro e as peles do painel governam todas as telas desta feature; o ouro fica
para o lacre de escrita e as ações primárias. A Bancada e Serviços são superfícies de operar, não a casa
de um painel de gestão, por isso a regra `management-home-widgets` não se aplica.

## Open questions

1. `[testable]` **O host da VPS e o `sshd` alcançam o endereço do contêiner na rede
   `aioson-app-<slug>`** com o Docker e o firewall que o instalador põe, no Ubuntu 24.04 e no Debian?
   A decisão F1 depende disso. Se falhar, CAP-vad-reach passa para a alternativa registrada (publicar
   no loopback com o `userland-proxy` desligado). AC-vad-04 continua valendo; a alternativa recria uma vez cada contêiner de banco existente, o que contraria o trecho "nenhum contêiner de banco foi recriado" do AC-vad-05, e essa troca volta ao dono antes de ser feita. Dono:
   `@planner`, como primeira tarefa da fatia 1, na bancada `docker/dev-vps` e na VPS Locaweb. Não
   bloqueia o PRD; bloqueia o resto da fatia 1.
2. `[testable]` **A imagem do MySQL grava a senha de root gerada no `journald`** (OBS-86e8cb)? Não muda
   o escopo (os MySQL novos já passam a guardar o root, AC-vad-07), mas se for verdade os existentes
   têm um segredo em registro hoje. Dono: `@planner` na bancada; a limpeza, se precisar, é decisão do
   dono do produto. Não bloqueia.
3. `[decision-required]` **Quem leva as mudanças do contrato ao `aioson-play`** e quando, já que o
   texto precisa ser idêntico nos dois repositórios (AC-vad-30). Dono: dono do produto. Não bloqueia o
   PRD; bloqueia o AC-vad-30 e a release.
4. `[research-able]` **Quantos acessos simultâneos por banco** o contrato declara (F13). Depende de o
   OpenSSH do Windows precisar de um processo `ssh` por encaminhamento. Dono: `@planner` com a feature
   do `aioson-play`. Não bloqueia.
5. `[testable]` **Tempo da leitura do tamanho** de um banco numa VPS de 1 GB. Decide quando
   `size_bytes` vem `null` (BR-vad-19). Dono: `@planner`. Não bloqueia.
6. `[testable]` **Limiar de memória para copiar** (`memory_low`, BR-vad-09) numa VPS de 1 GB com
   ~640 MB em uso. Dono: `@planner`, medido na VPS Locaweb. Não bloqueia.
