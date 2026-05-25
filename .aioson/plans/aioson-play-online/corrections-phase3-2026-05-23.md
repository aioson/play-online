---
phase: 3
created: 2026-05-23
status: resolved
resolved_at: 2026-05-23
resolved_in_slice: 38
slug: aioson-play-online
qa_round: 1
---

# Corrections Plan — Phase 3 (panel-ui-core) — 2026-05-23

## Context

QA Gate D round 1 ran on 2026-05-23 against Phase 3 (`panel-ui-core`),
slices 27-37. Verdict: **FAIL (re-cycle)** — 0 Critical, 1 High, 3 Medium,
4 Low. AC coverage: 12 covered / 3 partial / 0 missing out of 15.

`aioson security:audit` produced 3 High findings (all
`recommended_gate_status=block`) and 1 Medium — all are documentation gaps
in spec / requirements rather than implementation flaws, but per
`.aioson/rules/security-baseline.md` they are MEDIUM-blocking until
evidence (or explicit N/A rationale) is recorded.

Additionally, code review surfaced one real behavioural bug: the
post-login `next` parameter validation accepts backslash-prefixed paths,
which modern browsers normalize cross-origin (open-redirect via WHATWG
URL normalization).

## Mandatory corrections

### C-01 — Open redirect via `next` parameter (H-01)

**Severity:** High (behavioural)
**Files:**
- `apps/panel/lib/auth-actions.ts:134-138` (`loginAction` next validation)
- `apps/panel/app/login/page.tsx:23-26` (LoginPage searchParams next validation)

**Problem:** Both call sites use the same insufficient predicate:

```ts
nextRaw.startsWith('/') && !nextRaw.startsWith('//')
```

Inputs that pass this check but should be rejected:
- `/\evil.com` (single backslash; browser normalizes to `//evil.com`)
- `/%5Cevil.com` (percent-encoded backslash; decoded after navigation)
- `/%2Fevil.com` (percent-encoded forward slash; decoded as `//`)

After Chromium/Firefox URL normalization on the Location header these
become cross-origin redirects to `evil.com`.

**Affected AC:** AC-PUC-04 (degraded mode), AC-PUC-05 (transparent re-login
with `?next=`) — both rely on `next` being a same-origin path.

**Expected fix:**

1. Extract a shared `isSafeNextPath(s: unknown): s is string` helper into
   a new file `apps/panel/lib/url-safety.ts`. Implementation:

```ts
const SAFE_NEXT = /^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/;

export function isSafeNextPath(s: unknown): s is string {
  return typeof s === 'string' && SAFE_NEXT.test(s);
}
```

   Or equivalently a procedural check that rejects:
   - non-string, empty
   - missing leading `/`
   - leading `//`
   - leading `/\`
   - leading `/%2F`, `/%2f`, `/%5C`, `/%5c` (case-insensitive)

2. Replace both call sites with the shared helper.

3. Remove the placeholder `isSafeNextPath_current` mirror in
   `apps/panel/tests/lib/next-path-qa-regression.test.ts` — import the
   real helper and drop the three `.fails` markers (tests should pass for
   real).

**Test:** `apps/panel/tests/lib/next-path-qa-regression.test.ts` already
exists with 3 `.fails` covering the regression. After the fix, remove
`.fails` and verify all 5 tests pass against the real helper.

### C-02 — Document SEC-SBD-03 evidence in spec (ownership surface)

**Severity:** High (security:audit — recommended_gate_status=block)
**Finding ID:** `security-audit-SEC-SBD-03-5cee7b`
**File:** `.aioson/context/spec-aioson-play-online.md`

**Problem:** Surface "ownership" is present in requirements but
`spec-aioson-play-online.md` has no SEC-SBD-03 evidence or N/A rationale.

**Implementation reality:** AC-PUC-03 (`OwnershipRejection`) is enforced
in `apps/panel/lib/auth-actions.ts:164-176`. Cross-owner login attempts
write `panel_login_rejected` audit + redirect to `/login/ownership-rejection`.
Per-resource ownership (user A vs user B) is moot because Play Online is
single-tenant single-owner: there is exactly one Installation row (PK=1,
BR-PUC-01) and one ownerUserId. Every authenticated panel session IS the
owner.

**Expected fix:** Add a `## Security baseline evidence` section to
`spec-aioson-play-online.md` containing:

```markdown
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
```

### C-03 — Document SEC-SBD-08 evidence in spec (auth surface)

**Severity:** High (security:audit — recommended_gate_status=block)
**Finding ID:** `security-audit-SEC-SBD-08-7d509b`
**File:** `.aioson/context/spec-aioson-play-online.md`

**Problem:** Surface "auth" present but no SEC-SBD-08 evidence or N/A
rationale in spec.

**Implementation reality:** Authentication is delegated to aioson.com
(external IdP). The panel forwards email+password to
`POST aioson.com/api/app-auth/token`. Login enumeration, rate limit per
identifier, and lockout are aioson.com responsibilities — the panel does
not store credentials.

The panel has a local circuit breaker (`aioson-com-client.ts:188-197`):
3 consecutive 5xx/network failures → open 60s → half-open → close on
success. By design, 4xx (invalid credentials) does NOT trip the breaker
— that's a successful round-trip from aioson.com, not infra failure.

**Expected fix:** Add to the same `## Security baseline evidence`
section:

```markdown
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
```

### C-04 — Document Attack Surface Map in requirements (Medium → bundled with C-02/C-03 for plan clarity)

**Severity:** Medium (security:audit — recommended_gate_status=review)
**Finding ID:** `security-audit-SEC-SBD-03-21d554`
**File:** `.aioson/context/requirements-aioson-play-online.md`
**Owner:** @analyst (but @dev can apply since it's a documentation patch)

**Problem:** No "Attack Surface Map" section in
`requirements-aioson-play-online.md`. Per SEC-SBD-03 baseline policy,
MEDIUM features should declare the surface explicitly so ownership/IDOR
coverage can be verified mechanically.

**Expected fix:** Add an `## Attack Surface Map` section to
`requirements-aioson-play-online.md` listing the public surfaces and
mapping each to its access control:

```markdown
## Attack Surface Map

| Surface | Public? | Auth boundary | Per-resource owner | SEC-SBD-03 mode |
|---|---|---|---|---|
| `aioson.com` Bearer login (panel) | Yes (HTTPS via Caddy) | external IdP | single-tenant Installation | N/A (single-owner) |
| Internal tRPC `/trpc/*` API | No (loopback 127.0.0.1:5181) | `X-Internal-Auth` constant-time | single-tenant | N/A (loopback) |
| CLI `play-online <cmd>` | No (filesystem-local) | aioson user via sudo / pm2 | single-tenant | N/A (sysadmin) |
| Public app URLs `<hostname>` | Yes (HTTPS via Caddy) | per-app (`@aioson/auth-sdk` if `requires_auth_embedded=true`) | per-app session | covered by Phase 6 |
| Caddy admin API `:2019` | No (loopback) | network isolation | N/A | N/A |
| PM2 daemon socket | No (filesystem) | aioson user | N/A | N/A |
```

This unblocks the security:audit scanner and gives @qa / @validator a
mechanical reference for future rounds.

## Optional corrections (residual — operator/release manager decides)

### O-01 — AC-PUC-14 sidebar gaps

**Severity:** Low.
**File:** `apps/panel/components/features/Sidebar.tsx`

`Sidebar.tsx` is missing the Marketplace link (external aioson.com per
AC-PUC-14), and the Logs entry routes to `/apps?view=logs` which is a
stub that doesn't render anything. Either implement the global logs
viewer (v1.1) or drop the Logs item from the sidebar (since per-app logs
are already accessible from the detail page).

Marketplace external link can copy the `EmptyState` pattern
(`href="https://aioson.com/marketplace" target="_blank" rel="noopener"`).

### O-02 — AC-PUC-08 virtual scroll + 1000-line cap

**Severity:** Low.
**File:** `apps/panel/components/features/LiveLogPane.tsx`,
`apps/core/src/api/log-reader.ts`

AC-PUC-08 specifies "últimas 1000 linhas + scroll virtual". Current
implementation uses CSS `max-h 60vh + overflow-auto` (works for ~400
lines from 32KB tail). For high-traffic apps the operator hits the cap.
Bumping default `maxBytes` to ~80-100KB or wiring a true 1000-line
counter (split content by `\n`, slice last 1000) closes the gap.

### O-03 — AC-PUC-05 Server Action 401 modal

**Severity:** Low.
**File:** `apps/panel/lib/internal-api.ts` + Server Actions.

When a session expires mid-Server-Action (e.g., env save after 30 days
idle), the user sees an opaque error and must refresh. Architect D3-7
documented "1 retry only → modal preserving URL via ?next=". The modal
is not implemented. Either land the modal or document the deferral in
spec as accepted residual.

### O-04 — Log path defense-in-depth

**Severity:** Low (informational).
**File:** `apps/core/src/api/log-reader.ts`.

`readAppLogs` joins `<installRoot>/logs/<slug>/<stream>.log`. Slug is
validated by tRPC zod regex (`^[a-z][a-z0-9-]{0,62}[a-z0-9]$`) — path
traversal is blocked at the boundary. Defense-in-depth: add a
`path.resolve` + prefix check after the join so a future zod weakening
doesn't reopen the boundary. Pattern already used by
`port-allocator/allocator.ts` for lock path.

## Auto-cycle policy

Per `.aioson/agents/qa.md` "Corrections plan creation" section:

- 0 Critical findings → no security gate trigger.
- 1 High finding (H-01) is **behavioural**, not flagged with security
  keywords (`auth | secret | credential | session | password | token |
  sensitive | data leak | PII | encryption`).
- 3 High findings (C-02 / C-03 / C-04 if classified as High) are
  documentation-shape — they ARE in security keyword scope BUT they are
  not Critical, so the auto-loop block clause does not trigger.

Cycle state: `.aioson/runtime/qa-dev-cycle.json` absent → fresh cycle = 0.
Increment to 1 and invoke `Skill(aioson:dev)` with task:
> "apply mandatory corrections from .aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md"

User can Ctrl+C at any point.

## After corrections applied (verification checklist)

@qa re-verifies:

1. C-01: `pnpm --filter @aioson-play-online/panel test` passes with
   `next-path-qa-regression.test.ts` showing 5/5 green (no `.fails`
   markers). Both `auth-actions.ts` and `app/login/page.tsx` import from
   `lib/url-safety.ts`.
2. C-02 + C-03: `spec-aioson-play-online.md` has a
   `## Security baseline evidence` section with both SEC-SBD-03 and
   SEC-SBD-08 sub-sections.
3. C-04: `requirements-aioson-play-online.md` has an `## Attack Surface
   Map` section.
4. `aioson security:audit . --slug=aioson-play-online` re-run: summary
   reports 0 high open, 0 medium open (or only O-01..O-04 residuals).
5. Typecheck + suite unchanged (44 core / 290 + 7 skipped; panel
   delta-positive from 5/46 → 5/46 once .fails removed).

On pass: update `phase_3_summary.status` in
`harness-contract.json` from `ready_for_qa` → `qa_approved` and append a
`### Round 2 — 2026-05-23 (post-corrections)` section to the spec.
