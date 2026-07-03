---
phase: Gate D
created: 2026-06-17
status: resolved
qa_reverified: 2026-07-02
feature: dokploy-inspired-paas
owner: qa
---

# Corrections Plan — Gate D — 2026-06-17

## Context

QA re-verified the @dev security remediation for SF-01/SF-02/SF-03 and found no remaining Critical or High security blockers in those fixes. Gate D is still blocked because several acceptance criteria remain unimplemented or only unit-verified, and live Docker/Git/database/domain/webhook validation cannot run on this host.

## Mandatory corrections

### C-01 — Add failed deployment retry API

File: `apps/core/src/api/routers/deployments.ts`

Problem: AC-dip-015 requires the owner to retry a failed deployment. The queue supports `trigger: 'retry'`, but the router exposes no retry mutation.

Expected fix: Add a protected retry mutation that accepts a failed deployment/service, queues a retry through `DeploymentQueue.runExistingService({ trigger: 'retry' })`, rejects invalid states, writes audit, and adds API tests.

Affected AC: AC-dip-015

### C-02 — Add database log visibility

File: `apps/core/src/api/routers/databases.ts`

Problem: AC-dip-020 requires database logs to be visible in panel/API. No database log endpoint or DTO is present for managed DB services.

Expected fix: Add a bounded, redacted database log read path using the Docker runner or a database log service, expose it through a protected API route, and add tests for redaction and not-found behavior.

Affected AC: AC-dip-020

### C-03 — Implement cleanup dry-run and active-volume protection

File: `apps/core/src/api/routers/databases.ts`

Problem: AC-dip-026 and AC-dip-027 require a Docker cleanup dry-run with expected impact and a guarantee that active service volumes cannot be deleted. Current `destructiveAction(action='cleanup')` is not a dry-run workflow and does not model host cleanup impact.

Expected fix: Add a maintenance/cleanup route or service with explicit dry-run output, active volume discovery/protection, execution audit, and tests proving active volumes are excluded.

Affected AC: AC-dip-026, AC-dip-027

### C-04 — Add resource warning surface

File: `apps/core/src/api/routers/runtimes.ts`

Problem: AC-dip-028 requires low disk or high resource warnings to surface in panel/API. `ResourceSnapshot` is listed in the spec, but no implemented route/test was found for collecting or surfacing warnings.

Expected fix: Add bounded resource snapshot/warning API behavior or explicitly defer the AC in requirements/spec before Gate D. Include tests for low disk/high resource status.

Affected AC: AC-dip-028

### C-05 — Align certificate status vocabulary

File: `packages/shared/src/paas/status.ts`

Problem: AC-dip-022 requires certificate state values `pending`, `active`, `failed`, `retrying`, or `http_only`. The shared status vocabulary exposes `removed` instead of `http_only`.

Expected fix: Align shared statuses, DTO serialization, Prisma enum/migrations and tests with the requirement, or update the requirement/spec through the owning workflow if `removed` is intentional.

Affected AC: AC-dip-022

### C-06 — Run live fixture validation on a suitable host

File: `.aioson/plans/dokploy-inspired-paas/harness-contract.json`

Problem: C4-C15 and several ACs have unit/API evidence only. This host cannot run Docker or real provider migrations: Docker daemon is unavailable, MySQL/MariaDB/Postgres clients are missing, DB env vars are unset, and no local listeners exist on 3306/5432.

Expected fix: On a host with Docker and real MySQL/MariaDB/Postgres providers, run live Git/Docker/database/domain/webhook fixtures and provider migrations. Record evidence in `spec-dokploy-inspired-paas.md` and the harness contract.

Affected AC: AC-dip-002, AC-dip-005, AC-dip-006, AC-dip-007, AC-dip-009, AC-dip-014, AC-dip-016, AC-dip-017, AC-dip-019, AC-dip-021, AC-dip-023

### C-07 — Annotate tests with acceptance-criteria IDs (added by QA 2026-07-02)

File: `apps/core/tests/**`, `packages/shared/tests/**`

Problem: `aioson ac:test-audit . --feature=dokploy-inspired-paas` returns BLOCKED — zero test files reference `AC-dip-*` IDs, so the AC→test floor cannot close Gate D even though 423 core + 20 shared tests pass. The tests exist; the attribution does not.

Expected fix: Add the AC IDs each test proves to its describe/it title (or an adjacent comment), covering all 36 ACs (`AC-dip-001..028`, `AC-dip-PM-01..08`). For ACs with no exercising test after mapping, route to @tester instead of writing throwaway assertions. Re-run `aioson ac:test-audit . --feature=dokploy-inspired-paas` until PASS.

Affected AC: all (deterministic gate attribution)

## Optional corrections

### O-01 — Add Attack Surface Map to requirements

File: `.aioson/context/requirements-dokploy-inspired-paas.md`

Problem: `aioson security:audit` reported no explicit Attack Surface Map section.

Expected fix: Add an analyst-owned Attack Surface Map so ownership/IDOR/security coverage can be audited from requirements without relying only on pentester output.

Affected control: SEC-SBD-03

### O-02 — Resolve audit actor identity design

File: `apps/core/src/api/trpc.ts`

Problem: SF-04 remains open and architect-owned. PaaS audit actor identity is still supplied by request input rather than authenticated context.

Expected fix: @architect should decide whether to derive actor identity from server-side context or constrain it to a typed actor/provenance model before @dev changes API contracts.

Affected finding: SF-dokploy-inspired-paas-04

**Architect decision — 2026-07-03:** decided (see `architecture.md § SF-04`). `ctx.actor` derived from transport: `x-actor-user` header injected only by the panel's central server-side client from the session; `kind` (panel/cli/system/webhook) fixed server-side per call path; PaaS schemas drop input `actorUserId`; PaaS mutations reject missing attribution; audit metadata gains `actor_kind`/`actor_transport`. Implementation is @dev's next Docker-free slice.

## Dev update — 2026-06-17

Status: C-01 through C-05 applied with unit/API evidence. C-06 remains blocked by the local host environment and must run on a Docker/DB-capable machine.

- C-01 done: `deployments.retryFailed` retries only failed deployment jobs, uses `DeploymentQueue.runExistingService({ trigger: 'retry' })`, rejects invalid states and writes audit.
- C-02 done: `databases.logs` exposes bounded Docker log reads with shared redaction and not-found/precondition handling.
- C-03 done: `databases.cleanupVolumes` provides dry-run impact, active DB volume protection and audited execution that removes only orphaned prefixed volumes.
- C-04 done: `runtimes.resourceSnapshot` exposes Docker disk/container CPU/memory warning data through a protected API route.
- C-05 done: PaaS certificate vocabulary now uses `pending | active | failed | retrying | http_only` in shared status, DTO/schema usage, Prisma schemas and provider migrations.
- C-06 blocked: Docker daemon and real MySQL/MariaDB/PostgreSQL environments are still unavailable on this host.

Verification:

- Red run: new Gate D correction tests failed before implementation because the routes/status did not exist.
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
- `aioson feature:sweep . --dry-run --json` passed with `pending=[]` and `archived=[]`.

## Dev update — 2026-07-02 (C-07)

Status: C-07 applied. `aioson ac:test-audit . --feature=dokploy-inspired-paas` now reports 35/36 covered; only AC-dip-009 remains missing — genuinely live-dependent (Nixpacks fixture matrix needs Docker), routed to @tester + C-06 per QA instruction instead of a throwaway assert.

- Annotated existing tests with the AC IDs they prove across: `tests/api/paas-routers.test.ts`, `tests/api/paas-gate-d-corrections.test.ts`, `tests/docker/runtime-checks.test.ts`, `tests/deploy-queue/{queue,webhook-auth,log-writer}.test.ts`, `tests/database-services/provisioner.test.ts`, `tests/lifecycle/qa-regression.test.ts`, `tests/caddy/proxy-qa-regression.test.ts`, `packages/shared/tests/paas/status.test.ts`.
- NEW real test — AC-dip-023: `domains.bindDocker` route-post failure does not persist a `DomainBinding` (no orphan active state), in `tests/api/paas-routers.test.ts`.
- NEW real test file — AC-dip-005/PM-03: `tests/migrations/paas-backfill-contract.test.ts` (6 tests) asserts both provider migration sets backfill apps→services preserving `app_id`, keep idempotence guards, and contain zero destructive statements against legacy app tables.

Verification (2026-07-02):
- `pnpm --filter @aioson-play-online/core typecheck` PASS.
- `pnpm --filter @aioson-play-online/core test` PASS — 61 files / 430 tests, 7 skipped.
- `pnpm --filter @aioson-play-online/shared test` PASS — 20 tests.
- `aioson ac:test-audit . --feature=dokploy-inspired-paas` — 35/36 covered; BLOCKED only on AC-dip-009 (live).

## QA re-verification — 2026-07-02

**C-01..C-05: VERIFIED FIXED** with first-hand evidence (code inspection + fresh full-suite run):

- C-01 ✔ `deployments.retryFailed` (`apps/core/src/api/routers/deployments.ts:182`)
- C-02 ✔ `databases.logs` (`apps/core/src/api/routers/databases.ts:85`)
- C-03 ✔ `databases.cleanupVolumes` (`apps/core/src/api/routers/databases.ts:114`)
- C-04 ✔ `runtimes.resourceSnapshot` (`apps/core/src/api/routers/runtimes.ts:29`)
- C-05 ✔ `http_only` vocabulary (`apps/core/src/api/routers/domains.ts:112` + shared status test)
- Fresh runs: shared typecheck + 20 tests PASS; core typecheck + build PASS; core suite 423 passed / 7 skipped (includes `paas-routers` 35 + `paas-gate-d-corrections` 7).

**C-06: still blocked** — Docker daemon unavailable on this host, no 3306/5432 listeners. Requires Docker-capable host (target VPS is the natural candidate).

**New: C-07 (mandatory)** — AC→test annotation gap; `ac:test-audit` BLOCKED with all 36 ACs unmapped.

**Also noted:** `aioson security:audit` CLI crashes (exit 1, `localeCompare`) though the artifact regenerates validly; SF-04 marked `fixed` in the artifact but `apps/core/src/api/trpc.ts` is unchanged — QA treats SF-04 as open (O-02, architect-owned).

Full report: `.aioson/context/qa-report-dokploy-inspired-paas.md` (2026-07-02).
