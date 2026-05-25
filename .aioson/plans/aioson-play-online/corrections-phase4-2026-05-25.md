---
phase: 4
created: 2026-05-25
status: resolved
resolved_at: 2026-05-25
slug: aioson-play-online
qa_round: 1
---

# Corrections Plan — Phase 4 (install-wizard) — 2026-05-25

## Context

QA Gate D round 1 ran on 2026-05-25 against Phase 4 (`install-wizard`),
slices 39-56. Verdict: **FAIL (re-cycle)** — 0 Critical, 1 High, 2 Medium,
3 Low. AC coverage: 19 covered / 8 partial / 0 missing out of 27.

## Mandatory corrections

### C-01 — SSE `highSeq` tracking bug (H-01)

**Severity:** High (behavioural)
**File:** `apps/core/src/api/server.ts:87`

**Problem:** After sending missed events on SSE connect, the polling
interval always queries from the initial `highSeq` captured from the
`missed` array at connection time. The variable is never updated with
the seq of freshly fetched events. Result: new events emitted after
reconnect catch-up are re-sent on every 1s tick until the session
terminates (duplicate events, bandwidth waste, UI flicker).

**Expected fix:** Make `highSeq` a mutable `let` variable outside the
`setInterval` closure. After each `readFrom` batch, update it to the
last event's seq:

```typescript
let currentSeq = missed.length > 0 ? missed[missed.length - 1]!.seq : lastSeq;

const interval = setInterval(async () => {
  // ...
  const fresh = await emitter.readFrom(sessionId, currentSeq);
  for (const event of fresh) {
    reply.raw.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  if (fresh.length > 0) {
    currentSeq = fresh[fresh.length - 1]!.seq;
  }
  // ...
}, 1000);
```

### C-02 — Retry action mismatch (O-03 → promoted High)

**Severity:** High (runtime error on user action)
**Files:**
- `apps/panel/app/(panel)/install/stream/page.tsx:38` — calls `advanceWizardStep(sessionId, 'start_install')`
- `apps/core/src/install-wizard/wizard-router.ts:71` — Zod enum `['advance', 'skip_auth', 'start_install']`
- `apps/core/src/install-wizard/state-machine.ts:25` — `error` state only allows `retry` or `cancel`

**Problem:** When the user clicks "Retry" after install error, the panel
sends action `start_install` to the `advance` procedure. But the state
machine requires `retry` from `error` state (→ `installing`). The Zod
enum doesn't include `retry`, so the request fails with `BAD_REQUEST`
before even hitting the state machine.

**Expected fix:**
1. Add `'retry'` to the advance procedure Zod enum:
   `z.enum(['advance', 'skip_auth', 'start_install', 'retry'])`
2. Change `handleRetry` in `stream/page.tsx` to send `'retry'` instead
   of `'start_install'`.

### C-03 — DB provisioner defensive slug validation (M-01)

**Severity:** Medium
**File:** `apps/core/src/install-wizard/db-provisioner.ts:85-87`

**Problem:** `toDbIdent(slug)` interpolates into SQL without validating
the transformed result. While the tRPC boundary validates slugs, the
provisioner is a standalone module that could be called from CLI or
future code paths without Zod validation.

**Expected fix:** Add a guard in `toDbIdent`:
```typescript
function toDbIdent(slug: string): string {
  const ident = `aioson_app_${slug.replace(/-/g, '_')}`;
  if (!/^[a-z_][a-z0-9_]*$/.test(ident)) {
    throw new Error(`unsafe db identifier: ${ident}`);
  }
  return ident;
}
```

## Optional corrections

### O-01 — Wizard step pages (1-4) not implemented

**Severity:** Low.
Core backend supports all steps. Panel pages are sparse — only index
+ stream exist. Step 1 (URL/DNS), Step 2 (envs form), Step 3 (auth),
Step 4 (review) need dedicated pages wired to Server Actions.

### O-02 — SSE session ownership cross-check (M-02)

**Severity:** Medium → Low in single-tenant context.
Defense-in-depth: verify `install_sessions.owner_user_id` matches the
authenticated owner in the SSE proxy chain.
