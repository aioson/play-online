---
phase: 1
slug: runtime-core
created: 2026-05-22
status: resolved
resolved_at: 2026-05-22
resolved_by: dev
---

# Corrections Plan — Phase 1 (`runtime-core`) — 2026-05-22

## Context

QA gate D ran on 2026-05-22 against Phase 1 (`runtime-core`), which @dev marked
`ready_for_qa` after slice 12 (E2E smoke). 12 slices delivered, 126 unit/integration
tests + 1 gated E2E. Findings below are **non-security**: no auth, secret,
credential, session, password, token, sensitive data, PII or encryption
keywords match. Auto-cycle to @dev is permitted.

QA verdict: **FAIL (re-cycle)** — 2 High findings block Gate D until resolved.
Mediums and Lows may remain open and are tracked as residual risks.

## Mandatory corrections

### C-01 — Install/Update skip `npm ci` when app has no `start` script

**File:** `apps/core/src/lifecycle/install.ts:164` and
`apps/core/src/lifecycle/update.ts:175`.

**Problem:** The orchestrator decides whether to run `npm ci` by calling
`hasNpmScript(installDir, 'start')`. The inline comment says "hasNpmScript also
implies package.json exists", but the gate is checking the **`start` script**
specifically. A perfectly valid AIOSON app may:
- declare deps in `package.json` (so `npm ci` is required), and
- have **no `start` script** because the operator launches it directly via
  `pm2Script: { command: 'node', args: ['./dist/server.js'] }`.

For those apps the current logic SKIPS `npm ci` and PM2 then starts a process
whose `node_modules` is missing — the app immediately crashes. AC-RC-08
specifies the install lifecycle "runs `npm ci` when `package.json` exists";
the proxy via `start` script is wrong.

**Expected fix:**
1. Extend `ScriptRunner` (`apps/core/src/lifecycle/ports.ts`) with
   `hasPackageJson(cwd: string): Promise<boolean>` and implement in
   `ExecFileScriptRunner` (`apps/core/src/lifecycle/runners/script-runner.ts`)
   via `existsSync(join(cwd, 'package.json'))`.
2. In `install.ts` (step 7) and `update.ts` (step 7) replace the
   `hasNpmScript(installDir, 'start')` gate with `hasPackageJson(installDir)`.
3. Drop the redundant `.then((x) => x)` in `install.ts:164` — only `.catch`
   is needed.
4. Update `apps/core/tests/lifecycle/install.test.ts` failing path
   (`rolls back install_dir + tarball + apps when npm ci fails`) to stub
   `hasPackageJson` instead of `hasNpmScript`.
5. Remove `.fails` from the H-01 test in
   `apps/core/tests/lifecycle/qa-regression.test.ts` — once C-01 lands, that
   test must pass on its own assertions.

**Affected AC:** AC-RC-08.

---

### C-02 — Restart/start/stop ignore BR-RC-03 state machine

**File:** `apps/core/src/lifecycle/restart.ts:40-64` (and the underlying
`doAction` helper at line 66).

**Problem:** BR-RC-03 specifies valid transitions:
```
installing → running | error | uninstalling
running    → stopped | error | uninstalling
stopped    → running | error | uninstalling
error      → installing (retry) | uninstalling
uninstalling → (hard deleted)
```
and explicitly: "Transição inválida loga warning + rejeita atualização."

Today's `LifecycleRestart.start/stop/restart` issues the PM2 call regardless
of `apps.status`. Concrete consequences:
- `start()` on a row with `status='uninstalling'` resurrects the row by
  setting `status='running'` while `LifecycleUninstall` is mid-delete.
- `stop()` on `status='stopped'` issues a redundant `pm2.stop` and still
  audits `result='success'`.
- `restart()` on `status='error'` (e.g., crash_loop) starts the loop again
  without flowing through the `installing → running` retry path.

**Expected fix:**
1. `apps.findUnique` in `doAction` must include `status` in the select (it
   currently picks `{ id, slug }`).
2. Add a `canTransition(current: AppStatus, action: 'start'|'stop'|'restart')`
   helper to `apps/core/src/lifecycle/state-machine.ts` (new file) per
   BR-RC-03. Allowed:
   - `start` from `stopped | error`
   - `stop` from `running`
   - `restart` from `running`
3. When the transition is invalid: audit `result='fail'`,
   `metadata.invalid_transition=true`, `metadata.from_status=<current>`,
   return `{ ok: false, slug, errorMessage: 'invalid state transition ...' }`
   WITHOUT touching PM2.
4. Cover with the H-02 test in `qa-regression.test.ts` (drop `.fails`).
5. Also extend `apps/core/tests/lifecycle/restart.test.ts` with a positive
   transition test (`start` from `stopped` succeeds) and one negative test
   per disallowed source state.

**Affected BR:** BR-RC-03. Indirectly affects AC-RC-08 (operations on
in-progress installs).

## Optional corrections (residual — accept as Medium/Low)

### O-01 — Friendly slug-conflict message (BR-RC-02)

**File:** `apps/core/src/lifecycle/install.ts:107-118`.

Duplicate slug install today bubbles the raw Prisma `P2002 Unique constraint`
error string. BR-RC-02 mandates: `"App '<slug>' já está instalado neste VPS.
Desinstale primeiro ou escolha outro slug."`. Wrap `prisma.app.create` in
try/catch, detect `code === 'P2002'` on slug, throw a typed error.

### O-02 — `firstRun` TOCTOU race

**File:** `apps/core/src/api/routers/installations.ts:28-44`.

`findFirst → create` is a check-then-act sequence with no transaction. Two
concurrent callers can both pass the check and the second one hits a raw
Prisma unique error (surfaced as `INTERNAL_SERVER_ERROR`). Wrap in
`$transaction`, or catch `P2002` and re-map to `CONFLICT`. Real-world impact
low (firstRun is called once per VPS lifetime), but the public contract
should be honored.

### O-03 — `LifecycleResurrect` fallback path is dead code

**File:** `apps/core/src/lifecycle/resurrect.ts:75-79`.

```ts
const list = await this.deps.pm2['client' as keyof typeof this.deps.pm2 as never] as never;
void list;
```

This reads a non-existent `'client'` property off `Pm2AppWrapper` via a triple
cast and immediately discards the result. Either:
- delete the dead branch (the per-row `describe(slug)` fallback at line 84
  already covers the "no enumerator" case), or
- wire a real `pm2.listAll()` method on `Pm2AppWrapper` and use it.

### O-04 — AC-RC-14 `engines.node` warning unimplemented

**File:** `apps/core/src/lifecycle/install.ts` (no current check).

BR-RC-12 + AC-RC-14: when the app's `package.json` declares `engines.node`
and it diverges from the live `process.versions.node`, log a warning and
attach `metadata.engine_mismatch: true` to the install audit row. Currently
not implemented. Non-blocking by design (owner decides), so this can stay
open as residual.

### O-05 — Atomic transaction for install steps 2-3

**File:** `apps/core/src/lifecycle/install.ts:106-134`.

`app.create` (step 2) + `appRuntime.create` (step 3) are sequential. The
rollback handler for `delete_app_row` is registered between them, so a
step-3 failure DOES roll back today — the test
`tests/lifecycle/install.test.ts` covers the path implicitly. Spec
acknowledges this as a deferred refactor. Wrap both in `prisma.$transaction`
when convenient.

## Verification after fix

Required:
- `pnpm --filter @aioson-play-online/core test` — all green, including the
  H-01 and H-02 tests (without `.fails`).
- `pnpm typecheck` — no regressions.
- Re-run @qa for Gate D.

## Resolution log (2026-05-22)

**C-01 applied:**
- `ScriptRunner.hasPackageJson(cwd): Promise<boolean>` added in
  `apps/core/src/lifecycle/ports.ts:62-63`.
- Impl `ExecFileScriptRunner.hasPackageJson` in
  `apps/core/src/lifecycle/runners/script-runner.ts:50-52`.
- Gate replaced in `apps/core/src/lifecycle/install.ts:163-176` and
  `apps/core/src/lifecycle/update.ts:174-186`. The dead `.then((x) => x)` is gone.
- Existing tests `install.test.ts` and `update.test.ts` got `hasPackageJson`
  on every ScriptRunner stub. The `npm ci fails` test now uses
  `hasPackageJson: true` (was misusing `hasNpmScript: true`).

**C-02 applied:**
- New module `apps/core/src/lifecycle/state-machine.ts` — single source of
  truth for BR-RC-03 (`canTransition`, `allowedSources`, `AppStatus`,
  `RestartAction`).
- Re-exported from `apps/core/src/lifecycle/index.ts:75-80`.
- `restart.ts` `doAction`: `findUnique` now selects `status` (line 81),
  invalid-transition check emits audit row with `metadata.invalid_transition`
  + `metadata.from_status` + `metadata.allowed_sources` and returns
  `{ ok: false }` without calling PM2 (lines 102-122).
- Existing `restart.test.ts` FakePrisma updated to return `status` from
  `findUnique`; happy-path tests continue to pass (status='running' is a
  valid source for both `stop` and `restart`).

**Tests:**
- `apps/core/tests/lifecycle/qa-regression.test.ts` — 3 tests, `.fails`
  dropped; suite runs them as real regressions.
- Full suite: `pnpm typecheck` ✔; `pnpm test` ✔ (27 files / 129 passed +
  1 skipped E2E).

**Residual (intentionally open, tracked as Medium/Low):** O-01..O-05.
