---
agent: qa
feature: dokploy-inspired-paas
date: 2026-07-02
gate: D
verdict: blocked
classification: MEDIUM
corrections_plan: .aioson/plans/dokploy-inspired-paas/corrections-2026-06-17.md
previous_report: 2026-06-17 (blocked)
---

# QA Report — Dokploy-Inspired PaaS — 2026-07-02 (re-verification)

⚠ [bootstrap] coverage 0/4. Findings may miss recently-landed context — recommend `/aioson:agent:discover` before next broad review.

## Verdict

Gate D: **blocked** — only environment-bound evidence remains.

**C-01 through C-05 re-verified as FIXED** (code inspection + full suite, 2026-07-02). **C-07 re-verified as FIXED** same day: @dev annotated AC IDs across 10 test files and added 2 real tests — AC-dip-023 (Caddy route-post failure persists no orphan `DomainBinding`) and AC-dip-005 (migration 0008 backfill contract, both providers, 6 tests). QA re-ran first-hand: `ac:test-audit` now reports **35/36 covered**; core suite 430 passed / 7 skipped; shared 20 passed; typecheck clean.

Gate D remains blocked on a single evidence class:

1. **C-06 — live runtime evidence** (Docker/Git/DB/domain/webhook on a real host). Docker daemon unavailable on this host, no 3306/5432 listeners. The only missing AC, **AC-dip-009** (priority fixture matrix Next.js/Laravel/Node/Python/static), is part of this same class — it needs Nixpacks + Docker on real fixtures; routed to @tester to author as E2E-gated tests during C-06.

## Corrections re-verification (C-01..C-05)

| Correction | Status | First-hand evidence (2026-07-02) |
|---|---|---|
| C-01 retry API | ✅ Fixed | `deployments.retryFailed` at `apps/core/src/api/routers/deployments.ts:182`; covered in `tests/api/paas-gate-d-corrections.test.ts` (7 tests PASS) |
| C-02 DB logs | ✅ Fixed | `databases.logs` at `apps/core/src/api/routers/databases.ts:85`; bounded + redacted; tests PASS |
| C-03 cleanup dry-run + active-volume protection | ✅ Fixed | `databases.cleanupVolumes` at `apps/core/src/api/routers/databases.ts:114`; dry-run impact + orphan-only removal; tests PASS |
| C-04 resource warnings | ✅ Fixed | `runtimes.resourceSnapshot` at `apps/core/src/api/routers/runtimes.ts:29`; tests PASS |
| C-05 `http_only` vocabulary | ✅ Fixed | `apps/core/src/api/routers/domains.ts:112` uses `pending\|active\|failed\|retrying\|http_only`; `packages/shared` status test PASS |

## AC coverage (delta vs 2026-06-17)

| AC | Status | Evidence |
|---|---|---|
| AC-dip-001 | Partial | Legacy PM2/Caddy regression suites pass inside full core run; live regression rerun pending with C-06. |
| AC-dip-002 | Partial | Fake-runner tests pass; live daemon check failed again this session. |
| AC-dip-003 | Covered | Schema/API tests. |
| AC-dip-004 | Covered | Schema/API tests. |
| AC-dip-005 | Partial | Schemas validate (MySQL + Postgres); provider migrations not applied to live DBs. |
| AC-dip-006 | Partial | API tests; live fixture deploy pending. |
| AC-dip-007 | Partial | SSRF regressions covered; live Git fixture pending. |
| AC-dip-008 | Covered | `auto` and `dockerfile` build types covered. |
| AC-dip-009 | Missing | Priority fixture matrix (Next.js/Laravel/Node/Python/static) not run — live-dependent (C-06). |
| AC-dip-010 | Partial | Log persistence/redaction unit evidence; live streaming pending. |
| AC-dip-011 | Covered | API tests. |
| AC-dip-012 | Covered | Webhook valid/invalid paths covered. |
| AC-dip-013 | Covered | Per-service concurrency conflict covered. |
| AC-dip-014 | Partial | Status restoration covered with fake runner; live preservation pending. |
| AC-dip-015 | Covered | **C-01 verified** — `deployments.retryFailed` + API tests. |
| AC-dip-016 | Partial | Fake-runner provisioning; live pending. |
| AC-dip-017 | Partial | Fake-runner provisioning; live pending. |
| AC-dip-018 | Covered | No public `-p` binding; `publicPort: null` persisted. |
| AC-dip-019 | Partial | Hostname binding persisted; live app-to-DB connection pending. |
| AC-dip-020 | Covered | **C-02 verified** — `databases.logs` bounded + redacted. |
| AC-dip-021 | Partial | Fake Caddy admin; live route pending. |
| AC-dip-022 | Covered | **C-05 verified** — `http_only` in shared vocabulary, DTOs, Prisma schemas/migrations. |
| AC-dip-023 | Partial | Row created after `postRoute`; live proxy failure behavior pending. |
| AC-dip-024 | Covered | Backup success/failure records covered. |
| AC-dip-025 | Covered | Destructive confirmation + audit covered. |
| AC-dip-026 | Covered | **C-03 verified** — dry-run with impact preview. |
| AC-dip-027 | Covered | **C-03 verified** — active-volume protection proven by tests. |
| AC-dip-028 | Covered | **C-04 verified** — resource snapshot/warning API. |

## Findings

### Critical

None.

### High

**[H-01] Gate D live fixture evidence is missing (carried over — C-06)**

File: `.aioson/plans/dokploy-inspired-paas/harness-contract.json`

Risk: Core PaaS flows have unit/API evidence only; the Runtime smoke gate forbids PASS on mocked evidence for a runtime feature.

Fix: Run live fixtures + provider migrations on a Docker-capable host (VPS candidate) and record evidence in `spec-dokploy-inspired-paas.md` and the harness contract. Environment blocker, not a code defect.

**[H-03] No test references acceptance-criteria IDs — RESOLVED 2026-07-02**

C-07 applied by @dev and re-verified by QA first-hand: `ac:test-audit` reports 35/36 covered (was 0/36). The single remaining AC, AC-dip-009, is live-fixture-dependent and folds into H-01/C-06 with @tester authorship. New real tests verified: AC-dip-023 orphan-route guard (`tests/api/paas-routers.test.ts`, 36 tests PASS) and AC-dip-005 backfill contract (`tests/migrations/paas-backfill-contract.test.ts`, 6 tests PASS across both providers, asserting backfill presence, idempotence guards and zero destructive statements).

### Medium

**[M-02] Attack Surface Map missing from requirements (carried over)**

File: `.aioson/context/requirements-dokploy-inspired-paas.md` — owner @analyst. `security:audit` artifact keeps SEC-SBD-03 open, gate `review`.

**[M-03] SF-04 audit actor identity — RESOLVED 2026-07-03**

@architect decided (architecture.md § SF-04) and @dev implemented: `ctx.actor` derived from transport, `x-actor-user` header injected by the panel's server-side client from the session, PaaS input schemas no longer accept body `actorUserId`, mutations without attribution are rejected (BAD_REQUEST), audit metadata gains `actor_kind`/`actor_transport`, webhook deploys audit as `webhook:<endpointId>`. QA re-verified first-hand 2026-07-03: SF-04 regression tests pass (forged body attribution discarded; unattributed mutation rejected) inside the 38-test `paas-routers` suite. SF-04 is **fixed and QA-validated**. Committed in `88971d7`.

**[M-04] DNS rebinding protection remains a pre-live-clone requirement (carried over)**

File: `apps/core/src/git-sources/generic-git-adapter.ts:73` — acceptable only while no live clone/fetch worker runs; must land before C-06 live Git fixtures.

**[M-05] `aioson security:audit` CLI crashes (new — tooling)**

Command: `aioson security:audit . --slug=dokploy-inspired-paas` → exit 1, `Cannot read properties of undefined (reading 'localeCompare')`.

Risk: The audit artifact was still generated (2026-07-03T02:33Z) and is valid JSON with the required review contract, so this session used the artifact directly. But a crashing gate command is fallback evidence, not a green audit — and it will bite the next agent.

Fix: framework-level (aioson CLI); report upstream. Not a feature defect.

## Security findings

| Finding | QA status |
|---|---|
| SF-dokploy-inspired-paas-01 | Fixed and QA-validated (2026-06-17). |
| SF-dokploy-inspired-paas-02 | Fixed for literal host/IP forms; DNS pinning residual before live clone/fetch (M-04). |
| SF-dokploy-inspired-paas-03 | Fixed and QA-validated (2026-06-17). |
| SF-dokploy-inspired-paas-04 | **Fixed and QA-validated (2026-07-03)** — transport-derived actor provenance implemented + regression tests (M-03 resolved). |
| security-audit-SEC-SBD-03-56cd88 | Open, Medium, analyst-owned (M-02). |

## Verification (fresh, 2026-07-02)

- `aioson memory:status .` → Bootstrap 0/4 (warning surfaced above).
- Docker daemon → unavailable (`dockerDesktopLinuxEngine` pipe missing); no listeners on 3306/5432.
- `pnpm --filter @aioson-play-online/shared typecheck` → PASS.
- `pnpm --filter @aioson-play-online/shared test` → PASS (2 files / 20 tests, includes `tests/paas/status.test.ts`).
- `pnpm --filter @aioson-play-online/core typecheck` → PASS.
- `pnpm --filter @aioson-play-online/core build` → PASS.
- `pnpm --filter @aioson-play-online/core test` → PASS — 60 files / **423 tests passed, 7 skipped** (skips are pre-existing E2E gates). Includes `tests/api/paas-routers.test.ts` (35) and `tests/api/paas-gate-d-corrections.test.ts` (7).
- Full log: scratchpad `core-test-run.log` (session-local).
- `aioson security:audit . --slug=dokploy-inspired-paas` → **exit 1 (CLI crash)**; artifact regenerated and read manually (M-05).
- `aioson ac:test-audit . --feature=dokploy-inspired-paas` → **BLOCKED** — all 36 ACs unmapped (H-03).

## Environment blockers (unchanged from 2026-06-17)

- Docker Desktop daemon pipe unavailable; `mysql`/`mariadb`/`psql` not installed; DB env vars unset; no local 3306/5432 listeners.

## Recommended next agents

- `@dev` — apply C-07 (AC→test annotations) from the corrections plan; mechanical, unblocks the deterministic gate.
- `@architect` — resolve SF-04 actor provenance (O-02) before further API contract changes.
- `@analyst` — add Attack Surface Map to requirements (O-01 / M-02).
- **Live validation (C-06)** — provision a Docker-capable host (the target VPS is the natural candidate) and run live fixtures; this is the only remaining evidence class after C-07.
- `@validator` — after C-06 + C-07, run the harness contract binary gate before `feature:close`.

## Summary

0 Critical, 1 High (H-01 live evidence / C-06), 3 Medium, 0 Low. `ac:test-audit`: 35/36 ACs with test evidence (AC-dip-009 live-only, → @tester). C-01..C-05, C-07 and SF-04 (M-03): all verified fixed. Remaining Gate D blockers are exclusively environment-bound (Docker-capable host / C-06) plus one agent-owned residual (Attack Surface Map @analyst). Partial live evidence already collected locally on 2026-07-03: 13 MySQL migrations applied + idempotent with backfill verified, API boot, panel dev-login end-to-end.
