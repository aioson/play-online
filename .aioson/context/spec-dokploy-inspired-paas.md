---
feature: dokploy-inspired-paas
status: in_progress
spec_version: 4
started: 2026-06-03
last_agent: qa
last_session: 2026-07-02
session_result: completed
phase_gates:
  requirements: approved
  design: approved
  plan: approved
gate_requirements: approved
gate_design: approved
gate_plan: approved
last_checkpoint: "2026-07-03: SF-04 IMPLEMENTADO (ctx.actor por transporte, x-actor-user da sessão, schemas PaaS sem actorUserId, 2 regressões) — @qa re-verificar e fechar. Boot da API corrigido (server-boot.ts, bug systemd no-op) e VERIFICADO runtime local: MySQL Laragon com 13 migrations aplicadas+idempotentes (2 bugs live corrigidos: pasta prisma/migrations dessincronizada; identificador >64 chars na 0010), API /health ok na 5182, painel dev-login→/apps end-to-end com Installation+OwnerSession reais, portal SSO-guarded na 3100. Core 432 testes/typecheck PASS. Restam: @qa re-verify SF-04; UI PaaS no painel; C-06 live Docker (VPS); AC-dip-009 (@tester); Attack Surface Map (@analyst); residual: script deploy postgres aponta pasta default."
---

# Spec — Dokploy-Inspired PaaS

## What was built

### UI PaaS — slice 1: área Projects — 2026-07-03

- `apps/panel/lib/paas-data.ts` — leituras via API interna (`projects.list`, `services.listByEnvironment`), nunca Prisma direto (contrato PaaS/SF-04).
- `apps/panel/lib/paas-actions.ts` — `createProjectAction` (server action): valida com `paasSlugSchema`/`paasNameSchema` do shared, chama `projects.create`, mapeia CONFLICT→`slug_taken`, revalida e redireciona com banner.
- `apps/panel/app/(panel)/projects/page.tsx` — lista Project → env default → Services (status pills com tons operacionais), form de criação nativo (details/summary, sem JS obrigatório), banners de erro/sucesso via searchParams, empty states.
- Sidebar ganha item "Projetos"; i18n completo pt-BR + en (namespace `projects`).
- Testes: `apps/panel/tests/lib/paas-actions.test.ts` — 5 testes (happy path, **SF-04: body nunca contém actorUserId**, slug inválido não chama API, CONFLICT→slug_taken, falha genérica).
- **Runtime smoke real**: projeto `demo-loja` criado via API (com `x-actor-user`) contra o MySQL local e renderizado na página `/projects` autenticada (dev-login). Panel typecheck PASS; suite panel 69 testes PASS.
- Próximas slices UI: Create Service (Application GitHub/Git + Database gerenciado), deploy history + logs, domínios Docker, manutenção/backups.

### SF-04 + local runtime slice — 2026-07-03

- **SF-04 implementado** (design em `architecture.md § SF-04`):
  - `packages/shared/src/paas/schema.ts` — `actorUserId` removido dos 13 input schemas PaaS; novos `PAAS_ACTOR_KINDS`/`paasActorKindSchema`/`paasActorUserIdSchema`.
  - `apps/core/src/api/trpc.ts` — `Context.actor` (`ActorState`), `requireActorUserId()` (BAD_REQUEST sem atribuição) e `actorAuditMetadata()`.
  - `apps/core/src/api/context.ts` — header `x-actor-user` (validado por Zod) → `ctx.actor { kind: 'panel', userId }`.
  - Routers `projects`/`services`/`runtimes`/`domains`/`databases`/`deployments` — ator vem de `ctx`, nunca do body; audit metadata ganha `actor_kind`/`actor_transport`; webhook deploy audita `webhook:<endpointId>` com `actor_kind: 'webhook'`.
  - `apps/panel/lib/internal-api.ts` — injeta `x-actor-user: session:<sessionId>` da sessão iron-session server-side (resolvível 1:1 via `owner_sessions`).
  - Testes: `makeCtx` com actor; 2 regressões novas (mutation sem atribuição → BAD_REQUEST; body `actorUserId` forjado é descartado e audit registra o ator do transporte).
- **Bug de boot da API corrigido**: `dist/api/server.js` só exportava `startApiServer` — systemd/install.sh subiam um processo no-op. Novo entry `apps/core/src/api/server-boot.ts` (resolve root → `.env` → `buildCliServices` → Fastify + retention cron + graceful shutdown); systemd unit atualizado; `CliConfig.internalApiPort` novo (INTERNAL_API_PORT respeitado). Verificado em runtime local: `/health` → `{"ok":true}`, tRPC 401 sem secret.
- **Migrations PaaS aplicadas em MySQL real pela primeira vez** (Laragon MySQL 8.4, local): expostos e corrigidos 2 defeitos que o CI mascarava:
  1. `prisma/migrations/` (pasta que o `prisma migrate deploy` realmente usa) estava dessincronizada de `migrations-mysql/` — faltavam 0008-0013; sincronizada.
  2. Identificador >64 chars em `0010` (`service_network_bindings_application_service_id_database_service_id_key`) → renomeado `service_network_bindings_app_db_key` no schema (`@@unique(map:)`) e nos 3 sets de migration. Deploy 13/13 OK + idempotente (2ª rodada no-op); backfill 0008 verificado live (project `default`, runtime_states pm2/docker).
- **Residual novo:** o script `prisma:migrate:deploy:postgres` aponta para a pasta default `prisma/migrations` (lock provider mysql) — o set `migrations-postgresql/` não é aplicado por ele; canonicalização das pastas de migration por provider precisa de follow-up antes do C-06 Postgres.

- Verificação (2026-07-03): `pnpm typecheck` (workspace-wide) PASS; core 432 testes / 7 skipped PASS; shared 20 PASS.

- Lane 1 foundation:
  - Docker CLI adapter and runtime health checker under `apps/core/src/docker/**`.
  - Runtime health covers daemon, socket permissions, internal network, volume root and proxy reachability.
  - Protected `runtimes` tRPC router with `dockerHealth` and `enableDocker`.
  - Docker runtime enablement is audited with `docker_runtime_enable`.
- Lane 2 foundation:
  - Shared PaaS Zod schemas, DTOs and status vocabulary under `packages/shared/src/paas/**`.
  - Prisma models for `Project`, `Environment`, `Service`, `RuntimeState` and `RuntimeHealthCheck`.
  - Provider-aware migrations under `apps/core/prisma/migrations-mysql/**` and `apps/core/prisma/migrations-postgresql/**`.
  - Project and service repositories/services plus protected `projects` and `services` tRPC routers.
  - Project/service mutations require `actorUserId` and audit `paas_project_create` / `paas_service_create`.
- Lane 3 generic Git deploy backend slice:
  - Shared PaaS schemas/DTOs for GitHub deploy, generic Git deploy, build type, deployment status, trigger and log streams.
  - Prisma models and provider-aware migrations for `GitRepositorySource`, `BuildConfig`, `DeploymentJob` and `DeploymentLogLine`.
  - Git source adapters for GitHub and generic Git URL inputs, including credential rejection and internal-host rejection across `https://`, `ssh://` and scp-like `git@` forms.
  - Build plan adapters for `auto` and `dockerfile` modes.
  - `DeploymentQueue` creates Docker application services, persists source/build/deploy records, writes logs and records image/container references.
  - Protected `deployments` tRPC router with `createFromGitHub`, `createFromGenericGit` and `listByService`.
- Managed database backend slice:
  - Shared PaaS schemas/DTOs for managed database creation and service-to-database binding.
  - Prisma models and provider-aware migrations for `DatabaseService`, `DatabaseCredential` and `ServiceNetworkBinding`.
  - `ManagedDatabaseProvisioner` creates Docker volumes/containers for Postgres, MySQL and MariaDB on the internal Play Online network.
  - Managed database credentials are encrypted with AES-256-GCM using `INTERNAL_API_SECRET`-derived key material before persistence.
  - Protected `databases` tRPC router creates managed databases and records app-to-database internal hostname bindings without public port exposure.
- Docker domain/proxy backend slice:
  - Shared PaaS schemas/DTOs for Docker domain binding and certificate state vocabulary.
  - Prisma models and provider-aware migrations for `DomainBinding` and `CertificateState`.
  - Caddy route builder can now build Docker-service reverse proxy routes to `containerRef:targetPort`.
  - Protected `domains.bindDocker` tRPC router validates Docker application services, requires a succeeded deployment with `containerRef`, rejects hostname collisions against legacy `AppDomain` and service `DomainBinding`, posts the Caddy route and persists certificate state as `pending`.
- Webhook/deploy safety backend slice:
  - Shared PaaS schema for signed webhook deploy trigger payloads.
  - Prisma models and provider-aware migrations for `WebhookEndpoint` and `WebhookEvent`.
  - Webhook secrets reuse AES-256-GCM encrypted secret storage and are verified with HMAC-SHA256 before queueing.
  - Webhook delivery dedupe checks `webhookEndpointId + deliveryId` before event/job creation and returns a stable conflict for duplicates.
  - `DeploymentQueue.runExistingService` blocks concurrent running jobs per service and restores the previous service status when Docker/build execution fails.
  - Protected `deployments.triggerWebhook` records rejected, accepted and queued webhook events and audits webhook deploy outcomes.
- Ops safety/backups backend slice:
  - Shared PaaS schemas/DTOs for destructive database actions and manual backup jobs.
  - Prisma model and provider-aware migrations for `BackupJob`, plus backup/destructive audit action vocabulary.
  - Protected `databases.destructiveAction` requires exact high-friction confirmation text before delete/reset/cleanup, records failed/success audit entries and updates service status.
  - Protected `databases.backup` creates visible running/succeeded/failed backup job records and returns artifact path or explicit failure detail.
- Gate D corrections backend slice:
  - Protected `deployments.retryFailed` retries only failed deployment jobs through `DeploymentQueue.runExistingService({ trigger: 'retry' })`, rejects invalid states and writes audit evidence.
  - Protected `databases.logs` reads bounded Docker logs for managed database containers and redacts secret-like values before returning API DTOs.
  - Protected `databases.cleanupVolumes` provides dry-run impact, active DB volume protection and audited execution that removes only orphaned `aioson-db-` volumes.
  - Protected `runtimes.resourceSnapshot` exposes Docker disk usage and container CPU/memory warning data.
  - PaaS certificate status vocabulary now includes `http_only` instead of `removed`; soft-delete remains represented by `DomainBinding.removedAt`.

## Entities added

- Project
- Environment
- Service
- RuntimeState
- RuntimeHealthCheck
- GitProviderConnection
- GitRepositorySource
- BuildConfig
- DeploymentJob
- DeploymentLogLine
- WebhookEndpoint
- WebhookEvent
- DatabaseService
- DatabaseCredential
- ServiceNetworkBinding
- DomainBinding
- CertificateState
- BackupDestination
- BackupJob
- MaintenanceTask
- ResourceSnapshot
- DestructiveActionToken

## Key decisions

- 2026-06-03 — Classification MEDIUM — 3+ user types, 3+ integrations, complex operational rules.
- 2026-06-03 — Gate A approved — Requirements mapped from PRD, Sheldon plan and harness contract.
- 2026-06-03 — AIOSON-first hybrid PaaS — Preserve PM2/Caddy for existing apps while adding Docker for generic apps/databases.
- 2026-06-03 — No full Dokploy parity in MVP — Templates, multi-server, API/CLI/MCP and RBAC remain deferred unless rescoped.
- 2026-06-03 — Gate B approved — Architecture chooses explicit Docker enablement, Caddy as the only public proxy, Nixpacks-first auto builds, Dockerfile fallback, Postgres + MariaDB/MySQL managed databases, per-service deploy serialization and manual backup posture.
- 2026-06-03 — Orchestration initialized — 3 foundation-first lanes created in `.aioson/context/parallel/`: lane-1 Docker runtime foundation, lane-2 Project/Environment/Service taxonomy, lane-3 deploy/database/domain/ops after lane-1 and lane-2 contracts.
- 2026-06-03 — Runtime health uses a thin Docker CLI runner — reason: keeps Docker socket out of panel/API callers and makes daemon/socket/network failures testable with a fake runner.
- 2026-06-03 — PaaS taxonomy keeps BigInt Prisma IDs — reason: matches existing schema conventions and avoids a repo-wide UUID migration.
- 2026-06-03 — Existing AIOSON apps are represented by `Service` rows linked through optional `Service.appId` — reason: preserves App/AppDomain/AppPort/AppRuntime data while allowing Project/Environment grouping.
- 2026-06-03 — Lane 3 deploy persistence is separate from existing `deployRouter` — reason: keeps legacy AIOSON app deploy behavior intact while generic Docker apps use `deploymentsRouter` and `Service` taxonomy.
- 2026-06-03 — Generic Git HTTPS URLs reject localhost/private development hosts at adapter boundary — reason: server-side clone/build surfaces need SSRF-oriented guardrails before live Git execution.
- 2026-06-03 — Managed database services never publish host ports by default — reason: C8 requires private-by-default databases, so app connectivity goes through Docker network aliases and `service_network_bindings`.
- 2026-06-03 — Managed database credentials use the OwnerSession-style AES-256-GCM posture with a database-specific HKDF context — reason: DB dumps must not expose primary database passwords without `INTERNAL_API_SECRET`.
- 2026-06-03 — Docker service domains use separate `DomainBinding`/`CertificateState` records instead of legacy `AppDomain` — reason: `AppDomain` is tied to `App`, while generic Docker services live under `Service`; collision checks still consult both stores.
- 2026-06-03 — Webhook deploy uses encrypted shared secrets plus HMAC-SHA256 instead of trusting payload source fields — reason: C11 requires source authenticity before queueing and avoids logging or storing plaintext webhook secrets.
- 2026-06-03 — Failed redeploys restore the previous service status instead of marking healthy services failed — reason: C13 requires the prior healthy runtime/route posture to remain active when a new build fails.
- 2026-06-03 — Manual database backup exposes job state even on failure — reason: C15 requires a visible operational result, so backup failure is persisted as a failed `BackupJob` instead of only throwing.
- 2026-06-17 — Generic Git URL validation moved to a normalized host guard across HTTPS, SSH URL and scp-like forms — reason: server-side clone/build paths must reject credentials and internal targets before repository URLs can be persisted.
- 2026-06-17 — Webhook replay handling returns `CONFLICT` before creating events or jobs for duplicate `deliveryId` values — reason: keeps provider retries explicit and prevents duplicate delivery from reaching queue mutation.
- 2026-06-17 — Failed deployment retry is keyed by failed `DeploymentJob` instead of free-form service/commit input — reason: retry must be constrained to a durable failed record and reuse the original commit SHA.
- 2026-06-17 — Managed database log reads use Docker `logs --tail` plus the deployment log redactor — reason: operational visibility must not leak tokens, passwords or bearer credentials.
- 2026-06-17 — Host cleanup is a separate dry-run-capable volume workflow — reason: active managed database volumes must be protected independently of destructive database reset/delete actions.
- 2026-06-17 — Resource warnings are surfaced from Docker `system df` and `stats` output — reason: Gate D needs a protected API warning surface even while live host disk validation remains environment-bound.
- 2026-06-17 — PaaS certificate fallback status is `http_only`; removal state remains `removedAt` — reason: AC-dip-022 requires an HTTP-only fallback status and should not conflate certificate state with soft deletion.
- 2026-07-03 — SF-04 resolved by @architect: PaaS audit actor derives from transport (`ctx.actor` — `x-actor-user` header injected by the panel's server-side client from the session; `kind` panel/cli/system/webhook fixed server-side per call path). PaaS input schemas drop `actorUserId`; PaaS mutations reject missing attribution; audit metadata gains `actor_kind`/`actor_transport`. Legacy routers keep input `actorUserId` (deprecation note). See `architecture.md § SF-04`.

## Edge cases handled

See `.aioson/context/requirements-dokploy-inspired-paas.md` section `## Edge Cases`.

Key categories:
- Docker runtime unavailable or unhealthy.
- Existing App records requiring safe migration.
- Git provider and build failures.
- Webhook replay/concurrency.
- Database provisioning and secret handling failures.
- DNS/certificate/proxy failures.
- Backup and cleanup safety failures.

## Dependencies

- Reads:
  - Existing App/AppDomain/AppRuntime/AppPort data
  - Existing owner session/auth state
  - Existing DeployLog or equivalent deploy history
  - Existing Caddy/CertJob state
  - Existing GitHubConnection where reused
- Writes:
  - Project/Environment/Service taxonomy
  - RuntimeState/RuntimeHealthCheck
  - Git/deploy/build records
  - Database service/credential/network records
  - Domain/certificate adapter records
  - Backup/maintenance/resource/audit records

## Notes

- `@architect` decided Docker install posture, proxy strategy, build system and queue implementation in `.aioson/context/architecture.md`.
- Architecture preserves PM2/Caddy compatibility and avoids leaking provider-specific proxy details into product-level entities.
- `@pm` produced `.aioson/context/implementation-plan-dokploy-inspired-paas.md`; Gate C is approved.
- Harness contract draft: `.aioson/plans/dokploy-inspired-paas/harness-contract.json`.
- Phase plan: `.aioson/plans/dokploy-inspired-paas/manifest.md`.
- `@orchestrator` initialized `.aioson/context/parallel/` and verified `parallel:status`: write scope paths=29, conflicts=0, invalid=0, machine file drift=0.
- Verification:
  - `pnpm --filter @aioson-play-online/shared typecheck` passed.
  - `pnpm --filter @aioson-play-online/shared build` passed.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed with dummy `DATABASE_URL`.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` passed.
  - `pnpm --filter @aioson-play-online/core typecheck` passed.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed after 0009 schema update.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` passed after 0009 schema update.
  - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed: 9 tests.
  - `pnpm --filter @aioson-play-online/core test` passed: 55 files / 362 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core test` passed after lane-3 slice: 55 files / 365 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core build` passed after lane-3 slice.
  - `pnpm --filter @aioson-play-online/shared typecheck` passed after managed database slice.
  - `pnpm --filter @aioson-play-online/shared build` passed after managed database slice.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed after 0010 schema update.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.postgresql.prisma` passed after 0010 schema update.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` passed after 0010 schema update.
  - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed: 12 tests.
  - `pnpm --filter @aioson-play-online/core typecheck` passed after managed database slice.
  - `pnpm --filter @aioson-play-online/core test` passed after managed database slice: 55 files / 368 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core build` passed after managed database slice.
  - `pnpm --filter @aioson-play-online/shared typecheck` passed after Docker domain slice.
  - `pnpm --filter @aioson-play-online/shared build` passed after Docker domain slice.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed after 0011 schema update.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.postgresql.prisma` passed after 0011 schema update.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` passed after 0011 schema update.
  - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed after C10: 14 tests.
  - `pnpm --filter @aioson-play-online/core typecheck` passed after C10.
  - `pnpm --filter @aioson-play-online/core test` passed after C10: 55 files / 370 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core build` passed after C10.
  - `pnpm --filter @aioson-play-online/shared typecheck` passed after C11-C13.
  - `pnpm --filter @aioson-play-online/shared build` passed after C11-C13.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed after 0012 schema update.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.postgresql.prisma` passed after 0012 schema update.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` passed after 0012 schema update.
  - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed after C11-C13: 18 tests.
  - `pnpm --filter @aioson-play-online/core typecheck` passed after C11-C13.
  - `pnpm --filter @aioson-play-online/core test` passed after C11-C13: 55 files / 374 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core build` passed after C11-C13.
  - `pnpm --filter @aioson-play-online/shared typecheck` passed after C14-C15.
  - `pnpm --filter @aioson-play-online/shared build` passed after C14-C15.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed after 0013 schema update.
  - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.postgresql.prisma` passed after 0013 schema update.
  - `pnpm --filter @aioson-play-online/core run prisma:generate` and explicit Prisma generate passed after 0013 schema update.
  - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed after C14-C15: 22 tests.
  - `pnpm --filter @aioson-play-online/core typecheck` passed after C14-C15.
  - `pnpm --filter @aioson-play-online/core test` passed after C14-C15: 55 files / 378 tests, 4 files skipped by existing E2E gates.
  - `pnpm --filter @aioson-play-online/core build` passed after C14-C15.
  - `pnpm --filter @aioson-play-online/core build` passed.
  - `pnpm build` passed globally.
  - `pnpm test` passed globally: shared 19 tests, panel 46 tests, core 362 tests.
  - 2026-06-17 @dev deterministic recheck passed: shared typecheck/build, core typecheck/build, Prisma validate for MySQL and PostgreSQL schemas with dummy provider URLs, Prisma generate, and `paas-routers.test.ts` 22 tests.
  - 2026-06-17 @dev live validation environment check blocked: Docker daemon unavailable, no MySQL/MariaDB/Postgres clients, no DB connection env vars, and no local listeners on 3306/5432.
  - 2026-06-17 @dev security remediation red/green:
    - First targeted run of `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` failed 12 adversarial cases for credentialed/internal Git URLs and duplicate webhook delivery.
    - `pnpm --filter @aioson-play-online/core typecheck` passed after remediation.
    - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts` passed after remediation: 35 tests.
    - `pnpm --filter @aioson-play-online/shared typecheck` passed.
    - `pnpm --filter @aioson-play-online/shared build` passed.
    - `pnpm --filter @aioson-play-online/core build` passed.
    - `pnpm --filter @aioson-play-online/core test -- tests/deploy-queue tests/database-services tests/docker tests/api/paas-routers.test.ts` passed: 62 tests.
    - `aioson feature:sweep . --dry-run --json` passed with no pending/archive work.
  - 2026-06-17 @dev Gate D corrections C-01..C-05:
    - Red run confirmed missing routes/status before implementation: `deployments.retryFailed`, `databases.logs`, `databases.cleanupVolumes`, `runtimes.resourceSnapshot`, and `http_only`.
    - `pnpm --filter @aioson-play-online/shared typecheck` passed.
    - `pnpm --filter @aioson-play-online/shared test -- tests/paas/status.test.ts` passed.
    - `pnpm --filter @aioson-play-online/shared build` passed.
    - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-gate-d-corrections.test.ts` passed: 7 tests.
    - `pnpm --filter @aioson-play-online/core typecheck` passed.
    - `pnpm --filter @aioson-play-online/core test -- tests/api/paas-routers.test.ts tests/api/paas-gate-d-corrections.test.ts` passed: 42 tests.
    - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.prisma` passed with dummy MySQL `DATABASE_URL`.
    - `pnpm --filter @aioson-play-online/core exec prisma validate --schema prisma/schema.postgresql.prisma` passed with dummy PostgreSQL `DATABASE_URL`.
    - `pnpm --filter @aioson-play-online/core run prisma:generate` passed.
    - `pnpm --filter @aioson-play-online/core build` passed.
    - `pnpm --filter @aioson-play-online/core test -- tests/deploy-queue tests/database-services tests/docker tests/api/paas-routers.test.ts tests/api/paas-gate-d-corrections.test.ts` passed: 69 tests.
    - `pnpm --filter @aioson-play-online/core test` passed: 423 tests passed, 7 skipped.
    - `pnpm --filter @aioson-play-online/shared test` passed: 20 tests.
    - `aioson feature:sweep . --dry-run --json` passed with no pending/archive work.
    - Secure-TDD coverage added for invalid retry state, DB log redaction/not-found, active-volume cleanup protection and resource warnings.
- Residual risks:
  - 2026-06-17 @qa Gate D review blocked feature closure:
    - QA report: `.aioson/context/qa-report-dokploy-inspired-paas.md`.
    - Corrections plan: `.aioson/plans/dokploy-inspired-paas/corrections-2026-06-17.md`.
    - SF-01, SF-02 and SF-03 are QA-validated fixed.
    - Blocking gaps remain for live fixture/provider validation, plus @architect SF-04 and @analyst Attack Surface Map ownership.
    - `aioson security:audit . --slug=dokploy-inspired-paas` passed execution but reported missing Attack Surface Map in requirements.
    - `aioson workflow:next . --complete=qa` was blocked by the harness; `aioson harness:validate . --slug=dokploy-inspired-paas` generated `.aioson/plans/dokploy-inspired-paas/validator-prompt.txt` and requires isolated @validator output at `.aioson/plans/dokploy-inspired-paas/last-validator-output.json`.
  - Provider migrations were authored and Prisma schema validated, but not applied against live MySQL/MariaDB or Postgres services in this session.
  - C4-C15 and C-01..C-05 have unit/API evidence with fake Docker/Caddy runners where live host behavior is involved; live Git clone/build/container/database/domain/webhook fixture execution remains pending because local Docker daemon is unavailable in this session.
  - Pentester finding SF-04 remains open and architect-owned: audit actor identity is still supplied by request input instead of authenticated context.
  - Workspace `pnpm typecheck` still fails in unrelated `apps/portal` files (`AppWindow.tsx`, `ShellRoot.tsx`, `sso-session.ts`).
  - `aioson harness:apply-validation . --slug=dokploy-inspired-paas` failed at C4 because the full feature contract includes lane-3 deploy/database/domain/ops criteria not implemented in this slice.

## Session Learnings

- 2026-06-03 — `parallel:assign` can produce generic lane splits without `write_paths`; for MEDIUM implementation, refine status files to a single-line `- write_paths: a, b` format before relying on `parallel:guard`.
- 2026-06-03 — `@aioson-play-online/core` resolves shared package exports through `packages/shared/dist`; after adding shared source exports, build `@aioson-play-online/shared` before core typecheck.

## Session close — 2026-06-03

Agent: @dev
Result: in_progress
Next: run live Git/Docker/database/domain/webhook fixtures for C4-C15, apply provider migrations in real DB environments, then hand off to @pentester/@qa.

## Session close — 2026-06-17

Agent: @dev
Result: completed
Next: @qa re-verify SF-01/SF-02/SF-03 regressions and @architect handle SF-04; live Docker/Git/database/domain/webhook fixture validation remains blocked until Docker and real DB providers are available.

## QA review — 2026-06-17

- Verdict: Gate D blocked.
- Report: `.aioson/context/qa-report-dokploy-inspired-paas.md`.
- Corrections plan: `.aioson/plans/dokploy-inspired-paas/corrections-2026-06-17.md`.
- Security: SF-01/SF-02/SF-03 fixed and QA-validated; SF-04 remains open and architect-owned.
- Verification passed: core/shared typecheck, core/shared build, targeted core tests (35 and 62), Prisma validate for MySQL/PostgreSQL schemas, feature sweep.
- Environment blocker: Docker daemon unavailable, no MySQL/MariaDB/Postgres clients/env/listeners for live provider validation.
- Workflow close attempt: `aioson workflow:next . --complete=qa` blocked with Harness Block; `aioson harness:validate . --slug=dokploy-inspired-paas` generated validator prompt and requires isolated @validator output.

## Session close — 2026-06-17

Agent: @qa
Result: blocked
Next: @dev apply `.aioson/plans/dokploy-inspired-paas/corrections-2026-06-17.md`; @architect resolve SF-04 actor identity; @analyst add Attack Surface Map; run isolated @validator when Gate D evidence is complete; then return to @qa.

## Session close — 2026-06-17

Agent: @dev
Result: completed_with_blockers
Next: @qa re-verify C-01..C-05 correction evidence; run C-06 live fixtures on a host with Docker and real MySQL/MariaDB/PostgreSQL; @architect resolve SF-04; @analyst add Attack Surface Map before final Gate D closure.
