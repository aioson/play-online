---
feature: bancos-gerenciados
status: approved
plan_contract: 2
source_briefing: .aioson/briefings/bancos-gerenciados/briefings.md
sheldon_review: required
prototype: .aioson/briefings/bancos-gerenciados/prototype.html
prototype_status: current
prototype_feature: bancos-gerenciados
runtime_contract: required
source_prd: .aioson/context/prd-bancos-gerenciados.md
source_prd_sha256: cf60a44057eac1e7857cd7b5084024c2bf0f7ba3f191b5f3cd4f3fb8dbac8f62
execution: single
---

# Implementation Plan — bancos-gerenciados

## Objective

O dono abre, confere e corrige pelo painel qualquer banco que o Play conhece, protegido por padrão, e um app PostgreSQL ou com Redis instala pelo Catálogo e sobe funcionando, com o Play instalando no VPS o servidor que falta por um auxiliar root de comando fixo.

## Repository evidence

- Production entry points:
  - VPS: `scripts/install.sh` instala em `/opt/aioson/play-online/` e roda o core `apps/core/dist/api/server-boot.js` como `aioson`, sob `NoNewPrivileges=true`, `ProtectSystem=strict` e `ReadWritePaths=/opt/aioson/play-online /var/log/aioson-play-online /run/lock` (`scripts/systemd/aioson-play-online.service:20-42`). O core escuta em `127.0.0.1:5181`, com tRPC em `/trpc` e rotas Fastify próprias (`apps/core/src/api/server.ts:15-124`).
  - Painel: `apps/panel/app/(panel)/layout.tsx` faz a sessão (`findActiveBySessionId` 25-30) e o `NavItemsProvider` (49). As páginas chamam o core por `apps/panel/lib/internal-api.ts` (`queryCall`/`mutationCall` 49-65, com `x-internal-auth` e `x-actor-user: session:<id>` 21-29 e 92-96), através de server actions `apps/panel/lib/*-actions.ts`, que redirecionam a `/login` sem sessão (`database-actions.ts:23-29`).
  - Hospedado e imagem de release: imagem `docker/release/` (`node:22-bookworm-slim`, `Dockerfile:102`), sem systemd. O PID 1 é `pm2-runtime` (`entrypoint.sh:707`). O tenant usa MariaDB 11 com `play@'%'` e `GRANT ALL ON *.* WITH GRANT OPTION` (`apps/hosting/src/provisioner.ts:111-120`).
  - Bancadas:
    - `docker/dev-vps`: serviço `vps` em Ubuntu 22.04, com systemd real e MariaDB pré-instalado (`Dockerfile:15,24-30`). `provision.sh` roda o `install.sh` verdadeiro (170-179), e `VPS_DB=postgres` muda o banco do Play (`docker-compose.yml:72`).
    - `docker/hosting`: para os tenants.
    - Perfil `image`, serviço `play-image`: para a imagem de release.
- Existing patterns to reuse:
  - **Privilégio por socket:**
    - `aioson-auth-restart.socket` + `aioson-auth-restart@.service` (`Accept=yes`, `MaxConnections=1`, `SocketMode=0600`, `ExecStart` fixo, roda como root);
    - instalação em `install_auth_restart_units` (`scripts/install.sh:997-1028`);
    - cliente `SocketRestartTrigger` (conectar é o gatilho; códigos de indisponível; `apps/core/src/auth-service/restart-trigger.ts:40-118`);
    - teste com socket Unix real e contrato das units (`apps/core/tests/auth-service/restart-trigger.test.ts:26-166`).
  - **Banco do app:**
    - `AppDatabaseService` (`decidePlan` 184-207, `provision` com reserva da linha e rollback 438-499, `removeForUninstall` 409-434, `status` 255-279);
    - `PlayServerProvisioner` (nomes `planNames` 83-92, hosts `userHostsFor` 141-144, SQL de criação 225-264, `canAdministerServer` 153-160);
    - `repositoryDatabaseOf` (`unrecorded-database.ts:21-29`);
    - `detectDatabaseRequirement` (`database-requirement.ts:34-55`);
    - `runAppMigrations` (`migration-runner.ts:36-68`);
    - etapa de instalação 8.5 com `rollback.push('drop_app_database')` (`apps/core/src/lifecycle/install.ts:380-403`);
    - desinstalação passo 2.5 (`apps/core/src/lifecycle/uninstall.ts:123-128,265-297`).
  - **Segredos:** `encryptDatabaseSecret`/`decryptDatabaseSecret` (AES-256-GCM sobre `INTERNAL_API_SECRET`, `apps/core/src/database-services/secret-crypto.ts:9-42`) e `generateDatabasePassword` (44-46). O mascaramento de variáveis é por `SECRET_SUBSTRINGS` (`apps/core/src/lifecycle/runners/env-reader.ts:123-162`).
  - **Teste de conexão externa:**
    - core: `testDatabaseConnection` (formato, alvo do Play, limite, DNS, link-local; `connection-tester.ts:97-132`) com `pg` 8.23;
    - painel: `DatabaseConnectionField`, campo mascarado com "Testar conexão" (`apps/panel/components/features/wizard/DatabaseConnectionField.tsx:112-207`).
  - **Auditoria:**
    - `AuditLogger.log` (`apps/core/src/audit/logger.ts:31-46`) e a união `AuditAction` (`apps/core/src/audit/types.ts:8-103`);
    - o enum Prisma vai até `background_owner_action` (`schema.prisma:54-139`);
    - valor novo pede `MODIFY COLUMN ... ENUM` no MySQL e `ALTER TYPE ... ADD VALUE` no Postgres (precedente `0026_app_databases`).
  - **Migrations e harness:**
    - `schema.prisma` (MySQL) é a fonte; `schema.postgresql.prisma` é gerado por `pnpm --filter @aioson-play-online/core run prisma:gen-postgres`;
    - três conjuntos, com a última `0030_background_queues`;
    - contrato no molde de `apps/core/tests/migrations/play-vivo-migrations-contract.test.ts`;
    - `apps/core/scripts/harness-migrate-fresh.mjs --expect=<nome>` sobe MariaDB 11 e Postgres 16 descartáveis;
    - smoke no molde de `apps/core/scripts/harness-smoke-play-vivo.mjs`.
  - **Unicidade e reivindicação:** chave única com P2002 tratada como "já existe" (`apps/core/src/delivery/pending-delivery-store.ts:94-134`) e `updateMany` com guarda de estado (`apps/core/src/cert-jobs/prisma-adapter.ts:100-120`).
  - **Tarefas do sistema do `play-vivo`:** `SYSTEM_TASK_NAMES` e `SYSTEM_TASKS` (`apps/core/src/background/system-tasks.ts:33-123`), garantidas na subida (`apps/core/src/api/server-boot.ts:37`). A recuperação na subida segue o modelo de `background.engine.recoverInterrupted` (38-43).
  - **Painel:**
    - modal nativo `Dialog` (`apps/panel/components/ui/dialog.tsx:26-84`) e gaveta `Drawer` (`apps/panel/components/ui/drawer.tsx`);
    - `confirmActions` com armação contra duplo clique (`AppDatabaseDialogs.tsx:28-60`) e confirmação por nome digitado (`RemoveContainerDialog` 153-202);
    - polling de reinício (`AuthServiceCard.tsx:68-115`);
    - proxy de corpo do core para o navegador (`apps/panel/app/api/install/stream/route.ts:12-61`);
    - 2FA por `verifyTotpCode` (`apps/panel/lib/totp.ts:50-58`) e `consumeSecondFactor` (`auth-actions.ts:571-612`);
    - troca de credenciais no aioson.com, que devolve `invalid_credentials` ou `aioson_com_unavailable` (`apps/panel/lib/aioson-com-client.ts:76-139`);
    - limite de tentativas `PrismaLoginAttemptStore`, por identificador e IP (`apps/panel/lib/rate-limit.ts:33-163`);
    - e-mail da sessão no bearer cifrado (`BearerPayload.email`, `aioson-com-client.ts:8-14`; `OwnerSession`, `schema.prisma:925-944`);
    - slots de cor da identidade (`apps/panel/app/globals.css:9-62`), movimento reduzido (655-664) e mapa de classes (`apps/panel/lib/skins.ts:95-132`).
  - **Roteiros e Catálogo simulado:**
    - roteiros de navegador em `.aioson/qa/walkthroughs/<feature>/*.json`, rodados por `aioson browser:run`;
    - o Catálogo simulado lê cada pasta de `docker/dev-vps/marketplace/apps/` (`server.mjs:381`), com o app Prisma/MySQL `db-probe` como modelo.
- Test runner:
  - `npm test` (resolvido por `aioson detect:test-runner`): Vitest por workspace, com `pnpm --filter @aioson-play-online/core test` (`tests/**/*.test.ts`, pool forks, 30 s) e `pnpm --filter @aioson-play-online/panel test` (ambiente node, `renderToStaticMarkup`, `next-intl` real com as mensagens pt-BR, `apps/panel/tests/lib/app-database-card.test.ts:13-49`);
  - testes de banco real ligados por `E2E_DB=1`, no molde de `apps/core/tests/e2e/cli-install.test.ts:35-41`;
  - `pnpm typecheck` e `pnpm build`.

## Decisões técnicas do plano

Nenhuma muda comportamento de produto. Cada uma responde a um ponto que o PRD deixou à implementação, a partir do código inspecionado.

- **Sequência:** a implementação começa depois do `play-vivo`:
  - Ele está com QA aprovado, aguarda autorização de fechamento e deixou 283 arquivos de código sem commit nos mesmos arquivos (`nav-items.ts`, `Sidebar.tsx`, i18n, `services.ts`, `_root.ts`, `schema.prisma`, `system-tasks.ts`).
  - O plano parte dessa árvore, com a `0030_background_queues` como última migration.
  - A revisão do `@pentester` sobre o auxiliar root e a bancada (OQ-bgr-05) é recomendada antes de a Fase 4 ir para produção. É uma semente de cobertura, não um gate.
- **Dependências:** `mysql2` 3.24.4 (2026-09-08) e `ioredis` 5.11.1 (2026-06-04), fixadas e só em `apps/core`.
  - O Prisma não abre conexão por usuário nem cancela comando, e a bancada precisa conectar com o usuário limitado ao banco (RULE-bgr-26).
  - O lockfile não tem cliente MySQL nem Redis; o `pg` 8.23 já existe.
  - O painel não ganha dependência.
- **Identidade de conexão da bancada (RULE-bgr-26):** `connection-resolver.ts` resolve a credencial de cada origem:
  - banco criado pelo Play para o app: `DATABASE_URL` do `.env` do app, lido por `readEnvFile`;
  - conexão externa: o mesmo `.env`;
  - banco em container: `DatabaseCredential` decifrada, em `127.0.0.1:<porta publicada>`;
  - `app_<slug>` do canal Repositório e banco avulso: um usuário próprio da bancada, `aioson_wb_<hash8>` (prefixo reservado), criado no primeiro uso pela conexão de administrador do servidor, só naquele banco e pelos hosts da RULE-bgr-25, guardado cifrado em `workbench_credentials` e apagado junto com o banco.
  - A credencial do painel e a de administrador nunca chegam ao executor.
- **Executor:** cada execução abre a sua conexão, roda e fecha.
  - **Protegido:**
    - MySQL/MariaDB: `START TRANSACTION READ ONLY` + `ROLLBACK`.
    - PostgreSQL: `BEGIN READ ONLY` + `SET LOCAL statement_timeout = '30s'` + `ROLLBACK`.
  - **Leitura:**
    - mysql2: por `stream()`, parado ao bater 500 linhas, 1 MB ou 64 KB por célula.
    - PostgreSQL: `SELECT`/`WITH` por `DECLARE ... NO SCROLL CURSOR` + `FETCH` em blocos de 50.
  - **Cancelar:** abre uma segunda conexão do mesmo usuário e manda `KILL QUERY <thread>` ou `pg_cancel_backend(<pid>)`. Os 30 s são um relógio do executor que dispara o mesmo cancelamento e desfaz.
  - **Comandos em curso:** um registro em memória por `tabId` guarda o comando de cada aba; uma aba roda um comando por vez.
- **Classificador (RULE-bgr-21, RULE-bgr-01):** tokenizador próprio em `statement-classifier.ts`, sem dependência, que falha fechado.
  - **Preparo do texto:** remove comentários (`--`, `#`, `/* */`) e respeita aspas simples, duplas, crase e `$tag$`.
  - **Comandos:** recusa mais de um comando e classifica pela primeira palavra-chave (`read`, `write`, `ddl` ou uma das classes proibidas).
  - **Tokens recusados:** procura `INTO OUTFILE/DUMPFILE`, `LOAD_FILE`, `LOAD DATA`, `COPY ... PROGRAM/TO/FROM`, `lo_import`/`lo_export` e `pg_read_file`/`pg_ls_dir`.
  - **Objetos do sistema:** procura identificadores do sistema (`system-objects.ts`).
  - **Saídas para o modal da RULE-bgr-22:** devolve a tabela-alvo e a presença de `WHERE`.
  - **Classe desconhecida:** é recusada.
  - **DDL no MySQL e no MariaDB:** fazem commit implícito, então ali o classificador é a trava do protegido para DDL; a transação só de leitura cobre DML.
- **Escrita (RULE-bgr-22, AC-bgr-09):**
  - `sqlWorkbench.preview` classifica e mede o efeito: `COUNT(*)` na transação só de leitura, para `UPDATE`/`DELETE` sem `WHERE` e para as linhas de `DROP TABLE`/`TRUNCATE`.
  - Devolve um `confirmToken` de 2 minutos ligado ao hash do SQL, à sessão e ao banco.
  - `execute` de um comando que escreve exige o token e a liberação válida, e roda numa transação própria confirmada ao fim.
  - Um comando de escrita sem token nunca é enviado.
- **Liberação (RULE-bgr-04):** a reautenticação é do painel, em `apps/panel/lib/reauth.ts`.
  - **Com 2FA ativo na instalação:** só o código, por `verifyTotpCode`/`consumeSecondFactor`, extraídos de `auth-actions.ts` para `second-factor.ts`, que não é um arquivo `'use server'`.
  - **Sem 2FA:** a senha, por `exchangeCredentials` com o e-mail do bearer da sessão. O `userId` devolvido precisa ser o `ownerUserId` da sessão. `aioson_com_unavailable` recusa com o motivo de BR-bgr-09.
  - **Limite de falhas:** o próprio `PrismaLoginAttemptStore`, com identificador `reauth:<ownerUserId>` e IP nulo, então o login (e-mail + IP) não é afetado.
  - **Registro da liberação:** o painel chama `sqlWorkbench.grantWrite`. O core grava em `workbench_write_grants` com a sessão tirada do cabeçalho `x-actor-user` (`requireActorUserId`, `apps/core/src/api/trpc.ts:55-64`), nunca do corpo, guardando o sha256 do id da sessão, o alvo (`database`, `redis_prefix` ou `server_view`) e o prazo de 10 minutos.
  - **Conferência:** toda execução de escrita confere a liberação no core.
- **Edição de células (AC-bgr-10):** só quando o resultado vem de uma tabela com chave primária de uma coluna.
  - A tabela de origem é identificada pelo mysql2 (`orgTable`/`orgName`) ou pelo pg (`tableID`/`columnID` em `pg_attribute`).
  - `applyEdits` relê as linhas por chave com `FOR UPDATE` dentro da transação e compara com os valores lidos.
  - Qualquer diferença desfaz tudo e devolve as chaves em conflito.
- **Auxiliar root (RULE-bgr-12, F3):** um script único, `scripts/db-helper/aioson-db-helper.sh`.
  - **Onde roda:** o `install.sh` o copia para `/usr/local/lib/aioson/aioson-db-helper` como `root:root 0755`, porque `/opt/aioson/play-online-src` pertence ao usuário do serviço e não pode guardar código que roda como root.
  - **Units por operação:** o `install.sh` gera, de uma lista fixa, um par `aioson-db-<op>.socket` (`ListenStream=/run/aioson/db-helper/<op>.sock`, `SocketUser=aioson`, `SocketMode=0600`, `Accept=yes`, `MaxConnections=1`) e `aioson-db-<op>@.service` por operação e motor.
    - O serviço roda como root, com `ExecStart=/usr/local/lib/aioson/aioson-db-helper <op>`, cujo argumento é fixo na unit.
    - `StandardInput=socket` nunca é lido, e `TimeoutStartSec=15min`.
  - **As 21 operações:**
    - `postgresql`, `mysql`, `redis-cache` e `redis-queue`, cada um com `-install`, `-restart`, `-remove`, `-purge` e `-logs`;
    - mais `mariadb-logs`.
  - **Recusas:** o auxiliar recusa parar, desinstalar ou apagar o motor do painel, lido de `/etc/aioson/play-online.conf` (root, escrito pelo `install.sh`).
  - **Escrita:** só escreve em `/run/aioson/db-helper/` (`root:aioson 0750`):
    - progresso em `<op>.status`, em linhas JSON;
    - credencial de admin gerada em `<servidor>.admin` (`0640`), que o core cifra no banco;
    - instantâneo do log em `<servidor>.log`.
  - **apt:** usa `-o DPkg::Lock::Timeout=300` e emite o passo `apt_wait` quando a trava está tomada. Antes de cada instalação roda `dpkg --configure -a`, para retomar uma instalação interrompida.
  - **MySQL:** a distribuição vem de `/etc/os-release`; o pacote é `mysql-server` no Ubuntu e `mariadb-server` no Debian 12 (BR-bgr-07).
  - **PostgreSQL:** o auxiliar cria o role `aioson_admin` com `CREATEDB CREATEROLE` e senha. `listen_addresses` e `pg_hba` ficam no padrão do pacote (localhost, `scram-sha-256`).
  - **MySQL e MariaDB:** cria `aioson_admin` em `localhost` e `127.0.0.1` com `ALL ON *.* WITH GRANT OPTION`, como o usuário do Play.
  - **Redis:**
    - Desliga `redis-server.service`.
    - Sobe as instâncias `redis-server@cache` (6379) e `redis-server@queue` (6380) pela unit modelo do pacote, com `/etc/redis/redis-<inst>.conf` de dono `redis`, para o `CONFIG REWRITE` funcionar.
    - A configuração é a do desktop (`managed_redis_config.rs:103-114`):
      - `bind 127.0.0.1` e `protected-mode yes`;
      - `databases 1` e `maxmemory 256mb`;
      - cache com `allkeys-lru` e sem persistência;
      - fila com `noeviction` e AOF a cada segundo;
      - `aclfile` próprio, com `user default off`.
    - Sem a unit modelo, a instalação falha com o motivo; o smoke da Fase 4 confere a unit nas três distribuições.
- **Instalações (RULE-bgr-23):** `database_server_jobs` guarda a operação, o servidor, o estado (`requested`, `apt_wait`, `running`, `succeeded`, `failed`, `interrupted`), o passo e a classe do erro.
  - **Concorrência:** a coluna `active_key`, única e nula fora de execução, impede duas instalações simultâneas do mesmo servidor. Um P2002 devolve o job em curso.
  - **Acompanhamento:** o core conecta ao socket, lê `<op>.status` a cada segundo e, ao terminar:
    - cifra a credencial;
    - faz o login de prova;
    - lê a versão (`SHOW server_version`, `SELECT VERSION()`, `INFO server`);
    - grava `database_servers`.
  - **Recuperação na subida:** um job `running` com a instância ainda ativa (`systemctl is-active`, leitura sem privilégio, como `apps/core/src/auth-service/monitor.ts:316-328`) volta a ser acompanhado. Com a linha final de sucesso, é finalizado; sem ela, vira `interrupted`.
- **Forma de instalação (RULE-bgr-11):** `install-form.ts` decide entre três formas:
  - `image`, com `PLAY_INSTALL_FORM=image`, que o `entrypoint.sh` passa a gravar: vale para a hospedada e a imagem de release;
  - `vps`, quando os sockets existem;
  - `legacy_vps`, VPS sem os sockets, com "rode o install.sh de novo".
- **Banco de app em PostgreSQL (CAP-bgr-assistente-instala):** `server-provisioner.ts` ganha o caminho PostgreSQL:
  - cria o role e o banco: `CREATE ROLE <u> LOGIN PASSWORD`, `CREATE DATABASE <db> OWNER <u>`;
  - acerta os acessos: `REVOKE ALL ON DATABASE <db> FROM PUBLIC` e `GRANT CONNECT` ao admin, para a visão do servidor contar tabelas;
  - nomes até 63 caracteres.
  - No Play em PostgreSQL, o `install.sh` dá `CREATEDB CREATEROLE` ao role `aioson` a cada execução (BR-bgr-21). A capacidade é lida de `pg_roles` (`rolcreatedb`, `rolcreaterole`).
  - Servidor instalado pelo Play: a conexão de admin vem de `admin-client.ts` (Prisma para o servidor do painel, `pg` ou `mysql2` com a credencial cifrada para os demais).
- **Migrations pendentes (AC-bgr-19):** `migration-runner.ts` lista as pastas de `prisma/migrations` do app instalado e lê `_prisma_migrations` (`finished_at` não nulo) com a credencial do app; pendentes = pastas sem linha.
- **Dumps (RULE-bgr-08):**
  - **Local:** em `/opt/aioson/play-online/dumps` (`0700`, arquivos `0600`), nomeados `<alvo>-<AAAAMMDDTHHMMSSZ>.<sql|dump|jsonl>`.
  - **Comandos por origem:**
    - MySQL e MariaDB: `mysqldump --single-transaction --routines --triggers`, com a credencial num `--defaults-extra-file` `0600` temporário em `dumps/.tmp`;
    - PostgreSQL: `pg_dump --format=custom`, com `PGPASSWORD` no ambiente do processo filho;
    - container: `docker exec -e MYSQL_PWD` / `-e PGPASSWORD` só com o nome da variável, valor no ambiente do CLI;
    - Redis: JSONL com `SCAN` + `DUMP` + `PTTL`, restaurável por `RESTORE`.
  - **Senha:** nunca vai no argv.
  - **Registro:** a tabela `database_dumps` registra cada dump.
  - **Retenção:** a tarefa do sistema `dumps_retention` (diária, 04:00 UTC) apaga o que passou de 7 dias.
  - **Download:** pela rota Fastify `GET /dumps/:id`, com segredo interno, só para dumps `download` de até 15 minutos, e pela rota do painel `GET /api/dumps/download?id=`, que confere a sessão e repassa o corpo.
  - **Clientes:** o `install.sh` passa a instalar `postgresql-client` e `mariadb-client`, e a imagem de release ganha `postgresql-client`.
- **Redis do app (RULE-bgr-13):**
  - **Usuário:** um usuário ACL por app com o nome do slug, nos dois servidores, com as regras do desktop (`managed_redis_config.rs:126-140`): `~<slug>:* resetchannels &<slug>:* +@all -@admin -@dangerous -scan -randomkey +info`. No Redis 6.0 (Ubuntu 22.04) saem `resetchannels` e `&`, que só existem a partir do 6.2. Depois vem `ACL SAVE`.
  - **Variáveis:** `PROJECT_CACHE_REDIS_URL=redis://<slug>:<senha>@127.0.0.1:6379`, `PROJECT_QUEUE_REDIS_URL` (porta 6380), `REDIS_URL` igual ao cache e `PROJECT_REDIS_KEY_PREFIX=<slug>:`.
  - **Mascaramento:** `REDIS_URL` entra em `SECRET_SUBSTRINGS`.
  - **Bancada Redis:** lista e mede pela conexão de admin com `MATCH <slug>:*` forçado, porque o usuário do app não tem `SCAN`. TTL, apagar e console rodam como o usuário do app.
- **Auditoria (F15, RULE-bgr-07):** valores novos de `AuditAction`, todos na `0031`:
  - bancada SQL: `db_write_unlock`, `db_workbench_write`, `db_workbench_ddl`, `db_workbench_cells_apply`;
  - exportação e dump: `db_export`, `db_dump_create`;
  - visão do servidor: `db_database_create`, `db_database_drop`, `db_user_create`, `db_user_change`, `db_user_drop`;
  - Redis: `redis_ttl_change`, `redis_key_delete`, `redis_console_write`, `redis_flush`;
  - servidores: `db_server_install`, `db_server_restart`, `db_server_uninstall`, `db_server_password_change`, `db_server_maxmemory_change`;
  - Redis do app: `app_redis_create`, `app_redis_remove`.

  A metadata leva o alvo e a classe do erro, nunca o SQL, valores, senhas nem a mensagem do servidor.
- **Painel:**
  - Grupo de navegação `data` ("Dados"), antes do grupo `background`, com `/workbench`, `/workbench/server` e `/workbench/redis`.
  - Primitivos novos: `ui/tabs.tsx` (abas ARIA com setas) e `ui/toast.tsx` (região `aria-live` com ação, para "Desfazer" e o aviso de prazo vencido).
  - O lacre usa a prata `--neutro` no protegido e o ouro `--marca` no liberado, sem cor nova.
  - Polling de 3 s nos jobs de instalação, como o reinício do Auth.

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| privilege boundary (auxiliar root) | O core roda sem privilégio (`aioson-play-online.service:33`); o único caminho root é `aioson-auth-restart@.service:22`. O código-fonte é clonado como o usuário do serviço (`install.sh:427-435`), então um script ali poderia ser alterado por quem tomar o core | Script copiado `root:root 0755` para `/usr/local/lib/aioson/`. Units geradas de uma lista fixa de 21 operações, com o argumento fixo na unit, socket `0600` do usuário do serviço e entrada do socket nunca lida. Motor do painel lido de `/etc/aioson/play-online.conf` (root) e recusado em parar, remover e apagar. Escrita só em `/run/aioson/db-helper` (`root:aioson 0750`). Revisão do `@pentester` (OQ-bgr-05) antes de a Fase 4 ir para produção | `apps/core/tests/db-servers/helper-units.test.ts`, `db-helper-script.test.ts`; no `vps`: `stat -c '%U %a' /usr/local/lib/aioson/aioson-db-helper`, `systemctl cat aioson-db-postgresql-install@.service`, socket com `0600` | `systemctl disable --now 'aioson-db-*.socket'`; o `uninstall.sh` remove units, script e conf |
| SQL identity / injection (bancada) | O usuário do Play tem `GRANT ALL ON *.* WITH GRANT OPTION` (`install.sh:497`; tenant `provisioner.ts:120`); o `app_<slug>` do Repositório usa essa credencial (`install-actions.ts:347-366`) | Executor só com credencial limitada ao banco (resolver por origem). Classificador falha fechado. Leitura em transação só de leitura desfeita. Nomes e valores da grade sempre por parâmetro (`?`, `$1`), nunca interpolados. Identificadores validados contra o catálogo lido do servidor | `query-runner.test.ts` e `statement-classifier.test.ts` com espião do driver (nada enviado em AC-bgr-07, AC-bgr-12, AC-bgr-46); `connection-resolver.test.ts` (nenhuma origem devolve a credencial do painel ou de admin); `sql-workbench-engines.test.ts` com MariaDB e Postgres reais | Nada persiste; usuários da bancada saem com o banco |
| DDL com commit implícito (MySQL/MariaDB) | Em MySQL e MariaDB, DDL confirma a transação aberta, então `START TRANSACTION READ ONLY` não segura `CREATE`/`DROP` | No protegido, DDL é recusado pelo classificador antes do envio; com a escrita liberada, DDL roda só depois do modal e do token | `query-runner.test.ts` (DDL protegido não chega ao espião); `sql-workbench-writes.test.ts` (DROP TABLE só com token) | Dump não cobre DROP TABLE (Deferred do PRD); o modal mostra as linhas que somem |
| secrets | AC-bgr-18 proíbe a senha em linha de comando e log. O backup de container hoje monta string de shell sem credencial (`databases.ts:402-413`), e o `docker run` põe a senha no argv (`provisioner.ts:349,379`) | Senha de dump por `--defaults-extra-file` `0600` ou variável de ambiente sem valor no argv. Credenciais de admin e da bancada cifradas por `encryptDatabaseSecret`. Senhas por `randomBytes`. As quatro variáveis Redis mascaradas. Credencial de usuário criado mostrada uma vez e nunca guardada | `sql-dump.test.ts` (argv sem a senha canário), `dump-service.test.ts`, `env-reader.test.ts`, `user-admin.test.ts` (senha só na resposta da criação); canário procurado em auditoria, log e respostas no smoke | Trocar a senha de admin pela tela; arquivo temporário apagado no `finally` |
| authorization & step-up | Procedimentos do core só `protectedProcedure` (`trpc.ts:41-49`). O painel é do dono ou do co-administrador (`auth-actions.ts:477-503`). Não existe reautenticação | Liberação por sessão: chave = sha256 do id de `x-actor-user`, nunca do corpo. Escrita e visão do servidor conferidas no core. Limite próprio de 5 falhas em 15 min por `reauth:<ownerUserId>` sem IP. Usuário da senha conferido contra o da sessão | `write-grants.test.ts` (outra sessão segue protegida), `reauth.test.ts` (AC-bgr-36: 2FA, senha, quinta falha, login livre, aioson.com fora), `workbench-actions.test.ts` sem sessão (AC-bgr-37), `server-view-router.test.ts` sem liberação | Liberação vence em 10 min; "Voltar ao protegido" revoga |
| concurrency / idempotency | RULE-bgr-23 (uma instalação por motor); grade editada por duas pessoas (BR-bgr-23); remoção sem dump (F8) | `active_key` único em `database_server_jobs` com P2002 = acompanhar o existente. `applyEdits` com `FOR UPDATE` e comparação. Dump antes de toda remoção, na mesma chamada, com a remoção abortada na falha | `server-jobs.test.ts` (dois pedidos, um job), `cell-edits.test.ts` e `sql-workbench-writes.test.ts` (conflito sem mudar linha), `app-database-service.test.ts` (dump falho não remove) | A chave única impede duplicata mesmo com o core reiniciando |
| data/schema & recovery | Nenhum modelo de servidor, liberação, consulta salva, dump ou Redis em `schema.prisma`; `AuditAction` é enum Prisma | Cinco migrations aditivas, `0031` a `0035`, nos três conjuntos, com o reverso no cabeçalho. Valores de enum só acrescentados. `app_redis` em `Cascade` com o app; `database_dumps` sem FK para sobreviver ao app | `harness-migrate-fresh.mjs --expect=<nome>` a cada fase; `bancos-gerenciados-migrations-contract.test.ts` | Reverso de cada migration; nada destrutivo em tabela existente |
| failure / retry / restart | A instalação pelo `apt` pode encontrar a trava ou ser interrompida pelo reinício do core; o `apt` pode ficar com `dpkg` pela metade | `DPkg::Lock::Timeout=300` com passo `apt_wait`; `dpkg --configure -a` antes de instalar; reconciliação de jobs na subida (`server-boot.ts`); "Tentar de novo" relança a mesma operação | `server-jobs.test.ts` (interrompido, retomado, apt ocupado); smoke no `vps`: `systemctl restart aioson-play-online` no meio de `postgresql-install` e "Tentar de novo" | O próximo `-install` reaproveita o que o `apt` já fez |
| compatibility (distribuições e versões) | PostgreSQL 14, 15 ou 16 e Redis 6.0 ou 7.0 por distribuição; Debian 12 sem `mysql-server`; Redis 6.0 sem `resetchannels` e `&` (`researchs/pacotes-banco-distros-2026/summary.md`); `CREATEROLE` mais amplo no PG 14 e 15; a imagem de release sem cliente PostgreSQL (`docker/release/Dockerfile:114-119`); a unit modelo do Redis no Ubuntu inferida, não conferida | Versão sempre lida do servidor. Regras ACL pela versão. Pacote MySQL por `/etc/os-release` com o motor exibido. `postgresql-client` na imagem. Nomes de PostgreSQL até 63. A credencial do painel com `CREATEROLE` nunca chega à bancada | `acl-rules.test.ts`, `server-provisioner.test.ts`; smoke na bancada em Ubuntu 22.04 (MariaDB e `--db postgres`) e Debian 12 (`--db postgres`, motor MySQL = MariaDB), com `systemctl cat redis-server@.service` | Instalação falha com o motivo e "Usar uma conexão externa"; nada é criado |
| performance / limits | Uma tabela grande sem `LIMIT` estouraria a memória do core se o resultado viesse inteiro (o `pg` acumula as linhas) | Leitura por stream e cursor com corte em 500 linhas e 1 MB; células acima de 64 KB devolvem só o tamanho; `SCAN COUNT 200`; valores Redis até 256 KB ou 500 itens | `result-limits.test.ts`; `sql-workbench-engines.test.ts` com 100 mil linhas semeadas (corte e memória estável) | Sem estado |
| resource (VPS de 2 GB) | OQ-bgr-03 (dono @qa): MariaDB, PostgreSQL, dois Redis e apps no mesmo VPS | Teto padrão de 256 MB por Redis, ajustável pela tela; aviso de fila em 85% no assistente e sinal em 90% | Medição de `free -m` no `vps` com tudo instalado, registrada para o QA | "Ajustar teto" |
| observability | RULE-bgr-07 (F15) | Valores novos de `AuditAction` com alvo e classe de erro | Asserções de auditoria nos testes de router de cada fase (AC-bgr-11, AC-bgr-38) | Trilha só de inserção |
| external URL (SEC-SBD-06) | URL de Redis externo (BR-bgr-22) e URL de banco externo (existente) | Redis externo: esquema `redis` ou `rediss`, usuário, senha, host e porta validados no servidor, até 2048. O core não conecta a ela na instalação, só a grava. Banco externo segue `testDatabaseConnection` | `app-redis-service.test.ts` (formatos recusados), `wizard-redis-block.test.ts` | Entrada recusada não grava nada |
| accessibility / localization | Telas novas de abas, grade, gaveta e modais; o painel não tem primitivo de abas nem de aviso | `ui/tabs.tsx` com `role=tablist` e setas; modais nativos com foco preso e `Esc`; alvos de 44 px abaixo de 900 px; lacre, pauta e progresso parados sob movimento reduzido; chaves `workbench.*`, `services.servers.*`, `wizard.redis.*` nos dois idiomas | Testes de componente do painel; `aioson verify:artifact . --kind=visual --slug=bancos-gerenciados --url=<painel> --runtime` na Fase 8 | Sem estado |
| dependency risk | `apps/core/package.json` sem cliente MySQL e Redis | `mysql2` 3.24.4 e `ioredis` 5.11.1 exatos, só no core | `pnpm install --frozen-lockfile`; os testes de E2E por motor | Remover a dependência desliga só a bancada daquele motor |

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-bgr-bancada-sql | modify | Dependências do core sem cliente MySQL (`apps/core/package.json:35-49`) | apps/core/package.json, pnpm-lock.yaml | `mysql2` 3.24.4 exato |
| CAP-bgr-bancada-sql | modify | Enum `AuditAction` termina em `background_owner_action` (`schema.prisma:138`); não há credencial de bancada | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Os 22 valores novos de `AuditAction`; modelo `WorkbenchCredential` (`workbench_credentials`: servidor, banco, usuário, segredo cifrado) |
| CAP-bgr-bancada-sql | create | Última migration `0030_background_queues` nos três conjuntos; precedente de enum em `0026_app_databases` | apps/core/prisma/migrations/0031_sql_workbench/migration.sql, apps/core/prisma/migrations-mysql/0031_sql_workbench/migration.sql, apps/core/prisma/migrations-postgresql/0031_sql_workbench/migration.sql | `MODIFY COLUMN action ENUM(...)` e `ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS` para os 22 valores; tabela `workbench_credentials`; reverso no cabeçalho |
| CAP-bgr-bancada-sql | create | Molde `apps/core/tests/migrations/play-vivo-migrations-contract.test.ts` | apps/core/tests/migrations/bancos-gerenciados-migrations-contract.test.ts | Contrato das migrations `0031` a `0035` nos três conjuntos (tabelas, colunas, enum, reverso) |
| CAP-bgr-bancada-sql | modify | União `AuditAction` (`apps/core/src/audit/types.ts:8-103`) | apps/core/src/audit/types.ts | Os 22 valores, com comentário de origem (F15) |
| CAP-bgr-bancada-sql | create | Nenhuma lista de objetos do sistema; banco do Play em `DATABASE_URL`, tenant `play_online` (`provisioner.ts:112`), Auth `aioson_auth` (`install.sh:819-831`) | apps/core/src/sql-workbench/system-objects.ts | Bancos, usuários, esquemas e tabelas de credenciais da RULE-bgr-01, com o nome real do banco do painel lido da URL; `isSystemDatabase`, `isSystemUser`, `systemReferenceIn(tokens)`, resumo para o rodapé |
| CAP-bgr-bancada-sql | create | Nenhum parser de SQL no repositório; o desktop usa `sqlparser` e recusa o que não sabe proteger (`protection.rs:1-8`, pesquisa SRC-01 §3) | apps/core/src/sql-workbench/statement-classifier.ts | Tokenizador com aspas e comentários, separação de comandos, classes da RULE-bgr-21, tabela-alvo, presença de `WHERE`, tokens proibidos e referências do sistema; desconhecido = recusado |
| CAP-bgr-bancada-sql | create | Registros existentes: `AppDatabase` (`schema.prisma`), `DatabaseService` (644-676), `repositoryDatabaseOf` (`unrecorded-database.ts:21-29`) | apps/core/src/sql-workbench/database-catalog.ts | Árvore por origem (servidor do Play com motor e versão, servidor instalado, container, conexão externa com host); app ou avulso; estado do lacre da sessão; bancos do sistema fora |
| CAP-bgr-bancada-sql | create | `readEnvFile` (`env-reader.ts`), `decryptDatabaseSecret` (`secret-crypto.ts:28-42`), `DatabaseCredential` (`schema.prisma:678-694`) | apps/core/src/sql-workbench/connection-resolver.ts | Credencial limitada por origem (RULE-bgr-26); nunca a do painel nem a de admin |
| CAP-bgr-bancada-sql | create | Nenhum cliente de admin além do Prisma do painel (`server-provisioner.ts:19-22`, `services.ts:344-347`) | apps/core/src/db-servers/admin-client.ts | Interface `ServerAdminClient` (`query`, `execute`, `close`) com implementações Prisma (servidor do painel), `pg` e `mysql2` (servidores instalados, credencial cifrada) |
| CAP-bgr-bancada-sql | create | Repositório usa a credencial do Play (`install-actions.ts:347-366`) | apps/core/src/sql-workbench/workbench-users.ts | Cria, sob demanda, `aioson_wb_<hash8>` só no banco e pelos hosts da RULE-bgr-25; guarda cifrado; remove com o banco |
| CAP-bgr-bancada-sql | create | `pg` 8.23 já usado em `connection-tester.ts:251-267` | apps/core/src/sql-workbench/drivers/postgres-session.ts | `BEGIN READ ONLY`, `statement_timeout`, cursor com `FETCH` em blocos, cancelamento por `pg_cancel_backend`, metadados de coluna e tabela de origem |
| CAP-bgr-bancada-sql | create | Nenhum driver MySQL além do Prisma | apps/core/src/sql-workbench/drivers/mysql-session.ts | `START TRANSACTION READ ONLY`, `stream()` com corte, `KILL QUERY` por segunda conexão, `orgTable`/`orgName` |
| CAP-bgr-bancada-sql | create | Limites do desktop (`result.rs:13-16`, `execution.rs:16`, pesquisa SRC-01 §3) | apps/core/src/sql-workbench/result-limits.ts | 500 linhas, 1 MB, 64 KB por célula (só o tamanho), 1 MB de SQL, 30 s; motivo do corte |
| CAP-bgr-bancada-sql | create | Nenhum executor | apps/core/src/sql-workbench/query-runner.ts | Classifica, recusa sem enviar, executa protegido, registra o comando por aba, cancela, interrompe em 30 s, traduz erros |
| CAP-bgr-bancada-sql | create | Nenhuma leitura de catálogo de tabelas | apps/core/src/sql-workbench/schema-inspector.ts | Esquemas (PostgreSQL), tabelas, colunas (nome, tipo, nulo, padrão), PK, FKs e índices por `information_schema` e `pg_catalog` |
| CAP-bgr-bancada-sql | create | Routers registrados em `_root.ts:33-62`, molde `app-databases.ts` | apps/core/src/api/routers/sql-workbench.ts | `catalog`, `inspect`, `execute`, `cancel`, `recordExport`, todos `protectedProcedure` |
| CAP-bgr-bancada-sql | modify | `appRouter` (`_root.ts:33-62`) | apps/core/src/api/routers/_root.ts | `sqlWorkbench`, `serverView`, `dbServers`, `appRedis`, `redisWorkbench` registrados nas fases que os criam |
| CAP-bgr-bancada-sql | modify | `buildServices` (`services.ts:304-501`) | apps/core/src/api/services.ts | Serviços da bancada, visão do servidor, dumps, servidores e Redis no grafo |
| CAP-bgr-bancada-sql | create | Molde de teste unitário do core | apps/core/tests/sql-workbench/statement-classifier.test.ts | Classes, comentários e aspas, dois comandos, `INTO OUTFILE`, `COPY ... PROGRAM`, `LOAD_FILE`, `CALL`, `CREATE EXTENSION`, `GRANT`, `DROP DATABASE`, referências a `mysql.user` e `pg_authid` |
| CAP-bgr-bancada-sql | create | Nenhum | apps/core/tests/sql-workbench/system-objects.test.ts | VPS e hospedada (`play_online`), Auth, usuários do sistema (AC-bgr-12) |
| CAP-bgr-bancada-sql | create | `fake-mysql-server.ts` em `apps/core/tests/app-database/` | apps/core/tests/sql-workbench/database-catalog.test.ts | Quatro origens, avulso, sistema oculto, rodapé (AC-bgr-01, AC-bgr-47) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/core/tests/sql-workbench/connection-resolver.test.ts | Credencial por origem; nunca painel nem admin (AC-bgr-46) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/core/tests/sql-workbench/query-runner.test.ts | Espião do driver: escrita protegida, classe proibida e objeto do sistema não enviados; um comando por aba; cancelar; 30 s (AC-bgr-02, AC-bgr-03, AC-bgr-07, AC-bgr-12, AC-bgr-46) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/core/tests/sql-workbench/result-limits.test.ts | Cortes por linha, byte e célula com o motivo (AC-bgr-03) |
| CAP-bgr-bancada-sql | create | Molde `apps/core/tests/api/app-databases-router.test.ts` | apps/core/tests/api/sql-workbench-router.test.ts | Sem `x-internal-auth` recusado; `recordExport` audita `db_export` (AC-bgr-04) |
| CAP-bgr-bancada-sql | create | Molde `apps/core/tests/e2e/cli-install.test.ts:35-41` | apps/core/tests/e2e/sql-workbench-engines.test.ts | `E2E_DB=1` com MariaDB e PostgreSQL reais: SELECT, cancelar, 30 s, limites com 100 mil linhas, contagem antes e depois de escrita recusada, inspeção de colunas e índices (AC-bgr-02, AC-bgr-03, AC-bgr-07, AC-bgr-43) |
| CAP-bgr-bancada-sql | modify | Job `e2e-smoke` com MariaDB 10.11 (`ci.yml:139-214`) | .github/workflows/ci.yml | Serviços `postgres:16` e `redis:7` no job; roda os testes `tests/e2e/sql-workbench-*.test.ts`, `server-admin-engines`, `dumps-engines`, `app-redis-acl` e `redis-workbench-engine` |
| CAP-bgr-bancada-sql | modify | `NAV_ITEMS` com 9 itens e grupo `background` (`nav-items.ts:13-54`) | apps/panel/lib/nav-items.ts | Grupo `data` antes de `background` com `/workbench`, `/workbench/server`, `/workbench/redis`; ícones novos na união |
| CAP-bgr-bancada-sql | modify | `ICONS` (`Sidebar.tsx:36-48`) | apps/panel/components/features/Sidebar.tsx | Ícones `database`, `server`, `redis` (lucide-react) |
| CAP-bgr-bancada-sql | modify | Afirma 9 itens e o grupo `background` por último (`two-channel-curation.test.ts:60-109`) | apps/panel/tests/lib/two-channel-curation.test.ts | 12 itens, grupo `data` antes de `background`, chaves `shell.nav` em paridade (AC-bgr-41) |
| CAP-bgr-bancada-sql | modify | Namespaces até `background` (pt-BR 1048) | apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | `shell.nav.groups.data` e itens; `workbench.*` nos dois idiomas |
| CAP-bgr-bancada-sql | create | Não há primitivo de abas; a única faixa é de links (`AppBackgroundTabs.tsx`) | apps/panel/components/ui/tabs.tsx | `Tabs` com `role=tablist`, `aria-selected`, setas e Home/End, painel associado |
| CAP-bgr-bancada-sql | create | Rotas de `app/(panel)/` sem bancada | apps/panel/app/(panel)/workbench/page.tsx | Bancada: catálogo pelo core, `?db=` pré-seleciona e expande |
| CAP-bgr-bancada-sql | create | Nenhum componente | apps/panel/components/features/workbench/WorkbenchShell.tsx | Árvore, editor e resultado; árvore vira seletor abaixo de 980 px |
| CAP-bgr-bancada-sql | create | Nenhum | apps/panel/components/features/workbench/DatabaseTree.tsx | Origens, bancos com app ou avulso e lacre, tabelas expansíveis com colunas, chaves e índices, rodapé dos ocultos (AC-bgr-01, AC-bgr-43) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/panel/components/features/workbench/QueryTabs.tsx | Abas "+" e "×", banco e SQL por aba, Executar e Ctrl+Enter, Cancelar, desativado enquanto roda (AC-bgr-02) |
| CAP-bgr-bancada-sql | create | Nenhuma grade no painel | apps/panel/components/features/workbench/ResultGrid.tsx | Linhas, tempo, tabela, corte nomeado, erro junto ao resultado, vazio, fichas abaixo de 700 px (AC-bgr-03) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/panel/components/features/workbench/WorkbenchStates.tsx | Conectando, nenhum banco (Catálogo e Serviços), servidor sem resposta com host, porta, hora, "Tentar de novo" e Serviços (AC-bgr-05) |
| CAP-bgr-bancada-sql | create | Nenhum CSV no painel | apps/panel/lib/workbench-csv.ts | CSV do resultado carregado com escape e NULL vazio, nome da tabela (AC-bgr-04) |
| CAP-bgr-bancada-sql | create | `getOwnerUserId` + `redirect('/login')` (`database-actions.ts:23-29`) | apps/panel/lib/workbench-actions.ts | Catálogo, inspeção, executar, cancelar, registrar exportação |
| CAP-bgr-bancada-sql | modify | Card com create/apply/connect/remove (`ManagedDatabaseCard.tsx:151-236`) | apps/panel/components/features/ManagedDatabaseCard.tsx | "Abrir na bancada" leva a `/workbench?db=<chave>` (AC-bgr-06) |
| CAP-bgr-bancada-sql | create | Molde `app-database-card.test.ts:13-49` | apps/panel/tests/lib/workbench-tree.test.ts | Origens, avulso, lacre, rodapé, seletor estreito, colunas e índices (AC-bgr-01, AC-bgr-43) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/panel/tests/lib/workbench-results.test.ts | Abas, executar desativado, corte, erro, vazio, estados (AC-bgr-02, AC-bgr-03, AC-bgr-05) |
| CAP-bgr-bancada-sql | create | Nenhum | apps/panel/tests/lib/workbench-csv.test.ts | Escape de vírgula, aspas, quebra e NULL (AC-bgr-04) |
| CAP-bgr-bancada-sql | create | Molde `database-actions.test.ts` | apps/panel/tests/lib/workbench-actions.test.ts | Sem sessão vai ao login e nada chama o core (AC-bgr-37) |
| CAP-bgr-bancada-sql | create | Formato de `.aioson/qa/walkthroughs/play-vivo/heartbeat.json` | .aioson/qa/walkthroughs/bancos-gerenciados/workbench-read.json | `abrir-banco-na-arvore`, `executar-sql`, `cancelar-consulta`, `recusar-escrita-protegida`, `recusar-banco-do-sistema`, `exportar-csv`, `abrir-na-bancada-pelo-app` |
| CAP-bgr-bancada-sql | create | `aioson harness:init` semeia; molde `.aioson/plans/play-vivo/harness-contract.json` | .aioson/plans/bancos-gerenciados/harness-contract.json | RG-build, RG-migrate (`--expect=0035_app_redis`), RG-boot, RG-smoke (Fase 8) |
| CAP-bgr-bancada-sql | create | Molde `apps/core/scripts/harness-smoke-play-vivo.mjs` | apps/core/scripts/harness-smoke-bancos-gerenciados.mjs | Smoke pelo stack real: bancada lê, recusa e escreve com liberação; dump e restauração; servidor instalado; app PostgreSQL com Redis (Fase 8) |
| CAP-bgr-bancada-sql | create | Roteiros hospedados do `play-online-cloud` | .aioson/qa/walkthroughs/bancos-gerenciados/hosted-workbench.json, .aioson/qa/walkthroughs/bancos-gerenciados/release-image-workbench.json | Bancada sobre o banco que o Play alcança na hospedada e na imagem; Serviços diz que instalar servidores só existe no VPS (AC-bgr-39) |
| CAP-bgr-modo-protegido | create | Nenhuma liberação; sessão só por `x-actor-user` (`context.ts:22-37`) | apps/core/src/sql-workbench/write-grants.ts | Conceder, revogar e conferir por sessão (sha256) e alvo (`database`, `redis_prefix`, `server_view`), 10 min |
| CAP-bgr-modo-protegido | create | Nenhum | apps/core/src/sql-workbench/write-preview.ts | Efeito do comando (linhas atingidas e linhas que somem) e `confirmToken` de 2 min ligado ao hash do SQL, sessão e banco |
| CAP-bgr-modo-protegido | create | Nenhum | apps/core/src/sql-workbench/cell-edits.ts | Aplicar edições numa transação com `FOR UPDATE` e comparação; conflito desfaz e devolve as chaves |
| CAP-bgr-modo-protegido | create | Criados na Fase 1 pelas linhas de CAP-bgr-bancada-sql; esta fase os estende | apps/core/src/sql-workbench/query-runner.ts, apps/core/src/api/routers/sql-workbench.ts | Caminho de escrita: liberação, token, transação própria, linhas mudadas, auditoria `db_workbench_write`/`db_workbench_ddl`; procedimentos `grantWrite`, `revokeWrite`, `writeStatus`, `preview`, `applyEdits` |
| CAP-bgr-modo-protegido | modify | Sem tabela de liberação | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Modelo `WorkbenchWriteGrant` (`workbench_write_grants`) |
| CAP-bgr-modo-protegido | create | Sequência após `0031` | apps/core/prisma/migrations/0032_workbench_writes/migration.sql, apps/core/prisma/migrations-mysql/0032_workbench_writes/migration.sql, apps/core/prisma/migrations-postgresql/0032_workbench_writes/migration.sql | Tabelas `workbench_write_grants` e `saved_queries`; reverso no cabeçalho |
| CAP-bgr-modo-protegido | create | Nenhum | apps/core/tests/sql-workbench/write-grants.test.ts | Outra sessão protegida, vencimento, revogação, alvo diferente |
| CAP-bgr-modo-protegido | create | Nenhum | apps/core/tests/sql-workbench/write-preview.test.ts | UPDATE e DELETE sem WHERE com contagem, DROP e TRUNCATE com as linhas, token vencido ou de outro SQL recusado |
| CAP-bgr-modo-protegido | create | Nenhum | apps/core/tests/sql-workbench/cell-edits.test.ts | Aplicar, conflito por linha mudada e sumida sem mudar nada (BR-bgr-23) |
| CAP-bgr-modo-protegido | create | Molde do router da Fase 1 | apps/core/tests/api/sql-workbench-writes-router.test.ts | Escrita sem liberação e sem token recusada; auditoria sem SQL, valores nem mensagem (AC-bgr-09, AC-bgr-11) |
| CAP-bgr-modo-protegido | create | Molde `sql-workbench-engines.test.ts` | apps/core/tests/e2e/sql-workbench-writes.test.ts | MariaDB e PostgreSQL reais: escrita com token, edição com conflito, prazo vencido com comando em curso terminando (AC-bgr-08, AC-bgr-09, AC-bgr-10) |
| CAP-bgr-modo-protegido | create | `consumeSecondFactor` é privado de um arquivo `'use server'` (`auth-actions.ts:571-612`) | apps/panel/lib/second-factor.ts | Conferência de código TOTP e de código de recuperação fora de arquivo de server action |
| CAP-bgr-modo-protegido | modify | `enforceSecondFactor` e `consumeSecondFactor` (`auth-actions.ts:510-612`) | apps/panel/lib/auth-actions.ts | Passa a importar de `second-factor.ts`; login inalterado |
| CAP-bgr-modo-protegido | create | `exchangeCredentials` (`aioson-com-client.ts:76-139`), `PrismaLoginAttemptStore` (`rate-limit.ts:47-96`), bearer com e-mail (`aioson-com-client.ts:8-14`) | apps/panel/lib/reauth.ts | Reautenticação da sessão: 2FA no Play ou senha no aioson.com com o mesmo usuário; limite `reauth:<ownerUserId>` sem IP; motivos `invalid`, `limited` (com a hora), `aioson_com_unavailable` |
| CAP-bgr-modo-protegido | create | Criado na Fase 1 pela linha de CAP-bgr-bancada-sql; esta fase o estende | apps/panel/lib/workbench-actions.ts | `unlockWriteAction`, `lockWriteAction`, `previewAction`, `applyEditsAction` |
| CAP-bgr-modo-protegido | create | Nenhum | apps/panel/components/features/workbench/WriteSeal.tsx | Lacre prata "Protegido · só leitura" e ouro "Escrita liberada" com 10:00 contando, pauta que esvazia, "Voltar ao protegido"; parado sob movimento reduzido |
| CAP-bgr-modo-protegido | create | `Dialog` nativo (`ui/dialog.tsx:26-84`) | apps/panel/components/features/workbench/ReauthDialog.tsx | Borda em ouro; nome do banco digitado quando pedido; código ou senha conforme o 2FA; erro junto ao campo; mensagem do limite; reaproveitado pela visão do servidor e pela troca de senha de admin |
| CAP-bgr-modo-protegido | create | `confirmActions` (`AppDatabaseDialogs.tsx:45-60`) | apps/panel/components/features/workbench/WriteConfirmDialog.tsx | Modal da RULE-bgr-22 com comando, tabela e efeito; Cancelar não envia |
| CAP-bgr-modo-protegido | create | Criados na Fase 1 pelas linhas de CAP-bgr-bancada-sql; esta fase os estende | apps/panel/components/features/workbench/ResultGrid.tsx, apps/panel/components/features/workbench/QueryTabs.tsx | Edição de célula por dois cliques ou Enter, pendentes marcadas, Aplicar com modal, Descartar, conflitos com "Recarregar"; recusa com "Liberar escrita" |
| CAP-bgr-modo-protegido | create | Não há aviso transitório no painel | apps/panel/components/ui/toast.tsx | Região `aria-live` com ação opcional e prazo |
| CAP-bgr-modo-protegido | create | Molde `apps/panel/tests/lib/rate-limit.test.ts` | apps/panel/tests/lib/reauth.test.ts | 2FA no Play, senha no aioson.com, outro usuário recusado, quinta falha pausa 15 min, login livre, aioson.com fora (AC-bgr-36) |
| CAP-bgr-modo-protegido | create | Nenhum | apps/panel/tests/lib/second-factor.test.ts | Código válido, inválido e de recuperação |
| CAP-bgr-modo-protegido | create | Nenhum | apps/panel/tests/lib/workbench-write-seal.test.ts | Lacre nos dois estados, prazo, aviso de vencimento, modal de escrita, edição (AC-bgr-08, AC-bgr-09, AC-bgr-10) |
| CAP-bgr-modo-protegido | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write.json | `liberar-escrita`, `editar-celula-e-aplicar`, `devolver-protegido` |
| CAP-bgr-consultas-salvas | create | O desktop guarda consultas em SQLite (`commands.rs:235-239`); o schema não tem modelo | apps/core/src/sql-workbench/saved-queries.ts | Listar, criar, atualizar SQL e banco, renomear, apagar; nome obrigatório, até 60, único sem diferenciar caixa; SQL até 1 MB |
| CAP-bgr-consultas-salvas | modify | Sem modelo de consulta | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Modelo `SavedQuery` (`saved_queries`, tabela criada na `0032`) |
| CAP-bgr-consultas-salvas | create | Router criado na Fase 1 pela linha de CAP-bgr-bancada-sql; esta fase o estende | apps/core/src/api/routers/sql-workbench.ts | Procedimentos `savedQueries.list`, `create`, `update`, `rename`, `remove` |
| CAP-bgr-consultas-salvas | create | Nenhum | apps/core/tests/sql-workbench/saved-queries.test.ts | Unicidade, tamanho, vazio, atualizar e renomear |
| CAP-bgr-consultas-salvas | create | Gaveta `ui/drawer.tsx` | apps/panel/components/features/workbench/SavedQueriesDrawer.tsx | Lista com nome, banco e SQL; Abrir em nova aba sem executar; Renomear; Apagar com modal; estado vazio |
| CAP-bgr-consultas-salvas | create | Nenhum | apps/panel/components/features/workbench/SaveQueryDialog.tsx | Nome com erro junto ao campo; "Atualizar <nome>" ou "Salvar como nova" numa aba aberta de consulta salva |
| CAP-bgr-consultas-salvas | create | Regra `crud-surface-integrity` (teste que dirige o formulário) | apps/panel/tests/lib/workbench-saved-queries.test.ts | Cria, abre, atualiza, renomeia e apaga uma consulta específica e confere qual mudou (AC-bgr-13) |
| CAP-bgr-visao-servidor | create | Reservados implícitos em `server-provisioner.ts:67-68` | apps/core/src/server-admin/reserved-names.ts | Nomes da RULE-bgr-24, padrão `^[a-z][a-z0-9_]*$`, 64 para banco e 3 a 32 para usuário |
| CAP-bgr-visao-servidor | create | Nenhuma listagem; `canAdministerServer` (`server-provisioner.ts:153-160`) | apps/core/src/server-admin/server-directory.ts | Servidores visíveis (o do painel e os instalados) e cliente de admin de cada um |
| CAP-bgr-visao-servidor | create | Criação de banco em `server-provisioner.ts:225-264` | apps/core/src/server-admin/database-admin.ts | Listar com app, tamanho e tabelas; criar avulso; apagar avulso com dump; recusar banco de app com o caminho (RULE-bgr-19) |
| CAP-bgr-visao-servidor | create | Hosts por `userHostsFor` (`server-provisioner.ts:141-144`) | apps/core/src/server-admin/user-admin.ts | Listar com hosts, acesso e banco; criar (senha uma vez); trocar senha de avulso; alterar acesso (usuário de app nunca vira leitura); apagar, com recusa para usuário de app |
| CAP-bgr-visao-servidor | create | Routers no molde de `app-databases.ts` | apps/core/src/api/routers/server-view.ts | `status` (contagens sem lista), `unlock`, `databases.*`, `users.*`, todos conferindo a liberação `server_view` |
| CAP-bgr-visao-servidor | modify | Sem registro de banco avulso | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Modelos `StandaloneDatabase` (`standalone_databases`) e `DatabaseDump` (`database_dumps`) |
| CAP-bgr-visao-servidor | create | Sequência após `0032` | apps/core/prisma/migrations/0033_server_view_dumps/migration.sql, apps/core/prisma/migrations-mysql/0033_server_view_dumps/migration.sql, apps/core/prisma/migrations-postgresql/0033_server_view_dumps/migration.sql | Tabelas `standalone_databases` e `database_dumps`; reverso no cabeçalho |
| CAP-bgr-visao-servidor | create | Nenhum | apps/core/tests/server-admin/reserved-names.test.ts | Reservados, padrão e tamanhos |
| CAP-bgr-visao-servidor | create | `fake-mysql-server.ts` | apps/core/tests/server-admin/database-admin.test.ts | Criar, recusar banco de app, apagar só com dump, dump falho não apaga (AC-bgr-15) |
| CAP-bgr-visao-servidor | create | `fake-mysql-server.ts` | apps/core/tests/server-admin/user-admin.test.ts | Hosts da RULE-bgr-25, leitura e total, recusas de usuário de app, senha só na resposta (AC-bgr-16) |
| CAP-bgr-visao-servidor | create | Molde de router | apps/core/tests/api/server-view-router.test.ts | Sem liberação nada é listado; contagens; auditoria de criação, remoção e troca de senha (AC-bgr-14, AC-bgr-38) |
| CAP-bgr-visao-servidor | create | Molde E2E | apps/core/tests/e2e/server-admin-engines.test.ts | MariaDB e PostgreSQL reais: banco e usuário de leitura criados, acesso conferido, apagados (AC-bgr-15, AC-bgr-16) |
| CAP-bgr-visao-servidor | create | Rotas de `app/(panel)/` | apps/panel/app/(panel)/workbench/server/page.tsx | Visão do servidor |
| CAP-bgr-visao-servidor | create | Nenhum | apps/panel/components/features/workbench/ServerView.tsx | Estado de permissão negada só com o pedido de reautenticação e as contagens; contador de 10 min; abas por servidor e por seção |
| CAP-bgr-visao-servidor | create | Nenhum | apps/panel/components/features/workbench/ServerDatabasesPanel.tsx | Lista; criar com validação junto ao campo; apagar avulso com nome digitado e dump; recusa de banco de app com link |
| CAP-bgr-visao-servidor | create | Nenhum | apps/panel/components/features/workbench/ServerUsersPanel.tsx | Lista; criar com senha uma vez (revelar, copiar); trocar senha; alterar acesso; apagar com modal |
| CAP-bgr-visao-servidor | create | Molde `database-actions.ts` | apps/panel/lib/server-view-actions.ts | Reautenticar (via `reauth.ts`), listar, criar, alterar, apagar |
| CAP-bgr-visao-servidor | create | Regra `crud-surface-integrity` | apps/panel/tests/lib/server-view.test.ts | Permissão negada; cria um banco e um usuário, altera o acesso de um usuário específico, apaga; recusas (AC-bgr-14, AC-bgr-15, AC-bgr-16) |
| CAP-bgr-visao-servidor | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/server-view.json | `reautenticar-visao-servidor`, `criar-banco`, `apagar-banco-com-dump`, `criar-usuario`, `alterar-acesso-usuario`, `apagar-usuario` |
| CAP-bgr-dump | create | Dump só de container, sem credencial (`databases.ts:343-413`) | apps/core/src/dumps/dump-service.ts | Pasta `0700`, arquivos `0600`, nome com alvo e hora, registro em `database_dumps`, auditoria `db_dump_create`, poda de 7 dias |
| CAP-bgr-dump | create | Nenhum | apps/core/src/dumps/sql-dump.ts | `mysqldump` com `--defaults-extra-file` `0600`, `pg_dump --format=custom` com `PGPASSWORD`, container por `docker exec -e NOME`; erro com a causa (disco, servidor fora, versão do cliente) |
| CAP-bgr-dump | create | Rotas Fastify fora do tRPC com segredo (`server.ts:62-124`) | apps/core/src/dumps/download-route.ts | `GET /dumps/:id` com `x-internal-auth`, só dump `download` de até 15 min, `Content-Disposition` |
| CAP-bgr-dump | modify | `startApiServer` (`server.ts:27-131`) | apps/core/src/api/server.ts | Registra a rota de download |
| CAP-bgr-dump | modify | `removeForUninstall` remove sem dump (`app-database-service.ts:409-434`) | apps/core/src/app-database/app-database-service.ts | Dump antes de remover banco do Play, de servidor instalado, de container e do Repositório; falha aborta (BR-bgr-27); `dumpForApp`; status com pendentes |
| CAP-bgr-dump | modify | Passo 2.5 devolve o app a `stopped` na falha (`uninstall.ts:265-297`) | apps/core/src/lifecycle/uninstall.ts | Motivo `database_dump_failed` com a causa |
| CAP-bgr-dump | modify | `SYSTEM_TASK_NAMES` e definições (`system-tasks.ts:33-123`) | apps/core/src/background/system-tasks.ts | Tarefa `dumps_retention` (`0 4 * * *` UTC) |
| CAP-bgr-dump | modify | Casos das tarefas | apps/core/tests/background/system-tasks.test.ts | `dumps_retention` garantida e executada |
| CAP-bgr-dump | modify | Lista de tarefas na tela (`SystemTasksList.tsx:33`) | apps/panel/components/features/background/SystemTasksList.tsx | `dumps_retention` com rótulo |
| CAP-bgr-dump | create | Nenhum | apps/core/tests/dumps/dump-service.test.ts | Permissões, nome, registro, poda, auditoria |
| CAP-bgr-dump | create | Nenhum | apps/core/tests/dumps/sql-dump.test.ts | Argv sem a senha canário, arquivo temporário apagado, erro com causa (AC-bgr-18) |
| CAP-bgr-dump | create | Molde `restart-trigger.test.ts` de servidor real | apps/core/tests/dumps/download-route.test.ts | Sem segredo 401; dump velho ou de remoção 404; corpo e cabeçalhos |
| CAP-bgr-dump | create | Molde E2E | apps/core/tests/e2e/dumps-engines.test.ts | Dump e restauração por `mysql` e `pg_restore` com os dados de volta (AC-bgr-17) |
| CAP-bgr-dump | modify | Casos de remoção na desinstalação | apps/core/tests/app-database/app-database-service.test.ts, apps/core/tests/lifecycle/uninstall.test.ts | Dump antes de remover em cada origem; falha do dump para antes de qualquer remoção |
| CAP-bgr-dump | modify | `ensure_filesystem` e `ensure_database` (`install.sh:262-283`) | scripts/install.sh | Pasta `dumps` `0700` do usuário do serviço; `postgresql-client` e `mariadb-client` sempre |
| CAP-bgr-dump | modify | Runtime sem cliente PostgreSQL (`docker/release/Dockerfile:114-119`) | docker/release/Dockerfile | `postgresql-client` |
| CAP-bgr-dump | modify | Seções de instalação e de problemas (`docs/installation.md:30-185`) | docs/installation.md | Dumps: onde ficam, retenção, como restaurar (`pg_restore`, `mysql`, script `RESTORE` do JSONL) |
| CAP-bgr-dump | create | Proxy de corpo com sessão (`apps/panel/app/api/install/stream/route.ts:12-61`) | apps/panel/app/api/dumps/download/route.ts | Confere a sessão, repassa `GET /dumps/:id` do core ao navegador |
| CAP-bgr-dump | create | Nenhum | apps/panel/tests/lib/dump-download-route.test.ts | Sem sessão 401; repassa corpo e nome |
| CAP-bgr-card-app | modify | Card mostra só `hasMigrations` booleano (`ManagedDatabaseCard.tsx:289-332`) | apps/panel/components/features/ManagedDatabaseCard.tsx | "Baixar dump"; aplicadas e pendentes nomeadas; "Aplicar migrations" desativado com "Nenhuma migration pendente"; "Registrar para abrir na bancada" para `DATABASE_URL` não registrado |
| CAP-bgr-card-app | modify | `ApplyMigrationsDialog` (`AppDatabaseDialogs.tsx:97`) | apps/panel/components/features/AppDatabaseDialogs.tsx | Modal lista as pendentes |
| CAP-bgr-card-app | modify | `AppDatabaseStatusView` (`database-actions.ts:32-48`) | apps/panel/lib/database-actions.ts | `appliedCount`, `pendingMigrations`, `workbenchKey`; `createAppDumpAction` |
| CAP-bgr-card-app | modify | Procedimentos `status`, `create`, `applyMigrations` (`app-databases.ts:28-62`) | apps/core/src/api/routers/app-databases.ts | Status com pendentes e chave da bancada; `dump` (motivo `download`, auditoria `db_export`) |
| CAP-bgr-card-app | modify | Só nomes aplicados pela saída do deploy (`migration-runner.ts:95-97`) | apps/core/src/app-database/migration-runner.ts | `pendingMigrations(installDir, credencial)` por pastas e `_prisma_migrations` |
| CAP-bgr-card-app | modify | Casos de nomes aplicados | apps/core/tests/app-database/migration-runner.test.ts | Pendentes por pasta sem linha concluída |
| CAP-bgr-card-app | modify | Casos do card (`app-database-card.test.ts`) | apps/panel/tests/lib/app-database-card.test.ts | Botões novos, pendentes, desativado sem pendência, registrar (AC-bgr-19) |
| CAP-bgr-card-app | create | Card do banco renderizado na página do app em `apps/panel/app/(panel)/apps/` (`page.tsx:276`, rota dinâmica do slug), que passa a renderizar este card logo abaixo | apps/panel/components/features/AppRedisCard.tsx | Prefixo, usuário, chaves em cada servidor, as quatro variáveis, "Abrir no Redis"; vazio "Este app não usa Redis" (AC-bgr-44, Fase 6) |
| CAP-bgr-card-app | create | Nenhum | apps/panel/lib/app-redis-actions.ts | Status do Redis do app (Fase 6) |
| CAP-bgr-card-app | create | Molde `app-database-card.test.ts` | apps/panel/tests/lib/app-redis-card.test.ts | Com Redis e vazio (AC-bgr-44, Fase 6) |
| CAP-bgr-card-app | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/app-card.json | `baixar-dump`, `aplicar-migrations`, "Abrir no Redis" |
| CAP-bgr-servidores | create | Único auxiliar root é o reinício do Auth (`aioson-auth-restart@.service:22`) | scripts/db-helper/aioson-db-helper.sh | Auxiliar das 21 operações, distribuição por `/etc/os-release`, `apt` com trava de 300 s, status em JSON, credencial de admin, configuração Redis do desktop, recusa ao motor do painel |
| CAP-bgr-servidores | modify | `install_auth_restart_units` (`install.sh:997-1028`), sequência principal 1441-1492 | scripts/install.sh | `install_db_helper`: copia o auxiliar `root:root 0755`, grava `/etc/aioson/play-online.conf`, gera e liga os sockets da lista fixa, idempotente na re-execução (AC-bgr-24) |
| CAP-bgr-servidores | modify | Laço de units (`uninstall.sh:86-95`) | scripts/uninstall.sh | Remove sockets, units, auxiliar e conf; preserva servidores instalados e dados, e diz isso |
| CAP-bgr-servidores | modify | Tabela de units e seção ADR-ase-04 (`scripts/systemd/README.md:6-84`) | scripts/systemd/README.md | Auxiliar de bancos: operações, caminho root, sockets |
| CAP-bgr-servidores | modify | Units no item 8 (`docs/installation.md:47-50`) | docs/installation.md | Servidores de banco pelo painel e o que a re-execução preserva |
| CAP-bgr-servidores | modify | `bash -n` e shellcheck (`ci.yml:15-24`) | .github/workflows/ci.yml | Inclui `scripts/db-helper/aioson-db-helper.sh` |
| CAP-bgr-servidores | modify | `write_env` (`docker/release/entrypoint.sh:107-160`) | docker/release/entrypoint.sh | `PLAY_INSTALL_FORM=image` |
| CAP-bgr-servidores | modify | `FROM ubuntu:22.04` com MariaDB pré-instalado e repositório Docker `jammy` (`docker/dev-vps/Dockerfile:15,24-30,61-69`) | docker/dev-vps/Dockerfile | `ARG BASE_IMAGE` (ubuntu:22.04, ubuntu:24.04, debian:12), repositório Docker pela distribuição, `ARG PREINSTALL_MARIADB` |
| CAP-bgr-servidores | modify | Serviço `vps` (`docker-compose.yml:13-91`) | docker/dev-vps/docker-compose.yml | Build args de `VPS_BASE_IMAGE` e `VPS_PREINSTALL_MARIADB` |
| CAP-bgr-servidores | modify | Reinstala só cinco units (`simulate.sh:104-119`) | docker/dev-vps/simulate.sh | Reinstala auxiliar e sockets |
| CAP-bgr-servidores | modify | Seções da bancada (`README.md:247-302`) | docker/dev-vps/README.md | Como subir Ubuntu e Debian, MariaDB ou `--db postgres`, e conferir o auxiliar |
| CAP-bgr-servidores | modify | Core sem Redis (`apps/core/package.json`) | apps/core/package.json, pnpm-lock.yaml | `ioredis` 5.11.1 exato |
| CAP-bgr-servidores | modify | Sem modelo de servidor | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Modelos `DatabaseServer` (`database_servers`) e `DatabaseServerJob` (`database_server_jobs`, `active_key` único) |
| CAP-bgr-servidores | create | Sequência após `0033` | apps/core/prisma/migrations/0034_database_servers/migration.sql, apps/core/prisma/migrations-mysql/0034_database_servers/migration.sql, apps/core/prisma/migrations-postgresql/0034_database_servers/migration.sql | Tabelas `database_servers` e `database_server_jobs`; reverso no cabeçalho |
| CAP-bgr-servidores | create | `SocketRestartTrigger` (`restart-trigger.ts:61-118`) | apps/core/src/db-servers/helper-client.ts | Lista de operações espelhando o auxiliar; gatilho por socket; leitura de `<op>.status`, `.admin` e `.log`; indisponível vs falhou |
| CAP-bgr-servidores | create | Nenhum marcador de forma | apps/core/src/db-servers/install-form.ts | `vps`, `image`, `legacy_vps` |
| CAP-bgr-servidores | create | Nenhum registro | apps/core/src/db-servers/server-registry.ts | Servidor do painel registrado na subida (motor e versão), instalados com credencial cifrada, teto, dados preservados |
| CAP-bgr-servidores | create | Reivindicação com guarda (`prisma-adapter.ts:100-120`), P2002 (`pending-delivery-store.ts:94-134`) | apps/core/src/db-servers/server-jobs.ts | Job por servidor, acompanhamento, finalização (cifra, prova, versão), recuperação na subida, "Tentar de novo" |
| CAP-bgr-servidores | create | Leitura sem privilégio de `systemctl` (`monitor.ts:316-328`) | apps/core/src/db-servers/server-status.ts | Estado, versão, bancos e dados, memória e teto do Redis, disco do diretório de dados (`fs.statfs` no ancestral acessível), log |
| CAP-bgr-servidores | create | Nenhum cliente Redis | apps/core/src/db-servers/redis-client.ts | Conexões de admin e de app (`ioredis`), `INFO`, `CONFIG SET`/`CONFIG REWRITE`, `ACL SETUSER`/`ACL SAVE` |
| CAP-bgr-servidores | create | Nenhum | apps/core/src/db-servers/server-actions.ts | Reiniciar; desinstalar recusado com apps e nunca no servidor do painel; apagar dados com nome e dump; reinstalar reaproveita dados; trocar senha de admin e ajustar teto pela conexão de admin (validado contra memória usada e `os.totalmem()`) |
| CAP-bgr-servidores | create | Routers no molde de `auth-service.ts` | apps/core/src/api/routers/db-servers.ts | `list`, `detail`, `install`, `job`, `restart`, `uninstall`, `changeAdminPassword`, `setMaxmemory`, `logs`, `attention` |
| CAP-bgr-servidores | modify | Subida com `ensureSystemSchedules` e `recoverInterrupted` (`server-boot.ts:37-44`) | apps/core/src/api/server-boot.ts | Registra o servidor do painel e reconcilia jobs interrompidos |
| CAP-bgr-servidores | create | Contrato de unit em `restart-trigger.test.ts:131-166` | apps/core/tests/db-servers/helper-units.test.ts | `install.sh` gera as 21 units com argumento fixo, socket `0600`, auxiliar copiado como root; `uninstall.sh` remove (AC-bgr-23, AC-bgr-24) |
| CAP-bgr-servidores | create | Nenhum | apps/core/tests/db-servers/db-helper-script.test.ts | Lista de operações do script igual à do core; recusa ao motor do painel; `bind 127.0.0.1`, `user default off`; `DPkg::Lock::Timeout` |
| CAP-bgr-servidores | create | Socket Unix real como `restart-trigger.test.ts:26-129` | apps/core/tests/db-servers/helper-client.test.ts | Gatilho, socket ausente, status parcial e final |
| CAP-bgr-servidores | create | Nenhum | apps/core/tests/db-servers/server-jobs.test.ts | Um job por servidor, acompanhar, `apt_wait`, interrompido na subida, retomado, falha com motivo (AC-bgr-21) |
| CAP-bgr-servidores | create | Nenhum | apps/core/tests/db-servers/server-actions.test.ts | Recusas, preservar e apagar, teto fora dos limites, troca de senha sem mexer nos apps (AC-bgr-22, AC-bgr-42) |
| CAP-bgr-servidores | create | Nenhum | apps/core/tests/db-servers/server-status.test.ts | Linhas por motor, "não se aplica" e motor da distribuição para MySQL (AC-bgr-20) |
| CAP-bgr-servidores | create | Nenhum | apps/core/tests/db-servers/install-form.test.ts | Três formas |
| CAP-bgr-servidores | create | Molde de router | apps/core/tests/api/db-servers-router.test.ts | Procedimentos e auditoria de instalação, reinício, troca de senha, teto e desinstalação (AC-bgr-38) |
| CAP-bgr-servidores | modify | Página só com o card do Auth (`services/page.tsx:17-41`) | apps/panel/app/(panel)/services/page.tsx | Bloco de atenção, servidores e card do Auth |
| CAP-bgr-servidores | create | Nenhum | apps/panel/components/features/services/DatabaseServersSection.tsx | Linhas; mensagem da hospedada e da imagem; mensagem do VPS antigo no lugar de "Instalar" (AC-bgr-23) |
| CAP-bgr-servidores | create | Card do Auth como modelo de linha (`AuthServiceCard.tsx:82-269`) | apps/panel/components/features/services/DatabaseServerRow.tsx | Estado, versão, uso com medidor, ações |
| CAP-bgr-servidores | create | Gaveta `ui/drawer.tsx` | apps/panel/components/features/services/ServerDetailDrawer.tsx | Pacote, escuta, dados, credencial cifrada, teto com "Ajustar teto", apps vinculados com link, log recente |
| CAP-bgr-servidores | create | Nenhum | apps/panel/components/features/services/ServerInstallProgress.tsx | Passos (pedido ao auxiliar, `apt` ocupado, pacote, inicialização, credencial, login de prova), falha com "Tentar de novo"; usado também pelo assistente e pelo card |
| CAP-bgr-servidores | create | `confirmActions` e `RemoveContainerDialog` | apps/panel/components/features/services/ServerDialogs.tsx | Instalar, reiniciar, desinstalar (preservar ou apagar com nome e dump), ajustar teto, trocar senha (com `ReauthDialog`) |
| CAP-bgr-servidores | create | Molde `auth-service-actions.ts` | apps/panel/lib/db-server-actions.ts | Ações dos servidores e polling do job |
| CAP-bgr-servidores | create | Molde `auth-service-actions.test.ts:224-478` | apps/panel/tests/lib/database-servers.test.ts | Linhas por estado, modal e progresso, detalhe, desinstalar, VPS antigo, hospedada (AC-bgr-20, AC-bgr-21, AC-bgr-22, AC-bgr-42) |
| CAP-bgr-servidores | create | Nenhum | apps/panel/tests/lib/db-server-actions.test.ts | Sem sessão vai ao login |
| CAP-bgr-servidores | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/services-servers.json | `instalar-servidor`, `reiniciar-servidor`, `desinstalar-servidor` |
| CAP-bgr-sinais | create | Nenhuma superfície de atenção (`AuthServiceCard.tsx:215-231` só para o Auth) | apps/core/src/db-servers/server-signals.ts | Servidor fora com os apps sem banco; Redis a 90% do teto ou mais; disco a 85% ou mais |
| CAP-bgr-sinais | create | Nenhum | apps/core/tests/db-servers/server-signals.test.ts | Cada sinal e nenhum (AC-bgr-25) |
| CAP-bgr-sinais | create | Nenhum | apps/panel/components/features/services/ServerAttention.tsx | "Pede atenção" com "Reiniciar", "Ver log", "Ver as chaves da fila", "Detalhes do servidor"; ausente sem sinal |
| CAP-bgr-sinais | create | Nenhum | apps/panel/tests/lib/server-attention.test.ts | Três sinais e ausência (AC-bgr-25) |
| CAP-bgr-assistente-instala | modify | `decidePlan` com `play_server` ou `external` (`app-database-service.ts:184-207`), `create` (288-322) | apps/core/src/app-database/app-database-service.ts | Decisão com servidor do motor (`play_server`, `managed_server`, `install_server`, `external` com motivo `image`, `helper_missing`, `legacy_postgres_role`, `install_failed`); `create` instala antes |
| CAP-bgr-assistente-instala | modify | Só MySQL; PostgreSQL vira `server_postgresql` (`server-provisioner.ts:189-264`) | apps/core/src/app-database/server-provisioner.ts | Caminho PostgreSQL (role, banco, `REVOKE PUBLIC`, `GRANT CONNECT` ao admin, 63 caracteres); alvo de servidor instalado pelo `admin-client.ts`; capacidade por `pg_roles` |
| CAP-bgr-assistente-instala | modify | `prepareWizardSession` decide o plano (`install-runner.ts:340-430`) | apps/core/src/install-wizard/install-runner.ts | Decisão com os servidores do registro e a forma da instalação |
| CAP-bgr-assistente-instala | modify | `advance` exige URL testada (`wizard-router.ts:174-293`), `prepare` (309-362) | apps/core/src/install-wizard/wizard-router.ts | `installServer` (cria ou acompanha o job); `advance` exige o servidor no ar quando o plano é `install_server` |
| CAP-bgr-assistente-instala | modify | Campos `databasePlan`/`databaseEngine` (`session-store.ts:32-36,70-71`) | apps/core/src/install-wizard/session-store.ts | Tipos dos planos novos (coluna `VarChar(16)` já comporta) |
| CAP-bgr-assistente-instala | modify | Passo 8.5 provisiona no servidor do Play (`install.ts:380-403`) | apps/core/src/lifecycle/install.ts | Provisiona no servidor do motor; rollback desfaz só o que é do app (RULE-bgr-20) |
| CAP-bgr-assistente-instala | modify | Status com `canCreate` (`app-databases.ts:28-38`) | apps/core/src/api/routers/app-databases.ts | `create` devolve o job quando precisa instalar |
| CAP-bgr-assistente-instala | modify | Role PostgreSQL só com `LOGIN`, pulado na re-execução (`install.sh:479-520`) | scripts/install.sh | `ensure_postgres_app_privileges`: `ALTER ROLE aioson CREATEDB CREATEROLE` a cada execução com `--db postgres` (BR-bgr-21) |
| CAP-bgr-assistente-instala | modify | Casos de `decidePlan` e `create` | apps/core/tests/app-database/app-database-service.test.ts | Ramos BR-bgr-01 a BR-bgr-07 e BR-bgr-21 |
| CAP-bgr-assistente-instala | modify | Casos MySQL | apps/core/tests/app-database/server-provisioner.test.ts | SQL do PostgreSQL, nomes de 63, capacidade por `pg_roles` |
| CAP-bgr-assistente-instala | modify | Casos da etapa | apps/core/tests/install-wizard/wizard-database-step.test.ts | Instalar e continuar, `advance` antes do fim recusado, falha com conexão externa (AC-bgr-26, AC-bgr-27) |
| CAP-bgr-assistente-instala | modify | Casos de instalação com banco | apps/core/tests/lifecycle/install-database.test.ts | Banco em servidor instalado; falha mantém o servidor e desfaz o app |
| CAP-bgr-assistente-instala | create | Molde E2E | apps/core/tests/e2e/postgres-app-provisioning.test.ts | PostgreSQL real: role e banco exclusivos, `PUBLIC` sem `CONNECT`, outro role recusado, migrations aplicadas (AC-bgr-26) |
| CAP-bgr-assistente-instala | modify | Etapa com `play_server` ou `external` (`DatabaseStep.tsx:16-145`) | apps/panel/components/features/wizard/DatabaseStep.tsx | Ramos novos, "Instalar <motor> e continuar" com progresso, "Continuar" desativado até o fim, falha com "Tentar de novo" e "Usar uma conexão externa" |
| CAP-bgr-assistente-instala | modify | `ReviewStep` (`InstallWizardFlow.tsx:522-569`) | apps/panel/components/features/wizard/InstallWizardFlow.tsx | Revisão "novo, no PostgreSQL deste Play (<banco>)"; gating do continuar |
| CAP-bgr-assistente-instala | modify | Ações do assistente | apps/panel/lib/wizard-actions.ts | `installWizardServerAction` e polling do job |
| CAP-bgr-assistente-instala | modify | `createAppDatabaseAction` (`database-actions.ts:74`) | apps/panel/lib/database-actions.ts, apps/panel/components/features/ManagedDatabaseCard.tsx | "Criar banco" mostra o progresso da instalação antes de criar (AC-bgr-28) |
| CAP-bgr-assistente-instala | modify | Casos da etapa (`wizard-database-step.test.ts:20-34`) | apps/panel/tests/lib/wizard-database-step.test.ts | Ramos, progresso, continuar desativado, falha (AC-bgr-26, AC-bgr-27, AC-bgr-29) |
| CAP-bgr-assistente-instala | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/wizard-install-postgres.json | `instalar-e-continuar-no-assistente`, `testar-conexao-externa` |
| CAP-bgr-assistente-instala | create | Modelo `docker/dev-vps/marketplace/apps/db-probe/` | docker/dev-vps/marketplace/apps/queue-probe/manifest.json, docker/dev-vps/marketplace/apps/queue-probe/package.json, docker/dev-vps/marketplace/apps/queue-probe/package-lock.json, docker/dev-vps/marketplace/apps/queue-probe/server.mjs, docker/dev-vps/marketplace/apps/queue-probe/prisma/schema.prisma, docker/dev-vps/marketplace/apps/queue-probe/prisma/migrations/20261012000001_init/migration.sql, docker/dev-vps/marketplace/apps/queue-probe/prisma/migrations/migration_lock.toml, docker/dev-vps/marketplace/apps/queue-probe/.env.example | App de teste Prisma PostgreSQL com BullMQ: grava nota, publica job na fila, worker consome; `.env.example` com `DATABASE_URL` postgresql e `REDIS_URL` |
| CAP-bgr-redis-app | create | Detecção só de banco (`database-requirement.ts:34-55`) | apps/core/src/app-redis/redis-requirement.ts | `REDIS_URL` ou `PROJECT_*_REDIS_URL` no `.env.example` |
| CAP-bgr-redis-app | create | Regras do desktop (`managed_redis_config.rs:126-140`) | apps/core/src/app-redis/acl-rules.ts | Regras por versão (6.0 sem `resetchannels` e `&`) |
| CAP-bgr-redis-app | create | Nenhum | apps/core/src/app-redis/app-redis-service.ts | Plano (`managed`, `install`, `external`), usuário nos dois servidores, `ACL SAVE`, as quatro variáveis, remoção com dump, chaves apagadas e `ACL DELUSER`, URL externa validada |
| CAP-bgr-redis-app | create | Nenhum | apps/core/src/dumps/redis-dump.ts | JSONL `{ key, ttl, dump }` em base64 por `SCAN`/`DUMP`/`PTTL` |
| CAP-bgr-redis-app | create | Routers no molde de `app-databases.ts` | apps/core/src/api/routers/app-redis.ts | `status` do card |
| CAP-bgr-redis-app | modify | Sem Redis | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | Modelo `AppRedis` (`app_redis`, `Cascade`); `InstallSession.redisPlan` |
| CAP-bgr-redis-app | create | Sequência após `0034` | apps/core/prisma/migrations/0035_app_redis/migration.sql, apps/core/prisma/migrations-mysql/0035_app_redis/migration.sql, apps/core/prisma/migrations-postgresql/0035_app_redis/migration.sql | Tabela `app_redis`; coluna `install_sessions.redis_plan`; reverso no cabeçalho |
| CAP-bgr-redis-app | modify | Passo 8.5 do banco (`install.ts:380-403`) | apps/core/src/lifecycle/install.ts | Passo do Redis com rollback (`drop_app_redis`) e variáveis no `.env` |
| CAP-bgr-redis-app | modify | Passo 2.5 do banco (`uninstall.ts:123-128`) | apps/core/src/lifecycle/uninstall.ts | Remoção do Redis com dump; falha aborta como o banco |
| CAP-bgr-redis-app | modify | `SECRET_SUBSTRINGS` com `DATABASE_URL` (`env-reader.ts:123-144`) | apps/core/src/lifecycle/runners/env-reader.ts | `REDIS_URL` |
| CAP-bgr-redis-app | modify | Decisão do banco no preparo | apps/core/src/install-wizard/install-runner.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/install-wizard/session-store.ts | Plano Redis, URL externa testada por formato e guardada como o `DATABASE_URL`, aviso da fila a 85% |
| CAP-bgr-redis-app | create | Nenhum | apps/core/tests/app-redis/redis-requirement.test.ts | Chaves detectadas e ignoradas |
| CAP-bgr-redis-app | create | Nenhum | apps/core/tests/app-redis/acl-rules.test.ts | Regras 6.0 e 7.x |
| CAP-bgr-redis-app | create | Nenhum | apps/core/tests/app-redis/app-redis-service.test.ts | Provisionar, variáveis, externo, remoção com dump, dump falho aborta (AC-bgr-30, AC-bgr-31, AC-bgr-45) |
| CAP-bgr-redis-app | create | Nenhum | apps/core/tests/dumps/redis-dump.test.ts | Formato e restauração por `RESTORE` |
| CAP-bgr-redis-app | create | Molde E2E | apps/core/tests/e2e/app-redis-acl.test.ts | Redis real: usuário não lê outro prefixo, não roda `FLUSHALL`, `CONFIG`, `SCAN` |
| CAP-bgr-redis-app | modify | Casos de mascaramento | apps/core/tests/lifecycle/env-reader.test.ts | As quatro variáveis: URLs mascaradas, prefixo visível |
| CAP-bgr-redis-app | modify | Casos de instalação e desinstalação | apps/core/tests/lifecycle/install-database.test.ts, apps/core/tests/lifecycle/uninstall.test.ts | Redis provisionado e desfeito; removido com dump |
| CAP-bgr-redis-app | create | Campo mascarado (`DatabaseConnectionField.tsx:112-207`) | apps/panel/components/features/wizard/RedisBlock.tsx | Usuário, prefixo, as quatro variáveis, instalar se faltar, aviso da fila; URL externa mascarada, sem autocompletar, com formato validado junto ao campo |
| CAP-bgr-redis-app | modify | `envFieldsForForm` tira só `DATABASE_URL` (`DatabaseStep.tsx:31-33`), etapa do banco (`InstallWizardFlow.tsx:139-155`) | apps/panel/components/features/wizard/DatabaseStep.tsx, apps/panel/components/features/wizard/InstallWizardFlow.tsx | Tira as quatro variáveis quando há plano Redis; renderiza o bloco Redis; Revisão |
| CAP-bgr-redis-app | modify | Confirmação nomeia o banco | apps/panel/components/features/UninstallConfirm.tsx, apps/panel/tests/lib/uninstall-confirm.test.ts | Nomeia o prefixo Redis (AC-bgr-31) |
| CAP-bgr-redis-app | create | Molde `wizard-database-step.test.ts` | apps/panel/tests/lib/wizard-redis-block.test.ts | Bloco, aviso, externo com formato inválido (AC-bgr-30, AC-bgr-45) |
| CAP-bgr-redis-app | modify | Guia do desenvolvedor de apps | .aioson/docs/integrations/aioson-app-developer-guide.md | Como declarar Redis pelo `.env.example` e as quatro variáveis (F12) |
| CAP-bgr-redis-app | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis.json | Bloco Redis no assistente e app `queue-probe` respondendo |
| CAP-bgr-bancada-redis | create | Navegador do desktop (`redis_bench.rs:86-114`) | apps/core/src/redis-workbench/key-browser.ts | Prefixos por servidor; `SCAN MATCH <prefixo>* COUNT 200` pela conexão de admin com cursor; filtro por texto e tipo |
| CAP-bgr-bancada-redis | create | `redis_bench.rs:193-240` | apps/core/src/redis-workbench/value-reader.ts | Valor por tipo até 256 KB ou 500 itens |
| CAP-bgr-bancada-redis | create | `redis_bench.rs:244-300`, `redis_bench_commands.rs:245-275` | apps/core/src/redis-workbench/key-mutations.ts | TTL de 1 s a 30 dias; apagar com `DUMP` + `UNLINK` e desfazer por `RESTORE` em 10 s; esvaziar prefixo com dump; esvaziar servidor (admin) com dump; todos exigem a liberação |
| CAP-bgr-bancada-redis | create | `redis_console.rs:1-16` | apps/core/src/redis-workbench/console-policy.ts | Lista permitida e recusada da RULE-bgr-15, KEYS sugere SCAN, FLUSHDB e FLUSHALL viram confirmação, chave fora do prefixo recusada, escrita exige liberação |
| CAP-bgr-bancada-redis | create | `redis_bench.rs:321-370` | apps/core/src/redis-workbench/redis-metrics.ts | Chaves, memória e teto, acertos do cache ou jobs BullMQ esperando e falhos, texto da política no teto |
| CAP-bgr-bancada-redis | create | Routers | apps/core/src/api/routers/redis-workbench.ts | `servers`, `keys`, `value`, `metrics`, `setTtl`, `deleteKey`, `undoDelete`, `flushPrefix`, `flushServer`, `console` |
| CAP-bgr-bancada-redis | create | Nenhum | apps/core/tests/redis-workbench/key-browser.test.ts | `MATCH` sempre com o prefixo, paginação, filtros |
| CAP-bgr-bancada-redis | create | Nenhum | apps/core/tests/redis-workbench/key-mutations.test.ts | TTL fora do intervalo, desfazer, sem liberação recusado, dump antes de esvaziar (AC-bgr-33) |
| CAP-bgr-bancada-redis | create | Nenhum | apps/core/tests/redis-workbench/console-policy.test.ts | Cada recusa, chave fora do prefixo, escrita sem liberação (AC-bgr-34) |
| CAP-bgr-bancada-redis | create | Nenhum | apps/core/tests/redis-workbench/redis-metrics.test.ts | Cache e fila |
| CAP-bgr-bancada-redis | create | Molde de router | apps/core/tests/api/redis-workbench-router.test.ts | Auditoria de TTL, chave apagada, escrita no console e esvaziamento (AC-bgr-38) |
| CAP-bgr-bancada-redis | create | Molde E2E | apps/core/tests/e2e/redis-workbench-engine.test.ts | Redis real: SCAN por prefixo, valor, TTL, apagar e desfazer, esvaziar com JSONL (AC-bgr-32, AC-bgr-33) |
| CAP-bgr-bancada-redis | create | Rotas de `app/(panel)/` | apps/panel/app/(panel)/workbench/redis/page.tsx | Dados › Redis |
| CAP-bgr-bancada-redis | create | Nenhum | apps/panel/components/features/workbench/RedisWorkbench.tsx | Abas Cache e Fila, seletor de prefixo, métricas, estado vazio com o motivo (AC-bgr-35) |
| CAP-bgr-bancada-redis | create | Nenhum | apps/panel/components/features/workbench/RedisKeyList.tsx | Lista com filtro por texto e tipo, "carregar mais" |
| CAP-bgr-bancada-redis | create | `ui/toast.tsx` da Fase 2 | apps/panel/components/features/workbench/RedisValuePanel.tsx | Valor, TTL com erro junto ao campo, apagar com modal e "Desfazer" |
| CAP-bgr-bancada-redis | create | Nenhum | apps/panel/components/features/workbench/RedisConsole.tsx | Console com histórico, recusas e sugestão |
| CAP-bgr-bancada-redis | create | `RemoveContainerDialog` (nome digitado) | apps/panel/components/features/workbench/RedisFlushDialog.tsx | Esvaziar prefixo ou servidor com nome e dump |
| CAP-bgr-bancada-redis | create | Molde `database-actions.ts` | apps/panel/lib/redis-workbench-actions.ts | Ações da bancada Redis com sessão |
| CAP-bgr-bancada-redis | create | Molde de teste de componente | apps/panel/tests/lib/redis-workbench.test.ts | Abas, métricas, lista, valor, controles desativados sem liberação, vazio (AC-bgr-32, AC-bgr-33, AC-bgr-35) |
| CAP-bgr-bancada-redis | create | Nenhum | apps/panel/tests/lib/redis-console.test.ts | Recusas e confirmação de FLUSH (AC-bgr-34) |
| CAP-bgr-bancada-redis | create | Formato dos roteiros | .aioson/qa/walkthroughs/bancos-gerenciados/redis-workbench.json | `navegar-chaves-redis`, `editar-ttl`, `apagar-chave-com-desfazer`, `esvaziar-prefixo-com-dump`, `console-redis` |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-bgr-bancada-sql | 1 | apps/core/package.json, pnpm-lock.yaml, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0031_sql_workbench/migration.sql, apps/core/prisma/migrations-mysql/0031_sql_workbench/migration.sql, apps/core/prisma/migrations-postgresql/0031_sql_workbench/migration.sql, apps/core/tests/migrations/bancos-gerenciados-migrations-contract.test.ts, apps/core/src/audit/types.ts, apps/core/src/sql-workbench/system-objects.ts, apps/core/src/sql-workbench/statement-classifier.ts, apps/core/src/sql-workbench/database-catalog.ts, apps/core/src/sql-workbench/connection-resolver.ts, apps/core/src/db-servers/admin-client.ts, apps/core/src/sql-workbench/workbench-users.ts, apps/core/src/sql-workbench/drivers/postgres-session.ts, apps/core/src/sql-workbench/drivers/mysql-session.ts, apps/core/src/sql-workbench/result-limits.ts, apps/core/src/sql-workbench/query-runner.ts, apps/core/src/sql-workbench/schema-inspector.ts, apps/core/src/api/routers/sql-workbench.ts, apps/core/src/api/routers/_root.ts, apps/core/src/api/services.ts, apps/core/tests/sql-workbench/statement-classifier.test.ts, apps/core/tests/sql-workbench/system-objects.test.ts, apps/core/tests/sql-workbench/database-catalog.test.ts, apps/core/tests/sql-workbench/connection-resolver.test.ts, apps/core/tests/sql-workbench/query-runner.test.ts, apps/core/tests/sql-workbench/result-limits.test.ts, apps/core/tests/api/sql-workbench-router.test.ts, apps/core/tests/e2e/sql-workbench-engines.test.ts, .github/workflows/ci.yml, apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/components/ui/tabs.tsx, apps/panel/app/(panel)/workbench/page.tsx, apps/panel/components/features/workbench/WorkbenchShell.tsx, apps/panel/components/features/workbench/DatabaseTree.tsx, apps/panel/components/features/workbench/QueryTabs.tsx, apps/panel/components/features/workbench/ResultGrid.tsx, apps/panel/components/features/workbench/WorkbenchStates.tsx, apps/panel/lib/workbench-csv.ts, apps/panel/lib/workbench-actions.ts, apps/panel/components/features/ManagedDatabaseCard.tsx, apps/panel/tests/lib/workbench-tree.test.ts, apps/panel/tests/lib/workbench-results.test.ts, apps/panel/tests/lib/workbench-csv.test.ts, apps/panel/tests/lib/workbench-actions.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/workbench-read.json, .aioson/plans/bancos-gerenciados/harness-contract.json, apps/core/scripts/harness-smoke-bancos-gerenciados.mjs, .aioson/qa/walkthroughs/bancos-gerenciados/hosted-workbench.json, .aioson/qa/walkthroughs/bancos-gerenciados/release-image-workbench.json | `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0031_sql_workbench` + suítes do core e do painel + `sql-workbench-engines.test.ts` com `E2E_DB=1` + roteiro `workbench-read.json` no `vps` |
| CAP-bgr-modo-protegido | 2 | apps/core/src/sql-workbench/write-grants.ts, apps/core/src/sql-workbench/write-preview.ts, apps/core/src/sql-workbench/cell-edits.ts, apps/core/src/sql-workbench/query-runner.ts, apps/core/src/api/routers/sql-workbench.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0032_workbench_writes/migration.sql, apps/core/prisma/migrations-mysql/0032_workbench_writes/migration.sql, apps/core/prisma/migrations-postgresql/0032_workbench_writes/migration.sql, apps/core/tests/sql-workbench/write-grants.test.ts, apps/core/tests/sql-workbench/write-preview.test.ts, apps/core/tests/sql-workbench/cell-edits.test.ts, apps/core/tests/api/sql-workbench-writes-router.test.ts, apps/core/tests/e2e/sql-workbench-writes.test.ts, apps/panel/lib/second-factor.ts, apps/panel/lib/auth-actions.ts, apps/panel/lib/reauth.ts, apps/panel/lib/workbench-actions.ts, apps/panel/components/features/workbench/WriteSeal.tsx, apps/panel/components/features/workbench/ReauthDialog.tsx, apps/panel/components/features/workbench/WriteConfirmDialog.tsx, apps/panel/components/features/workbench/ResultGrid.tsx, apps/panel/components/features/workbench/QueryTabs.tsx, apps/panel/components/ui/toast.tsx, apps/panel/tests/lib/reauth.test.ts, apps/panel/tests/lib/second-factor.test.ts, apps/panel/tests/lib/workbench-write-seal.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write.json | `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0032_workbench_writes && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/sql-workbench-writes.test.ts` + roteiro `workbench-write.json` com 2FA ligado e desligado |
| CAP-bgr-consultas-salvas | 2 | apps/core/src/sql-workbench/saved-queries.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/src/api/routers/sql-workbench.ts, apps/core/tests/sql-workbench/saved-queries.test.ts, apps/panel/components/features/workbench/SavedQueriesDrawer.tsx, apps/panel/components/features/workbench/SaveQueryDialog.tsx, apps/panel/tests/lib/workbench-saved-queries.test.ts | `pnpm --filter @aioson-play-online/core exec vitest run tests/sql-workbench/saved-queries.test.ts && pnpm --filter @aioson-play-online/panel exec vitest run tests/lib/workbench-saved-queries.test.ts` + passos de consulta salva no roteiro `workbench-write.json` |
| CAP-bgr-visao-servidor | 3 | apps/core/src/server-admin/reserved-names.ts, apps/core/src/server-admin/server-directory.ts, apps/core/src/server-admin/database-admin.ts, apps/core/src/server-admin/user-admin.ts, apps/core/src/api/routers/server-view.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0033_server_view_dumps/migration.sql, apps/core/prisma/migrations-mysql/0033_server_view_dumps/migration.sql, apps/core/prisma/migrations-postgresql/0033_server_view_dumps/migration.sql, apps/core/tests/server-admin/reserved-names.test.ts, apps/core/tests/server-admin/database-admin.test.ts, apps/core/tests/server-admin/user-admin.test.ts, apps/core/tests/api/server-view-router.test.ts, apps/core/tests/e2e/server-admin-engines.test.ts, apps/panel/app/(panel)/workbench/server/page.tsx, apps/panel/components/features/workbench/ServerView.tsx, apps/panel/components/features/workbench/ServerDatabasesPanel.tsx, apps/panel/components/features/workbench/ServerUsersPanel.tsx, apps/panel/lib/server-view-actions.ts, apps/panel/tests/lib/server-view.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/server-view.json | `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0033_server_view_dumps && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/server-admin-engines.test.ts` + roteiro `server-view.json` |
| CAP-bgr-dump | 3 | apps/core/src/dumps/dump-service.ts, apps/core/src/dumps/sql-dump.ts, apps/core/src/dumps/download-route.ts, apps/core/src/api/server.ts, apps/core/src/app-database/app-database-service.ts, apps/core/src/lifecycle/uninstall.ts, apps/core/src/background/system-tasks.ts, apps/core/tests/background/system-tasks.test.ts, apps/panel/components/features/background/SystemTasksList.tsx, apps/core/tests/dumps/dump-service.test.ts, apps/core/tests/dumps/sql-dump.test.ts, apps/core/tests/dumps/download-route.test.ts, apps/core/tests/e2e/dumps-engines.test.ts, apps/core/tests/app-database/app-database-service.test.ts, apps/core/tests/lifecycle/uninstall.test.ts, scripts/install.sh, docker/release/Dockerfile, docs/installation.md, apps/panel/app/api/dumps/download/route.ts, apps/panel/tests/lib/dump-download-route.test.ts | `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/dumps-engines.test.ts` (dump e restauração) + `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + no `vps`: desinstalar o `db-probe` gera o dump e `ls -l /opt/aioson/play-online/dumps` mostra `0600` |
| CAP-bgr-card-app | 3 | apps/panel/components/features/ManagedDatabaseCard.tsx, apps/panel/components/features/AppDatabaseDialogs.tsx, apps/panel/lib/database-actions.ts, apps/core/src/api/routers/app-databases.ts, apps/core/src/app-database/migration-runner.ts, apps/core/tests/app-database/migration-runner.test.ts, apps/panel/tests/lib/app-database-card.test.ts, apps/panel/components/features/AppRedisCard.tsx, apps/panel/lib/app-redis-actions.ts, apps/panel/tests/lib/app-redis-card.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/app-card.json | `pnpm --filter @aioson-play-online/panel exec vitest run tests/lib/app-database-card.test.ts tests/lib/app-redis-card.test.ts && pnpm --filter @aioson-play-online/core exec vitest run tests/app-database/migration-runner.test.ts` + roteiro `app-card.json` (Redis na Fase 6) |
| CAP-bgr-servidores | 4 | scripts/db-helper/aioson-db-helper.sh, scripts/install.sh, scripts/uninstall.sh, scripts/systemd/README.md, docs/installation.md, .github/workflows/ci.yml, docker/release/entrypoint.sh, docker/dev-vps/Dockerfile, docker/dev-vps/docker-compose.yml, docker/dev-vps/simulate.sh, docker/dev-vps/README.md, apps/core/package.json, pnpm-lock.yaml, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0034_database_servers/migration.sql, apps/core/prisma/migrations-mysql/0034_database_servers/migration.sql, apps/core/prisma/migrations-postgresql/0034_database_servers/migration.sql, apps/core/src/db-servers/helper-client.ts, apps/core/src/db-servers/install-form.ts, apps/core/src/db-servers/server-registry.ts, apps/core/src/db-servers/server-jobs.ts, apps/core/src/db-servers/server-status.ts, apps/core/src/db-servers/redis-client.ts, apps/core/src/db-servers/server-actions.ts, apps/core/src/api/routers/db-servers.ts, apps/core/src/api/server-boot.ts, apps/core/tests/db-servers/helper-units.test.ts, apps/core/tests/db-servers/db-helper-script.test.ts, apps/core/tests/db-servers/helper-client.test.ts, apps/core/tests/db-servers/server-jobs.test.ts, apps/core/tests/db-servers/server-actions.test.ts, apps/core/tests/db-servers/server-status.test.ts, apps/core/tests/db-servers/install-form.test.ts, apps/core/tests/api/db-servers-router.test.ts, apps/panel/app/(panel)/services/page.tsx, apps/panel/components/features/services/DatabaseServersSection.tsx, apps/panel/components/features/services/DatabaseServerRow.tsx, apps/panel/components/features/services/ServerDetailDrawer.tsx, apps/panel/components/features/services/ServerInstallProgress.tsx, apps/panel/components/features/services/ServerDialogs.tsx, apps/panel/lib/db-server-actions.ts, apps/panel/tests/lib/database-servers.test.ts, apps/panel/tests/lib/db-server-actions.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/services-servers.json | `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0034_database_servers && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && bash -n scripts/db-helper/aioson-db-helper.sh` + bancada Ubuntu 22.04 (MariaDB) e Debian 12 (`--db postgres`): instalar, reiniciar, desinstalar, re-rodar o `install.sh`, roteiro `services-servers.json` |
| CAP-bgr-sinais | 4 | apps/core/src/db-servers/server-signals.ts, apps/core/tests/db-servers/server-signals.test.ts, apps/panel/components/features/services/ServerAttention.tsx, apps/panel/tests/lib/server-attention.test.ts | `pnpm --filter @aioson-play-online/core exec vitest run tests/db-servers/server-signals.test.ts && pnpm --filter @aioson-play-online/panel exec vitest run tests/lib/server-attention.test.ts` + no `vps`: `systemctl stop postgresql` mostra o sinal com os apps |
| CAP-bgr-assistente-instala | 5 | apps/core/src/app-database/app-database-service.ts, apps/core/src/app-database/server-provisioner.ts, apps/core/src/install-wizard/install-runner.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/install-wizard/session-store.ts, apps/core/src/lifecycle/install.ts, apps/core/src/api/routers/app-databases.ts, scripts/install.sh, apps/core/tests/app-database/app-database-service.test.ts, apps/core/tests/app-database/server-provisioner.test.ts, apps/core/tests/install-wizard/wizard-database-step.test.ts, apps/core/tests/lifecycle/install-database.test.ts, apps/core/tests/e2e/postgres-app-provisioning.test.ts, apps/panel/components/features/wizard/DatabaseStep.tsx, apps/panel/components/features/wizard/InstallWizardFlow.tsx, apps/panel/lib/wizard-actions.ts, apps/panel/lib/database-actions.ts, apps/panel/components/features/ManagedDatabaseCard.tsx, apps/panel/tests/lib/wizard-database-step.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/wizard-install-postgres.json, docker/dev-vps/marketplace/apps/queue-probe/manifest.json, docker/dev-vps/marketplace/apps/queue-probe/package.json, docker/dev-vps/marketplace/apps/queue-probe/package-lock.json, docker/dev-vps/marketplace/apps/queue-probe/server.mjs, docker/dev-vps/marketplace/apps/queue-probe/prisma/schema.prisma, docker/dev-vps/marketplace/apps/queue-probe/prisma/migrations/20261012000001_init/migration.sql, docker/dev-vps/marketplace/apps/queue-probe/prisma/migrations/migration_lock.toml, docker/dev-vps/marketplace/apps/queue-probe/.env.example | `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/postgres-app-provisioning.test.ts` + `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + no `vps` sem PostgreSQL: roteiro `wizard-install-postgres.json` com o `queue-probe`; `--db postgres` antes e depois de re-rodar o `install.sh` |
| CAP-bgr-redis-app | 6 | apps/core/src/app-redis/redis-requirement.ts, apps/core/src/app-redis/acl-rules.ts, apps/core/src/app-redis/app-redis-service.ts, apps/core/src/dumps/redis-dump.ts, apps/core/src/api/routers/app-redis.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0035_app_redis/migration.sql, apps/core/prisma/migrations-mysql/0035_app_redis/migration.sql, apps/core/prisma/migrations-postgresql/0035_app_redis/migration.sql, apps/core/src/lifecycle/install.ts, apps/core/src/lifecycle/uninstall.ts, apps/core/src/lifecycle/runners/env-reader.ts, apps/core/src/install-wizard/install-runner.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/install-wizard/session-store.ts, apps/core/tests/app-redis/redis-requirement.test.ts, apps/core/tests/app-redis/acl-rules.test.ts, apps/core/tests/app-redis/app-redis-service.test.ts, apps/core/tests/dumps/redis-dump.test.ts, apps/core/tests/e2e/app-redis-acl.test.ts, apps/core/tests/lifecycle/env-reader.test.ts, apps/core/tests/lifecycle/install-database.test.ts, apps/core/tests/lifecycle/uninstall.test.ts, apps/panel/components/features/wizard/RedisBlock.tsx, apps/panel/components/features/wizard/DatabaseStep.tsx, apps/panel/components/features/wizard/InstallWizardFlow.tsx, apps/panel/components/features/UninstallConfirm.tsx, apps/panel/tests/lib/uninstall-confirm.test.ts, apps/panel/tests/lib/wizard-redis-block.test.ts, .aioson/docs/integrations/aioson-app-developer-guide.md, .aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis.json | `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0035_app_redis && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/app-redis-acl.test.ts` + no `vps`: `queue-probe` instalado processa um job; desinstalar gera o JSONL e apaga usuário e chaves |
| CAP-bgr-bancada-redis | 7 | apps/core/src/redis-workbench/key-browser.ts, apps/core/src/redis-workbench/value-reader.ts, apps/core/src/redis-workbench/key-mutations.ts, apps/core/src/redis-workbench/console-policy.ts, apps/core/src/redis-workbench/redis-metrics.ts, apps/core/src/api/routers/redis-workbench.ts, apps/core/tests/redis-workbench/key-browser.test.ts, apps/core/tests/redis-workbench/key-mutations.test.ts, apps/core/tests/redis-workbench/console-policy.test.ts, apps/core/tests/redis-workbench/redis-metrics.test.ts, apps/core/tests/api/redis-workbench-router.test.ts, apps/core/tests/e2e/redis-workbench-engine.test.ts, apps/panel/app/(panel)/workbench/redis/page.tsx, apps/panel/components/features/workbench/RedisWorkbench.tsx, apps/panel/components/features/workbench/RedisKeyList.tsx, apps/panel/components/features/workbench/RedisValuePanel.tsx, apps/panel/components/features/workbench/RedisConsole.tsx, apps/panel/components/features/workbench/RedisFlushDialog.tsx, apps/panel/lib/redis-workbench-actions.ts, apps/panel/tests/lib/redis-workbench.test.ts, apps/panel/tests/lib/redis-console.test.ts, .aioson/qa/walkthroughs/bancos-gerenciados/redis-workbench.json | `E2E_DB=1 pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/redis-workbench-engine.test.ts` + `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + roteiro `redis-workbench.json` no `vps` com o `queue-probe` |

## Phase 1 — A bancada abre qualquer banco que o Play conhece, só para leitura, pelo grupo Dados e pelo card do app

- CAP/AC: CAP-bgr-bancada-sql (AC-bgr-01, AC-bgr-02, AC-bgr-03, AC-bgr-04, AC-bgr-05, AC-bgr-06, AC-bgr-41, AC-bgr-43, AC-bgr-47); CAP-bgr-modo-protegido, parte protegida (AC-bgr-07, AC-bgr-12, AC-bgr-37, AC-bgr-46); RULE-bgr-01, RULE-bgr-02, RULE-bgr-03, RULE-bgr-05, RULE-bgr-06, RULE-bgr-17, RULE-bgr-18, RULE-bgr-21 (classes), RULE-bgr-26; BR-bgr-10, BR-bgr-11, BR-bgr-17, BR-bgr-18, BR-bgr-19, BR-bgr-24; F6, F7, F11.
- User-visible outcome:
  - **Entrada:** no `vps` com o `db-probe` instalado, "Dados › Bancada" lista o servidor do Play (MariaDB com versão), o `aioson_app_db_probe` com o app e o lacre prata, e o rodapé com os bancos do sistema ocultos. Expandir uma tabela mostra colunas, chaves e índices.
  - **Consulta:** um SELECT numa aba mostra linhas, tempo e tabela; Ctrl+Enter executa; "Cancelar" interrompe um `SELECT SLEEP(60)`; um SELECT sem corte mostra "cortado em 500 linhas".
  - **Recusas:**
    - um UPDATE responde "UPDATE recusado: o banco está protegido", com a contagem de linhas igual;
    - `SELECT * FROM mysql.user` é recusado com a faixa "Banco do sistema";
    - `DROP DATABASE` e `SELECT ... INTO OUTFILE` são recusados nomeando a classe.
  - **CSV:** "Exportar CSV" baixa o resultado.
  - **Card do app:** "Abrir na bancada" abre com o banco expandido.
  - **Outras formas:** com `VPS_DB=postgres`, o mesmo roteiro passa no PostgreSQL. Um banco em container criado antes desta feature abre na bancada.
- Implementation:
  1. `mysql2` no core; `0031_sql_workbench` nos três conjuntos (enum completo e `workbench_credentials`); Postgres regenerado; união `AuditAction`.
  2. `system-objects`, `statement-classifier`, `result-limits`.
  3. `admin-client`, `workbench-users`, `connection-resolver`, `database-catalog`, `schema-inspector`.
  4. Drivers e `query-runner`.
  5. Router `sqlWorkbench`, registro e serviços.
  6. CI com `postgres:16`.
  7. Painel: grupo Dados, `ui/tabs`, página e componentes da bancada, `workbench-csv`, ações e "Abrir na bancada" no card.
  8. i18n `workbench.*`.
  9. Roteiro `workbench-read.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-bancada-sql, exceto `harness-contract.json`, `harness-smoke-bancos-gerenciados.mjs`, `hosted-workbench.json` e `release-image-workbench.json`, que são da Fase 8. Reusa `readEnvFile`, `decryptDatabaseSecret`, `repositoryDatabaseOf`, `Dialog`, `Drawer` e `confirmActions`.
- Verification:
  - **Suítes:** `pnpm install --frozen-lockfile && node apps/core/scripts/harness-migrate-fresh.mjs --expect=0031_sql_workbench && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Motores reais:** `E2E_DB=1 DATABASE_URL=$E2E_DATABASE_URL E2E_POSTGRES_URL=$E2E_POSTGRES_URL pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/sql-workbench-engines.test.ts`.
  - **Bancada:**
    1. Subir com `docker compose -f docker/dev-vps/docker-compose.yml up -d --build` e `MSYS_NO_PATHCONV=1 docker exec aioson-vps vps-provision`.
    2. Rodar `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-read.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`.
    3. Repetir com `VPS_DB=postgres`.
- Done when: AC-bgr-01 a AC-bgr-07, AC-bgr-12, AC-bgr-37, AC-bgr-41, AC-bgr-43, AC-bgr-46 e AC-bgr-47 observáveis pelo painel real nos dois motores; o espião prova que nada foi enviado nas recusas; suítes verdes.

## Phase 2 — O dono libera a escrita com 2FA ou senha, escreve com confirmação, edita células e guarda consultas

- CAP/AC: CAP-bgr-modo-protegido (AC-bgr-08, AC-bgr-09, AC-bgr-10, AC-bgr-11, AC-bgr-36), CAP-bgr-consultas-salvas (AC-bgr-13); RULE-bgr-04, RULE-bgr-07 (bancada), RULE-bgr-21 (escrita), RULE-bgr-22; BR-bgr-09, BR-bgr-12, BR-bgr-23, BR-bgr-26; F5, F15.
- User-visible outcome:
  - **Liberar com 2FA:** "Liberar escrita" abre o modal de borda em ouro; nome do banco e código 2FA certos viram o lacre em ouro com 10:00 contando. Outra sessão do mesmo usuário segue protegida.
  - **Escrever:** um UPDATE sem WHERE abre o modal "atinge 42 linhas em contatos", e confirmar mostra "42 linhas alteradas · registrado na auditoria".
  - **Editar células:** editar uma célula e "Aplicar alterações" confirma em modal. Uma linha mudada por fora devolve o conflito com "Recarregar".
  - **Fim da liberação:** "Voltar ao protegido" encerra na hora; o prazo vencido descarta as pendentes com aviso.
  - **Sem 2FA:** pede a senha. Na quinta falha, a mensagem diz até quando a pausa vale, e o login segue funcionando. Com o aioson.com simulado fora, a liberação é recusada com a sugestão do 2FA.
  - **Consultas salvas:** salvar, abrir sem executar, atualizar, renomear e apagar funcionam e sobrevivem ao recarregar.
- Implementation:
  1. `0032_workbench_writes`.
  2. `write-grants`, `write-preview`, `cell-edits`; caminho de escrita no `query-runner` e procedimentos.
  3. `saved-queries` e procedimentos.
  4. Painel: `second-factor` extraído e `auth-actions` ajustado, `reauth`, ações de liberação, prévia e edição, `WriteSeal`, `ReauthDialog`, `WriteConfirmDialog`, grade editável, `ui/toast`, gaveta e diálogo de consultas.
  5. i18n.
  6. Roteiro `workbench-write.json`, com os passos de consulta salva.
- Create/modify/reuse/retire: as linhas de CAP-bgr-modo-protegido e CAP-bgr-consultas-salvas. Reusa `verifyTotpCode`, `exchangeCredentials` e `PrismaLoginAttemptStore`.
- Verification:
  - **Suítes:** `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0032_workbench_writes && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Motores reais:** `E2E_DB=1 ... vitest run tests/e2e/sql-workbench-writes.test.ts`.
  - **Bancada:** roteiro `workbench-write.json` no `vps`, com o 2FA ativado em Configurações e depois desativado. O aioson.com fora é simulado parando o Catálogo simulado com a sessão já aberta (`docker compose -f docker/dev-vps/docker-compose.yml stop marketplace`): a troca de credenciais cai em `aioson_com_unavailable`.
- Done when: AC-bgr-08 a AC-bgr-11, AC-bgr-13 e AC-bgr-36 observáveis; a auditoria tem as linhas sem SQL nem valores; o teste de formulário de consultas passa.

## Phase 3 — A visão do servidor administra bancos e usuários, toda remoção gera dump, e o card do app baixa o dump e nomeia as migrations pendentes

- CAP/AC: CAP-bgr-visao-servidor (AC-bgr-14, AC-bgr-15, AC-bgr-16), CAP-bgr-dump (AC-bgr-17, AC-bgr-18), CAP-bgr-card-app (AC-bgr-19), AC-bgr-38 (criação, remoção, troca de senha e alteração de acesso de banco e de usuário, download de dump); RULE-bgr-08, RULE-bgr-19, RULE-bgr-24, RULE-bgr-25; BR-bgr-13, BR-bgr-15, BR-bgr-27; F8.
- User-visible outcome:
  - **Acesso:** "Dados › Visão do servidor" mostra só as contagens até a reautenticação; depois lista bancos e usuários com contador de 10 min.
  - **Bancos:** "Criar banco" `relatorios_bi` valida o nome junto ao campo. Apagar o banco do `db-probe` é recusado com o link para a página do app. Apagar `relatorios_bi` pede o nome, gera o dump e nomeia o arquivo.
  - **Usuários:** "Criar usuário" `bi_leitura` de leitura mostra a senha uma vez. O usuário entra só por `localhost` e `127.0.0.1` e só lê aquele banco.
  - **Card do app:** o card do `db-probe` mostra "Baixar dump" (o arquivo baixa), as migrations aplicadas e pendentes, e "Aplicar migrations" desativado sem pendência.
  - **Desinstalar app:** desinstalar o `db-probe` gera o dump antes de remover; com o disco cheio simulado, a desinstalação para e diz a causa.
- Implementation:
  1. `0033_server_view_dumps`.
  2. `server-admin/*` e router `serverView`.
  3. `dumps/*`, rota de download e registro no servidor.
  4. `removeForUninstall` com dump e motivo novo na desinstalação.
  5. Tarefa `dumps_retention`.
  6. `pendingMigrations` e status estendido.
  7. `install.sh` (pasta e clientes) e `postgresql-client` na imagem.
  8. Painel: página e painéis da visão do servidor, ações, rota `api/dumps/download`, card e diálogo de migrations.
  9. Docs de dumps.
  10. Roteiros `server-view.json` e `app-card.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-visao-servidor e CAP-bgr-dump, mais as de CAP-bgr-card-app, exceto `AppRedisCard.tsx`, `app-redis-actions.ts` e `app-redis-card.test.ts`, que são da Fase 6. Reusa `ReauthDialog`, `RemoveContainerDialog` e `userHostsFor`.
- Verification:
  - **Suítes:** `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0033_server_view_dumps && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Motores reais:** `E2E_DB=1 ... vitest run tests/e2e/server-admin-engines.test.ts tests/e2e/dumps-engines.test.ts`.
  - **Bancada (`vps`):**
    1. Rodar os roteiros `server-view.json` e `app-card.json`.
    2. Conferir `MSYS_NO_PATHCONV=1 docker exec aioson-vps ls -l /opt/aioson/play-online/dumps`: arquivos `0600` do `aioson`.
    3. Restaurar o dump com `mysql` num banco novo e conferir as linhas.
    4. Desinstalar o `db-probe` com `/opt/aioson/play-online/dumps` sem escrita: a desinstalação para.
- Done when: AC-bgr-14 a AC-bgr-19 observáveis nos dois motores; o dump restaura; nenhuma senha aparece em `ps` durante o dump (canário no smoke).

## Phase 4 — Serviços lista, instala, reinicia e desinstala os servidores de banco pelo auxiliar root, e abre pelo que pede atenção

- CAP/AC: CAP-bgr-servidores (AC-bgr-20, AC-bgr-21, AC-bgr-22, AC-bgr-23, AC-bgr-24, AC-bgr-42), CAP-bgr-sinais (AC-bgr-25), AC-bgr-38 (servidores); RULE-bgr-09, RULE-bgr-10, RULE-bgr-11, RULE-bgr-12, RULE-bgr-23; BR-bgr-04, BR-bgr-14, BR-bgr-16, BR-bgr-25; F2, F3, F9, F10, F17.
- User-visible outcome:
  - **Linhas em Serviços:**
    - MariaDB do painel, com versão, bancos e dados, sem desinstalar e com o motivo;
    - PostgreSQL "não instalado";
    - Redis cache e fila;
    - MySQL "não se aplica" num Play em MariaDB.
  - **Instalação:**
    - "Instalar" no PostgreSQL abre o modal e mostra os passos até "PostgreSQL 14 instalado e no ar" (Ubuntu 22.04).
    - Um segundo pedido acompanha o mesmo progresso, e recarregar não cancela.
    - Reiniciar o core no meio mostra "interrompida" com "Tentar de novo", que termina.
    - Com outro `apt` rodando, o passo diz que espera.
  - **Detalhe do servidor:**
    - pacote, `127.0.0.1`, dados, credencial cifrada e log;
    - reiniciar com modal;
    - trocar a senha de admin com reautenticação;
    - "Ajustar teto" do Redis valida os limites.
  - **Desinstalar:** com app vinculado é recusado; sem apps, preserva os dados, e reinstalar volta a usá-los.
  - **Atenção:** `systemctl stop redis-server@queue` faz Serviços abrir com "Pede atenção".
  - **Outras formas:**
    - Num VPS sem os sockets, aparece "rode o install.sh de novo".
    - No Debian 12 com `--db postgres`, o MySQL oferece instalar "MariaDB (o MySQL desta distribuição)".
    - Na imagem de release, Serviços diz que instalar servidores só existe no VPS.
- Implementation:
  1. Auxiliar e `install_db_helper` no `install.sh`; `uninstall.sh`, README e docs; CI.
  2. Marcador `PLAY_INSTALL_FORM` na imagem.
  3. Bancada com `BASE_IMAGE` e `PREINSTALL_MARIADB`.
  4. `ioredis`; `0034_database_servers`.
  5. `db-servers/*` e router; subida com registro e reconciliação.
  6. Painel: seção, linha, gaveta, progresso, diálogos, atenção, ações.
  7. i18n `services.servers.*`.
  8. Roteiro `services-servers.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-servidores e CAP-bgr-sinais. Reusa o padrão `aioson-auth-restart`, `SocketRestartTrigger`, `encryptDatabaseSecret`, `Drawer` e `ReauthDialog`.
- Verification:
  - **Suítes:** `pnpm install --frozen-lockfile && node apps/core/scripts/harness-migrate-fresh.mjs --expect=0034_database_servers && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck` + `bash -n scripts/db-helper/aioson-db-helper.sh scripts/install.sh scripts/uninstall.sh`.
  - **Ubuntu 22.04 com MariaDB (bancada reconstruída):**
    1. `MSYS_NO_PATHCONV=1 docker exec aioson-vps stat -c '%U %a' /usr/local/lib/aioson/aioson-db-helper` mostra `root 755`.
    2. `systemctl list-sockets 'aioson-db-*'` lista as 21.
    3. Roteiro `services-servers.json`.
    4. `ss -ltnp` mostra 5432, 6379 e 6380 só em `127.0.0.1`.
    5. `redis-cli -p 6379 ping` sem usuário é recusado.
    6. `systemctl restart aioson-play-online` durante `postgresql-install`, seguido de "Tentar de novo".
    7. Re-rodar `vps-provision` mantém servidores, credenciais e vínculos.
    8. `systemctl cat redis-server@.service` confirma a unit modelo.
  - **Debian 12 com `--db postgres`:** `VPS_BASE_IMAGE=debian:12 VPS_PREINSTALL_MARIADB=0 VPS_DB=postgres docker compose -f docker/dev-vps/docker-compose.yml up -d --build vps`, provisionar e repetir o roteiro, incluindo o MySQL.
- Done when: AC-bgr-20 a AC-bgr-25 e AC-bgr-42 observáveis nas duas distribuições; o core segue sem root; a re-execução do `install.sh` preserva tudo.

## Phase 5 — O assistente e o "Criar banco" instalam o motor que falta e criam o banco do app nele

- CAP/AC: CAP-bgr-assistente-instala (AC-bgr-26, AC-bgr-27, AC-bgr-28, AC-bgr-29); RULE-bgr-11, RULE-bgr-16, RULE-bgr-20; BR-bgr-01, BR-bgr-02, BR-bgr-03, BR-bgr-05, BR-bgr-06, BR-bgr-07, BR-bgr-21; D1, F2, F13.
- User-visible outcome:
  - **Catálogo › `queue-probe`** (PostgreSQL) num `vps` MariaDB sem PostgreSQL:
    1. A etapa diz que o app usa PostgreSQL e que ele não está instalado.
    2. "Instalar PostgreSQL e continuar" mostra o progresso, com "Continuar" desativado até o fim.
    3. A etapa diz "Um banco novo será criado no PostgreSQL deste Play".
    4. A Revisão mostra o banco.
    5. A instalação cria role e banco exclusivos, aplica as migrations, e o app responde no domínio.
  - **Falhas e saídas:**
    - Uma falha do `apt` mostra o motivo com "Tentar de novo" e "Usar uma conexão externa".
    - Cancelar depois de instalar o servidor mantém o servidor.
  - **"Criar banco"** na página de um app sem banco instala antes o que falta.
  - **Play em `--db postgres` instalado antes desta versão:** a etapa pede para rodar o `install.sh` de novo; depois, o app PostgreSQL ganha banco no servidor do Play, e um app MySQL ganha a oferta do motor MySQL.
  - **Imagem de release:** a etapa só oferece a conexão externa, com o motivo.
- Implementation:
  1. Caminho PostgreSQL e alvo de servidor instalado no provisionador.
  2. `decidePlan` e `create` estendidos.
  3. Preparo e `installServer` no assistente.
  4. Passo de instalação no servidor do motor.
  5. `ensure_postgres_app_privileges` no `install.sh`.
  6. Painel: etapa, Revisão, ações e "Criar banco" com progresso.
  7. App de teste `queue-probe`.
  8. Roteiro `wizard-install-postgres.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-assistente-instala. Reusa `ServerInstallProgress`, `server-jobs`, `DatabaseConnectionField` e `testDatabaseConnection`.
- Verification:
  - **Suítes:** `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Motor real:** `E2E_DB=1 E2E_POSTGRES_URL=$E2E_POSTGRES_URL ... vitest run tests/e2e/postgres-app-provisioning.test.ts`.
  - **Bancada:**
    1. No `vps` MariaDB sem PostgreSQL: roteiro `wizard-install-postgres.json`, com `curl` do domínio do app respondendo a nota gravada.
    2. Num `vps` `--db postgres` provisionado com o `install.sh` anterior (`git stash` da mudança de role), a etapa pede o `install.sh`.
    3. Re-rodar o `vps-provision` e instalar de novo: o banco nasce no servidor do Play.
    4. Na imagem: `docker compose -f docker/dev-vps/docker-compose.yml --profile image up -d play-image` e a etapa só com a conexão externa.
- Done when: AC-bgr-26 a AC-bgr-29 observáveis; o app PostgreSQL instalado de ponta a ponta só pelo painel.

## Phase 6 — Um app que declara Redis ganha usuário, prefixo e as quatro variáveis, e desinstalar limpa com dump

- CAP/AC: CAP-bgr-redis-app (AC-bgr-30, AC-bgr-31, AC-bgr-45), CAP-bgr-card-app (AC-bgr-44); RULE-bgr-13, RULE-bgr-08 (Redis do app); BR-bgr-08, BR-bgr-22; F10, F12.
- User-visible outcome:
  - **Assistente:** instalar o `queue-probe` mostra o bloco Redis (usuário `queue-probe`, prefixo `queue-probe:`, as quatro variáveis) e instala o Redis se faltar. Com a fila acima de 85% do teto, a etapa avisa. A etapa de variáveis não pede as URLs.
  - **App rodando:** processa um job pela fila. O editor de variáveis mostra as URLs mascaradas.
  - **ACL:** o usuário do app não lê `outro-app:*`.
  - **Card:** o card "Redis do app" mostra prefixo, usuário, chaves e as variáveis; num app sem Redis, "Este app não usa Redis".
  - **Desinstalar:** a confirmação nomeia o prefixo; desinstalar gera o JSONL e remove o usuário nos dois servidores e as chaves.
  - **Imagem de release:** o bloco pede a URL de um Redis externo, mascarada e validada junto ao campo, e o app recebe as quatro variáveis com ela.
- Implementation:
  1. `0035_app_redis`.
  2. `app-redis/*`, `redis-dump` e router `appRedis`.
  3. Passos de instalação e desinstalação.
  4. Mascaramento.
  5. Preparo e etapa do assistente.
  6. Painel: `RedisBlock`, filtro das variáveis, Revisão, `AppRedisCard` renderizado na página do app logo abaixo do `ManagedDatabaseCard` (a página do slug em `apps/panel/app/(panel)/apps/`, linha 276), ações, confirmação de desinstalação.
  7. Guia do desenvolvedor.
  8. Roteiro `wizard-redis.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-redis-app e as três linhas da Fase 6 em CAP-bgr-card-app. Reusa `redis-client`, `server-jobs` e `dump-service`.
- Verification:
  - **Suítes:** `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0035_app_redis && pnpm --filter @aioson-play-online/core run prisma:gen-postgres && pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Redis real:** `E2E_DB=1 E2E_REDIS_URL=$E2E_REDIS_URL ... vitest run tests/e2e/app-redis-acl.test.ts`.
  - **Bancada (`vps`, Ubuntu 22.04 com Redis 6.0 e Debian 12 com Redis 7.0):**
    1. Roteiro `wizard-redis.json`, com o job processado visto no log do app.
    2. `redis-cli --user queue-probe` nega `GET outro-app:x`.
    3. Desinstalar o app e conferir o JSONL em `dumps` e `ACL LIST` sem o usuário.
- Done when: AC-bgr-30, AC-bgr-31, AC-bgr-44 e AC-bgr-45 observáveis nas duas versões do Redis.

## Phase 7 — A bancada Redis navega as chaves do app, edita TTL, apaga com desfazer, esvazia com dump e tem console com lista permitida

- CAP/AC: CAP-bgr-bancada-redis (AC-bgr-32, AC-bgr-33, AC-bgr-34, AC-bgr-35), AC-bgr-38 (Redis); RULE-bgr-14, RULE-bgr-15, RULE-bgr-17; BR-bgr-20; F1 (Onda 3).
- User-visible outcome:
  - **Navegação:** "Dados › Redis" abre na aba Cache com o prefixo `queue-probe:`, as métricas e as chaves em páginas de 200. Abrir uma chave mostra o valor por tipo.
  - **Escrita liberada para o prefixo:**
    - TTL de 1 s a 30 dias, com erro junto ao campo;
    - apagar com modal e "Desfazer" em 10 s, que traz a chave de volta;
    - esvaziar o prefixo pede o nome e gera o dump.
  - **Fila:** a aba Fila mostra os jobs BullMQ esperando e falhos.
  - **Console:** `CONFIG GET` é recusado; `KEYS *` sugere SCAN; `FLUSHALL` abre a confirmação de esvaziar o servidor; `TTL queue-probe:x` responde.
  - **Sem escrita liberada:** os controles ficam desativados.
  - **Instalação sem Redis:** mostra o estado vazio com o motivo e o caminho.
- Implementation:
  1. `redis-workbench/*` e router.
  2. Painel: página, componentes e ações.
  3. i18n.
  4. Roteiro `redis-workbench.json`.
- Create/modify/reuse/retire: as linhas de CAP-bgr-bancada-redis. Reusa `write-grants`, `ReauthDialog`, `WriteSeal`, `ui/tabs`, `ui/toast`, `redis-dump` e `redis-client`.
- Verification:
  - **Suítes:** `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck`.
  - **Redis real:** `E2E_DB=1 E2E_REDIS_URL=$E2E_REDIS_URL ... vitest run tests/e2e/redis-workbench-engine.test.ts`.
  - **Bancada:** roteiro `redis-workbench.json` no `vps` com o `queue-probe` instalado e com jobs falhos semeados.
- Done when: AC-bgr-32 a AC-bgr-35 observáveis; a auditoria tem as ações do Redis.

## Phase 8 — Integração pelo caminho de produção nas três formas de instalação, harness, acessibilidade e regressão

- CAP/AC: AC-bgr-39, AC-bgr-40; todas as CAPs pelo caminho real; métricas de sucesso do PRD que a bancada mede.
- User-visible outcome:
  - **Instância hospedada e imagem de release:** a bancada lê, recusa e escreve com liberação sobre o banco que o Play alcança ali, e Serviços diz que instalar servidores só existe no VPS.
  - **Acessibilidade e movimento:** os roteiros a 360 px e com movimento reduzido mostram alvos de 44 px, abas e modais acessíveis, e lacre, pauta e progresso parados.
  - **Métricas de sucesso:**
    - do card ao registro em menos de 1 minuto;
    - 100% das escritas protegidas recusadas;
    - 100% das remoções com dump;
    - app PostgreSQL com Redis instalado em até 5 minutos num VPS sem esses servidores.
  - **Segredos:** nenhum canário de senha aparece em logs, auditoria, respostas ou processos.
- Implementation:
  1. DEV autora `.aioson/plans/bancos-gerenciados/harness-contract.json` (semente `aioson harness:init . --slug=bancos-gerenciados`) com quatro critérios:
     - `RG-build`: `pnpm typecheck && pnpm build`;
     - `RG-migrate`: `node apps/core/scripts/harness-migrate-fresh.mjs --expect=0035_app_redis`;
     - `RG-boot`: `node apps/core/scripts/harness-boot-probe.mjs`;
     - `RG-smoke`: `node apps/core/scripts/harness-smoke-bancos-gerenciados.mjs`.
  2. Roteiros `hosted-workbench.json` e `release-image-workbench.json`.
  3. Medição de memória do VPS com tudo instalado para a OQ-bgr-03 do @qa.
  4. Medição visual.
- Create/modify/reuse/retire: `.aioson/plans/bancos-gerenciados/harness-contract.json`, `apps/core/scripts/harness-smoke-bancos-gerenciados.mjs`, `.aioson/qa/walkthroughs/bancos-gerenciados/hosted-workbench.json`, `.aioson/qa/walkthroughs/bancos-gerenciados/release-image-workbench.json`.
- Verification:
  - **Suítes e harness:** `pnpm typecheck && pnpm build && pnpm test` + `aioson harness:check . --slug=bancos-gerenciados` + `aioson ac:test-audit . --feature=bancos-gerenciados --strict`.
  - **Roteiros:** todos os roteiros de `.aioson/qa/walkthroughs/bancos-gerenciados/` em sequência no `vps` (Ubuntu e Debian), mais `hosted-workbench.json` em `docker/hosting` com `docker-compose.sim.yml` e `release-image-workbench.json` no `play-image`.
  - **Medição visual:** `aioson verify:artifact . --kind=visual --slug=bancos-gerenciados --url=https://play.127-0-0-1.sslip.io/workbench --runtime`, com precisão de 60 ou mais.
  - **Memória:** `free -m` registrado.
- Done when: os quatro `RG-*` passam no stack real; AC-bgr-39 e AC-bgr-40 observáveis; as métricas de sucesso registradas; nenhum canário encontrado.

## Interface Contract

| Interface | Boundary | Input | Output | Failure | CAP |
|---|---|---|---|---|---|
| IF-bgr-01 | tRPC `sqlWorkbench.catalog` e `sqlWorkbench.inspect` (`apps/core/src/api/routers/sql-workbench.ts`) | nada; `{ databaseKey, table? }` | `{ origins: [{ kind: 'play_server' ou 'managed_server' ou 'container' ou 'external', label, engine, version?, host?, databases: [{ key, name, appSlug ou null, write: { state: 'protected' ou 'unlocked', until? } }] }], hiddenSystem: string[] }`; `{ schemas?: [{ name, tables }], tables: [{ name, columns: [{ name, type, nullable, default }], primaryKey, foreignKeys, indexes }] }` | `NOT_FOUND` para chave desconhecida; `{ unreachable: { host, port, at } }` | CAP-bgr-bancada-sql |
| IF-bgr-02 | tRPC `sqlWorkbench.execute` e `sqlWorkbench.cancel` | `{ databaseKey, tabId, sql (até 1 MB), confirmToken? }`; `{ tabId }` | `{ kind: 'rows', columns, rows, truncatedBy?: 'rows' ou 'bytes', oversizedCells, ms, source?: { table, primaryKey } }` ou `{ kind: 'write', affected, audited: true }` ou `{ kind: 'refused', class, word, hint?: 'unlock' ou 'server_view' }` ou `{ kind: 'timeout' }` ou `{ kind: 'cancelled' }` ou `{ kind: 'error', message }`; `{ cancelled: boolean }` | `BAD_REQUEST` para SQL acima do limite ou aba ocupada; `UNAUTHORIZED` sem segredo | CAP-bgr-bancada-sql, CAP-bgr-modo-protegido |
| IF-bgr-03 | tRPC `sqlWorkbench.preview`, `grantWrite`, `revokeWrite`, `writeStatus` | `{ databaseKey, sql }`; `{ target: { kind: 'database' ou 'redis_prefix' ou 'server_view', key } }` (sessão do cabeçalho) | `{ statement, table, effect: { kind: 'rows_affected' ou 'rows_removed' ou 'ddl', count? }, confirmToken }`; `{ until }` | `FORBIDDEN` sem liberação; `PRECONDITION_FAILED` para token vencido ou de outro SQL; `BAD_REQUEST` sem `x-actor-user` | CAP-bgr-modo-protegido |
| IF-bgr-04 | tRPC `sqlWorkbench.applyEdits` | `{ databaseKey, table, primaryKey, edits: [{ pk, column, original, value }] até 500 }` | `{ applied }` ou `{ conflicts: [pk] }` | `FORBIDDEN` sem liberação; `BAD_REQUEST` sem chave de uma coluna | CAP-bgr-modo-protegido |
| IF-bgr-05 | tRPC `sqlWorkbench.savedQueries.list`, `create`, `update`, `rename`, `remove` | `{ name (1 a 60), databaseKey, sql }`; `{ id, ... }` | Lista `{ id, name, databaseKey, sql, updatedAt }`; item | `CONFLICT` para nome repetido; `BAD_REQUEST` para nome vazio ou longo | CAP-bgr-consultas-salvas |
| IF-bgr-06 | tRPC `serverView.status`, `unlock`, `databases.list`, `create`, `drop`, `users.list`, `create`, `changePassword`, `changeAccess`, `drop` (`apps/core/src/api/routers/server-view.ts`) | `{ serverKey }`; `{ serverKey, name }`; `{ serverKey, name, database, access: 'read' ou 'full' }`; `{ serverKey, name, typedName }` | `{ counts }` sem liberação; listas; `{ password }` só na criação e na troca; `{ dumpFile }` ao apagar | `FORBIDDEN` sem liberação; `CONFLICT` para nome reservado ou repetido; `PRECONDITION_FAILED` para banco ou usuário de app, com o caminho | CAP-bgr-visao-servidor |
| IF-bgr-07 | tRPC `appDatabases.status` e `appDatabases.dump`; Fastify `GET /dumps/:id`; painel `GET /api/dumps/download?id=` | `{ slug }`; `x-internal-auth` e sessão | Status com `appliedCount`, `pendingMigrations`, `workbenchKey`; `{ dumpId, file }`; corpo do arquivo com `Content-Disposition` | `{ ok: false, reason: 'dump_failed', cause: 'disk_full' ou 'server_unreachable' ou 'client_version' }`; 401; 404 | CAP-bgr-dump, CAP-bgr-card-app |
| IF-bgr-08 | Auxiliar root: socket `/run/aioson/db-helper/<op>.sock` (`scripts/db-helper/aioson-db-helper.sh`) | Conectar = pedir `<op>` da lista fixa; nada é lido | `<op>.status`: linhas `{ at, run, step: 'requested' ou 'apt_wait' ou 'package' ou 'starting' ou 'securing' ou 'done' ou 'failed', detail? }`; `<servidor>.admin`; `<servidor>.log` | Socket ausente = indisponível (`legacy_vps`); `failed` com motivo; recusa para o motor do painel | CAP-bgr-servidores |
| IF-bgr-09 | tRPC `dbServers.list`, `detail`, `install`, `job`, `restart`, `uninstall`, `changeAdminPassword`, `setMaxmemory`, `logs`, `attention` (`apps/core/src/api/routers/db-servers.ts`) | `{ serverKey }`; `{ serverKey, purgeData?, typedName? }`; `{ serverKey, maxmemoryMb }` | Linhas `{ key, engine, packageEngine, state, version?, usage, actions }`; job `{ id, state, step, steps, error? }`; `{ signals: [{ kind: 'server_down' ou 'redis_near_cap' ou 'disk_full', target, apps?, actions }] }` | `PRECONDITION_FAILED` com apps vinculados (lista) ou servidor do painel; `BAD_REQUEST` para teto fora de `[usada, total]`; `{ installForm: 'image' ou 'legacy_vps' }` | CAP-bgr-servidores, CAP-bgr-sinais |
| IF-bgr-10 | tRPC `installWizard.prepare` (decisão estendida) e `installWizard.installServer` | `{ sessionId }`; `{ sessionId, serverKey }` | `database: { engine, plan: 'play_server' ou 'managed_server' ou 'install_server' ou 'external', serverKey?, reason? }`, `redis: { plan, prefix, queueUsage? }`; job do IF-bgr-09 | `advance` recusado com `install_server` antes do servidor no ar | CAP-bgr-assistente-instala, CAP-bgr-redis-app |
| IF-bgr-11 | Ambiente do app (`apps/core/src/app-redis/app-redis-service.ts`) | Instalação de app com Redis declarado | `PROJECT_CACHE_REDIS_URL`, `PROJECT_QUEUE_REDIS_URL`, `REDIS_URL`, `PROJECT_REDIS_KEY_PREFIX` no `.env` | URLs mascaradas no editor; nunca na auditoria | CAP-bgr-redis-app |
| IF-bgr-12 | tRPC `appRedis.status` (`apps/core/src/api/routers/app-redis.ts`) | `{ slug }` | `{ used: false }` ou `{ used: true, prefix, username, keys: { cache, queue }, variables: [nomes] }` | `NOT_FOUND` para app desconhecido | CAP-bgr-card-app |
| IF-bgr-13 | tRPC `redisWorkbench.*` (`apps/core/src/api/routers/redis-workbench.ts`) | `{ server: 'cache' ou 'queue', prefix, cursor?, match?, type? }`; `{ key, ttlSeconds 1 a 2592000 }`; `{ key }`; `{ undoToken }`; `{ typedName }`; `{ command }` | Chaves em páginas de 200; valor por tipo com corte; métricas; `{ undoToken, until }`; `{ dumpFile }`; resposta do console | `FORBIDDEN` sem liberação; `{ refused: comando, hint? }`; `{ confirm: 'flush_server' }` para FLUSHDB e FLUSHALL | CAP-bgr-bancada-redis |
