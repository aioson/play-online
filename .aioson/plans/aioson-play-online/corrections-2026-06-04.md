---
phase: priority-3-docker-managed-db
created: 2026-06-04
status: resolved
source_report: ".aioson/context/qa-report-aioson-play-online.md"
---

# Corrections Plan - Priority 3 Docker Managed DB - 2026-06-04

## Context

QA reviewed the `@tester` Priority 3 Docker runtime + managed DB tests on 2026-06-04 and found 0 Critical, 1 High.

## Mandatory corrections

### C-01 - Roll back Docker assets when managed DB persistence fails

File: `apps/core/src/database-services/provisioner.ts:36`

Problem: `ManagedDatabaseProvisioner.create()` creates a Docker volume and container before the service/database rows are fully persisted. If `service.create()` or `databaseService.create()` fails after Docker succeeds, the container and volume are orphaned outside the managed DB records.

Expected fix:
- Track `volumeName` and `containerRef` after Docker creation.
- Wrap service/database persistence in a `try/catch`.
- On failure, run best-effort cleanup:
  - `docker rm -f <containerRef>` when container creation succeeded.
  - `docker volume rm <volumeName>` when volume creation succeeded.
- Rethrow the original persistence error after cleanup attempts.
- After implementing, convert `apps/core/tests/database-services/provisioner.test.ts:217` from `it.fails` to `it`.

Affected AC: C6 / C7 managed database provisioning, runtime-state integrity.

## Optional corrections

None.

## Resolution — 2026-06-04

- `apps/core/src/database-services/provisioner.ts` now tracks the created volume/container and performs best-effort Docker cleanup before rethrowing the original persistence error.
- `apps/core/tests/database-services/provisioner.test.ts` converted the H-01 regression from `it.fails` to normal passing coverage and added the matching `service.create()` failure branch.
- Verification passed:
  - `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services/provisioner.test.ts`
  - `pnpm --filter @aioson-play-online/core exec vitest run tests/database-services`
  - `pnpm --filter @aioson-play-online/core test`
  - `pnpm --filter @aioson-play-online/core typecheck`
  - `pnpm typecheck`

## QA re-verification — 2026-06-04

- Verdict: PASS.
- Report: `.aioson/context/qa-report-aioson-play-online.md`.
- H-01 remains resolved after independent QA run: target regression passed, core suite passed, workspace typecheck passed.
- Residual: live Docker fixture remains pending because the local Docker daemon is unavailable.
