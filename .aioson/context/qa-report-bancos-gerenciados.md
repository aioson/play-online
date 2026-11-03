---
feature: bancos-gerenciados
verdict: pass
verified_at: 2026-10-14T05:32:41Z
production_entry: https://play.127-0-0-1.sslip.io/workbench (docker/dev-vps `vps`, Ubuntu 22.04, core apps/core/dist/api/server-boot.js as User=aioson, panel via Caddy) + https://play.127-0-0-1.sslip.io:28443 (real release image play-online:v0.1.0-bgr.1) + https://cliente.127-0-0-1.sslip.io:8443 (docker/hosting tenant on the same image)
---

## Verdict and blocking findings

PASS — final QA after the single bounded correction (review cycle consumed). All 47 required ACs are proven on the real production path, and no blocking finding remains. The first QA pass (2026-10-13) failed on two defects; both are fixed and were re-verified independently on docker/dev-vps with QA-authored walkthroughs:

| ID | Severity | AC | Final status |
|---|---|---|---|
| QA-BGR-F2 | High | AC-bgr-21 (via AC-bgr-26, AC-bgr-30; same pattern on AC-bgr-28) | FIXED. A reload during a server install now resumes it. This holds for the wizard's database step, the wizard's Redis block and the app card's "Criar banco". The core's plan (`prepare`, `chooseDatabase`, card `status`) carries the server's running install (`ServerJobs.active`, operation install). That read happens before `installed()`, so an install that ends in between reads as installed. The panel starts from that job and keeps polling. While a reload's `prepare` runs, the step shows "Baixando e verificando o build publicado…" instead of offering "Instalar" again. B/qa-finding-wizard-reload.json 65/65 (flipped) + B/qa-card-resume.json 38/38. |
| QA-BGR-F1 | Medium | RULE-bgr-19 / AC-bgr-42 context | FIXED. The uninstall confirmation names a database on a server the Play installed: "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados." (`data-uninstall-database="installed_server"`). B/qa-servers-lifecycle.json 37/37 with step 19 flipped. |

Not blocking, carried to the owner:

- OQ-bgr-05: the @pentester review of the root helper stays open (PRD: "Bloqueia: Não"). The QA bounded review found no defect (see Engineering controls).
- `verify:artifact --kind=visual --runtime` cannot hold a session (no `--cdp` or cookie option), so it cannot measure the authenticated surfaces. AC-bgr-40 is proven by the QA walkthrough instead. This is a tool limitation, not a delivery defect.
- Low, Dev-recorded deviation accepted on the card (AC-bgr-28). The card follows the install after a reload but does not create the database by itself: the click that asked for it went with the old page. When the install ends it refreshes to "Este app ainda não tem banco. O Play cria no PostgreSQL que ele instalou." and "Criar banco" creates it (B/qa-card-resume steps 19-29). Without a reload, "Criar banco" still installs and then creates in one go (AC-bgr-28 as written). During the resumed install the card keeps the "ainda não está instalado… 'Criar banco' instala antes" line under the progress. That is true, and a click joins the running job.

## Correction verification (final QA)

- Scope: core `app-database/app-database-service.ts` (decidePlan `installJob`, status `serverJob`, `ManagedServers.runningInstall?`), `app-redis/app-redis-service.ts` (decidePlan `installJob`), `db-servers/db-servers.ts` (`runningInstallOf` over `jobs.active`), `install-wizard/wizard-router.ts` (prepare + chooseDatabase map the job); panel `wizard/DatabaseStep.tsx`, `wizard/RedisBlock.tsx`, `wizard/InstallWizardFlow.tsx` (`awaitingInstallState`), `ManagedDatabaseCard.tsx` (`createWhenUp`), `UninstallConfirm.tsx`, `lib/wizard-actions.ts`, `lib/database-actions.ts`, `i18n/messages/{pt-BR,en}.json` (`apps.uninstall.database.installedServer`); tests in both apps.
- Drift (`spec:analyze --stage=dev` `delivery_drift`): all of these files are planned paths except `db-servers.ts`, the existing adapter that wires the servers into the database and Redis services. The behavior stays inside AC-bgr-21/26/28/30 and RULE-bgr-19; there is no product or plan drift. The card's no-auto-create after a reload is the Low deviation above.
- Code review: the job travels only through owner-session procedures (`protectedProcedure` behind the internal secret). It is the same `JobView` that Serviços and `dbServerJobAction` already expose, with no credential. In image or legacy forms the job is ignored (the plan is `external`). `chooseDatabase('server')` back from external also resumes the running job. The Redis job is offered only for a server still in `missing`.
- No regression: the wizard paths without a reload (play_server, managed, external, image) render as before (focused tests). The harness image form passed after the correction.

## CAP/AC evidence table

B = `.aioson/context/features/bancos-gerenciados/browser/` (QA-authored reports are prefixed `qa-`). W = `.aioson/qa/walkthroughs/bancos-gerenciados/`. The focused suites are the ones re-run by QA in this session (see Commands). "E2E real" means the suites QA re-ran against disposable MariaDB 11, PostgreSQL 16, Redis 7 and Redis 6.0 containers. "Dev" marks evidence QA did not re-run on the real surface; those rows rely on QA's own re-run of the named tests plus the Dev reports.

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-bgr-bancada-sql | AC-bgr-01 | PASS | B/qa-workbench-sql.json 93/93: origins "Servidor do Play · MariaDB 10.6.23" and "PostgreSQL · instalado pelo Play", app names, seal per database, footer "Ocultos: aioson_play_online, aioson_auth"; B/qa-a11y-360.json: tree becomes a selector at 360 px; image and hosted trees in B/qa-image-workbench.json and B/qa-hosted-workbench.json |
| CAP-bgr-bancada-sql | AC-bgr-02 | PASS | "SELECT 1; SELECT 2" refused "a aba roda um comando por vez — O comando não foi enviado" (B/qa-workbench-sql step 33); E2E real sql-workbench-engines (cancel on the server) + sql-workbench-writes (a cancelled write is undone), 15/15 |
| CAP-bgr-bancada-sql | AC-bgr-03 | PASS | B/qa-workbench-sql: "A consulta não trouxe linhas", server message "Table … doesn't exist" beside the result, header "1 linha · 6 ms · notes"; E2E real: cut at 500 of 100k rows, 30 s timeout |
| CAP-bgr-bancada-sql | AC-bgr-04 | PASS | B/qa-workbench-sql steps 89-91 "Exportar CSV"; audit row 692 `db_export {format:csv, table:notes, rows:9}` without SQL; workbench-csv.test.ts (escaping, NULL) |
| CAP-bgr-bancada-sql | AC-bgr-05 | PASS | "Conectando ao servidor do Play…" observed on load; workbench-tree/workbench-results component tests (empty and unreachable states) re-run green |
| CAP-bgr-bancada-sql | AC-bgr-06 | PASS | B/qa-workbench-sql steps 3-11: card "Abrir na bancada" leads to /workbench?db=app%3Adb-probe, database selected and expanded, tab "notes" opened; same on the image and the hosted tenant |
| CAP-bgr-modo-protegido | AC-bgr-07 | PASS | UPDATE/DELETE refused "recusado: o banco está protegido" and the row unchanged in MariaDB (QA shell); image: INSERT refused and count 0 (B/qa-image-workbench steps 10-14); E2E real (driver spy, RO transaction) |
| CAP-bgr-modo-protegido | AC-bgr-08 | PASS | B/qa-workbench-sql: gold modal, wrong name and wrong password keep it protected, unlock with "Tempo restante" 09:5x, "Voltar ao protegido"; B/qa-seal-other-session.json 14/14: session A keeps its seal after a reload, session B of the same owner stays protected and its UPDATE is refused; expiry: write-grants.test.ts + Dev workbench-write-expiry |
| CAP-bgr-modo-protegido | AC-bgr-09 | PASS | B/qa-workbench-sql steps 63-77: modal "Executar UPDATE em notes?", Cancelar sends nothing (row unchanged), confirm gives "1 linha alterada em notes … A auditoria registrou"; E2E real DROP TABLE preview with the token |
| CAP-bgr-modo-protegido | AC-bgr-10 | PASS | E2E real sql-workbench-writes: grid edits in one transaction, a row changed elsewhere rolls back the batch; B/qa-a11y-360: below 700 px read-only cards (table as block, header hidden, not editable); browser cell edit: Dev workbench-write.json |
| CAP-bgr-modo-protegido | AC-bgr-11 | PASS | install_audit_log 684-692: `db_write_unlock {database, origin, until}`, `db_workbench_write {statement, table, affected}`, `db_export`; 0 rows contain SQL text or values (QA query) |
| CAP-bgr-modo-protegido | AC-bgr-12 | PASS | `SELECT … FROM mysql.user` refused with "Banco do sistema" (VPS), `play_online.owner_sessions` refused (image, hosted); no system database in any tree; E2E real driver spy |
| CAP-bgr-consultas-salvas | AC-bgr-13 | PASS | B/qa-saved-queries.json 30/30: required name refused beside the field, saved, still listed after a reload (row in saved_queries), Abrir opens a new tab without running, Apagar through the modal (0 rows left); workbench-saved-queries.test.ts |
| CAP-bgr-visao-servidor | AC-bgr-14 | PASS | B/qa-server-services-redis.json 148/148: permission-denied state with counts only ("1 banco e 1 usuário"), wrong password lists nothing, confirmation with timer, tabs per server and section; arrow keys in B/qa-a11y-360 |
| CAP-bgr-visao-servidor | AC-bgr-15 | PASS | B/qa-server-services-redis: "QA-Avulso" and "mysql" refused beside the field, qa_avulso created and survives a reload, the app database refused with "Ir para o db-probe", the drop needs the typed name and the dump; E2E real server-admin-engines 8/8 |
| CAP-bgr-visao-servidor | AC-bgr-16 | PASS | Users tab lists "usuário do app db-probe"; E2E real server-admin-engines (read user writes nothing, new password logs in and the old one does not, drop) |
| CAP-bgr-dump | AC-bgr-17 | PASS | "Dump salvo: qa_avulso-…sql.gz (7 dias). Banco apagado."; uninstall notice names `aioson_app_queue_probe-*.dump` and `queue-probe-{cache,queue}-*.jsonl` (B/qa-servers-lifecycle 37/37); folder 0700 and files 0600 aioson; pg_restore into a scratch database gave the same count and md5 as the source; failure path: Dev uninstall-dump-fail + dump-service.test.ts |
| CAP-bgr-dump | AC-bgr-18 | PASS | "Baixar dump" on PostgreSQL (VPS), MariaDB (image), MariaDB (hosted); audit `db_export {format:dump, file, bytes}`; secret canary 0 hits (8 secrets on the VPS, 2 in the tenant) |
| CAP-bgr-card-app | AC-bgr-19 | PASS | card "1 aplicada · nenhuma pendente", "Aplicar migrations" disabled with "Nenhuma migration pendente", "Abrir na bancada", "Baixar dump"; app-database-card.test.ts |
| CAP-bgr-card-app | AC-bgr-44 | PASS | queue-probe card: prefix `queue-probe:*`, user "(ACL, só o prefixo)", keys per server, the four variables, "Abrir no Redis"; app-redis-card.test.ts |
| CAP-bgr-servidores | AC-bgr-20 | PASS | Serviços rows (Ubuntu 22.04/MariaDB): panel MariaDB 10.6.23 with only "Detalhes", PostgreSQL 14.24, MySQL "não se aplica" with the reason, Redis cache/fila meters "de 256 MB"; image: "não instalado" rows with the VPS-only notice; Debian `--db postgres` variant: Dev services-servers-debian |
| CAP-bgr-servidores | AC-bgr-21 | PASS | Happy path: B/qa-wizard-install-postgres.json 31/31 ("Pedido ao auxiliar de instalação" → "PostgreSQL 14.24 instalado e no ar"). After the correction, reload mid-install: B/qa-finding-wizard-reload.json 65/65. Polled from right after the reload, the step is `running`, never the install button (step 33), then "instalado e no ar" (39). Same for the Redis cache install (43-48) and on the app card (B/qa-card-resume steps 19-21). Serviços re-attaches (Dev services-servers) |
| CAP-bgr-servidores | AC-bgr-22 | PASS | drawer: package, 127.0.0.1:5432 (só local), data dir, "credencial cifrada", linked app, "Ver log"; Redis queue restarted: ACL user queue-probe, maxmemory 268435456 and the AOF keys survive, app health redis ok; password/cap: db-servers-router.test.ts + Dev |
| CAP-bgr-servidores | AC-bgr-23 | PASS | ss: 3306/5432/6379/6380 only on 127.0.0.1; `redis-cli PING` → NOAUTH (default off); core User=aioson, NoNewPrivileges=yes, ProtectSystem=strict; helper root:root 0755, 21 sockets aioson 0600 in root:aioson 0750 under root 0755 /run/aioson; uninstall through the helper in B/qa-servers-lifecycle |
| CAP-bgr-servidores | AC-bgr-24 | PASS | helper-units.test.ts re-run; Dev re-ran vps-provision (credentials kept, same updated_at, bgr_keep intact). QA did not re-provision: vps-provision installs the committed HEAD, which would replace the working tree under test |
| CAP-bgr-servidores | AC-bgr-38 | PASS | audit: db_database_create/drop with dumpFile, db_dump_create, db_export, db_write_unlock (redis_prefix, server_view), redis_console_write {command}, redis_key_delete and {undone:true}; no values; redis-workbench-router and server-actions tests |
| CAP-bgr-servidores | AC-bgr-42 | PASS | B/qa-servers-lifecycle 37/37 (final QA). Uninstall with queue-probe linked is refused ("PostgreSQL ainda atende apps"). The app's uninstall confirmation names its database on that server (QA-BGR-F1, step 19). Then the keep-data uninstall gives "desinstalado · dados guardados". The marker database qa_keep came back intact through every reinstall; the panel row carries no uninstall |
| CAP-bgr-sinais | AC-bgr-25 | PASS | healthy bench shows no "Pede atenção" block; server-signals.test.ts (89/90 %, 84/85 %) and server-attention.test.ts re-run; triggered states: Dev services-attention-uninstall |
| CAP-bgr-assistente-instala | AC-bgr-26 | PASS | B/qa-wizard-install-postgres: "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play", Continuar disabled, install, "Um banco novo será criado no PostgreSQL deste Play", Review "novo, no PostgreSQL deste Play (aioson_app_queue_probe)"; database owned by the app role, ACL only owner + aioson_admin=c (PUBLIC without CONNECT), role without super/createdb/createrole, migrations applied, app health ok; E2E real postgres-app-provisioning |
| CAP-bgr-assistente-instala | AC-bgr-27 | PASS | image: only the external connection, with "Esta instância não instala servidores de banco, e este app usa PostgreSQL" (B/qa-image-setup.json 27/27); cancelling the wizard after the install kept PostgreSQL; leaving the wizard does not cancel the job, and returning to it now shows the running or finished install (B/qa-finding-wizard-reload); `chooseDatabase('server')` carries the running job (wizard-database-step.test.ts, core) |
| CAP-bgr-assistente-instala | AC-bgr-28 | PASS | B/qa-card-resume.json 38/38 on a PostgreSQL app with no database (precondition by QA shell, see Commands). The card says "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play", and "Criar banco" + confirm starts the helper install. After a reload the card follows it ("Pedido ao auxiliar de instalação" … "PostgreSQL 14.24 instalado e no ar"), then refreshes to the installed server with no database created by itself. "Criar banco" then gives "Banco criado e migrations aplicadas": card `installed_server`, app health `"database":"ok"` on aioson_app_queue_probe. app-databases-router.test.ts (status carries `serverJob`) |
| CAP-bgr-assistente-instala | AC-bgr-29 | PASS | app-database-service / server-provisioner tests re-run; Debian `--db postgres` before and after install.sh: Dev wizard-debian-legacy-role + wizard-debian-postgres |
| CAP-bgr-redis-app | AC-bgr-30 | PASS | the variables step has no REDIS_URL field; Redis block managed; "Usuário Redis queue-probe criado"; .env carries REDIS_URL, PROJECT_CACHE/QUEUE_REDIS_URL, PROJECT_REDIS_KEY_PREFIX; the app ACL user gets SET on its own prefix OK and NOPERM for another prefix, FLUSHALL, CONFIG and KEYS; E2E real app-redis-acl on Redis 7 and 6.0; after the correction a reload during the Redis cache install resumes it, and the block installs the queue server and reaches `managed` (B/qa-finding-wizard-reload steps 40-48) |
| CAP-bgr-redis-app | AC-bgr-31 | PASS | confirmation names "prefixo queue-probe:"; dumps queue-probe-cache/queue-*.jsonl 0600; ACL USERS on both servers = aioson_admin, default; 0 keys `queue-probe:*` left |
| CAP-bgr-redis-app | AC-bgr-45 | PASS | image: external Redis URL field masked, autocomplete off, inputmode url, with the prefix text (B/qa-image-setup); wizard-redis-block / app-redis-service tests (format) |
| CAP-bgr-bancada-redis | AC-bgr-32 | PASS | Cache/Fila tabs, prefix select, keys/memory/cap, "Acertos no cache 100 %", BullMQ "0 esperando 0 falharam", "1 chave · lidas por SCAN, 200 por vez", value by type ("valor-qa"); E2E real redis-workbench-engine |
| CAP-bgr-bancada-redis | AC-bgr-33 | PASS | without the seal: flush buttons disabled, SET refused "Libere a escrita no topo", FLUSHALL only warns "Libere a escrita antes de esvaziar o servidor."; with the seal: delete in a modal, "Desfazer" within 10 s brings back "valor-qa" (redis-cli confirms); flush with dump: Dev redis-workbench + E2E real |
| CAP-bgr-bancada-redis | AC-bgr-34 | PASS | `KEYS *` refused "Use SCAN"; writes need the seal; with the seal FLUSHALL opens the server-flush confirmation; no system shell anywhere; console-policy.test.ts. Keys are relative to the prompt's prefix ("GET outro-app:segredo" reads `queue-probe:outro-app:segredo`), and the app ACL user enforces the prefix (NOPERM) |
| CAP-bgr-bancada-redis | AC-bgr-35 | PASS | image and hosted: "Esta instância não tem Redis — Aqui, os apps usam um Redis externo, que a bancada não abre."; redis-workbench.test.ts (VPS → Serviços, old VPS → install.sh) |
| CAP-bgr-modo-protegido | AC-bgr-36 | PASS | wrong password refused through the aioson.com login path ("senha-errada" → still protected); reauth.test.ts + second-factor.test.ts re-run (2FA, fifth failure 15 min, login free, aioson.com down); Dev workbench-write-totp / -aioson-down |
| CAP-bgr-modo-protegido | AC-bgr-37 | PASS | without a session: GET /workbench, /workbench/server, /workbench/redis, /services → 307 /login; POST /api/workbench/execute and /cancel → 401; GET /api/dumps/download → 401; core GET /dumps/1 without the internal secret → 401 |
| CAP-bgr-modo-protegido | AC-bgr-46 | PASS | CREATE DATABASE refused, naming Visão do servidor; GRANT refused "não foi enviado" (image, hosted); `SELECT CURRENT_USER()` = `aioson_db_probe_cdf20437@localhost` (never `aioson@`), PostgreSQL `current_user` = `aioson_queue_probe_633eaa97` with rolsuper f (B/qa-credential-identity.json 15/15); image users: only the app user and `play` |
| CAP-bgr-bancada-sql | AC-bgr-39 | PASS | **real release image** play-online:v0.1.0-bgr.1 built from the working tree: probe version v0.1.0-bgr.1, PLAY_INSTALL_FORM=image, pg_dump 15 + mysqldump present, migrations 0031-0035 fresh, B/qa-image-setup 27/27 + B/qa-image-workbench 61/61. **Real hosted tenant** (docker/hosting simulation, `tenant-create` + `tenant-db-grant`): B/qa-hosted-workbench.json 65/65 (read, refusals, unlock, write, server view, Redis empty, dump, Serviços VPS-only) |
| CAP-bgr-bancada-sql | AC-bgr-40 | PASS | B/qa-a11y-360.json 33/33 at 360 px: no horizontal scroll, 44 px targets, focus trapped in the unlock modal after 6 Tabs, Esc closes, server tabs move with ArrowRight, reduced-motion rules served; stop-frame under reduce: Dev raw-CDP check; verify:artifact runtime: tool limitation above |
| CAP-bgr-bancada-sql | AC-bgr-41 | PASS | nav group "Dados" with Bancada, Visão do servidor, Redis (aria snapshot); two-channel-curation / nav tests re-run |
| CAP-bgr-bancada-sql | AC-bgr-43 | PASS | "Colunas, chaves e índices de notes": id int(11), text varchar(500), created_at default current_timestamp(3), PK id, no FK, PRIMARY (id) único; E2E real (PostgreSQL schemas) |
| CAP-bgr-bancada-sql | AC-bgr-47 | PASS | code: `databases.create` and `createForApp` throw FORBIDDEN before any Docker work (`apps/core/src/api/routers/databases.ts:24-44`); paas-routers.test.ts and database-catalog.test.ts re-run |

## Commands executed and results

- `aioson preflight . --agent=qa --feature=bancos-gerenciados`: gates A/B/C approved, D pending.
- `aioson prototype:check . --feature=bancos-gerenciados --strict`: ok, 32/32 interactions.
- `aioson ac:test-audit . --feature=bancos-gerenciados --strict`: PASS, 47/47 covered.
- `aioson feature:trace . --feature=bancos-gerenciados --json`: 0 gaps; visual measured, implementation conformance partial (utility classes).
- `npx vitest run` with the 20 feature paths in apps/core (sql-workbench, server-admin, dumps, db-servers, app-database, app-redis, redis-workbench, migrations, 7 routers, lifecycle uninstall/install-database/env-reader, install-wizard, e2e): 68 files, 805 passed, 45 skipped (E2E without DB), exit 0.
- `npx vitest run` with 25 feature test files in apps/panel: 263 passed, exit 0.
- `E2E_DB=1 … vitest run tests/e2e/sql-workbench-engines tests/e2e/sql-workbench-writes tests/e2e/server-admin-engines tests/e2e/postgres-app-provisioning` (MariaDB 11 + PostgreSQL 16 disposable): 24/24, exit 0.
- `E2E_DB=1 E2E_REDIS_URL=… E2E_REDIS6_URL=… vitest run tests/e2e/app-redis-acl tests/e2e/redis-workbench-engine` (Redis 7 + 6.0): 8/8, exit 0.
- `docker build -f docker/release/Dockerfile --build-arg PLAY_RELEASE_VERSION=v0.1.0-bgr.1 -t play-online:v0.1.0-bgr.1 .`: the first attempt failed on a transient `next/font` Google fetch (`Cannot read properties of null (reading '1')` in the font loader, network). The retry built (exit 0, 2.62 GB). It includes `pnpm install --frozen-lockfile`.
- `aioson rules:check . --changed`: RULES=OK (MED advisories only, function length, mostly other features).
- QA shell on the bench: rsync -c of the working tree vs the bench source (identical; dist and .next newer than any source), audit queries, `pg_restore` restore check, canary scan (0/8 VPS, 0/2 tenant), ss/redis-cli/systemctl inspections, PostgreSQL ACL and role checks, Redis ACL checks as the app user, memory per service.
- Browser walkthroughs (all QA-authored, CDP Chromium 153, reports in B): qa-workbench-sql 93/93, qa-seal-other-session 14/14, qa-server-services-redis 148/148, qa-credential-identity 15/15, qa-saved-queries 30/30, qa-a11y-360 33/33, qa-servers-lifecycle 37/37, qa-wizard-install-postgres 31/31 (twice), qa-image-setup 27/27, qa-image-workbench 61/61, qa-hosted-workbench 65/65, and the defect reproduction qa-finding-wizard-reload 23/23. Scaffolding without AC ids: qa-login, qa-image-login, qa-hosted-login, qa-image-install-db-probe, qa-hosted-install-db-probe.

- Final QA (2026-10-14, after the correction):
  - `aioson preflight . --agent=qa --feature=bancos-gerenciados`. The only blocker was this report's AC-bgr-21 FAIL row, replaced here.
  - `aioson prototype:check . --feature=bancos-gerenciados --strict`: ok, 32/32.
  - `aioson ac:test-audit . --feature=bancos-gerenciados --strict`: PASS.
  - `aioson spec:analyze . --feature=bancos-gerenciados --stage=dev --json`: drift reviewed above.
  - `aioson rules:check . --changed`: RULES=OK. MED advisories only; `useAppDatabaseCard` has 86 logic lines.
  - `npx vitest run` core, focused on app-database, app-redis, install-wizard, app-databases-router and db-servers: 12 files, 144 passed, 2 skipped, exit 0.
  - `npx vitest run` panel, focused on wizard-database-step, wizard-redis-block, uninstall-confirm, app-database-card and database-servers: 5 files, 93 passed, exit 0.
  - QA shell precondition for the card (scratchpad `qa-card-precondition.sh` in aioson-vps): it deleted queue-probe's `app_databases` row, removed `DATABASE_URL` from its `.env`, and ran `DROP DATABASE aioson_app_queue_probe WITH (FORCE)` plus `DROP ROLE` on the helper's PostgreSQL. Run twice.
  - QA walkthroughs on the corrected build: qa-card-resume 38/38, qa-servers-lifecycle 37/37 (step 19 flipped), qa-finding-wizard-reload 65/65 (flipped).
  - First attempt of the flipped reload script: 1/2. Playwright strict mode met two `[data-server-row="redis-cache"]` nodes while Serviços was still streaming (the hidden template). A probe three seconds later saw 5 rows in 1 table and one redis-cache. A 2.5 s wait was added after opening Serviços; this is not a product defect.
  - Dev evidence read, not used as QA proof: correction-reload-resume 89/89, harness:check 7/7.

## Production-path smoke

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe → "Abrir na bancada" (docker/dev-vps `vps`, working tree, core `apps/core/dist/api/server-boot.js` as User=aioson behind Caddy); also https://play.127-0-0-1.sslip.io:28443 (real release image) and https://cliente.127-0-0-1.sslip.io:8443 (hosted tenant).
- Trigger: the owner unlocks the seal (typed database name + aioson.com password) and runs `UPDATE notes SET text = 'qa-confirmado' WHERE id = 1`, confirming it in the "Executar UPDATE em notes?" modal (B/qa-workbench-sql.json steps 42-77).
- Real boundary: POST /api/workbench/execute → 200 (route handler → core sqlWorkbench over the internal API), executed with the app's own limited user `aioson_db_probe_cdf20437@localhost` on the Play's MariaDB.
- State change: `aioson_app_db_probe.notes` id 1 read back as `qa-confirmado` from the QA shell, then restored. Audit rows 686-691 hold `db_write_unlock` and `db_workbench_write {statement: UPDATE, table: notes, affected: 1}`, without SQL or values.
- Visible result: "1 linha alterada em notes — Executado em 17 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando, sem o conteúdo das linhas."; seal "Escrita liberada" with the countdown, then "Protegido · só leitura" after "Voltar ao protegido".

Correction smoke (final QA, QA-BGR-F2):

- Entry: https://play.127-0-0-1.sslip.io/install → Catálogo → queue-probe (docker/dev-vps, the corrected core and panel served by systemd behind Caddy), with the helper's PostgreSQL and both Redis servers uninstalled through Serviços.
- Trigger: "Instalar PostgreSQL e continuar", then a browser reload while "Pedido ao auxiliar de instalação" shows. Then "Instalar Redis e continuar" and another reload while "Instalando o Redis cache neste Play" shows.
- Real boundary: `installWizard.prepare` on the new mount returns `database.installJob` / `redis.installJob` from `database_server_jobs` (`active_key`). The step polls `dbServerJobAction` against the helper-driven job.
- State change: PostgreSQL 14.24, Redis cache and Redis queue installed by the helper. queue-probe installed with `aioson_app_queue_probe` on that PostgreSQL and its Redis user.
- Visible result: after each reload the step shows the running install, never the install button. It goes on to "PostgreSQL 14.24 instalado e no ar", "Um banco novo será criado no PostgreSQL deste Play" and the Redis plan `managed`. The Review reads "novo, no PostgreSQL deste Play (aioson_app_queue_probe)", and the app health is `"database":"ok"` (B/qa-finding-wizard-reload.json 65/65).

## Prototype fidelity and approved deviations

The prototype's 32 core interactions are covered by the PRD contract (`prototype:check --strict`). QA observed on the real surface: open-in-tree, run, refusals, unlock/return, saved queries, server view, create/drop with dump, Redis keys/TTL/delete-undo/console, install/restart/uninstall server, install-and-continue, open from the app, download dump, theme in the a11y pass. The PRD's approved deviations hold: the write modal before every write, 2FA code only when 2FA is on, "Abrir" without running, "Trocar senha", the tree with columns and indexes, "Ajustar teto", and the "Dados" nav group only.

Dev deviations reviewed, none contradicts a binding decision:

- execute/cancel as route handlers.
- flushServer typed name = server key (`redis-queue`) instead of the prototype's "fila".
- "Desfazer" without the seal within 10 s, for the same session only.
- Console keys relative to the prompt's prefix.

The visual identity was seen in the failure screenshot: Tinta & Ouro dark, gold primary in the modal.

## Prototype binding resolution

current — owner `bancos-gerenciados`, prototype `.aioson/briefings/bancos-gerenciados/prototype.html`, manifest `.aioson/briefings/bancos-gerenciados/prototype-manifest.md` (approved 2026-10-12), identity `.aioson/context/identity.md`. No historical prototype from another feature is used as reference.

## Engineering-control evidence and recovery

| Control | QA evidence |
|---|---|
| Privilege boundary (root helper) | Bounded QA review of `scripts/db-helper/aioson-db-helper.sh`: fixed 21-operation list, operation from the unit only, writes only under `/run/aioson/db-helper` (root:aioson 0750 inside root 0755 `/run/aioson`, so the service user cannot swap the directory), panel engine refused for stop/remove/purge, generated alphanumeric passwords. Bench: script root:root 0755 equals the working tree; sockets aioson 0600. Residuals for @pentester OQ-bgr-05: `<server>.admin` stays in /run until reboot (documented); `read_conf` falls open to an empty PANEL_ENGINE if `/etc/aioson/play-online.conf` is missing (root-only file, same installer writes conf and units). |
| SQL identity / injection | CURRENT_USER per origin (app users only); E2E real driver spy (nothing sent for refused classes); GRANT/CREATE DATABASE refused before sending |
| DDL implicit commit | E2E real: DROP TABLE only with the preview token |
| Secrets | canary scan 0 hits (VPS: 8 secrets × audit, journal 14 h, Play logs, ps; tenant: 2 secrets × logs, ps); app variables masked; dumps through the option file / env |
| Authorization & step-up | other session stays protected (B/qa-seal-other-session); no session → 307/401; server view behind reauth |
| Concurrency / idempotency | E2E real conflict rollback; one job per engine (server-jobs.test.ts) |
| Data/schema & recovery | 0031-0035 applied on a fresh release database; uninstall keep-data then reinstall reused qa_keep (twice); dump restored with pg_restore (identical md5) |
| Failure / retry / restart | Redis restart keeps ACL, cap and data; job recovery: server-jobs tests + Dev services-install-recovery |
| Compatibility | Ubuntu 22.04: PostgreSQL 14.24, Redis 6.0.16 (ACL without channels, CLIENT SETNAME) by QA; Debian 12 by Dev |
| Performance / limits | E2E real: cut at 500 of 100k rows, 30 s timeout |
| Resource (OQ-bgr-03, owner @qa) | Measured on the bench with everything installed: MariaDB 117 MB, PostgreSQL 91 MB, both Redis 12 MB idle (1 MB used of 256 MB), core 125 MB, panel 141 MB. On a 2 GB VPS the default 256 MB per Redis fits at rest, roughly 1 GB with three small apps. With both Redis at their cap it approaches about 1.6 GB, so the 85 %/90 % signals and "Ajustar teto" are the guardrails. Advise 128 MB per Redis on a 2 GB VPS with several queue apps. |
| Observability | audit rows per action, without values (listed above) |
| External URL | masked field and format on the image; app-redis-service tests |
| Accessibility | B/qa-a11y-360 33/33 |
| Dependency risk | `pnpm install --frozen-lockfile` inside the release build passed; mysql2/ioredis exercised by E2E real |

## Regression/security notes and limits

- No `.aioson/context/security-findings-bancos-gerenciados.json` exists; @pentester was not invoked (no concrete finding; OQ-bgr-05 is non-blocking by the PRD).
- Pre-existing, outside this feature: the Catalog card answers "active install session already exists for <slug>" with no way to resume or cancel when a wizard was left open (wizard-router.ts:111, Phase 3-5). The Auth service card has 32 px buttons at 360 px (Dev note).
- Bench side effects of this QA run, all bench-only:
  - built `play-online:v0.1.0-bgr.1`;
  - pruned the Docker build cache, the npm cache and the pnpm store;
  - created and stopped `aioson-play-bgr` and `aioson-play-bgr-db` (volumes `qa_bgr_play_*`);
  - recreated the docker/hosting stack on the new image with `HOSTING_EDGE_CONFIG=./edge.simulation.json`, created tenant `cliente`, then stopped it. The directory reports the older bda, gic-smoke and ia-smoke tenants as failed (their containers were already stopped or gone);
  - on the VPS, `qa_keep` was added to the helper's PostgreSQL, and queue-probe and PostgreSQL went through two uninstall/reinstall cycles, ending installed as found.
- Final QA bench effects:
  - queue-probe went through card-precondition and uninstall/reinstall cycles. PostgreSQL went through three keep-data cycles, and Redis cache and queue through one each.
  - The bench ends as found: queue-probe installed on the helper's PostgreSQL (new database `aioson_app_queue_probe`) and both Redis servers, health 200; `qa_keep` still on PostgreSQL.
  - Since the first pass, the release image `play-online:v0.1.0-bgr.1` and the QA hosted tenant were deleted in the owner-approved Docker cleanup. AC-bgr-39 keeps its first-pass evidence: the correction touches no image-form branch, since the plan is `external` there and the job is never read into the step, and harness C3 (image form on the VPS) passed after it.
- Scope-drift advisory from `workflow:next --complete=qa` (engine, advisory, 0 errors): `delivery_outside_plan` lists 236 files. They are the uncommitted working tree measured against HEAD, which also carries other features' uncommitted work (agent:done delivery:parity counts about 1150 files outside git). The correction's own files are planned paths, as noted above. Committing the earlier deliveries through @committer clears the baseline.
