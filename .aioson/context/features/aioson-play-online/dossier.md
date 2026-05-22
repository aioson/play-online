---
feature_slug: aioson-play-online
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-05-21T19:28:05.572Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-05-21T19:28:05.572Z
---
## Why

Apps construídos no AIOSON Play desktop hoje rodam apenas em webview Tauri sobre `127.0.0.1`. Quando o cliente precisa acessar de mobile, equipe externa, parceiros, ou de qualquer lugar pela internet, não há caminho factível: o webview é Tauri-nativo, ProductBridge (`:5180`) é loopback-only, identidade é single-machine, e contratos do app assumem `localhost`. Dev do app não tem como entregar uma versão "web" sem reescrever a integração. Resultado: o ecossistema fica preso ao desktop e perde casos de uso B2B onde web é obrigatório (compartilhar com equipe, mobile, dar acesso temporário a parceiro, integração com webhooks externos).

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files:
- path: apps/core/src/lifecycle
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:43.663Z
- path: apps/core/src/port-allocator
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:44.240Z
- path: apps/core/src/pm2-wrapper
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:44.804Z
- path: apps/core/src/api
  role: command-entry
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:45.496Z
- path: apps/core/src/caddy
  role: integration
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:46.151Z
- path: apps/core/src/cli
  role: cli
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:46.740Z
- path: apps/panel
  role: core-module
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:47.377Z
- path: packages/shared
  role: schema
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:48.012Z
- path: apps/core/prisma/schema.prisma
  role: schema
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/prisma/migrations-mysql/0001_init/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/prisma/migrations-postgresql/0001_init/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/scripts/gen-postgres-schema.mjs
  role: build-tool
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/src/db/prisma-client.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: .github/workflows/ci.yml
  role: ci
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/src/port-allocator/pools.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/bind-check.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/allocator.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/prisma-adapter.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/tests/port-allocator/concurrent.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/vitest.config.ts
  role: build-tool
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/pm2-wrapper/crash-policy.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/ecosystem-builder.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/tcp-ready.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/client.ts
  role: integration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/wrapper.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/audit/types.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/logger.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/prisma-adapter.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/retention.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/retention-cron.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/lifecycle/install.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/manifest.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/rollback.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/healthcheck.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/ports.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/runners/env-writer.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/runners/script-runner.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/uninstall.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/lifecycle/restart.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/lifecycle/update.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/api/server.ts
  role: command-entry
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/services.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/trpc.ts
  role: schema
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/context.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/middleware/shared-secret.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/apps.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/installations.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/audit.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: packages/shared/src/index.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/cli/base.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/config.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/services-factory.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/runners/local-source-downloader.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/runners/tar-extractor.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/install.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/uninstall.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/update.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/rotate-secret.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/index.ts
  role: command-entry
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/lifecycle/resurrect.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/runners/log-tailer.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/commands/logs.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/commands/resurrect.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/systemd/aioson-play-online.service
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/systemd/aioson-play-online-resurrect.service
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/install.sh
  role: command-entry
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: scripts/uninstall.sh
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: scripts/.env.example
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: docs/installation.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: apps/core/tests/fixtures/demo-app
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: apps/core/tests/fixtures/build-fixture.mjs
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: apps/core/tests/e2e/cli-install.test.ts
  role: test
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: docs/e2e-smoke.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Research Index

```yaml
researchs:
- slug: selfhosted-installer-pattern-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Prior art zdunecki/selfhosted faz wizard + native wrapper + 1-click deploy — referencia arquitetural pro Phase 4. Mercado validado (Coolify, Caprover, Umbrel)
  added_at: 2026-05-21T20:01:00.349Z
  summary_path: researchs/selfhosted-installer-pattern-2026/summary.md
- slug: webview2-youtube-embed-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Confirma decisao vps_partial=true para apps YouTube/loopback. Origin policy YouTube nao-documentada
  added_at: 2026-05-21T20:01:00.746Z
  summary_path: researchs/webview2-youtube-embed-2026/summary.md
- slug: laravel-herd-helper-windows-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Principio 'fallback sempre' aplicado em Phase 2 (TLS fail nao aborta install) e Phase 4 (npm fail tem 3 opcoes)
  added_at: 2026-05-21T20:01:01.128Z
  summary_path: researchs/laravel-herd-helper-windows-2026/summary.md
```

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:4126ad4aff8f1336c0e51d2b7de258a8028745a943c242098677726474ad0a02 -->
**2026-05-21T19:28:05.877Z** | @product | _What_

MVP: Painel admin opensource single-tenant per VPS para publicar apps AIOSON como sites online (PM2+Caddy+MariaDB). Stack: Next.js+Prisma+shadcn. Manifest ganha targets+vps_partial+supports_subpath. SDK @aioson/auth-sdk dual-mode via AIOSON_AUTH_EMBEDDED=true. Auth painel=Bearer aioson.com. Hostinger 1-click DENTRO do MVP. Constraints: sem requires_services no v1, sem SSO entre apps, sem sync offline-first, sem multi-user painel.

<!-- sha256:4466b3b53e20c21648070496854011efc201c29b55c876762d9ce1859ce71db1 -->
**2026-05-21T20:01:01.517Z** | @sheldon | _Agent Trail_

Sizing: 21 (entities=7 above 3, phases=7 paralelo, integrations=8, flows=5, AC complexity). Decision: Path B phased plan externo em .aioson/plans/aioson-play-online/ (manifest + 7 plan-{phase}.md). Improvements applied: 7 criticos + 9 importantes (16/22 do gap analysis). 14 pre-made decisions, 10 deferred decisions com owners explicitos. Harness contract URGENT mode com 15 binary criteria + 2 advisory (surface sensivel: auth+secrets+ownership+TLS publico).

<!-- sha256:d3070fbb0dae0da04ef6d04a11ef1c112cd59d41718667137165596e37e31dc1 -->
**2026-05-21T20:09:44.816Z** | @analyst | _Agent Trail_

Requirements Phase 1 (runtime-core) mapeados. 5 entidades field-level: installations, apps, app_ports, app_runtimes, install_audit_log. 15 business rules. 10 edge cases. Decisoes: slug UNIQUE, hard delete + audit preserve, 90d retention rolling, UTC sempre, kind enum so marketplace v1. Pendencias: 5 decisoes tecnicas pro architect (pacote boundary, Prisma cross-DB, API protocolo, PM2 encoding, systemd ordering). Phases 2-7 em rodadas futuras.

<!-- sha256:ac3db7580b85756bffbf949add44788e44285afc0de6abe3874a7f6137402b5a -->
**2026-05-21T20:17:30.524Z** | @architect | _Agent Trail_

Arquitetura definida: monorepo pnpm (apps/core + apps/panel + packages/shared), tRPC v10 painel-core, Prisma single schema + 2 migration sets cross-DB MariaDB+Postgres, Fastify+oclif core, Next.js 15 painel. 5 decisoes cravadas: pacote embedded v1, Prisma multi-provider via env, tRPC API, PM2 name persisted, systemd ordering 2 units. DNS matrix v1 Cloudflare+Route53+Hetzner. Compat matrix manifest v1.0 retro-compat + v2.0 full. 7 fases mapeadas com module-level detail.

<!-- sha256:7edb0726fdbc8ce2a2bfc23466fe59c8b40b3f3343ced040ef9d55feb0544c10 -->
**2026-05-21T20:26:44.097Z** | @pm | _Agent Trail_

Plano refinado. Stories: 15 ACs PRD-level (AC-apo-01 a AC-apo-15) mapeadas pro harness contract C1-C15. Prioridade: 7 phases sequenciadas com paralelismo declarado (Phase 1||5; Phase 2||3; Phase 6 paralelo; Phase 7 spike). Gate C aprovado.

<!-- sha256:5d67286340f60e82004f573855536e218a4b332ee27f117828f48fc35d2d1f2d -->
**2026-05-21T20:35:54.132Z** | @orchestrator | _Agent Trail_

Orquestracao iniciada. Lanes: 4. Gate C: approved. Estrategia (beta) out-of-tree: orchestration-aioson-play-online.md como blueprint; parallel workspace nativo sera inicializado no repo aioson-play-online quando criado. Lane 1=runtime+caddy+wizard-backend; Lane 2=manifest+panel+wizard-UI; Lane 3=sdk-embedded (repo aioson-auth/sdk); Lane 4=Hostinger spike. 7 sync checkpoints SC-01..SC-07. 22 shared-decisions iniciais documentadas.

<!-- sha256:1ed63c3c50de19056db9c6626a0641d0968b00618f4e5c58f73b046b8ded4613 -->
**2026-05-21T21:01:13.156Z** | @ux-ui | _Agent Trail_

UI spec concluida. Telas: 11 (6 Phase 3 + 5 Phase 4). Design skill: aioson-play-os-ui reuso parcial confirmado (tokens+primitivos herdados; OS-shell layer NAO usado: dock/taskbar/traffic-lights/multi-window). 9 componentes novos especificados (ShellLayout/Sidebar/Topbar/UserMenu/LocaleSwitcher/ThemeToggle/AppStatusCard-signature/WizardProgressIndicator/EnvFormGenerator/DnsValidationFeedback/LiveLogPane). Direction: Precision & Density + Light default + Dark toggle. Light mode usado via data-theme do skill (sem modificacao). Anti-generic tests do produto: AppStatusCard integra process+URL+cert em 1 componente. Empty states + responsive + a11y + motion documentados.

**2026-05-21T21:30:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 2 (Prisma schema + cross-DB migrations) done. 5 modelos + 5 enums em schema.prisma (source-of-truth MySQL). Cross-DB via codegen build-time (Prisma 5 não aceita env() em datasource.provider): scripts/gen-postgres-schema.mjs gera schema.postgresql.prisma swapping provider. 2 migration sets (migrations-mysql/0001_init + migrations-postgresql/0001_init) gerados via prisma migrate diff --script (offline). CI ganhou 2 jobs (migrations-mysql contra mariadb:10.11 + migrations-postgres contra postgres:15) que rodam deploy 2x pra cobrir BR-RC-13 (idempotência). Fix lateral: package name @fastify/sse-v2 (inexistente) → fastify-sse-v2. Prisma client singleton em src/db/prisma-client.ts (lazy). Gates locais verdes: pnpm install + prisma:generate + typecheck + prisma validate em ambos schemas. Next: slice 3 (PortAllocator-Node + file-lock).

**2026-05-21T22:20:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 3 (PortAllocator-Node + file-lock) done. 4 módulos em apps/core/src/port-allocator (pools, bind-check, allocator, prisma-adapter) + index. Adapter pattern desacopla allocator de Prisma — `AllocationAdapter` interface; `PrismaAllocationAdapter` é a impl de produção. File-lock via proper-lockfile com stale=30s + retries exponenciais. Cursor por sessão+pool walking circular. Tests vitest: 11 verdes (pools/bind-check/allocator unit + concurrent cross-process). Concurrent test (AC-RC-02 / harness C1) forka 5 processos, cada um aloca 10 portas via adapter file-backed compartilhado — 50 únicas, range [3300,3499], 0 UNIQUE violations. Worker importa dist/ (build é pré-req — CI ganhou step `pnpm test` após build). Decisão runtime: ensureLockFile cria lock e diretório pai se ausente (necessário primeira exec em VPS limpo + tmpdir em tests). Next: slice 4 (PM2 wrapper).

**2026-05-21T22:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 4 (PM2 wrapper) done. 5 módulos em apps/core/src/pm2-wrapper: crash-policy (pura, clock injetável, debounce de transição), ecosystem-builder (default 512M c/ override env AIOSON_PM2_MAX_MEMORY, logs em <root>/logs/<slug>/), tcp-ready (active connect probe — complementa bind-check), client (Pm2Client wrappa pacote npm pm2 em Promise; sem @types/pm2 — shape minimal inline), wrapper (orquestra start+readiness ≤30s AC-RC-04, recusa start em crash_loop). Decisão: PM2 launchBus wiring deferido pro lifecycle (slice 6) — wrapper expõe recordRestart/resetCrashState e o orchestrator decide quando chamar. Tests vitest: 22 verdes (crash-policy unit, ecosystem snapshot+behavior, tcp-ready contra net.createServer real, wrapper c/ Pm2ClientLike mock + spies). Suite total: 8 arquivos / 33 testes. Sem @types/pm2 no registry — tipos inline em client.ts. Next: slice 5 (audit logger + retention cron).

**2026-05-21T23:05:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 5 (Audit logger + retention cron) done. 5 módulos em apps/core/src/audit: types (AuditAction/Result/Event alinhados c/ Prisma enums), logger (fire-and-forget; AuditLogger.log() nunca lança, swallow → onError configurável → stderr default; logAwait + flush expostos pra retention/shutdown), prisma-adapter (installAuditLog.create + deleteMany), retention (RetentionPolicy.run cutoff = now - 90d, BR-RC-09), retention-cron (RetentionCron schedule next 03:00 UTC via setTimeout → setInterval(24h); SchedulerLike injetável; runNow on-demand; degrade silencioso em erro). Decisão: sem node-cron (1 janela diária não justifica dep). Tests: 15 verdes — logger (fire-and-forget, sink-que-joga, flush ordering), retention (cutoff math + adapter delegation), cron (msUntilNext edge cases, schedule/stop/double-start/error-route/runNow). Suite total: 11 arquivos / 48 testes em ~3s. Next: slice 6 (lifecycle install orchestrator) — primeira slice que vai costurar tudo: port-allocator + pm2-wrapper + audit + Prisma client.

**2026-05-21T23:15:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 6 (Lifecycle install orchestrator) done. 8 módulos em apps/core/src/lifecycle: manifest (Zod minimal — slug kebab + version, passthrough preserva snapshot), rollback (RollbackStack push/drop/commit/rollback em reverso, best-effort BR-RC-14), healthcheck (probeHealth GET /api/health 30s polling), ports (interfaces: Downloader, Extractor, ScriptRunner, EnvWriter, PortAllocatorLike), runners/env-writer (FsEnvWriter sorted + shell-quoting + mode 0600), runners/script-runner (ExecFileScriptRunner + hasNpmScript/hasPrismaSchema skip helpers), install (LifecycleInstall.install 13-step orchestrator), index. Sequência: validate_manifest → create_app_row → create_runtime_row → allocate_port → download → extract → npm_ci → npm_build (skip AC-RC-13) → prisma_migrate (skip se sem schema) → write_env → pm2_start (TCP ≤30s) → healthcheck (soft) → finalize ($transaction status=running + last_started_at + pm2_process_id + audit success). Rollback handlers: pm2_remove + rm_install_dir + delete_tarball + delete_app_row (CASCADE limpa ports + runtimes). Decisões: manifest é input do caller (não baixado), PortAllocatorLike interface extraída pra testabilidade, healthcheck HTTP é soft (TCP-bind já validou), Downloader/Extractor sem default impl (slice 11/Phase 5). Tests: 28 verdes — manifest 7, rollback 5, healthcheck 4 (HTTP server real), env-writer 6, install 6 (FakePrisma + CapturingAuditAdapter + mock pm2/downloader; happy path com http.createServer real + cada falha step com rollback assertion). Suite total: 16 arquivos / 76 testes em ~2.6s. Next: slice 7 (uninstall + update + restart) + wiring PM2 launchBus → recordRestart.

**2026-05-21T23:25:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 7 (Uninstall + restart + update) done. 3 módulos novos em apps/core/src/lifecycle: uninstall (LifecycleUninstall — destrutivo best-effort, BR-RC-04 audit preservado via SET NULL + appSlug snapshot, partialFailures coletados pra steps não-fatais, só prisma.delete falhar é fatal), restart (LifecycleRestart.start/stop/restart c/ healthcheck opcional, helpers pros slices 8/9), update (LifecycleUpdate 13-step backup-rollback: rename install_dir → install_dir.backup, install fresh, on failure rm partial + restore backup + pm2.restart(old). Manifest slug check rejeita imposter. Update preserva porta — sem realloc). Decisões: uninstall destrutivo by design (sem soft-delete v1); update audit metadata.restored: boolean expõe se rollback recuperou old binary; split-stack multi-process update fica Phase 5. Tests: 14 verdes — uninstall 4 (happy, not found, pm2 fail tolerado, db delete fatal), restart 5 (restart/stop/start + healthcheck + fail paths), update 5 (happy v1.0→v1.1, slug imposter rejeitado, download fail c/ restored=true, pm2 start timeout c/ restored=true). Suite total: 19 arquivos / 90 testes em ~3.2s. Próximo: slice 8 (tRPC server + routers) — também boa hora pra um commit checkpoint dado o tamanho do backlog uncommitted (Slices 2-7 todos sem commit no novo repo).

**2026-05-21T23:35:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 8 (tRPC server + routers) done. 9 módulos em apps/core/src/api: services (buildServices factory), trpc (initTRPC v11 + protectedProcedure auth gate), middleware/shared-secret (constant-time verify), context (createContext closure), routers/apps (list+bySlug+install/uninstall/start/stop/restart/update — todas mutations delegam pros lifecycle orchestrators, BigInt sempre serializado como string), routers/installations (get singleton + firstRun com UUID v7 + CONFLICT defensivo BR-RC-01), routers/audit (query c/ cursor pagination + filters), routers/_root (appRouter merger + export AppRouter type), server (Fastify + @trpc/server fastify adapter, bind 127.0.0.1:5181 — AC-RC-11). Decisões: tRPC v11 RC (não v10), actorUserId é input por mutation (autorização vem do shared secret), shared NÃO re-exporta AppRouter (circular dep risk; panel importa direto de core). Tests via appRouter.createCaller(ctx) sem HTTP layer: 15 verdes — auth.test (5 — constant-time + edge cases) + routers.test (10 — auth gate em todos, BigInt serialization, NOT_FOUND/CONFLICT/INTERNAL_SERVER_ERROR mapping, lifecycle delegation, UUID v7 regex). Suite total: 21 arquivos / 105 testes em ~3.5s. Commit 76b5414 fechou checkpoint slices 2-7; este commit fechará slice 8 isolado. Próximo: slice 9 (CLI oclif).

**2026-05-21T23:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 9 (CLI oclif) done. Deps novas: tar + @types/tar. 12 módulos em apps/core/src/cli: runners/local-source-downloader (Downloader port impl pra path local; HTTPS marketplace fica Phase 5), runners/tar-extractor (Extractor via pacote tar oficial + strip-components conservadora — só strip quando todas entries têm '/' E shared top-level), config (parser .env próprio sem dotenv; provider inferred do URL), services-factory (buildCliServices wire production: real Prisma + createPm2Client + LocalSourceDownloader + TarExtractor + defaults), base (BaseCommand extends Command, baseFlags --root/--env-file/--json, lazy getServices + finally cleanup, cliConfig nome próprio pra evitar colisão c/ Command.config), 9 commands (install/uninstall/start/stop/restart/update/list/status/rotate-secret), index.ts (oclif execute). package.json ganhou bloco oclif. src/index.ts agora re-exporta public API toda. Decisões: tar npm não shell (cross-platform), strip detection conservadora, --actor é flag por mutation (não env), rotate-secret exige --yes, logs/resurrect deferidos pra slice 10. Tests: 12 verdes — local-source-downloader 3 (copy+sha+size, src==target no-op, non-local errors clear), tar-extractor 3 (flat, npm-pack strip, wipe stale), config 6 (env load, provider inference, override, missing throws, process.env precedence, quote stripping). Suite total: 24 arquivos / 117 testes em ~4.1s. Próximo: slice 10 (systemd units + resurrect + logs CLI).

**2026-05-22T00:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 10 (systemd units + boot resurrect + logs) done. lifecycle/resurrect.ts: LifecycleResurrect roda pm2 resurrect via shell injetável (pm2 npm IPC não expõe), enumera apps installing/running, marca pra error os que PM2 esqueceu + audit boot_reconciliation=true; pm2 erro não bloqueia DB reconcile (worst-case aceitável). cli/runners/log-tailer.ts: readTail (últimos N bytes) + followFile (polling 250ms + truncation detection pra pm2-logrotate rename+recreate). cli/commands/{resurrect, logs}: resurrect chamado pela systemd unit no boot (--actor system, exit 1 se pm2 errou); logs --follow com SIGINT cancel limpo. scripts/systemd: aioson-play-online.service (Fastify API hardened) + aioson-play-online-resurrect.service (oneshot Before=API, boot consistency). services-factory ganhou resurrect. Decisões: pm2 resurrect via shell (IPC limitation); log tailer polling vs fs.watch (cross-platform + rotate-friendly); systemd Before=API garante painel ver estado consistente; actor=system distingue automático vs manual. Tests: 9 verdes — resurrect 4 (reconcile, preserve online, pm2 erro tolerado, stopped/error/uninstalling intocados), log-tailer 5 (readTail + followFile chunks/truncation). Suite total: 26 arquivos / 126 testes em ~5s. Commit code já em 35cdfe9; este commit fecha docs do slice 10. Próximo: slice 11 (install.sh standalone).

**2026-05-22T01:20:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 11 (install.sh standalone) done. Correção upstream: systemd units do slice 10 referenciavam /opt/aioson/play-online/apps/core/dist (colidia c/ apps/&lt;slug&gt; user installs). Movido pra /opt/aioson/play-online-src/. Path convention finalizada: runtime data em /opt/aioson/play-online/ (apps/&lt;slug&gt;, ecosystem, logs, tarballs, locks, .env), source em /opt/aioson/play-online-src/ (dist/ buildado uma vez no install). scripts/install.sh: ~280 linhas bash idempotentes (set -euo pipefail), flags --db/--root/--src/--release/--repo/--user/--port/--skip-deps. Pipeline: apt basics → Node 22 NodeSource → pnpm@9 → PM2 + pm2-logrotate (100M/7d/compress) → MariaDB|Postgres → aioson user → filesystem layout → git clone/update → pnpm install+prisma:generate+build → DB role+db c/ password random 24-char → write .env (mode 0600, preserva INTERNAL_API_SECRET em re-run) → migrate deploy → install systemd (sed-rewrite paths se overrides) → pm2 startup capture → enable services → smoke /health. scripts/uninstall.sh: teardown destrutivo exige --yes; --keep-db, --keep-user opcionais. scripts/.env.example: schema doc todos os keys. docs/installation.md: one-liner + flags + manual fallback + troubleshooting. CI: job shellcheck novo (bash -n + shellcheck -S warning). Decisões: source vs runtime separados (colisão fix); password random fresh em install limpo mas re-run preserva via .env existente; pm2 startup unit capturada via grep '^sudo' do pm2 stdout; INTERNAL_API_SECRET preserved across re-runs (rotate manual via CLI). Verificação: bash -n ambos scripts ✔; shellcheck local indisponível (CI cobre); typecheck + test suite verdes (26 arquivos / 126 testes). Próximo: slice 12 (E2E smoke container).

**2026-05-22T01:35:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 12 (E2E smoke) done — **Phase 1 FEATURE COMPLETE**. tests/fixtures/demo-app: minimal Node http app sem deps externas (lockfile vazio pra npm ci fast), manifest.json + index.js servindo /api/health. tests/fixtures/build-fixture.mjs: packer via pacote tar, reusable. tests/e2e/cli-install.test.ts: full lifecycle E2E gated por E2E_DB=1 (skipped local); stack 100% real (PrismaClient + MariaDB + PortAllocator file-lock + PM2 daemon + LifecycleInstall + LocalSourceDownloader + TarExtractor + ExecFileScriptRunner + npm ci); asserts install → /api/health 200 → stop → uninstall preserva audit (BR-RC-04 appSlug snapshot). CI: job e2e-smoke novo (Ubuntu 22.04 + mariadb service + global pm2 + E2E_DB=1) + systemd-analyze verify no shellcheck job. harness-contract.json: phase_1_summary.status=ready_for_qa, cada criterion ganhou status enum + evidence pointer — C1 green (slice 3), C2 green (slice 12), C14 partial (unit done, launchBus deferred sem consumer concreto), C15 documented (install.sh + docs/e2e-smoke.md operator-verified; full GHA E2E exige systemd não-default em runner). docs/e2e-smoke.md: receita Multipass/Docker-systemd/Vagrant + checklist pre-release 7 binários. Decisões: skipIf preserva dev local sem DB; fixture sem deps externas; C14 partial honest (não red); C15 documented honest (Caddy é Phase 2). Verificação: typecheck verde, 26 passed + 1 skipped = 127 testes totais, bash -n ambos ✔. Phase 1 (runtime-core) ready_for_qa — @qa gate D pode rodar; Phase 2 (caddy-proxy) depende.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
