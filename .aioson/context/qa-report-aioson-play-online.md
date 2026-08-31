---
feature: aioson-play-online
agent: qa
reviewed_at: "2026-06-04T04:10:14.7495167-03:00"
scope: "Priority 3 tester review: Docker runtime + managed database tests - H-01 re-verification"
verdict: "PASS"
critical: 0
high: 0
medium: 0
low: 0
---

# QA Report - AIOSON Play Online - 2026-06-04

⚠ [bootstrap] coverage 0/4. Findings may miss recently-landed context - recommend `/aioson:agent:discover` before next review.

## AC coverage

| AC | Description | Status | Evidence |
|---|---|---|---|
| C2 / AC-dip-PM-02 | Docker runtime health reports daemon, internal network and volume root status. | Covered with unit evidence | `apps/core/tests/docker/runtime-checks.test.ts` verifies healthy, missing daemon, unhealthy socket/network, redaction, network inspect/reuse/create/failure. |
| C6 | Managed Postgres DB is created with encrypted credentials and persistent volume. | Covered with unit evidence | Creation path, encrypted credential persistence, no public port, and persistence-failure Docker cleanup are covered in `apps/core/tests/database-services/provisioner.test.ts`. |
| C7 | Managed MySQL/MariaDB DB is created with encrypted credentials and persistent volume. | Covered with unit evidence | MySQL command contract is covered directly; MariaDB remains covered through `apps/core/tests/api/paas-routers.test.ts`. |
| C8 | Managed databases are not publicly exposed by default. | Covered | Direct assertions check no `-p` binding and `publicPort: null`. |
| C9 | Application service connects to managed database through internal hostname. | Covered | Same-environment positive path and cross-environment/no-record negative paths are covered. |

## Findings

### Critical

None.

### High

None.

### Resolved

**[H-01] Managed DB create can leave orphan Docker container/volume when DB persistence fails**

File: `apps/core/src/database-services/provisioner.ts:36`

Status: resolved.

Evidence: `ManagedDatabaseProvisioner.create()` now tracks `volumeName` and `containerRef`, runs best-effort `docker rm -f <containerRef>` and `docker volume rm <volumeName>` on persistence failure, and rethrows the original error. Regression coverage exists for both `databaseService.create()` and `service.create()` failure paths in `apps/core/tests/database-services/provisioner.test.ts:217` and `apps/core/tests/database-services/provisioner.test.ts:241`.

## Security findings

`aioson security:audit . --slug=aioson-play-online` completed and regenerated `.aioson/context/security-findings-aioson-play-online.json`.

Summary: 0 Critical, 0 High, 0 Medium, 0 Low, 0 inconclusive. The only listed historical finding is `SF-aioson-play-online-04` with `status: fixed` and `recommended_gate_status: note`.

## Verification

- `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services/provisioner.test.ts` -> 1 file passed, 8 tests passed.
- `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services` -> 1 file passed, 8 tests passed.
- `pnpm --filter @aioson-play-online/core typecheck` -> passed.
- `pnpm --filter @aioson-play-online/core test` -> 59 files passed, 403 tests passed, 7 skipped.
- `pnpm typecheck` -> passed across shared, core, panel and portal.
- `docker version` -> Docker client available, daemon unavailable at `npipe:////./pipe/dockerDesktopLinuxEngine`; live Docker fixture not executed.

## Residual risks

- Live Docker daemon/container fixture remains pending; current evidence is fake-runner command-contract coverage.
- Future hardening: wrap `service.create()` + `databaseService.create()` in a DB transaction or compensating cleanup to avoid metadata-only partial service records if the second write fails. This is outside the H-01 Docker orphan correction and is not a Critical/High blocker for this review slice.

## Recommended next agents

- `@tester` - continue Priority 4 panel server actions/pages.
- `@validator` - run after all planned priority reviews have no unresolved Critical/High findings.
- `@pentester` - recommended before final Gate D because the broader PaaS surface handles secrets, credentials, external Git URLs, webhooks, Docker runtime and managed databases.

## Summary

Verdict: PASS for Priority 3 H-01 re-verification. 0 Critical, 0 High, 0 Medium, 0 Low. AC: 5/5 covered with unit evidence in this scope.
