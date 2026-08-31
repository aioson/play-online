---
generated: "2026-06-04T00:52:32.0454131Z"
agent: tester
feature: "aioson-play-online"
strategy: "Risk-first Gap Filling"
status: "phase-4-priority-4-app-actions-bug-found"
---

# Test Plan - AIOSON Play Online

## Context
- Framework: Next.js + Node monorepo
- Test runner: Vitest
- Classification: MEDIUM
- Source inventory: `.aioson/context/test-inventory.md`
- Discovery artifact: missing (`.aioson/context/discovery.md` not present); PRD, requirements, plans and harness contract are available.

## Chosen strategy
Risk-first Gap Filling.

Justification: the repo already has meaningful Vitest coverage in `apps/core/tests`, `apps/panel/tests` and `packages/shared/tests`, but critical PRD/AC areas still show module or UI gaps. For a MEDIUM project, the next tests should map directly to acceptance criteria and critical paths instead of adding broad low-value snapshots.

## Priority order

| Priority | Module / surface | Target evidence | Candidate test files |
|---|---|---|---|
| 1 | Auth/session/ownership in panel | Gate D truths for login, first-run, session cookie handling and ownership rejection | `apps/panel/tests/app/auth-flow.test.ts`, `apps/panel/tests/lib/session-store.test.ts` extension |
| 2 | Deploy queue + webhook auth | AC-dip-PM-05: serialization, invalid webhook rejection, redacted persistent logs | `apps/core/tests/deploy-queue/*.test.ts` |
| 3 | Docker runtime + managed DB | AC-dip-PM-02 and AC-dip-PM-06: unhealthy checks, internal hostnames, no public port by default, encrypted credentials | `apps/core/tests/docker/*.test.ts`, `apps/core/tests/database-services/*.test.ts` |
| 4 | Panel server actions and pages | Functional regression for owner workflows without full E2E dependency | `apps/panel/tests/app/*.test.tsx`, `apps/panel/tests/lib/*-actions.test.ts` |
| 5 | Security regression from existing findings | Convert documented findings to regression tests only, no adversarial probing | `apps/panel/tests/security-regression-aioson-play-online.test.ts` or Playwright later |

## Security regression coverage
Pending read/triage of `.aioson/context/security-findings-aioson-play-online.json` before Phase 4.6. Only documented findings with concrete reproduction steps should become regression tests.

## Coverage quality targets
- Overall line coverage target: >= 80% where coverage tooling is configured.
- Critical path line coverage target: >= 90%.
- Critical branch coverage target: >= 80%.
- Mutation testing: required later only for critical modules that already reach >= 80% line coverage.

## Stop point
User confirmed Phase 4 test writing. Priority 1 has been implemented for panel auth/session/ownership.

## Phase 4 results - Priority 1 auth/session/ownership

### Tests written

| Test file | Coverage added | Status |
|---|---|---|
| `apps/panel/tests/lib/session.test.ts` | Session cookie contract, secret strength guard, production domain/Secure flags, `getSession`, `requireSessionId` authenticated/unauthenticated paths | passing |
| `apps/panel/tests/lib/auth-actions.test.ts` | `loginAction` invalid input, unclaimed installation redirect, owner session creation, unsafe `next` fallback, non-owner rejection, workspace ADMIN allow path | passing |

### Verification

- `pnpm --filter @aioson-play-online/panel exec vitest run tests/lib/session.test.ts tests/lib/auth-actions.test.ts` -> 2 files passed, 12 tests passed.
- `pnpm --filter @aioson-play-online/panel test` -> 8 files passed, 58 tests passed.
- `pnpm --filter @aioson-play-online/panel typecheck` -> blocked by existing production error: `lib/deploy-actions.ts(3,10): "./internal-api.js" has no exported member named "internalApi"`.

### Test smell self-audit

- No assertion-free tests.
- No real external service calls; aioson.com membership lookup is mocked through `fetch`.
- No production code modified for testability.
- Known mock density in `auth-actions.test.ts` is high because `loginAction` is a Next Server Action coupled to Prisma, Next headers/navigation and remote auth. It remains acceptable as a boundary regression test; a future refactor could extract ownership decision logic into a pure helper.

## Next priority

Priority 2: deploy queue + webhook auth (`apps/core/src/deploy-queue/*`), targeting AC-dip-PM-05.

## Phase 4 results - Priority 2 deploy queue/webhook auth

### Tests written

| Test file | Coverage added | Status |
|---|---|---|
| `apps/core/tests/deploy-queue/webhook-auth.test.ts` | Valid HMAC signature with encrypted endpoint secret, body mismatch rejection, wrong secret rejection, malformed signature rejection | passing |
| `apps/core/tests/deploy-queue/queue.test.ts` | `runExistingService` rejects concurrent running jobs before mutation, creates/runs successful webhook deployment, restores previous service status on failed build, returns null for incomplete Git/build config | passing |
| `apps/core/tests/deploy-queue/log-writer.test.ts` | Deploy log redaction helper and writer persistence redaction for URL credentials, tokens, API keys, JWTs and DB URLs | passing |

### Verification

- `pnpm --filter @aioson-play-online/core exec vitest run tests/deploy-queue` -> 3 files passed, 13 tests passed.
- `pnpm --filter @aioson-play-online/core test` -> 58 files passed, 391 tests passed, 7 skipped.
- `pnpm typecheck` -> passed across shared, core, panel and portal.

### Test smell self-audit

- No assertion-free tests.
- No real Docker or network calls; Docker runner and Prisma are explicit fakes.
- No production code modified for testability.
- Fakes are scoped to the `DeploymentQueue` behavior under test and assert real state transitions/log writes rather than mocked return values only.

### Gap found

Resolved by `@dev`: `DeploymentLogWriter` now applies `redactDeploymentLogMessage` before persistence, and `DeploymentQueue` stores redacted failed-job `errorMessage` values. Regression tests cover repository URL credentials, GitHub tokens, JWT/Bearer-style secrets, API keys, query-string tokens, DB URL credentials, stdout/stderr logs and failed deployment error messages.

### Redaction fix verification

- `pnpm --filter @aioson-play-online/core exec vitest run tests/deploy-queue` -> 3 files passed, 13 tests passed.
- `pnpm --filter @aioson-play-online/core test` -> 58 files passed, 391 tests passed, 7 skipped.
- `pnpm typecheck` -> passed across shared, core, panel and portal.

## Phase 4 results - Priority 3 Docker runtime + managed DB

### Tests written

| Test file | Coverage added | Status |
|---|---|---|
| `apps/core/tests/docker/runtime-checks.test.ts` | Unhealthy runtime status when daemon exists but socket/network fail; secret-like detail redaction; internal network inspect/reuse/create/failure behavior | passing |
| `apps/core/tests/database-services/provisioner.test.ts` | Managed DB secret encryption/decryption guardrails; no Docker mutation when environment is missing; Postgres/MySQL internal network args; no public `-p` binding; encrypted persisted credentials; same-environment app-to-DB binding through internal hostname | passing |

### Verification

- `pnpm --filter @aioson-play-online/core exec vitest run tests/docker tests/database-services` -> 2 files passed, 12 tests passed.
- `pnpm --filter @aioson-play-online/core test` -> 59 files passed, 401 tests passed, 7 skipped.
- `pnpm typecheck` -> passed across shared, core, panel and portal.

### Test smell self-audit

- No assertion-free tests.
- No real Docker, database or network dependency; all Docker commands and Prisma calls are explicit fakes.
- No production code modified for testability.
- Tests assert command args, persisted secret shape, decrypted credential equivalence and binding invariants instead of mocked success only.

### Residual risk

Live Docker fixture validation remains pending because these tests intentionally use fakes. Current evidence covers module behavior and command contracts; it does not prove a real local Docker daemon can start the containers in this environment.

## Next priority

Priority 4: Panel server actions/pages (`apps/panel/tests/app/*.test.tsx`, `apps/panel/tests/lib/*-actions.test.ts`), targeting owner workflows without full E2E dependency.

## Phase 4 results - Priority 4 panel server actions/pages

### Tests written

| Test file | Coverage added | Status |
|---|---|---|
| `apps/panel/tests/lib/app-actions.test.ts` | `startAppAction`, `stopAppAction`, `restartAppAction`, backend error handling, unauthenticated non-destructive action redirect, uninstall typed-confirm guard, uninstall auth-order regression | passing with 1 expected-failure |

### Verification

- `pnpm --filter @aioson-play-online/panel exec vitest run tests/lib/app-actions.test.ts` -> 1 file passed, 6 tests passed.
- `pnpm --filter @aioson-play-online/panel test` -> 9 files passed, 64 tests passed.
- `pnpm --filter @aioson-play-online/panel typecheck` -> passed.
- `pnpm typecheck` -> passed across shared, core, panel and portal.

### [bug-found] Priority 4 H-01 - uninstall database cleanup runs before session re-check

`apps/panel/lib/app-actions.ts` calls `dropAppDatabase(slug)` before `invoke(slug, 'apps.uninstall')`. The session re-check lives inside `invoke()`, so an unauthenticated direct invocation of `uninstallAppAction(slug, slug)` can reach the best-effort `DROP DATABASE IF EXISTS ...` path before redirecting to `/login`.

Regression added as expected-failure:

- `apps/panel/tests/lib/app-actions.test.ts` -> `AC-PUC-07-regression: unauthenticated uninstall must not drop the app database before session re-check`

Required @dev fix: move the authenticated owner/session re-check before any destructive cleanup, then convert the `it.fails` regression to a normal passing test.

### Test smell self-audit

- No assertion-free tests.
- No real internal API calls; `mutationCall` is mocked.
- No real database mutation; `$executeRawUnsafe` is mocked and only command ordering is asserted.
- One `it.fails` is intentional to preserve a known destructive-action auth-order gap without modifying production code from @tester.

## Next priority

Blocked for @dev correction of Priority 4 H-01 before @tester continues deeper panel page/action coverage.
