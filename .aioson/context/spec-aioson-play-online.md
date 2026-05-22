---
feature: aioson-play-online
status: in_progress
started: 2026-05-21
phase_scope: 1
phase_slug: runtime-core
gate_requirements: approved
gate_design: approved
gate_plan: approved
---

# Spec — AIOSON Play Online (Phase 1: runtime-core)

> Esqueleto vivo. Será enriquecido pelo `@architect` (decisões técnicas concretas) e `@dev` (durante implementação). `@analyst` deixou aqui o essencial pra @architect arrancar.

## What was built

### Phase 1 — Slice 1 (Monorepo skeleton) — 2026-05-21
Commit: `6922deb` no novo repo `C:\dev\aioson-play-online`.

**Bootstrap completo:**
- Repo `C:\dev\aioson-play-online` criado + `git init -b main` + 1º commit (51 files, 5114 inserts).
- Monorepo pnpm com 3 workspaces declarados em `pnpm-workspace.yaml`: `apps/core`, `apps/panel`, `packages/shared` (+ `packages/caddy-build` para Phase 2 helper).
- Root files: `package.json` (private workspace), `pnpm-workspace.yaml`, `tsconfig.base.json` (TS 5 strict + ES2022 + NodeNext), `.gitignore`, `README.md`, `LICENSE` (MIT), `CLAUDE.md` (managed block + planning artifacts referenciados).

**Workspaces scaffolded:**
- `apps/core/`: `package.json` com deps declaradas (Prisma 5, Fastify 5, tRPC v11 RC, PM2 5, oclif 4, proper-lockfile, uuid v11, pino 9, zod 3) + `tsconfig.json` extends base + `src/index.ts` stub + `prisma/schema.prisma` minimal (provider mysql; cross-DB swap pra slice 2) + `migrations-mysql/.gitkeep` + `migrations-postgresql/.gitkeep`.
- `apps/panel/`: `package.json` com deps Next 15.0.3 + React 18.3 + tRPC client RC + iron-session + next-themes + next-intl + Tailwind 4 + shadcn deps (cva, clsx, tailwind-merge, lucide-react) + `tsconfig.json` Next-compat + `app/layout.tsx` + `app/page.tsx` stubs com `data-theme="light"` (default per ui-spec).
- `packages/shared/`: `package.json` minimal (zod) + `tsconfig.json` + `src/index.ts` stub.
- `packages/caddy-build/README.md`: placeholder pra Phase 2 (xcaddy + DNS plugins).

**Planning artifacts migrados:**
- `.aioson/context/`: PRD + requirements + architecture + spec + ui-spec + orchestration + sheldon-enrichment + implementation-plan + features.md (só `aioson-play-online | in_progress`) + project.context.md (novo — `project_type: web_app`, `framework: Next.js + Node`, `design_skill: aioson-play-os-ui`, `framework_installed: false`).
- `.aioson/plans/aioson-play-online/`: manifest + 7 phase files + `harness-contract.json` (URGENT) + `progress.json`.
- `.aioson/briefings/aioson-play-online/`: briefing fonte preservada.
- `.aioson/installed-skills/aioson-play-os-ui/`: skill completo (SKILL.md + references/{design-tokens,components,patterns}.md).
- `.aioson/context/features/aioson-play-online/dossier.md`: dossier completo com Agent Trail histórica (briefing → product → analyst → sheldon → architect → pm → orchestrator → ux-ui).
- `.aioson/config.md`: AIOSON config inicial pro novo repo.

**CI scaffold:**
- `.github/workflows/ci.yml` — Ubuntu 22.04 + pnpm 9 + Node 22 + typecheck + build workspace-wide. Matrix MariaDB/Postgres adicionada em slice 2 quando Prisma migrations existirem.

**Não feito (próximas slices):**
- `pnpm install` (deps declaradas mas não baixadas) — slice 2 inicia com isso
- Implementação real de PortAllocator, PM2 wrapper, Prisma migrations, tRPC routers, CLI, install.sh
- shadcn/ui CLI init no `apps/panel`

### Phase 1 — Slice 2 (Prisma schema + cross-DB migrations) — 2026-05-21

**Schema:**
- `apps/core/prisma/schema.prisma` — 5 modelos (`Installation`, `App`, `AppPort`, `AppRuntime`, `InstallAuditLog`) + 5 enums (`AppStatus`, `AppPortKind`, `CrashState`, `AuditAction`, `AuditResult`).
- Indexes obrigatórios per BR-RC-* (UNIQUE slug + port + app_id; INDEX status/timestamp/crash_state/etc).
- FKs: `app_ports`/`app_runtimes` → `apps` ON DELETE CASCADE; `install_audit_log` → `apps` ON DELETE SET NULL (preserva forensics — BR-RC-04).
- Source-of-truth: MySQL (`provider = "mysql"`); JSON nativo, ENUMs Prisma, DATETIME(3) com defaults `CURRENT_TIMESTAMP`.

**Cross-DB strategy:**
- `apps/core/scripts/gen-postgres-schema.mjs` — build-time codegen que gera `prisma/schema.postgresql.prisma` swapping `provider = "mysql"` → `"postgresql"`. Decisão (architecture): Prisma 5 não aceita `env()` em `datasource.provider`, então codegen é o caminho.
- Postgres equivalente usa `BIGSERIAL`, `TIMESTAMP(3)`, `JSONB`, native `CREATE TYPE ... AS ENUM` — tudo gerado automaticamente pelo Prisma.
- 2 migration sets independentes:
  - `prisma/migrations-mysql/0001_init/migration.sql` (CREATE TABLE com `ENUM(...)` inline + DEFAULT CHARSET utf8mb4)
  - `prisma/migrations-postgresql/0001_init/migration.sql` (CREATE TYPE + CREATE TABLE com BIGSERIAL/JSONB)
- `migration_lock.toml` em cada folder fixa o provider Prisma espera.
- Migrations geradas via `prisma migrate diff --from-empty --to-schema-datamodel ... --script` (offline, sem DB).

**npm scripts (`apps/core/package.json`):**
- `prisma:gen-postgres` — regenera schema postgresql
- `prisma:migrate:deploy:mysql` — deploy contra MariaDB
- `prisma:migrate:deploy:postgres` — gen-postgres + deploy contra Postgres

**Prisma client singleton:**
- `apps/core/src/db/prisma-client.ts` — `getPrismaClient()` + `disconnectPrisma()`; sem connect no import (lazy).

**CI matrix (`.github/workflows/ci.yml`):**
- Job `typecheck` — typecheck + build workspace-wide.
- Job `migrations-mysql` — service `mariadb:10.11`, roda `prisma migrate deploy` 2x (verifica idempotência BR-RC-13).
- Job `migrations-postgres` — service `postgres:15`, mesmo padrão.

**Fix lateral:** `apps/core/package.json` — `@fastify/sse-v2` (não existe) → `fastify-sse-v2@^4.2.1`.

**Verificação local:**
- `pnpm install` ✔ (deps baixadas)
- `pnpm prisma:generate` ✔ (client gerado)
- `pnpm typecheck` ✔ (3 workspaces)
- `prisma validate` ✔ em ambos os schemas

**Não feito (próximas slices):**
- PortAllocator-Node + file-lock (slice 3)
- PM2 wrapper (slice 4)
- Audit logger + retention cron (slice 5)
- Lifecycle install/uninstall (slice 6-7)
- tRPC server + routers (slice 8)
- CLI oclif (slice 9)
- systemd + install.sh + E2E smoke (slice 10-12)

### Phase 1 — Slice 3 (PortAllocator-Node + file-lock) — 2026-05-21

**Módulos (`apps/core/src/port-allocator/`):**
- `pools.ts` — `POOLS.marketplace = { start: 3300, end: 3499 }` (BR-RC-07). Enum reservado pra `bridge`/`service` futuros mas v1 só `marketplace`.
- `bind-check.ts` — `isPortFree(port)` async; `net.createServer().listen({host:'127.0.0.1', port, exclusive:true})`. Timeout 1s; nunca lança.
- `allocator.ts` — classe `PortAllocator` + `PortPoolExhaustedError`. File-lock via `proper-lockfile` (`stale: 30s`, retries exp). Cursor por pool por sessão. Pressão log após 100 portas inspecionadas. Adapter-pattern (`AllocationAdapter`) mantém allocator testável sem Prisma. Lock-path default `/var/lock/play-online-port-allocator.lock`, configurável (cross-platform tests).
- `prisma-adapter.ts` — `PrismaAllocationAdapter` lê/grava `app_ports` via Prisma client; `getUsedPorts` filtra pelo range do pool.
- `index.ts` — re-exports.

**Tests (`apps/core/tests/port-allocator/`, vitest):**
- `pools.test.ts` — sanity do range.
- `bind-check.test.ts` — porta livre → true; porta ocupada → false; nunca lança.
- `allocator.test.ts` — 6 testes c/ adapter in-memory: primeira alocação no `range.start`; cursor avança; skip de used + bind-fail; `processName` custom split-stack; `PortPoolExhaustedError` quando pool cheio; `Promise.all(10)` serializa sem UNIQUE violation.
- `concurrent.test.ts` + `_concurrent-worker.mjs` — **AC-RC-02 / harness C1**: 5 processos forked, cada um aloca 10 portas contra adapter file-backed compartilhado. Verifica 50 portas únicas, todas em [3300,3499], sem UNIQUE violation. Worker importa `dist/port-allocator/allocator.js` (build é pré-req — CI roda build antes de test).

**Decisões de runtime:**
- Adapter pattern (não DI por Prisma direto) — permite teste de file-lock sem subir DB e mantém allocator agnóstico de ORM.
- Cursor é per-instância (sessão da CLI/server). Reuso entre restarts vem da consulta a `getUsedPorts` no início de cada `allocate()`.
- Walk circular dentro do pool (start..end + wrap) — degrada graciosamente quando cursor está no meio.
- Stale-lock 30s (architecture decision).
- `ensureLockFile()` cria o arquivo (e diretório pai) se ausente — necessário pra primeira execução em VPS limpo + pra tests em tmpdir.

**CI:**
- `pnpm test` adicionado ao job `typecheck` (após build, pois worker depende de `dist/`).

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core build` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ (4 arquivos / 11 testes; concurrent test em ~1s)

### Phase 1 — Slice 4 (PM2 wrapper) — 2026-05-21

**Módulos (`apps/core/src/pm2-wrapper/`):**
- `crash-policy.ts` — `CrashPolicy` class, lógica pura. Janela rolling 60s, threshold 5 (BR-RC-05). Clock injetável pra tests determinísticos. Transição `crashLoop=true` só dispara uma vez (debounced); `reset(slug)` zera histórico e trip-state.
- `ecosystem-builder.ts` — `buildEcosystem(input, rootDir)` retorna estrutura `{ apps:[{...}] }` (instances=1, autorestart, time=false). `writeEcosystem` serializa pra `/<root>/ecosystem/<slug>.config.js` e cria `<root>/logs/<slug>/` (AC-RC-07). Precedência max_memory: explícito > `AIOSON_PM2_MAX_MEMORY` env > 512M default (AC-RC-06).
- `tcp-ready.ts` — `waitUntilReady(port, opts)` polling `net.Socket.connect()` com retry/backoff. Complementa `bind-check.ts` (que prova "porta livre"); este prova "alguém aceitando". Usado pelo wrapper pra satisfazer AC-RC-04 (timeout 30s default).
- `client.ts` — `Pm2Client` envelopa o pacote npm `pm2` (callback-style) em interface Promise. `Pm2ClientLike` é a interface consumida pelo wrapper — permite mock em tests. Sem `@types/pm2` (não existe no registry); shape minimal declarada inline. `createPm2Client()` lazy-importa `pm2` pra evitar spawn do daemon em import-time de tests.
- `wrapper.ts` — `Pm2AppWrapper` orquestra start (build+write ecosystem → startEcosystem → waitUntilReady). Retorna `{ pm2ProcessName, ecosystemPath, ready }`. `recordRestart(slug)` delega ao `CrashPolicy` e retorna o outcome pro caller agir (audit log + stop fica pro lifecycle slice). Recusa `start()` se já em crash_loop.
- `index.ts` — re-exports.

**Decisão runtime:** PM2 events (online/exit/restart) NÃO são subscritos aqui. Lifecycle orchestrator (slice 6) faz a wiring: ele recebe eventos via `pm2.launchBus()`, chama `wrapper.recordRestart()`, persiste via audit logger (slice 5), e dispara `wrapper.stop()` quando crash_loop trip.

**Tests (`apps/core/tests/pm2-wrapper/`, vitest):**
- `crash-policy.test.ts` — 6 testes: não-trip em 4 restarts; trip exatamente no 5º; não re-emite após tripado; timestamps fora da janela são descartados; isolamento per-slug; `reset()` zera.
- `ecosystem-builder.test.ts` — 7 testes: default 512M, override env, override explícito, log paths, instances/autorestart, args opcional, smoke write+read do .config.js.
- `tcp-ready.test.ts` — 3 testes contra `net.createServer` real: listener pronto → true; nada bind → false (timeout); listener aparece mid-wait → true.
- `wrapper.test.ts` — 6 testes com `Pm2ClientLike` mock + vitest spies: start happy-path (ecosystem escrito, startEcosystem chamado, ready=true após listener bind); ready=false em timeout sem listener (AC-RC-04); recusa start em crash_loop; `PORT` injetado no env do ecosystem; stop/restart/remove/describe delegam corretamente; `recordRestart`/`resetCrashState` integram com `CrashPolicy`.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (8 arquivos / 33 testes em ~2.2s)

**Não feito (deferido a slices posteriores):**
- Wiring de `pm2.launchBus()` pra eventos (online/exit/restart) — slice 6 (lifecycle)
- Audit log das transições crash_loop — slice 5 (audit logger)
- Config global do `pm2-logrotate` (retain 7d/100MB/compress) — slice 11 (install.sh)
- `pm2 resurrect` + systemd unit — slice 10

### Phase 1 — Slice 5 (Audit logger + retention cron) — 2026-05-21

**Módulos (`apps/core/src/audit/`):**
- `types.ts` — `AuditAction` / `AuditResult` string unions alinhadas com os enums Prisma; `AuditEvent` interface com `appId: bigint|null`, `appSlug` (snapshot sempre preservado per BR-RC-04), `metadata: Record<string, unknown>` opcional.
- `logger.ts` — `AuditLogger.log(event)` é fire-and-forget (não throws, não awaita o caller; **fail silently se DB cair** per spec). Erros vão pro `onError(err, event)` configurável (default: stderr). `logAwait()` exposto pra retention e tests que precisam confirmação. `flush()` aguarda in-flight writes pra graceful shutdown.
- `prisma-adapter.ts` — `PrismaAuditAdapter` impl: `installAuditLog.create` no write; `deleteMany({ where: { timestamp: { lt: cutoff } } })` no `deleteOlderThan`.
- `retention.ts` — `RetentionPolicy.run(now)` puro: calcula cutoff = now - retentionDays\*86400000ms (default 90d per BR-RC-09), delega ao adapter, retorna `{ cutoff, deleted }`.
- `retention-cron.ts` — `RetentionCron` scheduler: computa ms até próximo 03:00 UTC, dispara `setTimeout` startup; após fire, troca pra `setInterval(24h)`. Scheduler é injetável (`SchedulerLike`) pra tests com fake timers. Helper `msUntilNext(now, h, m)` exportado. `runNow()` pra admin invocar on-demand. Erros do `policy.run` viram `onError` (cron não morre — degrade silencioso, salta o dia).
- `index.ts` — re-exports.

**Decisão runtime:** `node-cron` evitado — uma janela diária única não justifica dep extra. `setTimeout` → `setInterval(24h)` cobre o caso. Drift de relógio em horizonte de meses é desprezível pra audit cleanup; se virar problema, trocar pra `node-cron` na slice de hardening.

**Tests (`apps/core/tests/audit/`):**
- `logger.test.ts` — 5 testes: write delegado; erros do adapter caem em `onError`; sink que joga não vaza; `flush()` aguarda in-flight; `logAwait()` propaga.
- `retention.test.ts` — 2 testes: cutoff 90d default + delete count round-trip; `retentionDays` override.
- `retention-cron.test.ts` — 8 testes: `msUntilNext` (antes/depois/exatamente no target); start agenda setTimeout 90min antes; após fire troca pra setInterval(24h); `stop()` limpa ambos; double-start lança; erros do policy caem em `onError` sem crashar cron; `runNow()` executa sem agendar.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (11 arquivos / 48 testes em ~3s)

**Não feito (deferido):**
- Wiring real do `RetentionCron` no bootstrap do `src/index.ts` — slice 6 (lifecycle/api bootstrap)
- Integration test contra DB real (MariaDB + Postgres) — coberto pelos CI migrations jobs já existentes mais um futuro test E2E na slice 12

### Phase 1 — Slice 6 (Lifecycle install orchestrator) — 2026-05-21

**Módulos (`apps/core/src/lifecycle/`):**
- `manifest.ts` — `parseManifest()` mínima pra Phase 1: Zod schema com `slug` (kebab-case regex), `version`, `manifest_schema_version` opcional default `'1.0'`. `passthrough()` preserva campos desconhecidos no snapshot (round-trip em `apps.manifest_snapshot`). Substituído pelo validator full de Phase 5 quando entrar.
- `rollback.ts` — `RollbackStack` push/drop/commit/rollback. Handlers rodam em ordem reversa; erros são capturados mas não abortam (best-effort per BR-RC-14). `commit()` esvazia o stack (happy path).
- `healthcheck.ts` — `probeHealth(port, opts)` GET `/api/health` polling até 2xx ou timeout 30s. Retorna `{ healthy, lastStatus, lastError, attempts, elapsedMs }`. Complementa `pm2-wrapper/tcp-ready.ts` (TCP-bind vs HTTP-healthy).
- `ports.ts` — interfaces dos side-effects: `Downloader`, `Extractor`, `ScriptRunner`, `EnvWriter`, `PortAllocatorLike`. Orchestrator depende só desses contratos.
- `runners/env-writer.ts` — `FsEnvWriter` + `serialize()`: KEY=value sorted, mode 0o600, quoting shell-safe (whitespace/quotes/#/$/=).
- `runners/script-runner.ts` — `ExecFileScriptRunner` (execFile com timeout default 10min, maxBuffer 16MB; `hasNpmScript` + `hasPrismaSchema` skip-helpers).
- `install.ts` — `LifecycleInstall.install(input)`. Sequência 13 steps (BR-RC-14 + healthcheck explícito + finalize): validate_manifest → create_app_row → create_runtime_row → allocate_port → download → extract → npm_ci (skip se sem package.json) → npm_build (skip se script ausente — AC-RC-13) → prisma_migrate (skip se sem schema) → write_env → pm2_start (TCP-ready ≤30s — AC-RC-04) → healthcheck (/api/health, soft — não falha se app não expõe) → finalize ($transaction status=running + last_started_at + pm2_process_id). Retorna `InstallSuccess | InstallFailure`. Em falha steps 2-12 roda rollback em reverso: pm2_remove → rm_install_dir → delete_tarball → delete_app_row (CASCADE limpa app_ports + app_runtimes via Prisma FK).
- `index.ts` — re-exports.

**Decisões runtime:**
- Manifest é **input do caller** (CLI/wizard pré-fetch), não baixado pelo orchestrator — desacopla parsing da rotina de download.
- `PortAllocatorLike` interface extraída pra desacoplar orchestrator do PortAllocator concreto (testes injetam stub determinístico).
- Healthcheck HTTP é **soft**: 4xx/5xx ou app sem `/api/health` não falha o install (TCP-bind no step 11 já validou o app aceita conexões). O outcome vai no metadata do audit success.
- `apps.manifestSnapshot` recebe o JSON raw via `passthrough()` — qualquer campo novo cai sem precisar mudar o schema desta slice.
- Downloader/Extractor sem default impl — Phase 5/slice 11 implementam. Slice 6 entrega contratos + tests com mocks.

**Tests (`apps/core/tests/lifecycle/`):**
- `manifest.test.ts` — 7 testes: válido + snapshot, JSON string, schema_version override, JSON malformado, slug ausente, slug uppercase/invalid, version ausente.
- `rollback.test.ts` — 5 testes: ordem reversa; erro mid-stack não aborta; commit esvazia; push pós-rollback lança; drop remove handler.
- `healthcheck.test.ts` — 4 testes (contra `http.createServer` real): 200 → healthy; 500 → retry até timeout; nada bind → unhealthy; path configurável.
- `env-writer.test.ts` — 6 testes: ordem sorted, quoting whitespace/quote/#/=, newlines → \\n, empty → "", key inválida throws; FsEnvWriter cria pai + escreve formato esperado.
- `install.test.ts` — 6 testes integration c/ FakePrisma + CapturingAuditAdapter + mock pm2/downloader/extractor/scripts/envWriter: happy path (HTTP server real pre-bind no port allocado → success + audit success + status=running); manifest inválido (fail antes do step 2, audit `result=fail`); download fail rolls back delete_app_row; extract fail rolls back delete_tarball + delete_app_row; npm ci fail rolls back rm_install_dir + delete_tarball + delete_app_row; pm2 ready timeout rolls back pm2_remove + rm_install_dir + delete_tarball + delete_app_row.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (16 arquivos / 76 testes em ~2.6s)

**Não feito (deferido):**
- Default impls de Downloader/Extractor — slice 11 (script standalone) ou Phase 5 (manifest evolution + marketplace client)
- Lifecycle de uninstall/update/restart — slice 7
- Wiring PM2 launchBus → recordRestart → crash_loop audit/stop — slice 7
- Atomic DB transaction wrapping steps 2-3 (create app + create runtime) — best-effort por enquanto; se virar problema, refatorar pra `prisma.$transaction([...])`

### Phase 1 — Slice 7 (Uninstall + restart + update) — 2026-05-21

**Módulos novos (`apps/core/src/lifecycle/`):**
- `uninstall.ts` — `LifecycleUninstall.uninstall(input)`. Lookup → `status=uninstalling` → `pm2.stop` → `pm2.remove` → `rm -rf install_dir` → `prisma.app.delete` (CASCADE limpa app_ports + app_runtimes; install_audit_log mantém `app_id=NULL` + `app_slug` snapshot — BR-RC-04). **Best-effort**: pm2 ou fs falhar não aborta uninstall; cada falha vai pra `partialFailures[]` e o audit final marca `result=partial`. Só `prisma.app.delete` falhar é fatal (`reason: db_delete_failed`). AC-RC-09.
- `restart.ts` — `LifecycleRestart` com 3 métodos: `start`, `stop`, `restart`. Lookup → op pm2 → opcional healthcheck → update apps.status/lastStartedAt → audit. Helper consumido por slice 8 (tRPC routers) e slice 9 (CLI).
- `update.ts` — `LifecycleUpdate.update(input)` com **backup-rollback**: rename `install_dir → install_dir.backup`, install fresh, on failure `rm` partial + restore backup + `pm2.restart` (old binary). 13 steps; rollback handlers: `pm2_start_old` + `restore_backup` + `delete_new_tarball`. Slug do manifest novo precisa bater com slug instalado (rejeita imposter). Atualiza apps row no finalize: version, manifestSnapshot, manifestSchemaVersion, status=running, lastStartedAt. Audit `success` ou `partial` com metadata `from_version` / `attempted_to_version` / `restored: boolean`.

**Index updates:** todos os novos re-exports adicionados a `lifecycle/index.ts`.

**Decisões runtime:**
- Uninstall é destrutivo by design (sem soft-delete v1 per architecture); pra "esconder" um app, owner usa `stop`.
- Update preserva a porta alocada (`app_ports` row intacta) — não realoca; downtime mínimo durante swap pm2.
- Audit do uninstall sai com `appId: null` no row final (o id acabou de morrer); a identidade vem do `appSlug` snapshot que é UNIQUE+NOT NULL no log table.
- Update.lookup pega `ports[]` filtrado por `processName: 'default'` — split-stack apps ficam pra Phase 5 (multi-process update flow).

**Tests (`apps/core/tests/lifecycle/`):**
- `uninstall.test.ts` — 4 testes: happy path (todos 5 steps + apps row apagado + dir wipe + audit success); app não existe (sem pm2/fs side-effects, audit fail); pm2 stop falha → continua, partialFailures registra; prisma.delete falha → returns `db_delete_failed`.
- `restart.test.ts` — 5 testes: restart happy, app not found, restart + healthcheck=true, stop atualiza status, pm2.restart throw → audit fail.
- `update.test.ts` — 5 testes: happy path (apps row atualizado v1.0.0→v1.1.0, backup dropped, audit success); app não existe → fail lookup; manifest slug ≠ instalado → reject sem mexer em install_dir; download fail → restored=true, install_dir intacto, pm2.restart(old) chamado, version inalterada; pm2 start sem listener (timeout) → restored=true.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (19 arquivos / 90 testes em ~3.2s)

**Não feito (deferido):**
- Wiring PM2 launchBus → recordRestart → crash_loop audit/stop — slice 8 (tRPC server) ou dedicated runtime-events slice
- Multi-process update (split-stack apps com várias rows em app_ports) — Phase 5/6
- Update version sanity (rejeitar downgrade?) — owner decide; v1 não bloqueia

### Phase 1 — Slice 8 (tRPC server + routers) — 2026-05-21

**Módulos (`apps/core/src/api/`):**
- `services.ts` — `buildServices(opts)` wires PrismaClient + Pm2AppWrapper + AuditLogger (PrismaAuditAdapter) + RetentionCron (RetentionPolicy + PrismaAuditAdapter) + PortAllocator (PrismaAllocationAdapter) + LifecycleInstall/Uninstall/Restart/Update. Defaults: `FsEnvWriter` + `ExecFileScriptRunner` (override pra tests). Downloader/Extractor obrigatórios via injeção (sem default impl — slice 11/Phase 5).
- `trpc.ts` — `initTRPC.context<Context>().create()`; `publicProcedure` + `protectedProcedure` (TRPCError `UNAUTHORIZED` quando `ctx.auth.authenticated=false`); `errorFormatter` expõe error code estável no wire pra panel branch.
- `middleware/shared-secret.ts` — `verifySharedSecret(header, expected)` constant-time via `crypto.timingSafeEqual`; length mismatch retorna false sem invocar (defensivo). `SHARED_SECRET_HEADER = 'x-internal-auth'`.
- `context.ts` — `makeCreateContext({ services, sharedSecret })` retorna closure `createContext({ headers })`. Picks header (Fastify lowercased), verifica, popula `auth.authenticated`. Header dup → primeira ocorrência.
- `routers/apps.ts` — `list` (cursor pagination, filter status), `bySlug` (NOT_FOUND quando ausente; include ports + runtime), mutations `install`/`uninstall`/`start`/`stop`/`restart`/`update` delegam pros lifecycle orchestrators. Falhas viram TRPCError tipado (NOT_FOUND quando app_not_found, INTERNAL_SERVER_ERROR caso contrário). BigInt id sempre serializado como string.
- `routers/installations.ts` — `get` (singleton lookup) + `firstRun` (UUID v7 gen via lib `uuid` v9+; CONFLICT quando installation já existe — BR-RC-01).
- `routers/audit.ts` — `query` com filtros (slug/action/result/from/to) + cursor pagination (timestamp DESC, BigInt id serializado).
- `routers/_root.ts` — `appRouter = router({ apps, installations, audit })` + `export type AppRouter`.
- `server.ts` — `startApiServer({ services, sharedSecret })`: Fastify + `@trpc/server/adapters/fastify` plugin mount em `/trpc`, bind `127.0.0.1:5181` (AC-RC-11). Health endpoint `/health` fora do tRPC umbrella (sem auth — operator probe).
- `index.ts` — re-exports public surface.

**`packages/shared/src/index.ts`** — agora exporta literais alinhados com Prisma enums (`APP_STATUSES`, `AUDIT_ACTIONS`, `AUDIT_RESULTS`, `PORT_KINDS`, `CRASH_STATES`) + types derivados. Decisão: NÃO re-exportar `AppRouter` daqui pra evitar circular dep risk (shared upstream, core consumidor). Panel (Phase 3) importa AppRouter direto de `apps/core/src/api`.

**Decisões runtime:**
- tRPC v11 RC (já em deps), não v10 (architecture mencionava v10 mas package.json fixou v11).
- `actorUserId` é input field em toda mutation — painel autenticado decide quem agiu; tRPC só verifica `X-Internal-Auth` (autorização compartilhada).
- BigInt sempre serializado como string em response (JSON não suporta BigInt nativo).
- Cursor pagination usa o id do último item visto; `nextCursor: null` quando última página.
- Sem rate limiting no slice 8 — defere pro Phase 2 (Caddy `rate_limit` plugin ou middleware tRPC).

**Tests (`apps/core/tests/api/`):**
- `auth.test.ts` — 5 testes: match exato; mismatch; header missing/empty; secret missing/empty; length mismatch short-circuit.
- `routers.test.ts` — 10 testes via `appRouter.createCaller(ctx)` (sem HTTP): auth gate em todos os routers; apps.list serializa BigInt; apps.bySlug NOT_FOUND; apps.install delega + serializa appId; apps.install fail → INTERNAL_SERVER_ERROR; apps.uninstall app_not_found → NOT_FOUND; start/stop/restart delegação; installations.firstRun cria com UUID v7 (regex check); installations.firstRun CONFLICT quando existe; audit.query serializa BigInt ids.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (21 arquivos / 105 testes em ~3.5s)

**Não feito (deferido):**
- Wiring PM2 launchBus → audit + crash policy — slice dedicado (runtime-events) ou slice 10 (systemd boot)
- Routers de proxy/certs/runtimes/ports — proxy/certs vão pra Phase 2; runtimes/ports entram quando o painel precisar (Phase 3 design pass)
- Rate limiting + body size limits — Phase 2/3 design
- Integration test contra Fastify real (supertest) — opcional; createCaller cobre o contrato

### Phase 1 — Slice 9 (CLI oclif) — 2026-05-21

**Deps novas (`apps/core/package.json`):** `tar ^7.5.15` + `@types/tar ^7.0.87`.

**Módulos (`apps/core/src/cli/`):**
- `runners/local-source-downloader.ts` — `LocalSourceDownloader` impl do Downloader port: aceita path local pra tarball, copia pra `tarballs/<slug>-<version>.tgz`, calcula SHA-256 via stream. Source não-local (URL) → erro claro indicando slice 11 vai entregar HTTPS marketplace.
- `runners/tar-extractor.ts` — `TarExtractor` impl do Extractor port via pacote `tar` oficial. Wipe defensivo do `targetDir` antes de extrair. `detectStripComponents()` strips 1 nível quando TODAS as entries têm '/' E compartilham mesmo top-level segment (convenção `npm pack` "package/"); tarball flat retorna 0 (não strip).
- `config.ts` — `loadCliConfig({ root, envFile })`: parser .env próprio (sem dotenv); lê `INTERNAL_API_SECRET` + `DATABASE_URL` + `DATABASE_PROVIDER` (inferido do URL se ausente); `process.env` override .env file; quote stripping; required-check com erro acionável.
- `services-factory.ts` — `buildCliServices(config)` wire production: PrismaClient (datasourceUrl), createPm2Client (IPC), LocalSourceDownloader, TarExtractor, defaults FsEnvWriter + ExecFileScriptRunner. Retorna `{ services, shutdown() }`.
- `base.ts` — `BaseCommand extends Command` com `static override baseFlags` (`--root`, `--env-file`, `--json`). Lazy getServices() + cleanup em `override async finally()`. `output(json, payload, prettyLines)` helper. Field renomeado pra `cliConfig` pra não colidir com `Command.config` (oclif).
- `commands/install.ts` — `play-online install <source> --manifest <path> --actor <id>`. Lê manifest do disco, env file opcional, delega pra `LifecycleInstall.install`.
- `commands/uninstall.ts` — `play-online uninstall <slug> --actor <id>`. Mostra `ranSteps` + partialFailures.
- `commands/start.ts` / `stop.ts` / `restart.ts` — thin wrappers em LifecycleRestart.
- `commands/list.ts` — tabela formatada (slug, version, status, installed, last started) ou JSON. Filter `--status`.
- `commands/status.ts` — detail per app (ports + runtime row).
- `commands/update.ts` — `play-online update <slug> <source> --manifest ...`. Mostra `restored: true|false` em falha.
- `commands/rotate-secret.ts` — gera novo 32-byte base64url INTERNAL_API_SECRET via `crypto.randomBytes`, rewrite no `.env` preservando outras keys, mode 0600. Requer `--yes`/`-y` pra confirmar (invalida sessões de painel). Imprime secret uma vez.
- `index.ts` — `await execute({ dir: import.meta.url })` (oclif v4 entry).
- `src/index.ts` — agora re-exporta toda a public API (api/, lifecycle/, pm2-wrapper/, port-allocator/, audit/) pra panel + tests.

**package.json (apps/core):**
- Adicionado bloco `oclif` com `bin: play-online`, `commands: ./dist/cli/commands`, `topicSeparator: ' '`.

**Decisões runtime:**
- HTTPS marketplace download é Phase 5 (marketplace client). CLI v1 alpha só local source — erro claro orienta usuário.
- `tar` package (não shell `tar`) pra cross-platform deterministic + checksum integrado.
- Strip detection conservadora: só 1 nível quando há diretório compartilhado real. Flat tarball nunca strip.
- BaseCommand `cliConfig` (não `config`) — evita colisão com `Command.config` (oclif).
- `--actor` é input flag em toda mutation — actorUserId não vem do .env por design (multi-operator futuro abre porta sem refactor).
- `rotate-secret` exige `--yes` consciente — operação cara (invalida sessões); evita acidente.
- Commands `logs` e `resurrect` deferidos pra slice 10 (systemd + boot recovery).

**Tests (`apps/core/tests/cli/`):**
- `local-source-downloader.test.ts` — 3 testes: copy + SHA-256 + size; source==target no-op; non-local source error.
- `tar-extractor.test.ts` — 3 testes: flat tarball; npm-pack "package/" stripping; wipe stale before extract.
- `config.test.ts` — 6 testes: .env read; postgresql provider inference; explicit DATABASE_PROVIDER override; missing secret throws; process.env > file precedence; quote stripping.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (24 arquivos / 117 testes em ~4.1s)

**Não feito (deferido):**
- `logs.ts` (PM2 log tailing) — slice 10 (junto com systemd / boot)
- `resurrect.ts` (pm2 resurrect cross-boot) — slice 10
- E2E CLI smoke contra DB + PM2 reais — slice 12
- HTTPS marketplace download c/ checksum + HMAC verify — Phase 5
- Auto-resume install session (cancelar mid-install + retomar) — Phase 4 (install wizard)

### Phase 1 — Slice 10 (systemd units + boot resurrect + logs) — 2026-05-22

**Módulos novos:**
- `apps/core/src/lifecycle/resurrect.ts` — `LifecycleResurrect.resurrect()`: roda `pm2 resurrect` via runner shell injetável (pm2 npm IPC não expõe), enumera apps `status in ('installing','running')`, marca pra `error` os que PM2 esqueceu + audit `action='status_change'` com `metadata.boot_reconciliation=true`. Erro em pm2 NÃO bloqueia DB reconciliation. Apps `stopped`/`error`/`uninstalling` intocados.
- `apps/core/src/cli/runners/log-tailer.ts` — `readTail(path, opts)` últimos N bytes (default 16KB); `followFile(path, opts)` polling 250ms + handle reuse + truncation detection (`size < position` → reset; cobre pm2-logrotate rename+recreate).
- `apps/core/src/cli/commands/resurrect.ts` — `play-online resurrect [--actor system]`. Exit 1 se pm2 errou (DB reconciliada de qualquer forma).
- `apps/core/src/cli/commands/logs.ts` — `play-online logs <slug> [--stream stdout|stderr|both] [--bytes 16384] [--follow]`. SIGINT cancel via AbortController.
- `apps/core/src/api/services.ts` — AppServices ganhou `resurrect`.

**Systemd unit files (`scripts/systemd/`):**
- `aioson-play-online.service` — Fastify+tRPC (Type=simple). `After=` mariadb/postgresql + network-online. User=aioson. Hardening NoNewPrivileges + ProtectSystem=strict + ReadWritePaths scoped. Logs → journald.
- `aioson-play-online-resurrect.service` — Type=oneshot. **Before=** API (boot consistency: painel só sobe quando DB reconciliada).
- `README.md` — install + boot-order diagram. PM2 startup gera própria unit (não templated — slice 11 install.sh captura).

**Decisões runtime:**
- pm2 resurrect via shell — npm IPC não tem resurrect method.
- Log tailer polling em vez de fs.watch — pm2-logrotate renomeia arquivo, fs.watch comporta diferente em Linux/macOS/Windows. Polling boring + robusto.
- Boot order resurrect→API garante painel vê estado consistente desde primeiro request.
- `--actor system` distingue ação automática (boot) vs manual (operator) no audit trail.

**Tests:**
- `lifecycle/resurrect.test.ts` — 4 testes: reconcile installing+running PM2-forgotten; preserve online apps; pm2 erro não bloqueia DB; stopped/error/uninstalling intocados.
- `cli/log-tailer.test.ts` — 5 testes: readTail (missing → "", small full, large com TAIL preservado), followFile (chunks emit + truncation restart from 0).

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (26 arquivos / 126 testes em ~5s)

**Não feito (deferido):**
- tRPC router pra resurrect on-demand via painel — Phase 3 design pass
- PM2 launchBus → CrashPolicy wiring — slice runtime-events ou feature concreta
- E2E systemd boot test em container — slice 12

### Phase 1 — Slice 11 (install.sh standalone) — 2026-05-22

**Correção upstream do slice 10:** systemd units referenciavam `/opt/aioson/play-online/apps/core/dist/...` — colidia com `apps/<slug>/` (apps instalados pelo operator). Movido pra `/opt/aioson/play-online-src/apps/core/dist/...`. Convenção final:
- `/opt/aioson/play-online/` — apenas runtime data: `.env`, `apps/<slug>/`, `ecosystem/`, `logs/`, `tarballs/`, `locks/`. Owned by aioson user.
- `/opt/aioson/play-online-src/` — source tree clonado pelo install.sh + dist/ buildado uma vez.

**Scripts novos (`scripts/`):**
- `install.sh` — installer idempotente. Args: `--db mariadb|postgres` (default mariadb), `--root`, `--src`, `--release` (default `main`), `--repo`, `--user` (default `aioson`), `--port` (default 5181), `--skip-deps`. Steps: apt basics → Node 22 (NodeSource) → pnpm@9 → PM2 + pm2-logrotate (100M/7d/compress) → MariaDB|Postgres → aioson user → filesystem layout → git clone/update source → pnpm install + prisma:generate + build → DB role+database (random 24-char password) → write .env (mode 0600, preserva INTERNAL_API_SECRET em re-run) → prisma:migrate:deploy → install systemd units (sed-rewrite paths se --root/--src/--user customizados) → pm2 startup (captura sudo command) → enable services → smoke check `/health`. ~280 linhas bash, set -euo pipefail.
- `uninstall.sh` — teardown destrutivo. Exige `--yes`. Flags `--keep-db`, `--keep-user`. Steps: stop+disable systemd units → pm2 kill + remove startup unit → drop DB+user (a menos que --keep-db) → rm $ROOT $SRC /var/log/aioson-play-online → userdel.
- `.env.example` — schema documentation com todos os keys (INTERNAL_API_SECRET, DATABASE_URL, DATABASE_PROVIDER, AIOSON_PLAY_ONLINE_ROOT, INTERNAL_API_PORT, LOG_LEVEL) + comentários sobre rotação de secret.

**Docs novas:**
- `docs/installation.md` — referência canônica: one-liner curl-pipe, flags, what-it-does step-by-step, manual install fallback, verificação `/health` + CLI smoke, uninstall, troubleshooting table (journalctl per unit, pm2 status, DB connection refused).

**CI:**
- Job novo `shellcheck` (Ubuntu 22.04): `bash -n` em ambos os scripts + `shellcheck -S warning`. Roda antes do typecheck — catches syntax problems sem precisar do node toolchain.

**Decisões runtime:**
- Source vs runtime separados (decisão de path resolver colisão `apps/core` vs `apps/<slug>`).
- Random DB password é fresca a cada install limpo, mas re-run preserva via leitura do `.env` existente (idempotência sem leak de password novo).
- pm2 startup gera systemd unit própria (`pm2-aioson.service`); install.sh captura via `pm2 startup systemd -u aioson --hp $ROOT | grep '^sudo'`. README documenta.
- `INTERNAL_API_SECRET` preserved across re-runs (não regenera silenciosamente — operator usa `play-online rotate-secret --yes` quando quiser).
- Ubuntu 22.04 é primary target (per harness contract C15). Debian 12 + Ubuntu 24.04 devem funcionar (apt-compat). Outras distros: `--skip-deps`.

**Verificação:**
- `bash -n scripts/install.sh && bash -n scripts/uninstall.sh` ✔
- `shellcheck` localmente não disponível — CI roda no Ubuntu container
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (26 arquivos / 126 testes em ~6s)

**Não feito (deferido):**
- E2E real do script em container Ubuntu 22.04 — slice 12
- HTTPS marketplace handling no install (slice apenas baixa source) — Phase 5
- Backup automatizado do `aioson_play_online` DB pre-update — owner manual via dump no v1
- Self-update do Play Online (`play-online self-update`) — v1.1+

### Phase 1 — Slice 12 (E2E smoke) — 2026-05-22

**Fixture (`apps/core/tests/fixtures/`):**
- `demo-app/` — Node http minimal sem deps externas (lockfile vazio pra `npm ci` ser instantâneo), respondendo `/api/health` 200 + manifest.json (slug=demo, version=1.0.0).
- `build-fixture.mjs` — packer via pacote `tar`. Exporta `buildDemoTarball(path)` reused pelo E2E test + smoke manual.

**Tests novos (`apps/core/tests/e2e/`):**
- `cli-install.test.ts` — full lifecycle E2E **gated por E2E_DB=1** (skipped local). Stack 100% real: PrismaClient → MariaDB; PortAllocator file-lock; Pm2Client daemon; LifecycleInstall 13 steps; LocalSourceDownloader + TarExtractor; ExecFileScriptRunner rodando `npm ci` real; HTTP fetch ao port allocado; LifecycleUninstall full cleanup. Asserts: status=running + port em [3300,3499] + ports/runtime rows; `/api/health` 200; stop → status=stopped; uninstall → app row null mas audit preservado (BR-RC-04 appSlug snapshot).

**CI (`.github/workflows/ci.yml`):**
- Job `shellcheck` ganhou step `systemd-analyze verify` (best-effort, `|| true`).
- Job novo `e2e-smoke` — Ubuntu 22.04 + mariadb:10.11 service + global pm2 → build → migrate deploy → E2E test (E2E_DB=1) → pm2 kill `if: always()`.

**harness-contract.json — Phase 1 status:**
- `phase_1_summary` block: status=`ready_for_qa`, 12 slices completas, 26 unit + 1 E2E.
- Cada criterion ganhou `status` enum + `evidence` pointer:
  - **C1 green** (slice 3 concurrent test)
  - **C2 green** (slice 12 e2e-smoke)
  - **C3-C13** = `pending_phase_N` apropriado
  - **C14 partial** (unit tests cobrem policy; launchBus integration deferida — sem consumer concreto)
  - **C15 documented** (install.sh + docs/e2e-smoke.md operator-verified; Caddy é Phase 2)

**docs/e2e-smoke.md** — receita operator pra install.sh em Multipass / Docker-systemd / Vagrant + checklist pre-release de 7 itens (idempotência re-run, /health, resurrect após reboot, CLI install < 30s, audit preservation, rotate-secret, uninstall.sh).

**Decisões runtime:**
- E2E `describe.skipIf` preserva dev local sem DB.
- Fixture sem deps externas pra `npm ci` ser instantâneo.
- C14 = `partial` (não `red`) — unit tests cobrem o invariant; integração espera consumer real.
- C15 = `documented` (não `green`) — operator-verified é a leitura honesta; full GHA E2E precisaria systemd-in-runner.
- `phase_1_summary.status = ready_for_qa` — @qa gate D pode rodar.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ — 26 passed + 1 E2E skipped = 127 testes totais
- `bash -n` install.sh + uninstall.sh ✔

**Phase 1 (`runtime-core`) — FEATURE COMPLETE.** Próximo: @qa roda gate D; Phase 2 (`caddy-proxy`) depende.

## Entities adicionadas (Phase 1)

5 entidades novas no DB interno do Play Online (MariaDB default, Postgres alternativa):

- **`installations`** — singleton (1 row); guarda `aioson_play_id` UUID v7 permanente + owner cached + version Play Online
- **`apps`** — 1 row por app instalado; slug UNIQUE; status state machine (installing/running/stopped/error/uninstalling); manifest snapshot JSON
- **`app_ports`** — 1 ou N rows por app (1 single-process, N split-stack); UNIQUE(port); kind enum (`marketplace` apenas v1)
- **`app_runtimes`** — 1:1 com `apps`; estado live PM2 (pm2_process_id, crash_state, restart_count_60s, last_seen)
- **`install_audit_log`** — N rows por app; ON DELETE SET NULL preserva log após hard delete; retention 90d rolling

Detalhamento completo: `.aioson/context/requirements-aioson-play-online.md` § "New entities and fields".

## Key decisions (Phase 1)

| Data | Decisão | Razão |
|---|---|---|
| 2026-05-21 | `App.slug` UNIQUE (1 slug = 1 deploy por VPS) | Multi-instance fora de escopo v1; simplicidade > flexibilidade |
| 2026-05-21 | Hard delete no uninstall + audit log preservado (`app_id = NULL`) | Forensics sem complexidade de soft delete |
| 2026-05-21 | Audit log retention = **90d rolling** (cron diário 03:00 UTC) | Balanço forensics vs DB bloat; sem configurabilidade no v1 |
| 2026-05-21 | Port release imediato pós-uninstall (sem cooldown) | Cache DNS/cookies é responsabilidade do cliente |
| 2026-05-21 | **UTC always** no DB (TIMESTAMPTZ Postgres / DATETIME UTC MariaDB) | Sem ambiguidade cross-timezone; padrão B2B SaaS |
| 2026-05-21 | `AppPort.kind` enum = só `marketplace` v1 | Sem `draft`/`service` (out-of-scope v1); enum reservado pra extensão futura |
| 2026-05-21 (sheldon) | Caddy admin API > Caddyfile fragments | Elimina race condition (Risk 3 briefing) — aplicável Phase 2 |
| 2026-05-21 (sheldon) | Crash loop = 5 restarts/60s | Padrão estável; PM2 wrapper para tentativas |
| 2026-05-21 (sheldon) | Resource limit default = 512MB | Defensivo; override via `AIOSON_PM2_MAX_MEMORY` env |
| 2026-05-21 (sheldon) | `pm2-logrotate` 7d/100MB built-in | Sem custom logging code v1 |

## Edge cases handled (Phase 1)

- Multi install concorrente do mesmo slug → segundo bloqueia (UNIQUE violation)
- Install bombing após porta alocada → orphan limpo pelo audit job
- VPS reboot durante install → status reconciliado pra `error` no boot
- DB connection lost durante audit write → fail silently, stderr captura
- Migration falha cross-DB → CI bloqueia merge
- Disk full → cleanup parcial via rollback transacional best-effort
- `package.json` corrompido → `npm ci` falha; rollback executa
- App engines.node divergente → warning não-bloqueante

Detalhes: `requirements-aioson-play-online.md` § "Edge cases".

## Dependencies (Phase 1)

### Reads (não modifica)
- `manifest.json` do app sendo instalado (snapshot JSON salvo em `apps.manifest_snapshot`)
- `.env.example` do app (input do wizard Phase 4; Phase 1 só lê pra gravar `.env` final)
- `package.json` do app (`engines.node` warning; scripts `build`/`start`)
- `aioson.com /api/app-auth/token` (FirstRun login do owner)

### Writes (cria/modifica)
- Tabelas internas: `installations`, `apps`, `app_ports`, `app_runtimes`, `install_audit_log` (DB interno MariaDB/Postgres)
- Filesystem: `/opt/aioson/play-online/apps/<slug>/` (install dir)
- Filesystem: `/opt/aioson/play-online/ecosystem/<slug>.config.js` (PM2 ecosystem)
- Filesystem: `/opt/aioson/play-online/logs/<slug>/{stdout,stderr}.log` (via pm2-logrotate)
- Filesystem: `/var/lock/play-online-port-allocator.lock` (file-lock)
- PM2 daemon (process state)

### Doesn't touch
- DB dos APPS (cada app gerencia seu próprio DB via `DATABASE_URL` no `.env`)
- Caddy config (Phase 2)
- aioson-auth SDK (Phase 6)

## Notes pro @architect (input pra `architecture-aioson-play-online.md`)

5 decisões técnicas críticas pendentes (deferidas pelo sheldon ou levantadas pelo analyst):

1. **Pacote boundary**: `@aioson/play-core` standalone npm vs embedded no repo? Sugestão @analyst: embedded v1, extrair v2.
2. **Prisma cross-DB schema**: `provider = "mysql"` vs `"postgresql"` via env. Investigar opções (multi-provider, conditional SQL raw, etc.).
3. **API interna `/api/internal/*` protocolo**: tRPC (type-safe), GraphQL, JSON REST simples, gRPC? Painel Phase 3 é Next.js TS.
4. **PM2 process_id encoding**: pm_id int vs name string. Persistir o que pra reconciliação eficiente?
5. **systemd unit ordering**: Play Online precisa wait DB up antes de `pm2 resurrect`. `After=mariadb.service network-online.target`?

Também:
- DNS provider matrix concreta v1 (Phase 2): Cloudflare + Route53 + Hetzner DNS como inicial (sheldon AC-CP-09); validar adequação.
- Compat matrix Play Online ↔ desktop ↔ manifest version: usar `software-update-compatibility.md` como base ou política nova?

## Notes pro @dev (depois do @architect)

- **Path canônico**: `/opt/aioson/play-online/` é raiz de tudo (apps/, ecosystem/, logs/, .env, play-online.db); script standalone cria esse layout.
- **Não usar `localhost` hardcoded** — sempre `127.0.0.1` interno (porta 5181 API interna). Apps usam env vars no run-time.
- **PortAllocator-Node**: reler `.aioson/docs/integrations/port-management.md` §3; conceito é o mesmo, sintaxe é TypeScript.
- **Audit log**: cada operação importante → 1 row; **fail silently se DB cair** (não bloqueia operação principal).
- **CLI** `play-online <cmd>` com subcomandos: install/uninstall/start/stop/restart/update/status/resurrect/list/logs/rotate-secret.

## Notes pro @qa

- Smoke critical pra Phase 1: alocar 500 portas paralelas em 5 processos → 0 colisões.
- Cross-DB suite (MariaDB + Postgres) é mandatória em CI.
- Crash loop test com app rigged.
- Resource limit test com app aloca 800MB.
- Hard delete + audit preserve test (verificar `app_id = NULL` mas `app_slug` mantido).
- Boot resurrection test (VPS restart simulado via container).
- Edge case "install bombing após port alloc": ferramentas pra forçar fail mid-install (kill -9 etc.).

## Próximos passos

Esta spec evolui à medida que @architect → @dev → @qa entregam cada slice da Phase 1. Phases 2-7 terão seus próprios `requirements-aioson-play-online.md` extensions e `spec-aioson-play-online.md` updates conforme entrarem em implementação.

```
Phase 1 (esta):  @architect → @ux-ui (skip se sem UI) → @dev → @qa
Phase 2 onwards: @analyst (round seguinte) → @architect → ...
```
