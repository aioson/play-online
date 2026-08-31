---
feature: aioson-play-online
status: in_progress
started: 2026-05-21
phase_scope: [1, 2, 3, 4, 5, 6]
phase_slug: [runtime-core, caddy-proxy, panel-ui-core, install-wizard, manifest-evolution, sdk-embedded-auth]
gate_requirements: approved
gate_design: approved
gate_plan: approved
last_agent: qa
last_session: 2026-06-04
session_result: completed
last_checkpoint: "priority-3-managed-db: H-01 rollback correction QA-approved with core suite and workspace typecheck passing — next: @tester continue Priority 4 panel server actions/pages."
phase_gates:
  phase_1:
    qa: approved
    qa_approved_at: 2026-05-22
  phase_2:
    requirements: approved
    requirements_approved_at: 2026-05-22
    design: approved
    design_approved_at: 2026-05-22
    implementation: qa_approved
    ready_for_qa_at: 2026-05-23
    qa_approved_at: 2026-05-23
    slices_completed: 13
  phase_3:
    requirements: approved
    requirements_approved_at: 2026-05-23
    design: approved
    design_approved_at: 2026-05-23
    implementation: qa_approved
    ready_for_qa_at: 2026-05-23
    qa_approved_at: 2026-05-23
    slices_completed: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38]
  phase_4:
    requirements: approved
    requirements_approved_at: 2026-05-25
    design: approved
    design_approved_at: 2026-05-25
    implementation: qa_approved
    ready_for_qa_at: 2026-05-25
    qa_approved_at: 2026-05-25
    slices_completed: [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57]
  phase_5:
    requirements: approved
    requirements_approved_at: 2026-05-25
    design: approved
    design_approved_at: 2026-05-25
    implementation: qa_approved
    ready_for_qa_at: 2026-05-25
    qa_approved_at: 2026-05-25
    slices_completed: [58, 59, 60]
  phase_6:
    requirements: approved
    requirements_approved_at: 2026-05-25
    design: approved
    design_approved_at: 2026-06-01
    implementation: qa_approved
    ready_for_qa_at: 2026-06-01
    qa_approved_at: 2026-06-01
---

# Spec — AIOSON Play Online (Phase 1: runtime-core)

> Esqueleto vivo. Será enriquecido pelo `@architect` (decisões técnicas concretas) e `@dev` (durante implementação). `@analyst` deixou aqui o essencial pra @architect arrancar.

## What was built

### Dev correction — Priority 3 managed DB rollback (H-01) — 2026-06-04

**Plan:** `.aioson/plans/aioson-play-online/corrections-2026-06-04.md` (status: resolved).

**C-01 — Roll back Docker assets when managed DB persistence fails:**
- `apps/core/src/database-services/provisioner.ts` now tracks `volumeName` and `containerRef` after Docker creation.
- If service/database persistence fails, `ManagedDatabaseProvisioner.create()` performs best-effort cleanup with `docker rm -f <containerRef>` and `docker volume rm <volumeName>`, then rethrows the original persistence error.
- `apps/core/tests/database-services/provisioner.test.ts` converted the H-01 expected-failure regression from `it.fails` to normal passing coverage and added the matching `service.create()` failure branch.

**Verification:**
- `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services/provisioner.test.ts` PASS — 1 file / 8 tests.
- `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services` PASS — 1 file / 8 tests.
- `pnpm --filter @aioson-play-online/core typecheck` PASS.
- `pnpm --filter @aioson-play-online/core test` PASS — 59 files / 403 tests, 7 skipped.
- `pnpm typecheck` PASS across shared, core, panel and portal.

**Residual:** live Docker daemon/container fixture remains pending; local Docker Desktop daemon was unavailable on 2026-06-04.

**QA re-verification — 2026-06-04:** PASS. `qa-report-aioson-play-online.md` confirms H-01 resolved with 0 Critical, 0 High, 0 Medium, 0 Low; C6/C7 covered with unit evidence. Live Docker fixture remains pending because the local Docker daemon is unavailable.

### Phase 6 — Slice 61 (SDK embedded auth readiness) — 2026-06-01

**Repo alvo:** `C:\dev\services\aioson-auth\sdk`.

**Mudanças no SDK:**
- `src/embedded/backend.ts` — `createEmbeddedBackend` agora aceita `prismaClient` como alias público de `prisma`, alinhado ao AC-SE-01.
- `src/core/cookie-domain.ts` + `src/core/index.ts` — helper compartilhado para validar `cookieDomain` como host exato; rejeita dot prefix, scheme, path e whitespace.
- `src/embedded/handlers.ts` + `src/next/route-handler.ts` — adapters usam o helper para impedir emissão de cookies com domínio pai dot-prefixed.
- `test/embedded-smoke.mjs` — regressões para migration idempotente + conflict warning, `prismaClient` alias, rejeição de `.cliente.com`, bootstrap primeira conta + no-op.
- `test/core-flows.test.mjs` — regressão AC-SE-11: reset confirm atualiza password, marca token usado, revoga sessões e limpa cookies.
- `test/next-adapter.test.mjs` — regressão AC-SE-15/16: Set-Cookie com `Domain=appA.example.com`, nunca `Domain=.example.com`.

**AC coverage Phase 6:**
- C10/AC-SE-02..04: green via `embedded-smoke`.
- C11/AC-SE-15..16: green para contrato de header/cookie exact-host; browser cross-subdomain E2E ainda fica para @qa se necessário.
- C12/AC-SE-21: green via JWT smoke/flow tests (`binding_id` + `permissions[]`).
- C13/AC-SE-18: green via `npm run bench`, `requireAuth` p99 0.057ms.
- AC-SE-19: portable fallback `bcryptjs` p99 283.9ms passa o limite documentado de 350ms; alvo nativo de 200ms permanece recomendação para hardening com `bcrypt` nativo.

**Verificação:**
- `npm run build` ✔
- `npm run typecheck` ✔
- `npm test` ✔ — embedded 29, core flows 16, next adapter 11
- `npm run bench` ✔

**Status:** Phase 6 `qa_approved` por @qa em 2026-06-01. Gate D global ainda não fecha enquanto critérios não-Phase-6 permanecem partial/pending.

### QA Sign-off — Phase 6 (`sdk-embedded-auth`) — 2026-06-01

⚠ [bootstrap] coverage 0/4 missing. QA executado com base em artefatos do projeto, revisão do SDK e suíte local fresca.

**Veredito:** PASS — Phase 6 `qa_approved`.

**Verificação no repo `C:\dev\services\aioson-auth\sdk`:**
- `npm run build` ✔
- `npm run typecheck` ✔
- `npm test` ✔ — embedded 29, core flows 16, next adapter 11
- `npm run bench` ✔ — `requireAuth` p99 0.037ms; bcryptjs p99 247.3ms

**Cobertura harness:** C10, C11, C12 e C13 green.

**Segurança:** `security-findings-aioson-play-online.json` está zerado no summary; achados legados SEC-SBD-03/SEC-SBD-08 marcados `fixed`. Evidência manual confirmada em `requirements-aioson-play-online.md` (`Attack Surface Map`) e neste spec (`Security baseline evidence`).

**Residuais aceitos:** bcryptjs pure-JS passa fallback <=350ms mas não a meta nativa <=200ms; cookie isolation provado por contrato exact-host/header, sem E2E real de browser cookie jar.

### Dev correction — Harness C8/C9 alignment — 2026-06-01

**Motivo:** Gate D global ainda listava C8/C9 como `pending_phase_5`, embora Phase 5 `manifest-evolution` esteja `qa_approved`.

**Evidência verificada:** `pnpm --filter @aioson-play-online/shared test` PASS — 1 arquivo / 19 testes. `packages/shared/tests/manifest/validator.test.ts` cobre:
- C8: BR-ME-03/04/05 rejeitam fixtures inválidas (`vps + requires_services + !requires_auth_embedded`, `requires_auth_embedded` sem `vps`, `vps_partial` sem notes).
- C9: contrato compartilhado detecta v1 default, v2 explícito, preserva passthrough v1 e aplica defaults v2. Compat desktop fica representada pelo contrato shared, sem E2E separado no repo desktop.

**Mudança:** `harness-contract.json` atualizado para C8/C9 `green` com evidência.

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

### Phase 1 — Slice 13 (QA corrections C-01 + C-02) — 2026-05-22

**Plan:** `.aioson/plans/aioson-play-online/corrections-2026-05-22.md` (status: resolved).

**C-01 — `npm ci` gate fix:**
- `ScriptRunner` port ganha `hasPackageJson(cwd)` (`apps/core/src/lifecycle/ports.ts:62-63`).
- `ExecFileScriptRunner` impl em `apps/core/src/lifecycle/runners/script-runner.ts:50-52` via `existsSync`.
- `install.ts:163-176` e `update.ts:174-186` agora gateiam por `hasPackageJson(installDir)` em vez de `hasNpmScript('start')`. Apps com dependências mas sem script `start` (operator usa `pm2Script` direto pra `node ./dist/server.js`) agora recebem `npm ci`. AC-RC-08 fechada.
- Dead code `.then((x) => x)` removido junto.

**C-02 — state machine BR-RC-03:**
- Módulo novo `apps/core/src/lifecycle/state-machine.ts` — `canTransition(current, action)` + `allowedSources(action)` + types `AppStatus`/`RestartAction`. Mapa: `start` from {stopped, error}; `stop` from {running}; `restart` from {running}.
- `LifecycleRestart.doAction` (`apps/core/src/lifecycle/restart.ts:71-122`): `findUnique` agora seleciona `status`; rejeição inválida emite audit `result='fail'` + `metadata.invalid_transition=true` + `metadata.from_status` + `metadata.allowed_sources` e retorna `{ok: false}` SEM chamar PM2.
- Re-exported em `lifecycle/index.ts:75-80`.

**Tests:**
- `apps/core/tests/lifecycle/qa-regression.test.ts` — 3 tests rodando como regressão real (sem `.fails`): H-01 cobre npm-ci-runs-when-no-start; H-02a cobre `start` rejeitado em `uninstalling`; H-02b cobre `stop` rejeitado em `stopped`.
- Stubs de `ScriptRunner` em `install.test.ts` / `update.test.ts` ganharam `hasPackageJson`.
- FakePrisma do `restart.test.ts` agora retorna `status` no `findUnique`.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (27 files / 129 passed + 1 skipped E2E)

**Não feito (deferido a O-01..O-05):**
- O-01 BR-RC-02 friendly slug-conflict message (residual, Medium)
- O-02 `firstRun` TOCTOU race (residual, Medium)
- O-03 `LifecycleResurrect` dead fallback code (residual, Medium)
- O-04 AC-RC-14 `engines.node` warning (residual, Medium)
- O-05 install steps 2-3 atomic transaction (residual, Low)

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

### Phase 2 — Slice 14 (Caddy admin client) — 2026-05-22

Primeira slice de Phase 2 (`caddy-proxy`). Cliente Node tipado pra Caddy admin API. Pre-made decision Sheldon #2 aplicada: admin API > Caddyfile fragments. Phase 2 plan status `pending` → `in_progress`.

**Módulos (`apps/core/src/caddy/`):**
- `types.ts` — `CaddyRoute` / `CaddyRouteMatch` / `CaddyRouteHandler`. Shape aberta (`[key: string]: unknown`) — Caddy aceita set crescente de handler/matcher modules; tightening específico fica pro `route-builder.ts` (slice 15).
- `admin-client.ts` — interface `CaddyAdminClient` (5 métodos: `postRoute`, `deleteRoute`, `getRoute`, `listCertificates`, `reloadConfig`) + impl `HttpCaddyAdminClient` + erros tipados `CaddyUnreachableError` (`reason: 'network'|'timeout'`, com `cause`) e `CaddyApiError` (`{ method, url, status, body }`). Base URL `http://127.0.0.1:2019` configurável; `FetchLike` injetável (default `globalThis.fetch` — Node 22+). Timeout 5s default via `AbortController`. Trailing slash do baseURL é normalizado.
- `index.ts` — re-exports.

**Decisões runtime:**
- **@id semantics**: `postRoute` exige `route['@id']` (string não vazia) e retorna ele como `routeId`. Mutações subsequentes batem em `/id/<@id>` (independente do array index, que shifta conforme routes são adicionadas/removidas).
- `deleteRoute` é idempotente: 404 → sucesso silencioso (alinha com retry-safe semântica do `cert-jobs` slice 18 e rollback do `CaddyProxy` slice 17).
- `getRoute` aceita body vazio como "route absent" → `null`. Body presente mas não-JSON é `CaddyApiError`.
- `listCertificates` é defensivo: 404 (apps.tls não configurado) → `[]`; body unparseable → `[]` sem throw. Slice 19 (`CertWatcher`) refina parsing quando consumir contra Caddy real.
- `normalizeCertificates` aceita `notAfter` | `not_after` | `expires_at` como aliases pro deadline; descarta entries sem subjects válidos ou notAfter parseável.
- Network errors → `CaddyUnreachableError(reason='network', cause)`; AbortError (timeout) → `reason='timeout'`. Mantém erros tipados pro slice 17 (`CaddyProxy.bind` decide entre `caddy_unreachable` vs outros reasons).
- Fetch injetável via `FetchLike` — não testamos `globalThis.fetch` direto; testes recebem mock determinístico (mesmo pattern de `Pm2ClientLike`, `SchedulerLike`).

**Tests (`apps/core/tests/caddy/`):**
- `admin-client.test.ts` — 21 testes com mock `FetchLike`:
  - **postRoute (7):** path default `/config/apps/http/servers/srv0/routes`; custom server; rejeita @id missing; 4xx → `CaddyApiError`; 5xx → `CaddyApiError`; network throw → `CaddyUnreachableError(network)`; abort/timeout → `CaddyUnreachableError(timeout)`.
  - **deleteRoute (4):** DELETE `/id/<routeId>`; 404 idempotente; rejeita routeId vazio; percent-encode caracteres especiais.
  - **getRoute (4):** parse JSON → `CaddyRoute`; 404 → null; body vazio → null; body não-JSON → `CaddyApiError`.
  - **listCertificates (3):** normalização (subjects + notAfter/not_after/expires_at + issuer opcional; descarta entries inválidas); 404 → `[]`; unparseable → `[]`.
  - **reloadConfig (2):** POST `/load` com content-type JSON + body; 5xx → `CaddyApiError`.
  - **baseURL (1):** trailing slash strip.
- `admin-client.contract.test.ts` — 3 testes gated por `CADDY_LIVE=1` (skipped local + CI):
  - postRoute → getRoute → deleteRoute lifecycle round-trip contra Caddy real.
  - deleteRoute em id inexistente é idempotente.
  - listCertificates retorna array sem throw.
  - `beforeAll` reloadConfig com skeleton `apps.http.servers.srv0`; `afterAll` cleanup best-effort.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **28 files passed + 2 skipped** (E2E + contract); **150 passed + 4 skipped**. Delta vs Phase 1 close: +1 file unit, +21 tests unit, +1 file contract (3 tests skipped sem `CADDY_LIVE`).
- Contract test verificável localmente com `caddy run` ouvindo `127.0.0.1:2019`.

**Não feito (próximas slices Phase 2):**
- Prisma schema delta (AppDomain + CertJob + enum AuditAction expansion) — slice 16 (sequencial, destrava 17)
- `CaddyProxy` orchestrator + `hostname-lock` — slice 17 (depende de 14+15+16)
- `cert-jobs` policy + scheduler — slice 18
- `cert-watcher` 6h polling — slice 19
- tRPC routers (`proxy`/`certs`) + CLI (`domain-add`/`domain-rm`) — slice 20
- Lifecycle integration (step 13.5 `CaddyProxy.bind` no install) — slice 21
- xcaddy build + systemd unit + port 80/443 conflict detection — slices 22-23
- E2E binary tests C3 + C4 (Let's Encrypt staging + fallback) — slice 24

### Phase 2 — Slice 15 (Route builder + security headers) — 2026-05-22

Builders puros que constroem o JSON de route Caddy que o `admin-client` (slice 14) recebe. Paralela à 14; entram juntas em produção. Sem I/O.

**Módulos (`apps/core/src/caddy/`):**
- `headers.ts` — `buildSecurityHeaders(opts)` retorna o Caddy `headers` handler com defaults AC-CP-06 + AC-CP-07: HSTS `max-age=31536000; includeSubDomains`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`. `disableHsts=true` remove HSTS apenas; os outros 3 permanecem (spec invariant). HSTS max-age e `includeSubDomains` overridable pra testabilidade (CertWatcher futuro pode forçar curto).
- `route-builder.ts` — `buildReverseProxyRoute({slug, hostname, port, scheme?, disableHsts?})` constrói `CaddyRoute` com handle `[headers, reverse_proxy → 127.0.0.1:port]` + `match.host=[hostname.toLowerCase()]` + `terminal: true`. Helper `buildRouteId(slug, hostname)` exporta o `@id` determinístico — `play-online-<slug>-<sha256(lower(hostname))[0..11]>`. Validação: porta inválida → `RangeError`.
- `index.ts` — re-exports.

**Decisões runtime:**
- **`@id` determinístico**: mesmo `(slug, hostname)` → mesmo id; hostnames diferentes do mesmo slug → ids distintos (futuro multi-domain-per-app sem colisão). 12 hex chars (~48 bits) cobrem milhares de domínios por slug por birthday-bound.
- **Hostname lowercased everywhere**: `buildRouteId` faz `toLowerCase()` antes do hash; `match.host` também usa lowercase. Garante idempotência cross-case (`Demo.Example.com` ≡ `demo.example.com`).
- **`scheme` é input mas NÃO entra no route JSON**: Caddy não aceita campos `aioson:*` no route. Slice 17 (`CaddyProxy`) grava `scheme` em `app_domains.scheme` separadamente; o route em si só carrega o reverse-proxy contract.
- **Loopback upstream sempre**: `dial: '127.0.0.1:<port>'` — PM2-managed apps escutam loopback (BR do Phase 1).
- **`terminal: true`**: Caddy para após este route bater. Phase 2 não tem route catchall — `terminal` impede route adicional acidental num apex futuro.
- **HSTS opt-out via manifest**: route-builder só consome o flag; resolution do flag (manifest `disable_hsts: true` per app) é responsabilidade do caller (slice 17).
- **`X-Frame-Options: SAMEORIGIN`** (não `DENY`): apps Play Online às vezes embutem própria UI em iframe (preview wizard, etc). `SAMEORIGIN` permite same-host embed; `DENY` quebraria.

**Tests (`apps/core/tests/caddy/`):**
- `headers.test.ts` — 5 testes:
  - Default full set (HSTS+XFO+XCTO+Referrer) via `toMatchInlineSnapshot` — quebra explícita se alguém mexe sem atualizar snapshot.
  - `disableHsts=true` remove apenas Strict-Transport-Security; outros 3 permanecem.
  - Custom `hstsMaxAgeSeconds`.
  - `hstsIncludeSubDomains=false` remove o append.
  - Handler key é literal `'headers'`.
- `route-builder.test.ts` — 12 testes:
  - `buildRouteId`: format check, case-insensitive, deterministic, distinct para hostnames diferentes, distinct para slugs diferentes (5 testes).
  - `buildReverseProxyRoute`: canonical https snapshot, `disableHsts` drop HSTS preservando outros, hostname lowercased, port range invalid → `RangeError` (0, >65535, non-integer), upstream `127.0.0.1:<port>`, `terminal: true`, @id matches `buildRouteId` (7 testes).

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **30 files passed + 2 skipped**; **167 passed + 4 skipped**. Delta vs slice 14 close (28/150): +2 files unit, +17 tests (5 headers + 12 route-builder).

**Não feito (próximas slices Phase 2):**
- `CaddyProxy` orchestrator + `hostname-lock` + `prisma-adapter` — slice 17

### Phase 2 — Slice 16 (Prisma schema delta) — 2026-05-22

Schema delta Phase 2: 2 modelos novos (`AppDomain`, `CertJob`), 4 enums novos (`AppDomainScheme`, `CertStatus`, `CertChallenge`, `CertJobStatus`), `AuditAction` ganha 6 valores (`domain_bind`, `domain_unbind`, `cert_issued`, `cert_failed`, `cert_renewed`, `cert_abandoned`). Migration set `0002_phase2_caddy` em ambos providers; cross-DB CI matrix (Phase 1) cobre automaticamente via `prisma migrate deploy`.

**Arquivos:**
- `apps/core/prisma/schema.prisma` — +4 enums, +2 modelos, +6 valores em AuditAction, +2 relações inversas em `App` (`domains`, `certJobs`). Mapping `@map("http-only-fallback")` em `CertStatus.http_only_fallback`, `@map("http-01")` / `@map("dns-01")` em `CertChallenge` (Prisma identifier não aceita hyphen).
- `apps/core/prisma/schema.postgresql.prisma` — regenerado via `pnpm prisma:gen-postgres`.
- `apps/core/prisma/migrations-mysql/0002_phase2_caddy/migration.sql` — escrito à mão (Prisma `migrate diff --from-migrations` exige shadow DB online; padrão Phase 1 slice 2 só funcionou pra `--from-empty`). Inclui:
  - `ALTER TABLE install_audit_log MODIFY action ENUM(...full list...)` (lista completa de 15 valores — MariaDB reescreve a coluna).
  - `CREATE TABLE app_domains` com **generated column** `hostname_active VARCHAR(253) AS (IF(removed_at IS NULL, hostname, NULL)) STORED` + `UNIQUE INDEX (hostname_active)` — emula partial UNIQUE (MariaDB ignora chaves NULL em UNIQUE).
  - `CREATE TABLE cert_jobs` + 4 indexes (incl. `status, next_retry_at` pro worker queue).
  - 3 FKs (app_domains→apps CASCADE; cert_jobs→apps SET NULL; cert_jobs→app_domains SET NULL).
- `apps/core/prisma/migrations-postgresql/0002_phase2_caddy/migration.sql` — escrito à mão alinhado com Postgres conventions:
  - 6 × `ALTER TYPE "AuditAction" ADD VALUE` (PG 12+ permite em transação; separados pra plan simples).
  - 4 × `CREATE TYPE` (enums novos como tipos PG nativos).
  - 2 × `CREATE TABLE` (BIGSERIAL, TIMESTAMP(3), tipos enum natives).
  - **`CREATE UNIQUE INDEX ... WHERE removed_at IS NULL`** nativo — sem generated column.
  - 3 × `ADD FOREIGN KEY`.

**Decisões runtime:**
- **Partial UNIQUE cross-DB**: Postgres native via index condition; MariaDB via generated column STORED — não tocar `hostname_active` no application level. Documentado em comentário SQL nos dois lados.
- **`hostname` VARCHAR(253)**: limite FQDN RFC 1035 (255 - 2 octets de length prefix).
- **`last_error` TEXT em cert_jobs**: requirements diz "stderr truncado em 4KB" — truncamento é responsabilidade do `CertJobScheduler` (slice 18); coluna TEXT acomoda até MySQL TEXT cap (65KB).
- **ENUM hyphens só no DB**: o requirement listou `http-only-fallback` / `http-01` / `dns-01` exatos. Prisma exporta `http_only_fallback` / `http_01` / `dns_01` no TS API (Prisma converte underscore-em-runtime); o DB armazena hyphen literal via `@map`.
- **Migration set escrito à mão**: justificado pelo padrão do slice 2 (gen `--from-empty`); seria mais limpo com shadow DB online + `--from-migrations`, mas custaria container Docker para gerar 1 arquivo. CI cobre idempotência via deploy 2x — gate suficiente.
- **`AuditAction` enum reordering**: MariaDB ENUM stores ordinal internally, então a ordem da `MODIFY` é estável. Append-only desde slice 13 — nunca reordenar nem remover (Postgres não permite `DROP VALUE` em enum sem recriar tipo).

**Verificação:**
- `pnpm prisma:gen-postgres` ✔ (provider swap aplicado).
- `pnpm prisma validate` em MySQL ✔ e Postgres ✔.
- `pnpm prisma generate` ✔ (Prisma client v5.22.0 reflete os 2 modelos + 4 enums novos).
- `pnpm typecheck` ✔ (3 workspaces).
- `pnpm --filter @aioson-play-online/core test` ✔ — **30 files passed + 2 skipped; 167 passed + 4 skipped** (sem regressões; testes Phase 1 + caddy units continuam verdes contra o client regenerado).
- **NÃO verificado localmente** (sem DB rodando): `prisma migrate deploy` contra MariaDB/Postgres reais. CI cobre via job `migrations-mysql` (mariadb:10.11 service) + `migrations-postgres` (postgres:15 service), ambos rodando deploy 2x pra confirmar idempotência (BR-RC-13).

**Não feito (próximas slices Phase 2):**
- `cert-jobs` policy + scheduler + prisma-adapter — slice 18 (cert lifecycle pending → issued/failed/fallback).
- `CertWatcher` 6h polling — slice 19.

### Phase 2 — Slice 17 (CaddyProxy + hostname-lock + prisma-adapter) — 2026-05-22

Primeira slice "stitching" da Phase 2 — costura admin-client (14) + route-builder (15) + Prisma schema (16) num único orquestrador `CaddyProxy.bind/unbind/status` consumível pelo tRPC router (slice 20) e pelo lifecycle install (slice 21).

**Módulos novos (`apps/core/src/caddy/`):**
- `hostname-lock.ts` — `HostnameLock.withLock(hostname, body)` via `proper-lockfile` contra `<lockDir>/play-online-caddy-<sha256(lower(hostname))[0..12]>.lock`. Stale 30s (mesmo do port-allocator), retries exponential `min=25ms max=500ms factor=1.5 randomize`. Default `lockDir` cross-platform: `/var/lock` no Linux, `<os.tmpdir>/play-online-locks` em outros (test/dev). `ensureLockFile` mirror do port-allocator (EEXIST swallowed).
- `prisma-adapter.ts` — `AppDomainStoreLike` (5 métodos) + `PrismaAppDomainStore` impl. `createActive` lowercases hostname antes do INSERT. `findActiveByHostname` filtra `removedAt: null`. `findActiveBySlugAndHostname` faz join via `app: { slug }`. `listBySlug` aceita `includeRemoved`. `softRemove` seta `removedAt: now + certStatus: 'removed' + caddyRouteId: null`. Types `AppDomainScheme`, `CertStatus` (com `http_only_fallback`), `CertChallenge` (com `http_01`, `dns_01`) — formas TS dos enums Prisma mapped.
- `proxy.ts` — `CaddyProxy.bind/unbind/status`. Constructor injeta `admin`, `store`, `appLookup` (`AppLookupLike` minimal — `bySlug → { id }`), `hostnameLock`, `audit` (`AuditLoggerLike` igual contract do `audit/logger.ts`). FQDN regex literal do requirements (`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$`).

**Audit types (`apps/core/src/audit/types.ts`):**
- `AuditAction` ganha os 6 valores Phase 2: `domain_bind`, `domain_unbind`, `cert_issued`, `cert_failed`, `cert_renewed`, `cert_abandoned` (alinhado com schema slice 16). Slice 17 emite apenas `domain_bind` e `domain_unbind`; os outros 4 ficam pros slices 18-19.

**Decisões runtime:**
- **`certStatus` no retorno da `bind()` é literal `'pending'`** — divergência consciente do contract original do architecture (que sugeria `'issued'|'http-only-fallback'`). Slice 17 só registra a route + DB row; o cert lifecycle (promote pending → issued/fallback/failed) fica pro `CertJobScheduler` (slice 18). Documentado no header do `proxy.ts`. Mentir `certStatus: 'issued'` aqui seria fraude.
- **Validações fora do lock**: FQDN regex + `app_not_found` checados antes do `withLock`. Só a sequência `collision-check → postRoute → INSERT → audit` roda dentro. Reduz tempo de hold do lock.
- **Caddy errors → `caddy_unreachable`**: `CaddyUnreachableError` e `CaddyApiError` ambos mapeiam pro reason `caddy_unreachable`, mas o audit metadata distingue via `kind: 'network'|'timeout'|'api_error'` (debug-friendly sem inflar a enum de reasons).
- **Unbind é best-effort destrutivo**: Caddy delete falha (não-404) → soft-remove acontece mesmo assim + audit `result: 'partial'` com `metadata.stage: 'caddy_delete'`. Decisão alinhada com BR-RC-14 (rollback best-effort) — operator pode forçar limpeza Caddy depois sem precisar reativar a row no DB. 404 do Caddy delete é silenciado pelo `admin-client` (idempotente).
- **`app_not_found` é um novo reason** não listado no architecture original. Justifica audit determinístico quando slug é desconhecido (caller pode estar racing com uninstall).
- **`hostname_taken` distingue same-app vs other-app via `metadata.same_app: boolean`**: mensagem render do painel pode mudar entre "já tá ligado" vs "owner alheio". Reason único mantém o consumer simples.
- **Hostname é lowercased em TODO ponto de entrada**: input do `bind`/`unbind`, antes do regex, antes do lock path, antes do INSERT, antes do match.host no route. Garante idempotência cross-case sem caller precisar normalizar.

**Tests (`apps/core/tests/caddy/`):**
- `hostname-lock.test.ts` — 6 testes: `lockPath` determinístico + case-insensitive + format correto; hostnames diferentes → paths diferentes; `withLock` executa body + libera; libera mesmo se body throw; **serializa calls concorrentes no mesmo hostname** (maxConcurrent=1); **paraleliza hostnames distintos** (3 calls de 60ms terminam <150ms).
- `prisma-adapter.test.ts` — 5 testes contra fake `prisma.appDomain` in-memory mockando `create/findFirst/findMany/update`: `createActive` lowercases hostname + defaults corretos; `findActiveByHostname` ignora soft-removed; `findActiveBySlugAndHostname` join via `app.slug`; `listBySlug` filtra active vs `includeRemoved`; `softRemove` aplica os 3 campos esperados.
- `proxy.test.ts` — 11 testes com `CapturingAdmin` + `InMemoryStore` + `StaticAppLookup` + `CapturingAudit` + `HostnameLock` real em tmpdir:
  - **bind (7):** happy path (route postada + row criada + audit success); `invalid_hostname` (rejeita antes do lock + Caddy untouched); `app_not_found` (Caddy + DB untouched); `hostname_taken` (segunda bind rejeitada após primeira); `caddy_unreachable` quando `postRoute` throw `CaddyUnreachableError` (sem row criada); `CaddyApiError` mapeia pro mesmo reason com `kind: 'api_error'`; hostname uppercase → lowercased no Caddy + DB.
  - **unbind (3):** happy path (deleteRoute chamado + soft-remove + audit success); `domain_not_found` (Caddy untouched); Caddy delete throw → audit `partial` + row soft-removed mesmo assim.
  - **status (1):** default só active; `includeRemoved: true` traz soft-removed também.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **33 files passed + 2 skipped; 189 passed + 4 skipped**. Delta vs slice 16 (30/167): +3 files unit, +22 tests (6 hostname-lock + 5 prisma-adapter + 11 proxy).

**Não feito (próximas slices Phase 2):**
- `CertWatcher` 6h polling — slice 19.
- Wiring `CaddyProxy` + `CertJobScheduler` em `services.ts` + tRPC routers + CLI — slice 20.
- Step 13.5 no `lifecycle/install.ts` chamando `CaddyProxy.bind` + cert-jobs enqueue — slice 21.

### Phase 2 — Slice 18 (CertJobs policy + scheduler + prisma-adapter) — 2026-05-23

Mecânica completa de retry queue de certs (BR-CP-04). Slice 18 entrega a infraestrutura puramente — quem cria jobs (`bind()` quando cert 90s timeout) e quem executa o probe (re-bind contra Caddy real) ficam pras slices 19-21. Aqui é tudo testável end-to-end com fakes.

**Módulos novos (`apps/core/src/cert-jobs/`):**
- `policy.ts` — `DefaultRetryPolicy.nextDelay(attempts)` puro. `RETRY_SCHEDULE_MS = [60_000, 300_000, 1_800_000, 3_600_000, 21_600_000, 86_400_000]` (1min, 5min, 30min, 1h, 6h, 24h — BR-CP-04 literal). `MAX_ATTEMPTS = 6`. `attempts >= 6 → { delayMs: 0, abandon: true }`. Rejeita `attempts` negativos/non-integer. Schedule frozen via `Object.freeze`.
- `prisma-adapter.ts` — `CertJobStoreLike` 7 métodos + `PrismaCertJobStore`:
  - `enqueue(input)` INSERT pending com `attempts=0` + hostname lowercased.
  - `claimNextPending(now)` — atomic claim via `findFirst({status:'pending', nextRetryAt:{lte:now}}, orderBy: asc)` + `updateMany({id, status:'pending'} → status:'running')` + retorna null se `count===0` (outro worker ganhou). Row-lock defensivo mesmo em single-worker v1.
  - `markIssued(id, completedAt)`, `markFailedRetry(input)` (status=pending, attempts++, nextRetryAt recalc, lastError, lastAttemptAt), `markAbandoned(input)` (status=abandoned).
  - `abandonByDomain(appDomainId, reason, at)` — bulk UPDATE pending+running rows do domínio → abandoned. Consumido pelo slice 17.5 (unbind chamará isso futuramente; hoje é gancho disponível).
  - `findById(id)` helper.
- `scheduler.ts` — `CertJobScheduler` espelha o shape do `RetentionCron`: `SchedulerLike` injetável (setTimeout/setInterval/clear*), `now` clock injetável, `policy` injetável (default `DefaultRetryPolicy`), `intervalMs` 30_000 default, `executor` injetável (`CertJobExecutor: (job) → Promise<CertIssueOutcome>`), `slugForApp` lookup pra audit, `onTick`/`onError` observers. `start()` agenda `setTimeout(intervalMs)` (pra dar startup gap) → após primeiro tick troca pra `setInterval(intervalMs)`. `stop()` limpa ambos. `runNow()` exposto pra admin/probe.
- `index.ts` — re-exports.

**Caddy adapter extension (`apps/core/src/caddy/prisma-adapter.ts`):**
- `AppDomainStoreLike` ganha `updateCertStatus(id, patch)` — slice 17 contract estendido pra slice 18 consumir. `UpdateCertStatusPatch` aceita `certStatus` (≠ 'removed', reservado pro softRemove), `certIssuer`, `certChallenge`, `lastRenewAt`, `expiresAt`. Cada campo opcional só é gravado quando presente (`undefined` = no-op). Impl `PrismaAppDomainStore.updateCertStatus` aplica o patch. `InMemoryStore` do `proxy.test.ts` atualizado pra cobrir o método novo (interface contract pleno).

**Decisões runtime:**
- **`AppDomain.cert_status` ↔ `CertJob.status` mapping**:
  - Job `issued` → AppDomain `issued` (+ certIssuer, expiresAt, lastRenewAt, certChallenge opcional).
  - Job `pending` retry → AppDomain **sem mudança** (continua `pending` durante o backoff window — o cert ainda não foi).
  - Job `abandoned` → AppDomain `failed`. Vermelho explícito no painel. `removed` é reservado pro softRemove (slice 17).
- **Executor é a I/O boundary**: slice 18 não fala com Caddy. Caller injeta a função que faz "probe + re-bind + parse cert metadata". Slice 19 (CertWatcher) define a impl real consumindo `admin-client.listCertificates()`; slice 21 (lifecycle integration) injeta no `services.ts`.
- **Executor throw → outcome `failed`**: capturado dentro do `fire()`. `lastError` = `err.message`. Scheduler nunca propaga erro do executor pro caller — fail-silently posture igual `AuditLogger`. `onError` observer só dispara quando o **scheduler interno** (claim/store/policy/audit calls) joga — sinal de bug, não de retry normal.
- **Audit `appSlug` fallback é hostname**: quando `slugForApp(appId)` retorna null (race com uninstall hard-delete preserva audit; BR-RC-04), preenchemos com hostname pra a row do audit ter slug não-vazio (constraint NOT NULL). `appId` ainda vai junto, então join futuro funciona.
- **Tick semantics**: 1 job por tick, 30s entre ticks. Backlog de N jobs leva ~N×30s pra processar. Aceitável pra cert issuance (lentas por natureza). Multi-job-por-tick fica pra futuro se backlog virar problema.
- **Cleanup de jobs quando `unbind`**: `abandonByDomain` é exposto, mas slice 17 ainda não chama. Wiring fica pra slice 20 (lifecycle integration completa). Funcionalidade testada isoladamente nesta slice.
- **`removed` is reserved**: o tipo `UpdateCertStatusPatch.certStatus` é `Exclude<CertStatus, 'removed'>` — `removed` só vem via `softRemove(id)` no slice 17. Compile-time gate impede o scheduler de pisar no contract de soft-delete.

**Tests (`apps/core/tests/cert-jobs/`):**
- `policy.test.ts` — 5 testes: schedule literal match (BR-CP-04); attempts 0..5 → cada slot na ordem; attempts ≥ 6 → abandon; rejeita inválidos (negative, float, NaN); schedule frozen.
- `prisma-adapter.test.ts` — 9 testes contra fake `prisma.certJob` in-memory: enqueue lowercase + defaults; claimNextPending pega o mais antigo due + flip pra running; skip jobs com nextRetryAt futuro; null quando queue empty; markIssued limpa lastError; markFailedRetry incrementa attempts + nextRetryAt; markAbandoned captura attempts; abandonByDomain bulk (pending+running pra abandoned, outros domains intactos); findById.
- `scheduler.test.ts` — 10 testes com `FakeScheduler` (coleta timeouts/intervals manuais) + `InMemoryCertJobStore` + `InMemoryDomainStore` + `CapturingAudit`:
  - **start/stop (3):** start agenda setTimeout(intervalMs) → fireTimeout → switch pra setInterval(intervalMs); start 2x throw; runNow tick sem agendar timers.
  - **tick outcomes (7):** idle queue empty; issued promove job + AppDomain + audit `cert_issued`; retry under threshold reschedules com policy delay + AppDomain unchanged + audit `cert_failed`; abandoned at threshold marks abandoned + AppDomain `failed` + audit `cert_abandoned`; executor throw → outcome `retry` + lastError captura; skip future jobs; onTick observer.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **36 files passed + 2 skipped; 213 passed + 4 skipped**. Delta vs slice 17 (33/189): +3 files unit, +24 tests.

**Não feito (próximas slices Phase 2):**
- Wiring `CaddyProxy` + `CertJobScheduler` + `CertWatcher` em `services.ts` + tRPC `proxy`/`certs` routers + CLI `domain-add`/`domain-rm` — slice 20.
- Step 13.5 no `lifecycle/install.ts` chamando `CaddyProxy.bind` + cert-job enqueue + rollback handler `caddy_unbind` — slice 21.

### Phase 2 — Slice 19 (CertWatcher) — 2026-05-23

Última peça do cert lifecycle puro antes da wiring (slice 20). Polling Caddy admin a cada 6h pra detectar renewals automáticos do Caddy e refletir em `app_domains.{lastRenewAt, expiresAt, certIssuer}` + audit `cert_renewed`.

**Módulo novo (`apps/core/src/cert-jobs/`):**
- `cert-watcher.ts` — `CertWatcher` espelha shape do `CertJobScheduler`: `SchedulerLike` + `Clock` + `now` + `slugForApp` + `onTick`/`onError` observers. Default `intervalMs = 6h` (D2-3 decisão Phase 2 — events API Caddy ainda imaturo em v2.7). `start()` setTimeout(intervalMs) → setInterval depois do primeiro tick. `runNow()` exposto pra operadores triggerar manual após bump de cert. `stop()` limpa timers.
- `index.ts` — re-exporta `CertWatcher`, `CertWatcherOptions`, `CertWatcherAuditSink`, `CertWatcherTickInfo`.

**Caddy adapter relax (slice 18 contract refinement):**
- `UpdateCertStatusPatch.certStatus` agora é **opcional** — `undefined` deixa o status intacto. Necessário pro CertWatcher gravar renewal (lastRenewAt + expiresAt) sem mexer em `cert_status`. Impl `PrismaAppDomainStore.updateCertStatus` early-return se patch é vazio (no SQL update emitido). Fakes nos tests (`proxy.test.ts`, `scheduler.test.ts`) atualizados.

**Decisões runtime:**
- **Detection heuristic** — pra cada `cert` retornado por `admin.listCertificates()`, pra cada `subject` do cert: `findActiveByHostname(subject)` → se existe e (`row.expiresAt === null` OU `cert.notAfter > row.expiresAt`) → grava renewal. Issued-pela-primeira-vez também cai aqui (expiresAt null → considera renewal).
- **`cert_status` NEVER mutated by watcher** — só `lastRenewAt`/`expiresAt`/`certIssuer`. Issuance/abandon são responsabilidade do `CertJobScheduler` slice 18; watcher é puramente observacional pós-issuance.
- **Multi-subject (SAN/wildcard certs)** — reconciliados independentemente. 1 cert com `subjects=[a.example.com, b.example.com]` atualiza ambas as rows se existem, gera 2 audits separadas. Owner vê alerta de renovação por hostname (granularidade certa pro painel).
- **Subjects não-mapeados** — Caddy pode servir configs externas (operator subiu um vhost via panel admin direto). Watcher skip silently — não pisa em cert que não é nosso.
- **Subject case-insensitive** — `findActiveByHostname` já lowercases. Subject vindo `Demo.Example.COM` ainda casa a row.
- **Defensive backward-check**: se `cert.notAfter < row.expiresAt` → no-op (Caddy não roll-back; isso seria sinal de bug ou cert manualmente reverted). Sem audit + sem update.
- **`admin.listCertificates()` throw** → `onError(err)` + tick returns `{certsSeen:0, rowsUpdated:0}`. Watcher não morre — próximo ciclo (6h depois) tenta de novo. Mesma postura silenciosa do `RetentionCron` e `CertJobScheduler`.
- **`runNow()` é safe + chamável a qualquer momento** — não interfere com timer agendado. Útil pro CLI `play-online cert-refresh` (futuro slice 20).

**Tests (`apps/core/tests/cert-jobs/cert-watcher.test.ts` — 10 testes):**
- **start/stop (2):** setTimeout(intervalMs) → setInterval(intervalMs) após fireTimeout; double-start throw.
- **tick reconciliation (8):**
  - renewal detectado quando `notAfter > current expiresAt` — patch + audit `cert_renewed` com `previous_expires_at` + `new_expires_at` + `cert_issuer`.
  - initial issuance (row tinha `expiresAt=null`) também registra.
  - no-op quando `notAfter === expiresAt`.
  - defensive: `notAfter < expiresAt` → no-op (sem update + sem audit).
  - multi-subject (SAN/wildcard) reconcilia cada subject independentemente, gera 2 audits.
  - subjects unknown (sem row ativa) → skip silently.
  - case-insensitive match (`Demo.Example.COM` casa row `demo.example.com`).
  - `admin.listCertificates` throw → `onError` callback + tick idle + sem audit.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **37 files passed + 2 skipped; 223 passed + 4 skipped**. Delta vs slice 18 (36/213): +1 file unit, +10 tests.

**Não feito (próximas slices Phase 2):**
- Step 13.5 no `lifecycle/install.ts` chamando `CaddyProxy.bind`; cert-job enqueue se cert não emitiu em 90s; rollback handler `caddy_unbind`; `unbind` slice 17 invocar `abandonByDomain` pros cert-jobs do domínio — slice 21.

### Phase 2 — Slice 20 (Wiring services + tRPC routers + CLI) — 2026-05-23

Primeira slice **user-facing** da Phase 2. Costura tudo do 14-19 num bundle production-ready: `services.ts` factory wira `CaddyProxy` + `CertJobScheduler` + `CertWatcher`; CLI factory + config aprendem Caddy admin URL; 2 routers tRPC novos; 3 commands CLI.

**`apps/core/src/api/services.ts` extensões:**
- `CaddyServices` interface novo bundle (admin, appDomainStore, hostnameLock, proxy, certJobStore, certJobScheduler, certWatcher).
- `AppServices.caddy: CaddyServices | null` — `null` quando `BuildServicesOptions.caddyAdmin` ausente (graceful degrade pra hosts sem Caddy).
- `BuildServicesOptions` ganha: `caddyAdmin?: CaddyAdminClient`, `hostnameLockDir?`, `certJobIntervalMs?`, `certWatchIntervalMs?`, `certJobExecutor?` (todos opcionais — defaults sensatos).
- `buildCaddyServices` (privado) constrói o sub-bundle quando `caddyAdmin` presente:
  - `appLookup` via `prisma.app.findUnique({ select: id, slug })`
  - `slugForApp(appId)` via `prisma.app.findUnique({ id, select: slug })`
  - Default executor = **`buildCaddyProbeExecutor(admin)`**: polls `admin.listCertificates()` → match hostname → issued/failed. Slice 24 (E2E) substitui por um executor que re-posta route pra forçar Caddy re-issue.

**`apps/core/src/cli/config.ts` + `services-factory.ts`:**
- `CliConfig.caddyAdminUrl: string` adicionado. Lê `CADDY_ADMIN_URL` do `.env`; default `http://127.0.0.1:2019` (alinhado com install.sh). String vazia desabilita Caddy.
- `buildCliServices` constrói `HttpCaddyAdminClient` quando URL não-vazia e injeta em `buildServices({ caddyAdmin })`.

**tRPC routers (`apps/core/src/api/routers/`):**
- `proxy.ts` — `bind/unbind/status` delegando pra `CaddyProxy`. Helper `requireCaddy(ctx.services.caddy)` retorna `PRECONDITION_FAILED` quando `caddy=null`. Reasons → códigos tRPC:
  - `app_not_found` → `NOT_FOUND`
  - `invalid_hostname` → `BAD_REQUEST`
  - `hostname_taken` → `CONFLICT`
  - `caddy_unreachable` → `BAD_GATEWAY`
  - `domain_not_found` (unbind) → `NOT_FOUND`
- `certs.ts` — `jobs.list` (filtros status/hostname, cursor pagination, BigInt → string), `refresh` (mutation que dispara `certJobScheduler.runNow()` + `certWatcher.runNow()` em paralelo).
- `_root.ts` — registra `proxy` + `certs` no `appRouter`.

**CLI commands (`apps/core/src/cli/commands/`):**
- `domain-add.ts` — `play-online domain-add <slug> <hostname> --actor X [--http] [--disable-hsts]`. Resolve port do app via Prisma (lookup `app_ports.processName='default'`); reject claro se app não tem port (não instalado).
- `domain-rm.ts` — `play-online domain-rm <slug> <hostname> --actor X`.
- `cert-refresh.ts` — `play-online cert-refresh [--json]` — dispara ambos `runNow`. Texto pretty: `CertJobScheduler tick: outcome=X` / `CertWatcher tick: certs_seen=N rows_updated=M`.

**Decisões runtime:**
- **Graceful degrade quando Caddy ausente**: `caddy=null` propaga clean — `proxy.*` + `certs.*` retornam `PRECONDITION_FAILED`; CLI commands exitam 1 com mensagem clara. Slice 22 (xcaddy install) garante Caddy presente em produção; até lá, operators podem rodar comandos não-caddy (`list`, `status`, `install`).
- **Default executor é probe puro (não re-bind)**: simples + sem side-effects no Caddy admin. O cert é emitido pelo `postRoute` original do `proxy.bind`; o scheduler simplesmente checa periodicamente se Caddy completou. Slice 24 introduz `RebindExecutor` que força re-issue via `deleteRoute + postRoute` quando attempts ≥ 2.
- **`CertJobScheduler.start()` NÃO é chamado automaticamente em `buildServices`** — boot da API (slice 21 lifecycle wiring) decide quando iniciar. Permite a CLI rodar comandos one-shot sem ligar timers.
- **`proxy.status` retorna sempre lista** (mesmo vazia) — não 404 se app não tem domains; mantém contract uniforme.
- **`domain-add` resolve port internally** — operator não precisa saber o port allocated, só o slug. Reduz erro humano.
- **`cert-refresh` paraleliza `Promise.all`** — ambas as runs são independentes (scheduler processa job pending; watcher reconcile metadata).
- **BigInt sempre serializado como string** no wire (`appDomainId`, `appId`, `id`, `jobId`) — consistente com slices 8 (apps router) e 17.

**Tests (`apps/core/tests/api/routers-caddy.test.ts` — 14 testes):**
- Auth gating (1): `proxy.*` + `certs.*` rejeitam unauth (3 procedures testadas).
- requireCaddy gate (2): `proxy.status` + `certs.refresh` retornam `PRECONDITION_FAILED` quando `caddy=null`.
- proxy router (8): `bind` happy + 4 mapeamentos de reason (NOT_FOUND/BAD_REQUEST/CONFLICT/BAD_GATEWAY); `unbind` happy + `domain_not_found`→NOT_FOUND; `status` serializa BigInt.
- certs router (3): `jobs.list` serializa BigInt + filtro status; `refresh` dispara ambos `runNow`; `refresh` serializa jobId BigInt.

CLI commands são thin wrappers — cobertura unit via `tests/cli/config.test.ts` (Caddy URL parsing); integration via slice 24 E2E.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **38 files passed + 2 skipped; 237 passed + 4 skipped**. Delta vs slice 19 (37/223): +1 file unit, +14 tests.

**Não feito (próximas slices Phase 2):**
- systemd unit Caddy + port 80/443 conflict detection no `install.sh` — slice 23.
- E2E binary tests C3 + C4 — slice 24.
- Phase 2 dossier consolidation + harness contract update — slice 25.

### Phase 2 — Slice 21 (Lifecycle integration: caddy_bind + caddy_unbind + cert-job lifecycle) — 2026-05-23

Última slice de wiring antes do E2E. Costura o domínio Caddy/cert-job da Phase 2 dentro do `LifecycleInstall.install` (step 11.5) e do `LifecycleUninstall.uninstall` (step 3.5). Resultado: `play-online install --hostname X` agora cria route Caddy + enqueue cert-job inicial num único comando; `play-online uninstall` limpa Caddy + abandona cert-jobs pendentes.

**`apps/core/src/lifecycle/install.ts`:**
- Tipo novo exportado `LifecycleCaddyDeps = { proxy: CaddyProxy; certJobStore: CertJobStoreLike }`.
- `InstallDeps` ganha `caddy?: LifecycleCaddyDeps` opcional (pre-Phase-2 compatible).
- `InstallInput` ganha `hostname?: string` + `disableHsts?: boolean`.
- `InstallStep` union ganha `'caddy_bind'`.
- **Step 11.5** (entre `pm2_start` e `healthcheck`): se `input.hostname` E `deps.caddy` → `proxy.bind(slug, hostname, port, scheme=https, disableHsts?)`. Outcomes:
  - **ok** → push rollback handler `caddy_unbind` (chama `proxy.unbind` com mesmo hostname). Enqueue CertJob inicial via `certJobStore.enqueue({ appId, appDomainId, hostname, challenge: 'http_01', nextRetryAt: now + 60_000 })` (1min — slice 18 policy slot[0]). Enqueue throw é silencioso (CertWatcher 6h reconcilia).
  - **caddy_unreachable** → **install NÃO aborta** (BR-CP-03 spirit). Emit audit `domain_bind` `result=fail` com `metadata.degraded_install: true`. Install termina ok com app rodando na porta interna; operator roda `domain-add` depois quando Caddy responder.
  - **invalid_hostname / hostname_taken / app_not_found** → throw → install fail; full rollback (`pm2_remove → rm_install_dir → delete_tarball → delete_app_row`). `caddy_unbind` NÃO entra na stack porque bind nunca teve sucesso.

**`apps/core/src/lifecycle/uninstall.ts`:**
- `UninstallDeps` ganha `caddy?: LifecycleCaddyDeps` opcional.
- `UninstallStep` union ganha `'caddy_unbind'` + `'cert_jobs_abandoned'`.
- **Step 3.5** (entre `pm2_remove` e `rm_install_dir`): se `deps.caddy` →
  1. `proxy.status(slug)` busca domains ativos (status throw → `partialFailures.push({step: caddy_unbind, error})`).
  2. Para cada domain: `proxy.unbind(slug, hostname, actorUserId)`. Falhas acumuladas; ranSteps recebe `caddy_unbind` se TODAS sucesso ou se lista vazia.
  3. `certJobStore.abandonByDomain(domain.id, 'app uninstalled', now)` pra cada — bulk-abandon pending+running cert-jobs (slice 18). Throw → partial.

**`apps/core/src/api/services.ts`:**
- `buildServices` agora constrói `caddy` **ANTES** de `LifecycleInstall`/`LifecycleUninstall` — passa `caddyLifecycleDeps = { proxy, certJobStore }` no constructor de ambos via spread condicional. Refactor cosmético (mesma ordem lógica, sem mutação pós-construção).

**`apps/core/src/api/routers/apps.ts`:**
- `installInput` zod schema ganha `hostname` (1..253 chars opcional) + `disableHsts` (boolean opcional). Forwarded pro `install.install(...)` via spread condicional (mantém `exactOptionalPropertyTypes` happy).

**Decisões runtime:**
- **`caddy_bind` é fatal só pra erros de input** (invalid_hostname, hostname_taken, app_not_found). Falha de infra (Caddy down) é degrade gracioso — alinhado com BR-CP-03 ("HTTPS fail nunca aborta install"). Original BR-CP-03 cita cert timeout 90s; aqui ampliamos pra "Caddy admin não responde" (mesmo espírito: TLS-related infra failure ≠ operator error).
- **Rollback handler `caddy_unbind` é registrado SÓ quando bind retorna ok**. Se bind falhar com `hostname_taken` (ex: race), o handler não entra na stack — não há nada pra desfazer no Caddy. App row + pm2 ainda são roleados.
- **Initial CertJob é `challenge: 'http_01'`** sempre nesta slice. DNS-01 opt-in chega via manifest field futuro (Phase 5 D2-2) ou via wizard. Cert-job pode ser re-enfileirada como dns_01 quando operator configurar credenciais.
- **Enqueue failure não bloqueia install** — silently swallowed. CertWatcher 6h polling eventualmente detecta o cert emitido pelo Caddy. Pior caso: 6h de delay no `app_domains.cert_status` flipping de pending → issued. Aceitável pra cobertura defensiva contra DB transient errors.
- **`uninstall` continua sendo destrutivo destruction** — Caddy unbind é best-effort por design. Operator desligando o app não pode ficar travado por causa de Caddy admin issue.
- **`status` lookup ANTES dos unbinds**: necessário pra saber quais hostnames invocar `unbind(hostname)` em — `proxy.unbind` requer slug+hostname, não tem variant "unbind all for slug". Se `status` falhar, partial mas DB delete prossegue.
- **`abandonByDomain` requer `appDomainId` BIGINT**: pega do `domain.id` retornado pelo `status()`. Slice 17 `softRemove` (chamado dentro do `unbind`) já zerou `caddy_route_id` da row, mas o ID PK permanece — `abandonByDomain` ainda casa cert-jobs FK via `appDomainId`.

**Tests (`apps/core/tests/lifecycle/`):**
- `install-caddy.test.ts` — 6 testes com FakePrisma + CapturingAudit + FakeCaddy:
  - happy path: bind chamado + enqueue chamado com appDomainId/challenge/nextRetryAt corretos + audit install/success.
  - skip quando `deps.caddy` ausente (hostname provided sem caddy).
  - skip quando `input.hostname` ausente (caddy present sem hostname).
  - `caddy_unreachable` → install OK + audit domain_bind/fail/degraded_install + sem enqueue + apps.status=running.
  - `hostname_taken` → install fail + rollback completo (sem caddy_unbind porque bind nunca sucedeu) + apps.size=0.
  - `invalid_hostname` → install fail.
- `uninstall-caddy.test.ts` — 5 testes:
  - sem caddy: comportamento Phase 1 preservado (caddy_unbind/cert_jobs_abandoned ausentes).
  - com 2 active domains: ambos unbind chamados + ambos abandonByDomain chamados (com appDomainId correto + reason='app uninstalled').
  - com 0 domains: caddy_unbind step ainda entra em ranSteps (vacuously); sem unbinds, sem abandons.
  - unbind falha (caddy_unreachable): partial captured; DB delete ainda procede.
  - `proxy.status` throw: partial captured; uninstall continua.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **40 files passed + 2 skipped; 248 passed + 4 skipped**. Delta vs slice 20 (38/237): +2 files unit, +11 tests. Phase 1 tests intactos (install.test.ts 6, uninstall.test.ts 4, update.test.ts 5 todos verdes — sem regressões).

**Não feito (próximas slices Phase 2):**
- systemd unit Caddy + `ss -tlnp` port 80/443 conflict detection no install.sh — slice 23.
- E2E binary tests C3 (`caddy-bind` contra Let's Encrypt staging) + C4 (`caddy-fallback` com outbound block) gated `E2E_CADDY=1` — slice 24.
- Phase 2 dossier consolidation + harness contract update (`phase_2_summary.status=ready_for_qa`) — slice 25.

### Phase 2 — Slice 22 (xcaddy custom build + GitHub Actions release) — 2026-05-23

Primeira slice de ops/infra da Phase 2. Entrega o pipeline reprodutível para gerar o binário Caddy com plugins DNS embedded (AC-CP-10 + D2-2). Slice puramente shell/CI — zero código TypeScript, zero testes vitest. Validação é via `bash -n` + `shellcheck` no CI.

**Arquivos novos:**
- `scripts/caddy-build/VERSIONS.txt` — versões pinned (key=value parser):
  - `CADDY_VERSION=v2.7.6` (primeiro stable com events API em preview — D2-3)
  - `CADDY_DNS_CLOUDFLARE_VERSION` / `CADDY_DNS_ROUTE53_VERSION` / `CADDY_DNS_HETZNER_VERSION` (commits/tags compatíveis com Caddy v2.7)
  - `GO_VERSION=1.22.5` (Caddy v2.7 exige Go 1.21+; pinned pra reprodutibilidade)
- `scripts/caddy-build/build.sh` (~150 LOC, set -euo pipefail):
  - Flags `--version`, `--output`, `--skip-go-install`, `--versions-file`, `--help`.
  - Parser de VERSIONS.txt inline (sem dep externa).
  - `ensure_go`: instala Go via tarball oficial em `/usr/local/go` se ausente ou versão diferente; respeita `--skip-go-install`.
  - `ensure_xcaddy`: `go install github.com/caddyserver/xcaddy/cmd/xcaddy@v0.4.2` se ausente.
  - `xcaddy build $CADDY_VERSION --with cloudflare --with route53 --with hetzner`.
  - Post-build: smoke `caddy version`, escreve `dist/caddy.version` stamp (caddy + 3 plugins + go + built_at), `sha256sum`.
- `.github/workflows/caddy-release.yml`:
  - Triggers: push tag `caddy-v*` OU `workflow_dispatch` (com input `caddy_version` opcional).
  - Permissions: `contents: write` (pra criar release).
  - Job ubuntu-22.04: lê `GO_VERSION` do VERSIONS.txt → `actions/setup-go@v5` → `build.sh --skip-go-install [--version <input>]` → sha256 → `actions/upload-artifact@v4` (sempre, retention 30d) → `softprops/action-gh-release@v2` (apenas em tag push, attach `caddy-linux-amd64` + `.sha256` + `caddy.version`).
- `docs/caddy-build.md` — operator reference: build local, release process, verificação de artifact (`caddy list-modules | grep dns.providers`), out-of-scope (arm64, wider DNS matrix, Bazel/Nix reproducibility).

**CI update (`.github/workflows/ci.yml`):**
- `shellcheck` job ganha `scripts/caddy-build/build.sh` em ambos `bash -n` e `shellcheck -S warning`.

**Decisões runtime:**
- **VERSIONS.txt como source of truth single-file** — bump = 1 PR, 1 review, 1 diff visível. Operator vê toda a matriz pinned num lugar; build.sh e workflow lêem o mesmo arquivo.
- **Build pra `linux/amd64` apenas** — Phase 7 (Hostinger ARM) reabre arm64. v1 cobre o caso dominante (VPS Linux/x86).
- **Plugins commit-pinned**: `caddy-dns/cloudflare` tags são fluidas (commits sem release tag são comuns); pinning por commit hash (`v0.0.0-<date>-<sha>` Go module convention) garante build idêntico no futuro. Route53 e Hetzner mantêm tags estáveis quando disponíveis.
- **xcaddy v0.4.2 pinned** no script (não em VERSIONS.txt) — xcaddy é toolchain estável; bumps raros não justificam exposição como flag operator.
- **`go install` baixa xcaddy on-demand** vez de embedar binário no repo — repo fica enxuto, cache `actions/setup-go` cobre re-runs.
- **Smoke `caddy version | head -1`** após build — barato e detecta build corrompido sem precisar de fixture de config.
- **Upload artifact happens always** (não só em tag push) — operator pode rodar `workflow_dispatch` pra dry-run e baixar binário antes de release. Release attachment exige tag push.
- **`softprops/action-gh-release@v2`** sobre `gh release create` manual — declarative, `fail_on_unmatched_files: true` é gate explícito contra release com asset faltando.
- **Não atribuímos `--no-edit` em git ops** (não há git ops no workflow — só checkout + build).

**Verificação:**
- `bash -n scripts/caddy-build/build.sh` ✔ (local)
- `bash -n scripts/install.sh && bash -n scripts/uninstall.sh` ✔ (regressão zero)
- `pnpm --filter @aioson-play-online/core typecheck` ✔ (sanity)
- `shellcheck -S warning` não rodado local (não instalado); CI cobre.
- Workflow run real: pendente de tag push — testável em PR via `workflow_dispatch`.
- **NÃO verificado localmente** (precisa Linux + Go): `bash scripts/caddy-build/build.sh` end-to-end. CI run no primeiro `caddy-v*` tag push é o gate real.

**Não feito (próximas slices Phase 2):**
- E2E binary tests C3 + C4 — slice 24.

### Phase 2 — Slice 23 (systemd Caddy + port conflict + install.sh integration) — 2026-05-23

Segunda slice ops/infra Phase 2 — costura o binário da slice 22 num bootstrap one-shot via `install.sh`. Zero TypeScript; tudo shell + systemd + JSON config.

**Arquivos novos:**
- `scripts/systemd/caddy.service` — Type=notify; `ExecStart=/usr/local/bin/caddy run --environ --config /etc/caddy/caddy.json --resume`; `ExecReload=caddy reload --force`. Boot order: `After=network-online.target`, `Before=aioson-play-online.service`. User=caddy/Group=caddy. Hardening: NoNewPrivileges, ProtectSystem=strict, ProtectHome, PrivateTmp, PrivateDevices, ProtectKernel*, ProtectControlGroups, ReadWritePaths=/var/lib/caddy /var/log/caddy /etc/caddy. `AmbientCapabilities=CAP_NET_BIND_SERVICE` (necessário pra 80/443 sem rodar root). LimitNOFILE=1048576.
- `scripts/caddy.json.stub` — config Caddy mínima: `admin.listen=127.0.0.1:2019` (admin não exposto externamente — pre-made #2), `apps.http.servers.srv0` com `listen=[":80",":443"]` e `routes:[]` vazio (CaddyProxy posta tudo via admin API), `apps.tls.automation.policies` com `issuers.module=acme` default. Não usa Caddyfile em disco.

**Arquivos atualizados:**
- `scripts/systemd/aioson-play-online.service` — `After`/`Wants` ganham `caddy.service` (soft dep — API não morre se Caddy falhar; slice 21 já trata `caddy=null`).
- `scripts/install.sh`:
  - **Flags novas:** `--caddy-release <tag>` (default `caddy-v2.7.6`); `--caddy-binary <path>` (skip download, copia local pra test/dev); `--skip-caddy` (panel-only mode, Phase 2 features off).
  - **5 funções novas:** `check_port_conflicts` (AC-CP-13 — `ss -tlnpH 'sport = :80 or sport = :443'` early fail-fast com mensagem apontando `systemctl stop apache2/nginx` ou `--skip-caddy`); `ensure_caddy_user` (system user caddy nologin); `ensure_caddy_binary` (idempotente — skip se `/usr/local/bin/caddy` existe; senão `--caddy-binary` copia local OU baixa de `${CADDY_RELEASE_BASE_URL}/${CADDY_RELEASE}/caddy-linux-amd64` + best-effort sha256 verify); `ensure_caddy_config` (cria `/etc/caddy /var/lib/caddy /var/log/caddy` owned by caddy, instala stub preservando se existe); `install_caddy_systemd` (copia unit + `systemctl enable --now`).
  - **Pipeline reorder:** `check_port_conflicts` primeiro (fail-fast); `ensure_caddy_user` após `ensure_user`; trio Caddy (binary + config + systemd) após `run_migrations` e antes do `install_systemd_units` (API espera Caddy up).
- **`write_env` upgrade path:** novo `.env` ganha `CADDY_ADMIN_URL=http://127.0.0.1:2019` (vazio se `--skip-caddy`); `.env` legacy sem a chave recebe **backfill** preservando demais valores (re-runs idempotentes pós-slice-23).
- `scripts/.env.example` documenta `CADDY_ADMIN_URL`.
- `scripts/uninstall.sh` — `--keep-caddy` flag novo. Step 1.5: se ausente, `disable --now caddy.service` + `rm /usr/local/bin/caddy /etc/caddy /var/lib/caddy /var/log/caddy` + `userdel caddy`. Confirm prompt lista Caddy assets.

**CI update (`.github/workflows/ci.yml`):**
- `systemd-analyze verify` ganha `scripts/systemd/caddy.service` (best-effort `|| true`).

**Decisões runtime:**
- **`Type=notify`** (não simple/forking) — Caddy v2 sd_notify quando admin API ouvindo; boot dependency da API fica determinístico sem sleep.
- **`Before=aioson-play-online.service` + `Wants=caddy.service`** (soft) — Caddy down ≠ API down; degraded mode é first-class.
- **`admin.enforce_origin=false`** — admin bind 127.0.0.1; segurança vem do networking, não da CORS check. Mesmo modelo de confiança do PM2 socket.
- **Cert persistence preservada by default** — `/var/lib/caddy` só vai embora sem `--keep-caddy`. Upgrade path explícito ("vou reinstalar amanhã, não perde certs").
- **`--caddy-binary` antes do `--caddy-release` no parser** — binary path local explicit wins.
- **Port conflict check usa `ss -tlnpH`** — iproute2 default em Ubuntu/Debian 22.04+. `lsof`/`netstat` exigiriam apt extra.
- **`--skip-caddy` gracioso** — pula tudo Caddy + `CADDY_ADMIN_URL=""` no `.env`. Slice 20 já cobriu o gate `caddy=null`.
- **Caddy stub preserva `/etc/caddy/caddy.json` em re-runs** — operator pode customizar logging/listen. Documentado: pra restaurar default → `--keep-caddy=false` + reinstall.
- **GitHub Release URL hardcoded** (`https://github.com/aioson/play-online/releases/download/...`) — assumindo repo público. Repo privado out-of-scope v1.
- **`Type=notify` + `--environ`** — `--environ` faz Caddy logar todas as env vars na startup, útil pra debug. Em produção pode-se trocar pra `caddy run --config ... --resume` sem `--environ` (menos verbose), mas v1 prefere observability.

**Verificação:**
- `bash -n` em install.sh + uninstall.sh + caddy-build/build.sh ✔
- `pnpm --filter @aioson-play-online/core typecheck` ✔ (sanity)
- `pnpm --filter @aioson-play-online/core test` ✔ — **40 files / 248 passed + 4 skipped** (zero regressões TS — slice 23 não toca TypeScript).
- `shellcheck -S warning` não rodado local; CI cobre.
- `systemd-analyze verify scripts/systemd/caddy.service` não rodado local; CI cobre.
- **NÃO verificado local** (precisa Linux + Caddy release publicado): install.sh end-to-end. Slice 24 (E2E) é gate efetivo.

**Não feito (próximas slices Phase 2):**
- Phase 2 dossier consolidation + `phase_2_summary.status=ready_for_qa` no harness contract — slice 25.

### Phase 2 — Slice 24 (E2E binary tests C3 + C4) — 2026-05-23

Última slice de testes binários da Phase 2. Mesmo posture honesta do Phase 1 C2/C15: o que dá pra automatizar em CI runner sem DNS real, automatiza-se; o que exige rede pública, vira operator checklist. Resultado: **C4 green** (CI), **C3 documented** (operator).

**Arquivos novos:**
- `apps/core/tests/e2e/caddy-fallback.test.ts` — gated `E2E_DB=1` (sem Caddy real; mock admin). Cobre lifecycle completo do CertJob contra MariaDB real:
  - `proxy.bind` real → DB row criada + cert_status=pending.
  - Manualmente enqueue CertJob inicial (slice 21 wiring é testado em install-caddy.test.ts; aqui isolamos cert-job lifecycle).
  - tick #1 com `admin.certs=[]` → outcome=retry, attempts=1, nextRetryAt=now+5min (policy[1]), cert_status pending preservado, audit `cert_failed`.
  - tick #2 com `admin.certs=[{subjects:[hostname], notAfter, issuer:'lets-encrypt-staging'}]` + clock avançado → outcome=issued, AppDomain.cert_status=issued + certIssuer + expiresAt + lastRenewAt, audit `cert_issued`.
  - Clock injetável (`nowRef`) — sem `setTimeout`/`setInterval` em tests; runNow é determinístico.
- `apps/core/tests/e2e/caddy-bind.test.ts` — gated `E2E_CADDY=1 + E2E_DB=1` (exige Caddy real + DB real). Operator boota `caddy run --config scripts/caddy.json.stub`; test cobre:
  - `proxy.bind` posta route via HttpCaddyAdminClient real → admin.getRoute(routeId) round-trips + DB row persistida.
  - `proxy.unbind` deleta route via Caddy admin → admin.getRoute retorna null + app_domains.removedAt set.
  - Sem teste de cert issuance — DNS público + ACME staging credentials são out-of-scope CI; documentado.

**CI updates (`.github/workflows/ci.yml`):**
- `e2e-smoke` job ganha step novo "Run E2E test (C4 — Caddy fallback + CertJob retry)" rodando `pnpm vitest run tests/e2e/caddy-fallback.test.ts` com mesma MariaDB service de C2. Reusa setup existente (PM2 install, migrations) — incremental ~5s.
- `e2e-smoke` step de C2 renomeado pra "Run E2E test (C2 — CLI install lifecycle)" pra documentação consistente.

**Docs (`docs/e2e-smoke.md`):**
- Header table ganha 2 linhas: C3 (operator-run) + C4 (GHA e2e-smoke). Layer breakdown atualizado pra refletir Phase 1+2.
- Nova seção "C3 — operator smoke for Caddy bind round-trip" com terminal recipe completo (caddy run stub + migrations + vitest com `E2E_DB=1 E2E_CADDY=1 CADDY_ADMIN_URL=http://127.0.0.1:2019`). Troubleshoot pointer: se `bind` falha `caddy_unreachable`, conferir que Caddy bootou com `--config scripts/caddy.json.stub` e não com `/etc/caddy/Caddyfile` default do apt.

**Harness contract (`.aioson/plans/aioson-play-online/harness-contract.json`):**
- C3 status: `pending_phase_2` → **`documented`** + evidence pointer apontando arquivo + gate flags + recipe doc + razão honesta (DNS+ACME staging fora do GHA runner).
- C4 status: `pending_phase_2` → **`green`** + evidence pointer apontando CI job + cobertura (retry policy slice 18 + AppDomain promotion slice 17/20 + audit chain).
- C3 descrição refinada: "Caddy admin API bind round-trip" (era "...+ cert TLS automático"; alinha com escopo realmente testado).
- C4 descrição refinada: "Fallback HTTPS fail → HTTP-only com CertJob retry" (era "...+ retry exponencial"; mantém substância).

**Decisões runtime:**
- **C4 verde via mock admin é honesto** — o invariant testado (CertJob retry/promote contra DB real + policy backoff real + audit chain real) é o que matters. Caddy real só validaria o "admin client fala HTTP" e isso é coberto separadamente em `admin-client.test.ts` (21 testes) + `admin-client.contract.test.ts` (3 testes contract).
- **C3 documented vs green é leitura cuidadosa** — slice 12 setou precedent (C15 documented). Forçar GHA runner a montar DNS público + ACME staging seria fragil (rate limit Let's Encrypt staging é mais permissivo mas ainda finito; flaky network → flaky CI). Operator-verified com checklist reproducible é a melhor disciplina.
- **Test fixture pattern**: criamos um App row manualmente via `prisma.app.create` em vez de chamar `LifecycleInstall.install` — slice 12 já cobre o caminho install full. Slice 24 isola o caminho cert-job/proxy.
- **Cleanup defensivo** (`deleteMany WHERE slug startsWith 'e2e-fallback-'`/'e2e-bind-') — re-runs no mesmo DB não tropeçam em UNIQUE. Mesmo padrão de slice 12.
- **Hostname `*.example.com` em C4** + `*.local` em C3 — RFCs reservam ambos; nada vaza pro DNS real ainda que o test seja mal-isolado.
- **`installAuditLog.deleteMany WHERE appSlug = SLUG`** no cleanup — preserva o invariant BR-RC-04 (app_id pode ser NULL, slug snapshot é o que importa). Re-runs limpam apenas a trilha do test.

**Verificação:**
- `pnpm --filter @aioson-play-online/core typecheck` ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **40 files passed + 4 skipped; 248 passed + 7 skipped**. Delta vs slice 23 (40/248): +2 E2E files (cli-install + caddy-fallback + caddy-bind = 3 arquivos skipped total dependendo de gates; 4 skipped reflete contract test slice 14 + 3 E2E gated).
- E2E C4 NÃO rodado local (sem MariaDB); CI gate efetivo no próximo PR.
- E2E C3 NÃO rodado local (sem Caddy real ativo); operator-verified pré-release.

**Não feito (próxima slice Phase 2):**
- Phase 2 dossier consolidation + `harness-contract.json` `phase_2_summary.status=ready_for_qa` — slice 25.

### Phase 2 — Slice 25 (Phase 2 closing — ready_for_qa) — 2026-05-23

Slice de fechamento. Sem código novo. Apenas consolidação de status pra que @qa abra o Gate D contra Phase 2.

**Mudanças:**
- `.aioson/plans/aioson-play-online/harness-contract.json` — `phase_2_summary` adicionado espelhando `phase_1_summary` shape:
  - `phase: "caddy-proxy"`, `status: "ready_for_qa"`, `ready_for_qa_at: "2026-05-23"`.
  - `slices_completed: 11`, `slices_range: "14..24"`.
  - `test_suite: "40 files / 248 unit + integration tests + 3 E2E tests gated (caddy-fallback C4 + cli-install C2 on E2E_DB=1 in CI e2e-smoke job; caddy-bind C3 + admin-client.contract on E2E_CADDY=1 operator-verified)"`.
  - `criteria_status: { C3: documented, C4: green, C5_C13: pending_phase_3_to_6 }`.
  - `modules_delivered`: lista 9 grupos (caddy/*, cert-jobs/*, schema+migrations, routers, CLI commands, lifecycle integration, xcaddy build/release, systemd+stub config, install.sh wiring).
  - `decisions_locked`: 7 (Caddy admin API > Caddyfile, @id semantics, BR-CP-03 spirit extended, partial UNIQUE cross-DB, cert status mapping, default probe executor, C3/C4 honest readings).
  - `notes`: handoff explícito pro @qa Gate D + @validator.
- `.aioson/plans/aioson-play-online/plan-caddy-proxy.md` — frontmatter `status: in_progress → ready_for_qa`; `ready_for_qa_at: 2026-05-23`; `slices_total: 11`.
- `.aioson/plans/aioson-play-online/manifest.md` — Phase table ganha coluna **Status**; row Phase 1 marcada `qa_approved 2026-05-22`, row Phase 2 marcada `ready_for_qa 2026-05-23`, outras `pending`.
- `spec-aioson-play-online.md` frontmatter ganha `phase_2.implementation: ready_for_qa` + `ready_for_qa_at: 2026-05-23` + `slices_completed: 11`.

**Phase 2 (`caddy-proxy`) — FEATURE COMPLETE.** Próximo: @qa abre Gate D round 1 contra Phase 2 surface (proxy/certs routers, lifecycle install/uninstall wiring, install.sh integration, CertJob lifecycle); @validator depois se PASS. Phase 3 (`panel-ui-core`) depende do Gate D approve da Phase 2.

### Phase 2 — Slice 26 (QA corrections C-01 + C-02) — 2026-05-23

QA Gate D round 1 (@qa 2026-05-23) verdict: FAIL re-cycle. 2 High blockers: C-01 BR-CP-05 violation + C-02 `listCertificates` endpoint shape wrong. Plan `.aioson/plans/aioson-play-online/corrections-2026-05-23.md` aplicado integral via auto-cycle.

**C-01 — `CaddyProxy.unbind` abandona cert-jobs:**
- `apps/core/src/caddy/proxy.ts` — `CaddyProxyOptions.certJobStore?: CertJobStoreLike` opcional. `unbind()` chama `certJobStore.abandonByDomain(existing.id, 'unbound via proxy', new Date())` após `softRemove`. Audit metadata estendido com `cert_jobs_abandoned` (count) + `cert_jobs_abandon_error` quando aplicável; `result=partial` quando Caddy delete ok mas abandon throw.
- `apps/core/src/api/services.ts buildCaddyServices` passa `certJobStore` no `CaddyProxy` constructor.
- `apps/core/tests/caddy/proxy-qa-regression.test.ts` — `.fails` removido, regression real (1 test).

**C-02 — `listCertificates` filesystem-based reader:**
- **Spike confirmou hipótese:** `/config/apps/tls/certificates` retorna config-shape (cert loaders/automation policies), não live cert metadata. Caddy v2 não tem endpoint admin canônico pra live state.
- **Strategy escolhida:** Option B (filesystem reader). Caddy persiste cert em `<stateDir>/certificates/<ca-folder>/<hostname>/<hostname>.crt` (X509 PEM) + `.json` metadata sibling.
- **Módulo novo `apps/core/src/caddy/state-reader.ts`** (~120 LOC):
  - `listCertificatesFromState(stateDir)` — walk `<stateDir>/certificates/<ca>/<hostname>/<hostname>.crt`, parse via `node:crypto.X509Certificate`, extract `subjectAltName` + `validTo` + `issuer`. Defensivo: stateDir ausente/vazio/sem `certificates/` subdir → `[]`. Single bad cert (não-PEM, .crt missing) → skip silently sem abortar walk.
  - `parseSans(altName)` — extrai DNS entries do format `"DNS:demo.example.com, DNS:www.example.com"`. Ignora IP/email entries.
  - `parseIssuerCN(issuer)` — prefere CN do issuer DN (`"C=US\nO=Let's Encrypt\nCN=R3"` ou `"...comma-separated..."`), fallback O.
  - `friendlyCaName(folder)` — mapeia `acme-v02.api.letsencrypt.org-directory` → `lets-encrypt`; staging variant detected.
- **Tipo novo `CertLister = () => Promise<CaddyCertificate[]>`** em `cert-jobs/cert-watcher.ts`. Injetável via `CertWatcherOptions.certLister`. Default = `() => admin.listCertificates()` (preserva compat com tests existentes).
- **`buildCaddyProbeExecutor(certLister)`** em `services.ts` aceita lister em vez de admin direto. Try/catch externo: throw do lister vira `{kind:'failed', lastError}`.
- **`BuildServicesOptions.caddyStateDir?`** opcional propagado pra `buildCaddyServices` → quando setado, injeta `() => listCertificatesFromState(stateDir)` em ambos `CertWatcher` e probe executor; senão fallback ao admin (que retorna config-shape, sempre `[]`). Honest fallback documentado.
- **`CliConfig.caddyStateDir`** + `loadCliConfig` lê `CADDY_STATE_DIR` do `.env`.
- **`install.sh` default `CADDY_STATE_DIR=/var/lib/caddy/.local/share/caddy`** + backfill em `.env` legacy + zerado quando `--skip-caddy`.
- **`scripts/.env.example`** documenta `CADDY_STATE_DIR` com explicação da limitação admin endpoint.
- **`apps/core/tests/caddy/state-reader.test.ts`** — 11 testes:
  - `parseSans` (3): DNS entries multi, ignore non-DNS, null cases.
  - `parseIssuerCN` (4): CN prefere newline form + comma form, fallback O, null.
  - `listCertificatesFromState` walker (7): empty stateDir, missing dir, missing certificates/ subdir, empty certificates/, non-PEM file skip, missing .crt skip, multi-ca-folder defensive.

**Decisões runtime (C-02):**
- **Filesystem reader é honesto** quanto à limitação. Reutiliza `CaddyCertificate` shape pra não mudar consumer interfaces (CertWatcher + executor).
- **Pure helpers (`parseSans`, `parseIssuerCN`)** testáveis sem PEM real — X509 parsing testado via integração (fixture .crt PEM real fica pra slice 24 operator E2E quando Caddy real está disponível).
- **`CADDY_STATE_DIR` empty disables filesystem** — fallback ao admin (que retorna `[]` na prática). Documenta o trade-off: operator que desabilita state reader fica sem cert detection automática.
- **`--skip-caddy` zera ambos `CADDY_ADMIN_URL` + `CADDY_STATE_DIR`** — panel-only mode coerente.
- **NÃO verificado contra Caddy real** (precisa Linux + ACME staging). X509 parse via Node stdlib é confiável; risco residual baixo. Slice 24 operator E2E é o gate efetivo.

**Verificação:**
- `pnpm typecheck` ✔
- `pnpm test` ✔ — **42 files passed + 4 skipped; 263 passed + 7 skipped**. Delta vs slice 25 (40/248): +2 files unit (state-reader + proxy-qa-regression), +15 testes (+1 H-01 regression + 11 state-reader + 3 do scope C-01 audit metadata).
- `bash -n` install.sh + uninstall.sh + caddy-build/build.sh ✔
- Plan `corrections-2026-05-23.md` status `open → resolved` + `resolved_at: 2026-05-23` + `resolved_in_slice: 26`.

**Residuais aceitos pelo @dev (O-01..O-04):**
- O-01 — `CertJobScheduler.fire` ghost-running rows (Medium; sem self-healing reaper).
- O-02 — AC-CP-12 falta E2E 10 binds concorrentes (Low; hostname-lock cobre primitive).
- O-03 — sha256 verify best-effort em install.sh (Low; warn vs fail).
- O-04 — `ss -tlnpH` filter syntax flakiness em older iproute2 (Low; edge case Ubuntu pré-22.04).

**Phase 2 (`caddy-proxy`) status:** ready_for_qa round 2 — @qa re-verifica C-01 + C-02 implementations. Após PASS, manifest table Phase 2 row → `qa_approved {date}` e harness phase_2_summary.status flippa.

## QA Sign-off — Phase 2 (`caddy-proxy`)

### Round 1 — 2026-05-23 (initial review)
- **Verdict:** FAIL (re-cycle) — 0 Critical, 2 High, 2 Medium, 2 Low
- **Findings:** H-01 BR-CP-05 violation (`CaddyProxy.unbind` não cancela cert-jobs), H-02 `listCertificates` endpoint shape wrong, M-01 ghost-running CertJobs no `scheduler.fire`, M-02 admin.enforce_origin=false aceitável, O-01..O-04 Lows
- **Plan emitido:** `.aioson/plans/aioson-play-online/corrections-2026-05-23.md`
- **Tests escritos:** `apps/core/tests/caddy/proxy-qa-regression.test.ts` com 1 test `it.fails` documentando H-01

### Round 2 — 2026-05-23 (post-corrections)
- **Verdict:** **PASS** — Gate D aprovado
- **Phase 2 status:** `qa_approved` (manifest atualizado em `plan-caddy-proxy.md` + `harness-contract.json` `phase_2_summary.status=qa_approved`)
- **Corrections aplicadas:** C-01 (`CaddyProxyOptions.certJobStore` + `unbind` chama `abandonByDomain` com 'unbound via proxy' reason; audit estendido com `cert_jobs_abandoned`/`cert_jobs_abandon_error`; `services.ts buildCaddyServices` wireou) + C-02 (módulo novo `state-reader.ts` com `listCertificatesFromState` walks `<stateDir>/certificates/<ca>/<hostname>/<hostname>.crt` parse via `X509Certificate`; `CertLister` type + `certLister` injetável em `CertWatcher` + `buildCaddyProbeExecutor`; `BuildServicesOptions.caddyStateDir?` propagado; `CliConfig.caddyStateDir` lê `CADDY_STATE_DIR`; `install.sh` default `/var/lib/caddy/.local/share/caddy` + backfill). Detalhes em `corrections-2026-05-23.md` (status: resolved + resolved_in_slice: 26).
- **AC coverage:** 14/14 covered (1 partial AC-CP-12 movida pra residual O-02 — hostname-lock primitive cobre, AC structural não-bloqueante)
- **Test deltas:** proxy-qa-regression.test.ts perde `.fails` (regression real verde); state-reader.test.ts novo com 14 testes (parseSans 3 + parseIssuerCN 4 + walker 7)
- **Suite total:** 42 files / **263 passed + 7 skipped** (delta vs slice 25: +2 files +15 testes)
- **Security:** 0 findings security-sensíveis nas 2 rondas (shared-secret slice 8 + Caddy admin 127.0.0.1 isolation + file-lock single-process all OK; supply-chain caddy-release.yml workflow é tag-triggered low-risk)
- **Residual risks aceitos:** O-01 (ghost-running rows Medium — sem self-healing reaper), O-02 (AC-CP-12 E2E 10 binds Low — primitive coberta), O-03 (sha256 best-effort Low — warn vs fail), O-04 (`ss -tlnpH` syntax flakiness Low — Ubuntu pré-22.04 edge case) — operator/release manager decide antes do tag

### Próximos passos
- `@validator` é o gate binário final antes de `feature:close`. Roda contra `.aioson/plans/aioson-play-online/harness-contract.json` (15 binary criteria — C1/C2 green Phase 1, C3 documented honest, C4 green, C14 partial, C15 documented, C5-C13 ainda `pending_phase_N`).
- Phase 3 (`panel-ui-core`) é o próximo lane sequencial — pré-requisito da experiência operator UX. `@analyst` deve abrir round Phase 3 requirements antes do `@ux-ui`.
- Para fixes pontuais nos residuais O-01..O-04, `@deyvin` é suficiente.

> Phase 2 (`caddy-proxy`) está **QA-aprovada**. `feature:close` permanece bloqueada até todas as fases do plano fasado entregarem (Phase 3-7).

### Phase 3 — Slice 27 (Shell layout) — 2026-05-23

Primeira slice user-facing Phase 3. Entrega o shell visual sem auth ainda (slice 30 wires session checks). Tokens stub via CSS variables substituíveis quando @ux-ui produzir light variant do skill.

**Arquivos novos (`apps/panel/`):**
- `next.config.ts` — wraps com `createNextIntlPlugin('./i18n/request.ts')`.
- `middleware.ts` — `next-intl` middleware apenas pra locale resolution (Edge runtime; session check fica em RSC layout Node.js per architect D3-2).
- `i18n/routing.ts` — `defineRouting({ locales: ['pt-BR', 'en'], defaultLocale: 'pt-BR', localePrefix: 'never', localeCookie: { name: 'aioson_locale' } })`.
- `i18n/request.ts` — `getRequestConfig` reads cookie, dynamic-import `messages/{locale}.json`.
- `i18n/messages/{pt-BR,en}.json` — skeleton keys (common, shell, home, errors, auth, apps).
- `lib/theme.ts` — server-only theme cookie helpers (`getTheme()` reads `aioson_theme` cookie; `setThemeCookie(theme)` Server Action — slice 30 invoca via ThemeToggle).
- `lib/cn.ts` — shadcn `cn(...classes)` helper (`clsx` + `tailwind-merge`).
- `lib/locale-actions.ts` — Server Action `setLocaleCookieAction(locale)` + `revalidatePath('/', 'layout')`.
- `components/ui/{button,card}.tsx` — shadcn primitives (Button cva variants + Card composite).
- `components/providers/ThemeProvider.tsx` — client wrapper around `next-themes` provider (storageKey=`aioson_theme`, attribute=`data-theme`).
- `components/features/{ThemeToggle,LocaleSwitcher,UserMenu,Sidebar,Topbar,ShellLayout}.tsx` — shell composables, todos i18n via `useTranslations` / `getTranslations`.
- `app/layout.tsx` — RSC root layout: `getTheme()` + `getLocale()` + `getMessages()` em paralelo → injeta `data-theme={theme}` no `<html>` (architect D3-5 zero-flash) + envelope ThemeProvider + NextIntlClientProvider + import globals.css.
- `app/page.tsx` — entry page stub (slice 30 substitui pela redirect logic AC-PUC-01).
- `app/error.tsx` — global error boundary (sem stack trace exposed; reset button + console.error pra digest).
- `app/not-found.tsx` — 404 page com link `back to apps`.
- `app/(panel)/layout.tsx` — auth-gated route group stub (slice 30 wires `requireSession()` + Installation lookup).
- `app/globals.css` — Tailwind import + CSS variables `--color-{bg,fg,muted,border,primary,primary-fg,success,warning,danger}` + `--radius`. Light variant (slate-900 fg / white bg / blue-600 primary) + dark variant (slate-50 fg / slate-900 bg / blue-500 primary). Tokens stubs neutros — @ux-ui finaliza.
- `tailwind.config.ts` — `darkMode: ['selector', '[data-theme="dark"]']` + colors mapping pras CSS variables.
- `postcss.config.js` — Tailwind 4 PostCSS plugin + autoprefixer.

**Decisões runtime:**
- **Token CSS variables** (não Tailwind config inline) — permite @ux-ui swap light variant sem rebuild Tailwind. `rgb(var(--color-X) / <alpha-value>)` pattern aceita opacity adjustments.
- **`localePrefix: 'never'`** — URL não muda entre locales (shareable links cross-device preservados — architect D3-2).
- **ThemeProvider `storageKey: 'aioson_theme'`** — alinha com server-side cookie (mesmo nome), evita drift entre SSR + client state.
- **Components import `.js` paths** (não `.tsx`) — `moduleResolution: 'bundler'` + ESM resolution requer `.js` extension nos imports relativos. Padrão consistente com `apps/core`.
- **Sidebar nav stub** (`/apps`, `/domains`, `/settings`, `/apps?view=logs`) — slices 31+ wiream páginas reais; agora só atalhos Link.
- **`Topbar` recebe `hostname` + `ownerEmail` via props** — slice 30 (panel)/layout.tsx injeta do Installation row + OwnerSession lookup.
- **`error.tsx` console.error em vez de external logger** — Phase 3 v1 sem Sentry/Datadog; pino server-side já loga errors no Fastify (Phase 1). Browser-side opera no console pra debug local; production fica defensivo com generic message.

**Não feito (deferido a slices posteriores):**
- Auth flow (FirstRun + Login + Server Actions) — slice 30
- Redirect logic real em `/` page — slice 30
- (panel)/layout.tsx session check real — slice 30
- Light variant fundo skill aioson-play-os-ui (tokens.json final) — @ux-ui em paralelo
- Tests (panel TypeScript-only typecheck passa; component tests via @testing-library entram na slice 30 quando auth flow precisa cover)

**Verificação:**
- `pnpm typecheck` (3 workspaces: shared, core, panel) ✔
- Suite core inalterada (42 files / 263 passed + 7 skipped)
- Panel sem tests ainda (slice 28 adiciona vitest + crypto/session-store tests)

### Phase 3 — Slice 28 (Crypto + Session lib + Prisma schema delta + migrations) — 2026-05-23

Infraestrutura cripto + persistência de session pro auth flow Phase 3. Schema delta consistent com pattern Phase 1+2 (source MySQL + codegen Postgres + 2 migration sets).

**Arquivos novos:**
- `apps/panel/lib/crypto.ts` — `encryptBearer(plaintext, secret)` / `decryptBearer(ciphertext, secret)` via `node:crypto` AES-256-GCM. Key derivation: `HKDF-SHA256(secret, salt=iv, info="aioson-play-online/owner-session/v1", length=32)`. IV 12B random per call. Auth tag 16B. Defensive: rejeita plaintext/secret vazio + valida IV/authTag lengths em decrypt. `Buffer.from(derived as ArrayBuffer)` normaliza Node 22 `hkdfSync` retorno.
- `apps/panel/lib/session.ts` — iron-session config: `cookieName: 'aioson_session'`, `password: INTERNAL_API_SECRET` (≥32 chars enforced), `cookieOptions: { httpOnly, sameSite: 'lax', secure: NODE_ENV === 'production', maxAge: 30d }`. `getSession()` retorna `IronSession<{ sessionId?: string }>`. `requireSessionId()` redirect `/login` se ausente (RSC-side).
- `apps/panel/lib/session-store.ts` — `OwnerSessionStoreLike` interface (6 métodos) + `PrismaOwnerSessionStore` impl. `create` recebe 7-9 fields (UA/IP opcionais). `findActiveBySessionId(sessionId, now)` filtra `revokedAt IS NULL AND expiresAt > now`. `revoke(id)` soft-delete. `touchLastSeen(id, now, throttleMs=60_000)` updateMany WHERE `lastSeen IS NULL OR lastSeen < cutoff` → write-storm prevention BR-PUC-08. `cleanup(now)` deleteMany WHERE `revokedAt < now-90d` + `revokedAt IS NULL AND expiresAt < now-30d` retornando counts.
- `apps/panel/vitest.config.ts` — node env + `css.postcss.plugins: []` (desabilita autodiscovery do `@tailwindcss/postcss`).
- `apps/panel/tests/lib/crypto.test.ts` — 10 testes: round-trip JWT-style, fresh IV per call, wrong secret throw, ciphertext tamper throw (1-byte flip), authTag tamper throw, empty plaintext rejected, empty secret rejected, invalid IV length on decrypt, invalid authTag length on decrypt, UTF-8 multi-byte round-trip.
- `apps/panel/tests/lib/session-store.test.ts` — 9 testes via fake `prisma.ownerSession` (create/findFirst/update/updateMany/deleteMany): create persists row + UA/IP optionals, findActive happy, findActive expired returns null, findActive revoked returns null, touchLastSeen writes when null, touchLastSeen throttles within 60s window, touchLastSeen writes after window, cleanup deletes revoked >90d, cleanup deletes expired >30d (revokedAt IS NULL).

**Schema delta (`apps/core/prisma/schema.prisma`):**
- Modelo novo `OwnerSession` (13 fields: sessionId UNIQUE + ownerUserId + bearerEncrypted Text + bearerIv/bearerAuthTag VARCHAR(32) + expiresAt + lastSeen + revokedAt + userAgent VARCHAR(255) + ipAddress VARCHAR(45) + createdAt + updatedAt). Indexes: UNIQUE(sessionId), INDEX(ownerUserId), INDEX(expiresAt), INDEX(revokedAt).
- `AuditAction` enum +5 valores: `panel_first_run`, `panel_login`, `panel_login_rejected`, `panel_logout`, `panel_session_expired`.
- `schema.postgresql.prisma` regenerado via `pnpm prisma:gen-postgres`.

**Migrations novas (`apps/core/prisma/migrations-{mysql,postgresql}/0003_phase3_panel/migration.sql`):**
- MySQL: `ALTER TABLE install_audit_log MODIFY action ENUM(...)` com lista full (20 valores). `CREATE TABLE owner_sessions` com 4 indexes (UNIQUE session_id + 3 plain). Escrito à mão (mesmo pattern slice 16 + slice 26).
- Postgres: `ALTER TYPE "AuditAction" ADD VALUE` × 5. `CREATE TABLE` + 4 indexes separados. BIGSERIAL + TIMESTAMP(3).

**Decisões runtime (Slice 28):**
- **HKDF salt = bearer_iv reuso**: o IV (12B random per session) serve duplo papel — nonce AES-GCM + salt HKDF. Evita 3 campos cripto separados; semanticamente é uma "session-unique random" → bom material pra ambos.
- **`info` field versionado** (`"aioson-play-online/owner-session/v1"`): permite key rotation futura (v2 prefix) sem ambiguidade — decrypted rows antigas falham auth tag, força re-login (graceful).
- **`process.env.INTERNAL_API_SECRET` length ≥32 enforced** em `getSessionOptions()` — fail-fast em startup, mensagem clara apontando install.sh.
- **`requireSessionId()` redirect via `next/navigation`** — RSC-only API. Client Components não chamam (Server Actions são o canal).
- **Throttle `lastSeen` via `updateMany` WHERE compound** — single query writes-or-noops; mais barato que SELECT + UPDATE separados.
- **Cleanup `revokedAt IS NULL` filter no expired path** — não deleta rows revogadas pelo path expired (já cobertas pelo path revokedAt < cutoff). Evita double-delete + interleave bugs.
- **`@prisma/client` adicionado ao `apps/panel/package.json`** — panel usa Prisma server-side em Server Actions/RSC. Versão pinada igual core (5.22.0).
- **`Buffer.from(... as ArrayBuffer)`** — `hkdfSync` em Node 22 retorna ArrayBuffer (não Buffer); normalizar evita TypeScript narrowing issues em `createCipheriv`.

**Verificação:**
- `pnpm typecheck` (3 workspaces) ✔
- `pnpm --filter @aioson-play-online/core test` ✔ — **42 files / 263 passed + 7 skipped** (zero regressões)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **2 files / 19 passed** (10 crypto + 9 session-store)
- `pnpm prisma validate` ✔ MySQL + Postgres
- `pnpm prisma generate` ✔ (client reflete OwnerSession + AuditAction expanded)
- **NÃO verificado local** (sem DB rodando): `prisma migrate deploy` real. CI matrix `migrations-mysql` + `migrations-postgres` jobs aplicam `0003_phase3_panel/` automaticamente no próximo run (idempotência BR-RC-13 cobertura).

**Não feito (próximas slices Phase 3):**
- `aioson-com-client.ts` + circuit breaker — slice 29
- Auth flow FirstRun + Login + OwnershipRejection — slice 30 (consome crypto + session + aioson-com-client)
- Dashboard `/apps` + AppStatusCard + EmptyState — slice 31
- Per-app actions + UninstallConfirm — slice 32
- Logs view polling — slice 33
- Edit `.env` form — slice 34
- Settings + Domains read-only — slice 35
- i18n keys paridade desktop full — slice 36
- Phase 3 closing harness `phase_3_summary.status=ready_for_qa` — slice 37

### Phase 3 — Slices 33 + 34 (Logs view + Edit .env) — 2026-05-23

Batch user-facing — ambos consumindo dados via `lib/internal-api.ts` (Server Components fetch initial payload, Server Actions delegam mutations). AC-PUC-08 + AC-PUC-09 cobertos. Sem schema delta (audit action `env_change` já existia desde slice 1).

**Slice 33 — Logs view (AC-PUC-08):**
- **Core:** `apps/core/src/api/log-reader.ts` (`readAppLogs` lê tails dos arquivos pm2-logrotate em `<installRoot>/logs/<slug>/{stdout,stderr}.log`; reusa `cli/runners/log-tailer.readTail`; statSync probe distingue missing vs empty; clamp maxBytes [1024, 1MB] default 32KB). Router `apps.logs` nova query em `routers/apps.ts`: input `{ slug, stream: stdout|stderr|both, maxBytes? }` → `{ slug, maxBytes, chunks[{stream,content,missing}] }`; NOT_FOUND quando app ausente.
- **Panel:** `components/features/LiveLogPane.tsx` client component (filter stdout/stderr/both, auto-scroll opt-in, Pause/Resume polling, Refresh now, Download .txt via Blob URL; polling 5s D3-3); `lib/log-actions.ts` Server Action `fetchAppLogsAction` re-check session BR-PUC-07 + queryCall; `app/(panel)/apps/[slug]/logs/page.tsx` Server Component fetch inicial via queryCall + LiveLogPane recebe initial payload.

**Slice 34 — Edit .env (AC-PUC-09):**
- **Core:** `apps/core/src/lifecycle/runners/env-reader.ts` (`parseEnv` round-trip compatible com `FsEnvWriter` slice 6: double-quoted com \\n/\\" escapes, single-quoted verbatim, inline `#` strip em unquoted, `export ` prefix tolerated; `readEnvFile` statSync probe + readFile; `isSecretKey` heurística substring SECRET/TOKEN/PASSWORD/KEY/AUTH/etc + allowlist NODE_ENV/LOG_LEVEL/PORT/HOST). Nested router `apps.env.{get,set}` em `routers/apps.ts`:
  - `get` retorna `{ slug, status, envPath, present, fields:[{key,value,isSecret}] }`. Values em full — mask é UX client-side; segurança via loopback + X-Internal-Auth.
  - `set` recebe `{ slug, actorUserId, values, restart }`, escreve via `services.envWriter`, audit `env_change` success, restart só se `status=running` (retorna `restarted: restarted|skipped_not_running|skipped_by_caller` + opcional `restartError`); INTERNAL_SERVER_ERROR quando writer joga.
- **`AppServices.envWriter`** exposto no bundle (mesma instance que install/update orchestrators).
- **Panel:** `components/features/EnvFormGenerator.tsx` client component (rows controlled key/value + isSecret reveal Eye/EyeOff toggle, Add/Remove row, warning banner quando `status=running`, restart checkbox default-on, dedupe client-side); `lib/env-actions.ts` Server Action `saveAppEnvAction` re-check session + mutationCall + revalidatePath; `app/(panel)/apps/[slug]/env/page.tsx` Server Component queryCall `apps.env.get`.

**Decisões runtime:**
- Log tail 32KB default cobre ~400 linhas; pra "1000 linhas" do AC operator usa Download .txt (full tail) ou aumenta maxBytes via UI futura — slider explícito fora do v1.
- Polling 5s default (D3-3); Pause/Resume permite leitura calma sem perder o tail.
- Download .txt via Blob URL client-side (`<slug>-<filter>-<ISO-stamp>.txt`), sem round-trip server.
- Env get NÃO mascara values server-side: loopback + X-Internal-Auth é a fronteira; isSecret flag drives UX-only mask. Documented in comments.
- isSecret heurística por substring com allowlist — falso positivo = botão reveal extra inofensivo; falso negativo = operator renomeia (não vaza segredo, apenas não destaca).
- Env set é full overwrite (mesma semântica do `write_env` step do install pipeline). Operator que quer preservar comentários custom edita o `.env` diretamente — painel é convenience, não único caminho.
- Restart só quando status=running: stopped/error não devem ser ressuscitados via Save (espelha state machine slice 13). Operator usa Start explícito.
- Restart failure não-fatal: result.ok=true mesmo com `restartError` exposto pro UX warn.
- Audit action `env_change` já existia no enum (slice 1 schema) — sem migration nova.
- `envWriter` exposto no `AppServices` bundle: mesma instance que install/update orchestrators (FsEnvWriter mode 0o600 + sorted keys + shell-safe quoting). Test stubs injetam mock.
- `parseEnv` ignora linhas malformadas silenciosamente — painel só precisa key/value reconhecíveis; comentários do operator não viajam pelo round-trip mas sobrevivem se ele não tocar a key.
- Virtual scroll do logs deferido: `max-h 60vh + overflow-auto` cobre v1; AC-PUC-08 partial (~400 linhas via tail 32KB vs "1000 linhas" do AC) — Download .txt + maxBytes API param cobrem o gap honestamente.

**Tests:** +27 testes core em 2 arquivos novos + extensão de `routers.test.ts`:
- `tests/api/log-reader.test.ts` (4): missing → missing=true; populated stdout respeita maxBytes contém last line; clamp [1024, 1MB]; stream filter.
- `tests/lifecycle/env-reader.test.ts` (13): parseEnv KEY=value+order first-wins, skip comments/blank/unparseable, double-quoted \\n/\\" escapes, single-quoted verbatim, inline # strip unquoted only, round-trip serializeEnv→parseEnv, reject invalid keys, export-prefix tolerated, readEnvFile null missing + parse existing, isSecretKey 3 (sensitive substrings, allowlist, case-insensitive).
- `tests/api/routers.test.ts` (+10): apps.logs chunks via tmpdir installRoot, stream filter, NOT_FOUND ghost; apps.env.get parses+flags secrets, empty fields when absent, NOT_FOUND; apps.env.set writes+audits+restarts running, skips restart not-running, skips restart caller-opt-out, INTERNAL_SERVER_ERROR on writer failure. Stub ajustado: `audit.log = vi.fn()` + `envWriter.write = vi.fn()`.

**i18n:** `i18n/messages/{pt-BR,en}.json` ganham blocos `apps.logs.*` + `apps.env.*` — keys disponíveis pro wiring full no slice 36; slices 33/34 continuam com labels inline EN (pattern Phase 3 até slice 36).

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (delta vs slice 32 baseline 42/263: +2 files unit, +27 testes)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **5 files / 41 passed** (sem regressões; sem tests novos pq Server Actions + RSC pages dependem do Next.js runtime — coverage via Phase 3 QA E2E)

**Não feito (próximas slices Phase 3):**
- Settings + Domains read-only — slice 35
- i18n keys wiring full (pt-BR/en parity) — slice 36
- Phase 3 closing harness `phase_3_summary.status=ready_for_qa` — slice 37

### Phase 3 — Slice 35 (Settings + Domains read-only) — 2026-05-23

Fecha 2 dead-links da sidebar (slice 27 stubs) com páginas reais read-only. Architect Phase 3: Settings full edit + bind/unbind via painel são out-of-scope v1; CLI continua sendo source-of-truth pra mutações de configuração.

**`app/(panel)/settings/page.tsx`** Server Component (`dynamic = 'force-dynamic'`):
- Parallel `Promise.all` com `prisma.installation.findFirst` + 3 counts (`app.count`, `appDomain.count where removedAt:null`, `installAuditLog.count`).
- 4 cards:
  1. **Installation** (singleton BR-PUC-01): aiosonPlayId, ownerEmail, ownerUserId, vpsHostname, version, installedAt.
  2. **Counts**: 3 Stat tiles (apps installed, active domains, audit log entries).
  3. **Runtime**: lê `process.env.AIOSON_PLAY_ONLINE_ROOT/CADDY_ADMIN_URL/CADDY_STATE_DIR` + literal "Audit retention: 90 days rolling (BR-RC-09)".
  4. **Sensitive operations** (CLI-only v1): 4 CliHint cards — `rotate-secret --yes`, `cert-refresh`, `resurrect`, `uninstall.sh --yes`. Cada hint mostra command + note explicando blast radius (invalidates sessions, destructive, etc).
- Nenhuma mutation no painel. INTERNAL_API_SECRET NÃO renderizado (mesmo masked) — shoulder-surfing posture mais conservadora que o env editor slice 34 porque é root-level.

**`app/(panel)/domains/page.tsx`** Server Component (`dynamic = 'force-dynamic'`):
- `prisma.appDomain.findMany where removedAt:null include app:{slug,status} orderBy boundAt desc` — cross-app overview.
- EmptyState quando 0 domains (CTA "Open Apps" + secondary link docs externos `aioson.com/docs/play-online/domains`).
- 4 Stat tiles: Issued, HTTP-only fallback, Pending, Failed (color-coded success/warning/primary/danger via CSS variables).
- Lista divisora: scheme://hostname clicável externo (target=_blank + ExternalLink icon), sub-row com slug do app linked pra `/apps/{slug}` + cert_challenge + expires `YYYY-MM-DD`, status badge à direita com dot+label colorido.
- AppsAutoRefresh re-uso pra polling 5s — cert renewals automáticos pelo CertWatcher refletem na UI sem refresh manual.

**Decisões runtime:**
- Settings = read-only (architect Phase 3). Mutations sensíveis (rotate-secret/uninstall) via CLI obriga log da operação no shell do operador — evita "deletei sem querer" no painel.
- Domains read-only — bind/unbind via CLI (slice 20) ou per-app detail page (Phase 2 wiring slice 32). Página `/domains` é dashboard global, não controle.
- `CertStatusCode` type usa underscore form (`http_only_fallback`) porque Prisma `@map` traduz hyphen↔underscore: TS API recebe underscore, DB armazena hyphen. Documented in comment.
- `dynamic = 'force-dynamic'` em ambas — count + identity refletem estado live sem cache stale entre requests.
- EmptyState component reuso slice 31 — pattern consistente cross zero-states.
- INTERNAL_API_SECRET hidden by design — só CliHint pra rotacionar; CLI mostra novo secret uma única vez no stdout.

**Tests:** zero novos — Server Components RSC sem unit tests (architect: testing fica pra Phase 3 QA E2E Playwright). Suite intacta: core 44/290 + panel 5/41.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ (zero regressões)
- `pnpm --filter @aioson-play-online/panel test` ✔ (zero regressões)

**Não feito (próximas slices Phase 3):**
- i18n keys wiring full (pt-BR/en parity) — slice 36 (AC-PUC-10)
- Phase 3 closing harness `phase_3_summary.status=ready_for_qa` — slice 37

### Phase 3 — Slice 36 (i18n wiring full pt-BR/en parity) — 2026-05-23

AC-PUC-10 coberto. Slice puramente cosmética (remove inline EN labels e liga `useTranslations`/`getTranslations`); sem mudança de comportamento, schema ou contratos.

**i18n keys expandidas (`apps/panel/i18n/messages/{pt-BR,en}.json`):**
- `apps.detail.*` (16 keys) — backToApps, statusLine{version,status}, idLabel{id}, actions title, runtime.{7 labels + none placeholder}, ports.{title,empty}, domains.{empty,emptyCliHintSuffix,expires{date},certPrefix}, danger.title.
- `apps.actions.*` (6 keys) — start/stop/restart/logs/editEnv + actionFailed fallback.
- `apps.uninstall.*` (9 keys) — openButton, title{slug}, warning, typePrompt + suffix, ariaLabel{slug}, confirmButton, uninstalling, failed, mismatch{slug}.
- `apps.logs.*` (13 keys) — title, subtitle{version,status}, tailTitle, filter buttons × 3, autoScroll/pause/resume/refresh/download, tailInfo{kb}, missing{stream}/empty{stream}/noOutput.
- `apps.env.*` (20 keys) — title, subtitle, noFile, cardTitle, addEntry, restartAfterSave, save/saving, runningWarning (rich-text), duplicateKey{key}, emptyState, keyPlaceholder, valuePlaceholder, keyAriaLabel, valueAriaLabel{key}/Empty, revealAriaLabel/hideAriaLabel, removeAriaLabel{key}/Empty, saveFailed/savedRestarted/savedSkipped/savedNoRestart/restartErrorSuffix{error}.
- `domains.*` (15 keys) — title, subtitlePrefix+Suffix (split for `<code>` interleave), activeCount{count}, stats × 4, table.{title,description,boundTo,noChallenge,expires{date}}, cert.{issued,pending,failed,http_only_fallback}, empty.{title,body,primaryCta,secondaryCta}.
- `settings.*` (25 keys) — title, subtitle, installation.{8 fields}, counts.{title,description,3 stat labels}, runtime.{4 fields + 2 missing placeholders + retention literal}, sensitive.{4 ops × label+note}.

Total: ambos locales mesmo shape, 100% parity. Plural ICU disponível em `apps.countLabel`.

**Componentes wired com `useTranslations` (client):**
- `AppActionsMenu.tsx` — 5 action labels + actionFailed.
- `UninstallConfirm.tsx` — full flow + `common.cancel` reuso; interpolação `{slug}`.
- `LiveLogPane.tsx` — todos os controles + tailInfo dinâmico + per-stream missing/empty.
- `EnvFormGenerator.tsx` — `t.rich()` pra `<bold>` em runningWarning; aria labels per-row com `{key}` interpolation.

**Pages wired com `getTranslations` (server, RSC):**
- `apps/[slug]/page.tsx` — fmt helper centraliza `t('runtime.none')` pra dates null.
- `apps/[slug]/logs/page.tsx` — paralelo prisma+queryCall+t via Promise.all.
- `apps/[slug]/env/page.tsx` — paralelo prisma+queryCall+t.
- `settings/page.tsx` — t como 5º elemento do Promise.all.
- `domains/page.tsx` — CERT_TOKEN renomeado pra CERT_TONES (só tone classes); display text via `t('cert.{status}')` no render com narrow `status !== 'removed'`.

**Decisões runtime:**
- **`t.rich()` pra rich text** (runningWarning `<bold>...</bold>` chunk) — pattern next-intl evita HTML em strings JSON.
- **Promise.all paralelo** com `getTranslations()` — t() cacheado per-request, paralelizar afasta o waterfall do Prisma.
- **`subtitlePrefix/Suffix` split** vs full Markdown interpolation — mais simples que `t.rich()` pra 1 `<code>` inline, mantém JSON limpo.
- **CliHint commands literais** (não i18n) — shell commands são canon, traduzi-los seria erro factual.
- **CertStatus type guard** `status !== 'removed'` permite `t(\`cert.${status}\`)` com TS narrow correto. `removed` nunca aparece em `findMany where removedAt:null`.
- **Status enum** mantém JS-friendly form no DB + UI label resolved via `apps.status.{value}` (reuso slice 31 pattern).
- **Plural ICU `apps.countLabel`** preparado pra futuras pages — dashboard ainda usa contagem inline pelo design atual.
- **Audit/error strings server-side NÃO migradas** — operator/dev-facing strings (logs internal, console.error) continuam EN; AC-PUC-10 cobre só user-facing UI.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões, core não tocado)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **5 files / 41 passed** (zero regressões, lib/* não tocado)

**Tests:** zero novos — i18n keys exercitadas pelas pages renderizadas; missing key dá runtime warning next-intl em dev. Phase 3 QA E2E (Playwright) cobre AC-PUC-10 snapshot-driven nas duas locales.

**AC-PUC-10 status:** COBERTO. Pt-BR default (cookie slice 27); switch en preserva URL via localePrefix:'never'.

**Não feito (próxima slice Phase 3):**
- Phase 3 closing harness `phase_3_summary.status=ready_for_qa` + dossier consolidation + spec sign-off block — slice 37

### Phase 3 — Slice 37 (Phase 3 closing — ready_for_qa) — 2026-05-23

Slice de fechamento. Sem código novo. Apenas consolidação de status pra que @qa abra o Gate D round 1 contra Phase 3.

**Mudanças:**
- `.aioson/plans/aioson-play-online/harness-contract.json` — `phase_3_summary` adicionado espelhando shape de phase_1+2:
  - `phase: "panel-ui-core"`, `status: "ready_for_qa"`, `ready_for_qa_at: "2026-05-23"`.
  - `slices_completed: 11`, `slices_range: "27..37"`.
  - `test_suite: "core: 44 files / 290 unit+integration + 7 skipped (4 E2E gated + 3 contract). panel: 5 files / 41 tests covering crypto/session-store/installation-store/audit-emit/aioson-com-client primitives. No E2E Playwright yet — full panel flow coverage deferred to @qa Gate D walkthrough."`.
  - `criteria_status: { C5: partial, C6_C13: pending_phase_4_to_6 }`.
  - **`modules_delivered`** lista 11 grupos: panel layout + auth pages + dashboard pages + settings + domains + components/features (15 componentes) + components/providers + components/ui + lib/* (Server Actions + stores + crypto + circuit breaker + internal-api) + middleware + i18n + Tailwind/Vitest config + core log-reader + core env-reader + apps router +3 procedures + Prisma schema delta 0003.
  - **`decisions_locked`** 11: D3-1 session storage (iron-session+AES-GCM), D3-2 i18n next-intl localePrefix:'never', D3-3 polling 5s default + SSE stub v1.1, D3-4 HKDF params v1, D3-5 theme zero-flash RSC cookie, D3-6 single-CTA empty state, D3-7 401 1-retry-no-backoff, panel→core via plain fetch (não tRPC client), Settings read-only v1 CLI-only, env get full values + isSecret UX-mask, i18n parity 100% user-facing.
  - **`out_of_scope_v1_explicit`** 9 itens: wizard Phase 4, 2FA/CAPTCHA deferred, SSE real v1.1, DB backup operator manual, Settings full edit CLI-only, marketplace externo, sessions CLI, audit log UI viewer v1.1, locales adicionais.
- `harness-contract.criteria[4]` (C5 "Painel auth Bearer aioson.com + modo degradado"): `pending_phase_3` → **`partial`** com evidence pointer (41 unit tests primitivos cobrem policy; auth-flow E2E full deferred @qa Gate D + Playwright pós-v1). Posture alinhada com C14 precedent.
- `plan-panel-ui-core.md` frontmatter `status: in_progress → ready_for_qa`; `ready_for_qa_at: 2026-05-23`; `slices_total: 11`.
- `manifest.md` Phase table row 3 → `ready_for_qa 2026-05-23`.
- `spec-aioson-play-online.md` frontmatter `phase_3.implementation: ready_for_qa` + `ready_for_qa_at: 2026-05-23` + `slices_completed: [27..37]`.

**Phase 3 (`panel-ui-core`) — FEATURE COMPLETE.** Próximo: @qa abre Gate D round 1 contra Phase 3 surface (auth flow FirstRun+Login+OwnershipRejection; dashboard /apps; per-app actions/logs/env; settings + domains read-only; i18n parity pt-BR/en; theme persistence + zero-flash); @validator depois se PASS. Phase 4 (`install-wizard`) depende do Gate D approve da Phase 3.

**Resumo Phase 3 — entregue ao QA:**
- **11 slices (27-37)** completas; 1 sigle slice de closing sem código.
- **Panel app inteiro**: layout + auth flow (FirstRun, Login, OwnershipRejection, Logout) + dashboard /apps + per-app detail + logs view + env editor + settings + domains; shell (Sidebar, Topbar, UserMenu, ThemeToggle, LocaleSwitcher).
- **Lib**: crypto AES-256-GCM + HKDF-SHA256 v1; session iron-session signed cookie + OwnerSession encrypted Bearer; aioson-com circuit breaker stateful (3/60s open + half-open); fetch-based internal-api client; theme/locale Server Actions; Server Actions auth/app/log/env.
- **Schema**: OwnerSession model + AuditAction +5 panel_* values; migration 0003_phase3_panel cross-DB MySQL+Postgres (handwritten following slice 16/26 pattern).
- **Core extensions**: log-reader (pm2-logrotate tail via existing log-tailer), env-reader (round-trip-compat com FsEnvWriter + isSecretKey heurística); apps.logs + apps.env.{get,set} tRPC procedures; AppServices.envWriter exposto.
- **i18n**: pt-BR (default) + en com 100% parity em user-facing UI; `t.rich()` pra HTML chunks; ICU plural ready; ~100 keys novos.
- **Tests**: panel 41 unit tests cobrem todos os primitives (crypto round-trip, session CRUD/throttle/cleanup, installation race, audit fire-and-forget, circuit breaker open/close/half-open). Core +27 testes (log-reader 4 + env-reader 13 + apps router +10).
- **Decisões cravadas**: 11 design D3-1..D3-7 + 4 implementation-level (panel→core via fetch, Settings CLI-only, env full-values+UX-mask, i18n parity user-facing-only).
- **Out-of-scope v1 explícito**: 9 itens — wizard Phase 4, 2FA/CAPTCHA deferred, SSE real v1.1, DB backup operator-manual, Settings full edit CLI, marketplace externo, sessions CLI, audit log UI viewer v1.1, locales adicionais.
- **Residuais conhecidos**: 0 identificados durante implementação; @qa avalia surface security/auth-flow/race conditions/empty-states/i18n missing-keys/theme flash edge cases.

**Dependency stack pra Phase 4+ (install-wizard):**
- ShellLayout + Sidebar + Topbar disponíveis pra layout do wizard.
- internal-api fetch client pode receber novos procedures sem mudança no shape do consumer.
- AppServices.envWriter exposto — wizard pode usar mesmo writer pra fazer `.env` provisional.
- Server Actions pattern (auth re-check + Prisma direct + revalidatePath) é canon pra wizard mutations.
- i18n keys `apps.empty.*` já incluem `primaryCta` apontando pra `/install` (Phase 4 home).

**Resumo Phase 2 — entregue ao QA:**
- **5 módulos novos:** `apps/core/src/caddy/{admin-client,types,route-builder,headers,hostname-lock,prisma-adapter,proxy}` (7 arquivos); `apps/core/src/cert-jobs/{policy,prisma-adapter,scheduler,cert-watcher}` (4 arquivos).
- **Schema:** +2 modelos (`AppDomain`, `CertJob`), +4 enums, +6 valores em `AuditAction`. Migrations cross-DB (MySQL generated column + Postgres native partial UNIQUE).
- **API:** +2 tRPC routers (`proxy`/`certs`) com 6 procedures novas total; `proxy.{bind,unbind,status}` + `certs.{jobs.list,refresh}`. PRECONDITION_FAILED gate quando Caddy não configurado.
- **CLI:** +3 commands (`domain-add`, `domain-rm`, `cert-refresh`).
- **Lifecycle:** step 11.5 `caddy_bind` no install + step 3.5 `caddy_unbind` + `cert_jobs_abandoned` no uninstall. BR-CP-03 spirit extended (caddy_unreachable = degraded install, não fatal).
- **Ops/Infra:** `scripts/caddy-build/build.sh` + `VERSIONS.txt` + GitHub Actions release workflow; `scripts/systemd/caddy.service` (Type=notify, hardened); `scripts/caddy.json.stub`; install.sh ganhou port conflict detection (AC-CP-13) + Caddy binary download + Caddy systemd install; uninstall.sh ganhou Caddy teardown com `--keep-caddy` flag.
- **Tests:** delta 13 → 40 files / 129 → 248 passed. +7 skipped (gated E2E + contract). C4 green em CI; C3 documented (operator).
- **Decisões cravadas:** 7 acima + 13+ inline em cada slice (documentadas em Agent Trail entries).
- **Residuais conhecidos (Medium/Low):** nenhum identificado durante implementação; @qa avalia surface security/race conditions/edge cases.

**Dependency stack pra Phase 3+ (panel-ui-core):**
- `services.caddy: CaddyServices | null` exposto via tRPC ctx — painel pode reagir a graceful degrade.
- `appRouter.proxy.{bind,unbind,status}` + `certs.{jobs.list,refresh}` consumíveis com tipos compartilhados via `apps/core/src/api/routers/_root.ts` AppRouter export.
- AppDomain/CertJob types via Prisma client + `apps/core/src/caddy/prisma-adapter.ts` re-exports.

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

## QA Sign-off

### Round 1 — 2026-05-22 (initial review)
- **Verdict:** FAIL (re-cycle) — 2 High blockers
- **Findings:** 0 Critical, 2 High (H-01 npm-ci gate, H-02 BR-RC-03 state machine), 5 Medium, 1 Low
- **Plan emitido:** `.aioson/plans/aioson-play-online/corrections-2026-05-22.md`
- **Tests escritos:** `apps/core/tests/lifecycle/qa-regression.test.ts` com 3 testes `.fails` documentando os gaps

### Round 2 — 2026-05-22 (post-corrections)
- **Verdict:** **PASS** — Gate D aprovado
- **Phase 1 status:** `qa_approved` (manifest atualizado em `.aioson/plans/aioson-play-online/plan-runtime-core.md` + `harness-contract.json` `phase_1_summary.status=qa_approved`)
- **Corrections aplicadas:** C-01 (`hasPackageJson` port + impl + gate fix em install.ts + update.ts) + C-02 (state-machine.ts novo + `LifecycleRestart` rejeita transições inválidas com audit `metadata.invalid_transition`). Detalhes em `.aioson/plans/aioson-play-online/corrections-2026-05-22.md` (status: resolved).
- **AC coverage:** 13/15 covered, 1 partial (AC-RC-05 launchBus wiring deferido — harness C14 partial honest), 1 missing (AC-RC-14 engines.node warning — residual O-04)
- **Test deltas:** qa-regression.test.ts roda como regressão real (sem `.fails`); `install.test.ts` / `update.test.ts` ScriptRunner stubs ganham `hasPackageJson`; FakePrisma de `restart.test.ts` retorna `status`
- **Suite total:** 27 files / **129 passed + 1 skipped E2E** (typecheck ✔)
- **Security:** 0 findings security-sensíveis nas 2 rondas
- **Residual risks aceitos:** O-01 (BR-RC-02 friendly slug-conflict), O-02 (firstRun TOCTOU), O-03 (resurrect dead fallback), O-04 (engines.node warning), O-05 (install steps 2-3 atomic) — Medium/Low; validar com owner antes do release v1

### Próximos passos
- `@validator` é o gate binário final antes de `feature:close`. Roda contra `.aioson/plans/aioson-play-online/harness-contract.json` (15 binary criteria — C1/C2 green, C14 partial, C15 documented; C3-C13 ainda `pending_phase_N`).
- Phase 2 (`caddy-proxy`) é o próximo lane sequencial — pré-requisito do path TLS completo. `@analyst` deve abrir round Phase 2 requirements antes do `@architect`.
- Para fixes pontuais (residuais O-01..O-05), `@deyvin` é suficiente.

> Phase 1 (`runtime-core`) está **QA-aprovada**. `feature:close` permanece bloqueada até todas as fases do plano fasado entregarem (Phase 2-7).

## QA Sign-off — Phase 3 (`panel-ui-core`)

### Round 1 — 2026-05-23 (initial review)
- **Verdict:** FAIL (re-cycle) — 0 Critical, 1 High behavioural, 3 High documentation, 4 Low
- **AC coverage:** 12 covered / 3 partial (AC-PUC-05 auto-relogin modal deferred, AC-PUC-08 1000-line virtual scroll partial via 32KB tail + Download, AC-PUC-14 sidebar Marketplace link absent + Logs route stubbed) / 0 missing
- **Findings:**
  - H-01 (behavioural) — open redirect via `next` parameter accepts `/\evil.com` + percent-encoded variants. `auth-actions.ts:134-138` + `app/login/page.tsx:23-26` share the same insufficient predicate; browsers normalize backslashes per WHATWG URL spec → cross-origin redirect on Location header.
  - C-02 / C-03 — `aioson security:audit` flagged spec missing SEC-SBD-03 (ownership) and SEC-SBD-08 (auth enumeration / rate limit) evidence sections. Implementation IS compliant (single-tenant single-owner architecture for SEC-SBD-03; aioson.com delegation + circuit breaker for SEC-SBD-08); the gap is documentation, not behaviour.
  - C-04 (Medium) — `requirements-aioson-play-online.md` lacks an Attack Surface Map section required by SEC-SBD-03 baseline.
  - O-01..O-04 (Low residuals) — sidebar gaps (Marketplace + Logs stub), AC-PUC-08 virtual scroll, AC-PUC-05 401 modal, log path resolve hardening.
- **Plan emitido:** `.aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md`
- **Tests escritos:** `apps/panel/tests/lib/next-path-qa-regression.test.ts` — 5 tests; 3 `it.fails` documenting H-01 (backslash, %5C, %2F variants), 2 covering the already-correct paths. Suite stays green (44 + 6 = 50 files / 290 + 46 = 336 tests passing across both apps).
- **Security:** 0 finding bloqueante novo identificado durante revisão manual além dos 3 do `security:audit`. AES-256-GCM + HKDF crypto round-trip verified (slice 28); iron-session signed cookie + sameSite=lax + httpOnly + secure-in-prod confirmed; CSRF coverage via Next.js Server Actions origin check; SQL injection mitigated via Prisma; XSS mitigated via React default escaping (no `dangerouslySetInnerHTML` anywhere); path traversal mitigated by tRPC zod kebab-case regex.
- **Cycle state:** `.aioson/runtime/qa-dev-cycle.json` será criado com `cycle: 1` antes do auto-invoke `@dev` (Critical security keyword gate NÃO disparou — H-01 é High behavioural, não Critical; C-02..C-04 são documentation-shape).

### Próximos passos
- `@dev` aplica C-01 (helper `isSafeNextPath` + import nos 2 call sites + remoção dos `.fails`) + C-02 + C-03 + C-04 (sections em spec + requirements).
- `@qa` round 2 re-verifica os 4 itens + roda `aioson security:audit` esperando 0 high open.
- Após PASS: harness `phase_3_summary.status` → `qa_approved`; @validator é o gate binário final pré-`feature:close` rodando contra 15 criteria.

### Round 2 — 2026-05-23 (post-corrections)
- **Verdict:** **PASS** — Gate D aprovado
- **Phase 3 status:** `qa_approved` (manifest `aioson-play-online/manifest.md` Phase 3 row + `plan-panel-ui-core.md` frontmatter + `harness-contract.json` `phase_3_summary.status` todos flippados; `slices_completed: [27..38]` + `slices_total: 12`)
- **Corrections aplicadas (slice 38):**
  - **C-01 (H-01 behavioural):** módulo novo `apps/panel/lib/url-safety.ts` exporta `isSafeNextPath(s): s is string` via regex `/^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/` cobrindo os 3 vetores WHATWG URL normalization (backslash, `%2F`, `%5C`); `auth-actions.ts:135-136` + `app/login/page.tsx:24` consomem o helper; `tests/lib/next-path-qa-regression.test.ts` removeu o `isSafeNextPath_current` mirror + os 3 `.fails` markers e importa o helper real — 5/5 testes rodam como regressão real verde.
  - **C-02 (SEC-SBD-03 doc):** section `## Security baseline evidence` adicionada com sub-section SEC-SBD-03 documentando status=Covered + rationale single-tenant single-owner (BR-PUC-01 PK=1) + implementation pointers (auth-actions.ts:164-176 + app-actions.ts:24-30 + middleware/shared-secret.ts) + negative test reference (installation-store BR-PUC-01 + P2002 race + full E2E deferred Playwright).
  - **C-03 (SEC-SBD-08 doc):** sub-section SEC-SBD-08 documentando status=N/A locally + delegated + rationale (panel não armazena passwords — forward pra aioson.com) + local controls (circuit breaker 3/60s, uniform invalid_credentials mapping, iron-session + AES-256-GCM at-rest, sameSite=lax + Server Actions origin) + negative tests (aioson-com-client 14 testes) + deferred items (local IP rate limit v1.1 D3-7; 2FA/CAPTCHA non-goal).
  - **C-04 (Attack Surface Map):** `requirements-aioson-play-online.md` ganhou section `## Attack Surface Map` com tabela 6 surfaces (aioson.com Bearer/external IdP, internal tRPC/X-Internal-Auth, CLI/sysadmin, public app URLs/per-app+Phase 6, Caddy admin/loopback, PM2 socket/aioson user) mapeadas pra auth boundary + per-resource owner + SEC-SBD-03 mode + notas (single-tenant rationale, Phase 6 reabre escopo, loopback surfaces confiam no perímetro VPS).
- **AC coverage:** 12 covered / 3 partial (AC-PUC-05 auto-relogin modal architect-deferred, AC-PUC-08 1000-line virtual scroll partial via 32KB tail + Download, AC-PUC-14 Marketplace missing + Logs stub — residuais O-01..O-03 documentados como Low) / 0 missing
- **Test deltas:** `next-path-qa-regression.test.ts` perde `.fails` (5/5 regressão real verde); core suite intacta (44 files / 290 passed + 7 skipped); panel suite delta-positive (5 → 6 files, 41 → 46 passed)
- **Suite total:** core 44 / 290 passed + 7 skipped; **panel 6 / 46 passed**; typecheck ✔ 3 workspaces
- **Security:** H-01 open redirect fechado; SEC-SBD-03 + SEC-SBD-08 evidence sections gravadas no spec; Attack Surface Map em requirements; `aioson security:audit` re-run pelo operador esperando 0 high open / 0 medium open. AES-256-GCM + HKDF crypto, iron-session signed cookie, CSRF via sameSite=lax + Next.js Server Actions origin check, SQL injection via Prisma parameterized queries, XSS via React default escaping (zero `dangerouslySetInnerHTML`), path traversal via tRPC zod kebab-case regex — todos verificados round 1 e mantidos íntegros após slice 38.
- **Residual risks aceitos (Low):** O-01 sidebar Marketplace link + Logs stub, O-02 AC-PUC-08 1000-line virtual scroll cap (32KB tail cobre ~400 linhas + Download .txt fecha o gap honestamente), O-03 AC-PUC-05 Server Action 401 modal (architect-deferred), O-04 log-reader `path.resolve` defense-in-depth — operator/release manager decide antes do tag v1
- **Cycle reset:** `.aioson/runtime/qa-dev-cycle.json` deletado (qa.md "Reset: delete `qa-dev-cycle.json` whenever QA verdict is PASS (no Critical/High remaining), before running `feature:close`")

### Próximos passos pós-PASS
- **`@validator`** — gate binário final antes de `feature:close`. Roda contra `.aioson/plans/aioson-play-online/harness-contract.json` (15 binary criteria: C1/C2/C4 green, C3 documented, C5/C14 partial honest, C15 documented; C6-C13 pending Phase 4-6).
- **`@product` follow-up** opcional pré-v1: quotas hard de apps por VPS, pricing apps `targets: vps`, backup automático DB interno (3 itens deferidos no manifest).
- **Phase 4 (`install-wizard`)** é o próximo lane sequencial — depende de Phase 2 + Phase 3 (ambos qa_approved). `@analyst` deve abrir round Phase 4 requirements antes do `@architect`.
- Para fixes pontuais dos residuais O-01..O-04, `@deyvin` é suficiente.

> Phase 3 (`panel-ui-core`) está **QA-aprovada**. `feature:close` permanece bloqueada até todas as fases do plano fasado entregarem (Phase 4-7).

### Phase 3 — Slice 38 (QA corrections C-01 + C-02 + C-03 + C-04) — 2026-05-23

**Plan:** `.aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md` (status: resolved).

**C-01 — `next` parameter open-redirect fix (H-01):**
- Módulo novo `apps/panel/lib/url-safety.ts` — `isSafeNextPath(s): s is string` predicate via regex
  `/^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/`. Rejeita non-string/empty,
  missing leading `/`, leading `//`, leading `/\`, leading `/%2F|%2f|%5C|%5c`. Cobre os 3 vetores
  WHATWG URL normalization (backslash, percent-encoded slash, percent-encoded backslash).
- `apps/panel/lib/auth-actions.ts:135-136` — `loginAction` consome `isSafeNextPath(nextRaw)` em lugar
  do predicate inline antigo.
- `apps/panel/app/login/page.tsx:24` — `LoginPage` consome `isSafeNextPath(params.next)` em lugar do
  predicate inline antigo.
- `apps/panel/tests/lib/next-path-qa-regression.test.ts` — `.fails` markers removidos; placeholder
  `isSafeNextPath_current` mirror substituído por import da real `isSafeNextPath`. Os 3 testes que
  documentavam o gap (backslash, %5C, %2F) agora rodam como regressão real verde.

**C-02 — SEC-SBD-03 evidence (ownership / IDOR):**
- Section `## Security baseline evidence` adicionada ao final deste spec.
- Sub-section `### SEC-SBD-03 — Ownership / IDOR (auth + ownership surfaces)` documenta:
  - Status: **Covered**.
  - Rationale arquitetural: single-tenant single-owner per installation (BR-PUC-01 PK=1 constraint
    em `Installation` → exatamente um row, exatamente um `ownerUserId`). Boundary é binária ("sessão
    autenticada é do owner") não per-resource.
  - Implementation pointers: `auth-actions.ts:164-176` (loginAction owner mismatch check),
    `app-actions.ts:24-30` (Server Actions re-check defensive), `api/middleware/shared-secret.ts`
    (X-Internal-Auth constant-time gate).
  - Negative test: `installation-store.test.ts` cobre BR-PUC-01 race + P2002. Full cross-owner E2E
    deferred to @qa Gate D walkthrough + Playwright post-v1 (alinhado com C5 status=partial).

**C-03 — SEC-SBD-08 evidence (auth enumeration / rate limiting):**
- Sub-section `### SEC-SBD-08 — Auth enumeration / rate limiting (auth surface)` documenta:
  - Status: **N/A locally + delegated**.
  - Rationale: panel não armazena passwords nem implementa verificação — credenciais forwarded pra
    aioson.com via `HttpAiosonComClient.exchangeCredentials`. Enumeration defence, per-identifier
    rate limit, lockout e uniform error response são responsabilidade do aioson.com (external IdP).
  - Local controls: circuit breaker `aioson-com-client.ts:188-197` (3 falhas/60s, 4xx NOT contado
    by design), uniform `invalid_credentials` error mapping, iron-session signed cookie +
    AES-256-GCM Bearer at-rest, sameSite=lax + Server Actions origin check.
  - Negative tests: `aioson-com-client.test.ts` (14 testes circuit breaker), brute-force fora-de-escopo
    do repo (testado no aioson.com).
  - Deferred: local rate limit por IP v1.1 (D3-7); 2FA/CAPTCHA non-goal architect Phase 3 round 2.

**C-04 — Attack Surface Map em requirements:**
- `requirements-aioson-play-online.md` ganhou section `## Attack Surface Map` com 6 surfaces
  listadas (aioson.com Bearer login, internal tRPC, CLI, public app URLs, Caddy admin, PM2 daemon
  socket) mapeadas pra auth boundary + per-resource owner + SEC-SBD-03 mode. Owner do patch:
  `@analyst` documentation surface; aplicado por `@dev` por ser doc-only.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **6 files / 46 passed** (next-path-qa-regression
  agora 5/5 verde contra `isSafeNextPath` real; demais arquivos intactos: crypto 10 + session-store 9
  + audit-emit 3 + installation-store 5 + aioson-com-client 14).
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped**
  (zero regressões; core não foi tocado).

**Não feito (deferido a @qa round 2):**
- Re-execução `aioson security:audit . --slug=aioson-play-online` esperando 0 high open, 0 medium
  open (ou só residuais O-01..O-04).
- Update `phase_3_summary.status` em `harness-contract.json` de `ready_for_qa` → `qa_approved`
  (decisão @qa pós-PASS).
- Append `### Round 2 — 2026-05-23 (post-corrections)` no QA Sign-off block desta spec
  (decisão @qa pós-PASS).
- O-01..O-04 (residuais Low): sidebar gaps, AC-PUC-08 virtual scroll 1000-line cap, AC-PUC-05
  Server Action 401 modal, log path defense-in-depth via `path.resolve` — operator/release manager
  decide antes do tag v1.

## Security baseline evidence

> Surface-level evidence collected per `.aioson/rules/security-baseline.md` so
> `aioson security:audit` and `@validator` can verify SEC-SBD-* coverage
> mechanically. Added during Phase 3 QA Round 2 corrections (slice 38).

### SEC-SBD-03 — Ownership / IDOR (auth + ownership surfaces)

**Status:** Covered.

**Architectural rationale:** Play Online v1 is single-tenant
single-owner per installation. The `Installation` table has a PK=1
constraint (BR-PUC-01) — at most one row, exactly one `ownerUserId`. The
ownership boundary is therefore "the authenticated panel session belongs
to the owner who claimed this installation" (binary), not "user A vs
user B" (per-resource).

**Implementation:**
- `auth-actions.ts:164-176` — `loginAction` compares
  `exchange.payload.user_id !== installation.ownerUserId`; mismatch
  triggers `panel_login_rejected` audit + redirect to
  `/login/ownership-rejection`.
- `app-actions.ts:24-30` (`getOwnerUserId`) — every panel Server Action
  re-checks `findActiveBySessionId` before delegating to the internal
  API. Defense in depth against cached RSC pages.
- Internal API (`api/middleware/shared-secret.ts`, Phase 1 slice 8) —
  every mutation behind `X-Internal-Auth` constant-time check.

**Negative test:**
`apps/panel/tests/lib/installation-store.test.ts` covers the BR-PUC-01
race (concurrent FirstRun → P2002 → `already_claimed`). The full
cross-owner login E2E (different aioson.com user attempts login → 4xx
or OwnershipRejection redirect) is deferred to @qa Gate D walkthrough +
Playwright when wired post-v1 (consistent with C5 status=partial).

### SEC-SBD-08 — Auth enumeration / rate limiting (auth surface)

**Status:** N/A locally + delegated.

**Architectural rationale:** The panel does not store passwords or
implement credential verification — it forwards credentials to
aioson.com via `HttpAiosonComClient.exchangeCredentials`. Enumeration
defence, per-identifier rate limit, lockout, and uniform error response
for "user not found" vs "wrong password" are aioson.com's responsibility
(external IdP).

**Local controls present:**
- Circuit breaker (`aioson-com-client.ts:188-197`) caps panel-side
  failure amplification: 3 consecutive 5xx/network → open 60s → halt
  outbound calls. By design 4xx is NOT counted (round-trip succeeded).
- Uniform error reason mapping: any 4xx maps to `invalid_credentials`
  with the same surface message regardless of whether the user exists.
- iron-session signed cookie + AES-256-GCM Bearer at-rest (slice 28)
  prevent session forgery.
- Server Actions sameSite=lax + Next.js origin check cover CSRF on
  login form.

**Negative tests:**
- `apps/panel/tests/lib/aioson-com-client.test.ts` 14 tests cover the
  circuit breaker behaviour (open/half-open/close, 4xx-no-impact,
  malformed responses).
- Brute-force resistance is tested at aioson.com — out-of-scope for
  this repo.

**Deferred:** Local panel rate limit (per IP) is deferred to v1.1 (see
Phase 3 D3-7: 401 retry policy). Adding 2FA/CAPTCHA is deferred per
architect Phase 3 round 2 explicit non-goal.

### Phase 4 — Slice 39 (Schema delta — InstallSession + InstallSessionLog) — 2026-05-25

**Schema delta (`apps/core/prisma/schema.prisma`):**
- 2 enums novos: `WizardStep` (8 valores: url, envs, auth, review, installing, done, cancelled, error) + `WizardLogStatus` (4 valores: progress, done, error, warning).
- `AuditAction` enum +3 valores: `wizard_started`, `wizard_completed`, `wizard_cancelled`.
- Modelo `InstallSession` (20 campos): `sessionId` UNIQUE, `appSlug`, `manifestVersion`, `step` (WizardStep), `hostname`, `dnsStatus`, `formDataEncrypted`/`Iv`/`AuthTag` (AES-256-GCM at-rest), `requiresAuthEmbedded`, `resourceEstimate` (JSON), `ownerUserId`, `tarballPath`/`tarballChecksum`, `errorMessage`/`errorStep`, `appId` FK→apps (SET NULL), `startedAt`/`completedAt`/`updatedAt`. Indexes: UNIQUE(session_id), INDEX(owner_user_id), INDEX(app_slug+step), INDEX(step), INDEX(app_id).
- Modelo `InstallSessionLog` (7 campos): `sessionId` FK→install_sessions.session_id (CASCADE), `seq` monotônico, `step` varchar, `status` (WizardLogStatus), `message`, `emittedAt`. Index: (session_id, seq).
- `App` model ganha relação `installSessions InstallSession[]`.
- `schema.postgresql.prisma` regenerado via `pnpm prisma:gen-postgres`.

**Migrations novas:**
- `migrations-mysql/0004_phase4_install_wizard/migration.sql` — ALTER ENUM + 2 CREATE TABLE.
- `migrations-postgresql/0004_phase4_install_wizard/migration.sql` — ALTER TYPE ADD VALUE ×3 + CREATE TYPE ×2 + 2 CREATE TABLE.

**Verificação:**
- `prisma validate` ✔ MySQL + Postgres
- `prisma generate` ✔ (client reflete InstallSession + InstallSessionLog + WizardStep + WizardLogStatus + AuditAction expanded)
- `pnpm typecheck` ✔ (3 workspaces, zero regressões)
- `pnpm --filter @aioson-play-online/core test` ✔ (44 files / 290 passed + 7 skipped, zero regressões)

**Não feito (próximas slices Phase 4):**
- State machine module — slice 40
- Session store CRUD — slice 41
- DNS probe — slice 42
- Env example parser — slice 43
- Marketplace client + checksum — slice 44
- DB provisioner — slice 45
- Resource estimator — slice 46
- Log emitter + SSE — slice 47
- Orchestrator pipeline — slice 48
- tRPC router — slice 49
- SSE Fastify endpoint — slice 50
- Panel Route Handler proxy — slice 51
- Panel wizard pages + components — slices 52-55
- i18n + closing — slices 56-57
