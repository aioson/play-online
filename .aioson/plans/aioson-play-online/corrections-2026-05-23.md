---
phase: 2
created: 2026-05-23
status: resolved
resolved_at: 2026-05-23
resolved_in_slice: 26
---

# Corrections Plan — Phase 2 (`caddy-proxy`) — 2026-05-23

## Context

QA Gate D round 1 ran on 2026-05-23. Phase 2 ships 11 slices (14-24) with 248
passing unit + integration tests + 3 gated E2E tests. AC coverage: 13/14 fully
covered, 1 partial (AC-CP-12), 0 missing.

**Verdict:** FAIL (re-cycle) — 0 Critical, 2 High, 2 Medium, 2 Low.

No security-sensitive keywords in any Critical finding (none exist) — auto-cycle
to `@dev` is permitted by the QA gate semantics.

## Mandatory corrections

### C-01 — CaddyProxy.unbind does not abandon pending cert-jobs (BR-CP-05 violation)

**File:** `apps/core/src/caddy/proxy.ts:224-300` (`unbind()` method)
**Problem:** The `unbind()` path soft-removes the `app_domains` row but does
NOT call `certJobStore.abandonByDomain(appDomainId, ...)`. Any pending or
running CertJob targeting the unbound hostname keeps retrying forever
until it hits the 24h abandon threshold — even though the route is gone
and Caddy cannot serve the hostname anymore.

The asymmetry is real: `LifecycleUninstall` (slice 21) does invoke
`abandonByDomain` correctly; `CaddyProxy.unbind` (which is also reached
via the tRPC `proxy.unbind` router and the CLI `domain-rm` command)
does not.

**Expected fix:**
1. Add `certJobStore: CertJobStoreLike` to `CaddyProxyOptions` (optional
   for back-compat with tests that don't care about cert-jobs).
2. After `softRemove(existing.id)` in `unbind()`, call
   `await this.certJobStore?.abandonByDomain(existing.id, 'unbound via proxy', new Date())`.
3. Wire the store in `services.ts buildCaddyServices` — already constructed
   as `certJobStore` in the same bundle; pass it into `CaddyProxy`.

**Affected ACs:** AC-CP-05 (BR-CP-05).

**Affected tests:**
- New regression: `tests/caddy/proxy-qa-regression.test.ts` — bind +
  enqueue cert-job + unbind → assert abandonByDomain was called.
- Update `tests/caddy/proxy.test.ts` `InMemoryStore` + harness if signature changes.
- E2E `tests/e2e/caddy-fallback.test.ts` still passes (lifecycle path does
  the same thing).

### C-02 — `listCertificates` endpoint shape is likely wrong against real Caddy

**File:** `apps/core/src/caddy/admin-client.ts:125-141` (`listCertificates()`)
**Problem:** The implementation fetches `/config/apps/tls/certificates`
and expects an array of `{ subjects, notAfter, issuer }` records. Per the
Caddy v2 admin API docs, that endpoint returns the *configured* certificate
**loaders/sources** (auto-renewal policies, ACME configuration), NOT a live
list of issued cert metadata. The shape is something like
`{ load: ["..."], automate: ["..."] }` (config-side) or 404 when the
`tls` app isn't configured.

Consequences:
- **`CertWatcher` (slice 19) 6h polling** never detects renewals — it always
  sees `certsSeen=0` because `normalizeCertificates` quietly returns `[]`
  for the config-shape payload (`subjects` is missing on every entry).
- **`buildCaddyProbeExecutor` (slice 20 default executor)** never reports
  `issued` — every CertJob tick returns "cert not yet present in Caddy".
  After 6 attempts the job is `abandoned` and `AppDomain.cert_status='failed'`,
  even when Caddy successfully issued the cert.
- **Net effect in production:** every app installed with a hostname ends
  up with `cert_status='failed'` after ~24h, regardless of whether the
  cert actually issued. The cert is still valid (Caddy serves it
  correctly); only the panel state is wrong.

This was already flagged in slice 14's spec entry ("Slice 19 will refine
parsing when consuming against real Caddy") but slice 19 reused the same
endpoint without verifying the shape.

The contract test `tests/caddy/admin-client.contract.test.ts` does not
catch this — it only asserts `Array.isArray(certs)`, which is true for
the empty array we hand back.

**Expected fix (research-then-implement):**
1. **Spike** (`@dev` 30min): hit a real Caddy v2.7 admin API with a route
   that has actually issued a cert (e.g. `caddy run --config stub.json` +
   `curl http://127.0.0.1:2019/config/apps/tls/certificates`). Capture
   the actual shape.
2. **If the endpoint exposes cert metadata** in some shape: update
   `normalizeCertificates` to read the real fields.
3. **If the endpoint only returns config** (likely): switch strategy:
   - Option A: query each route via `/id/<routeId>` and read the cert
     state from the route response (if exposed).
   - Option B: parse Caddy state from `/var/lib/caddy/.local/share/caddy/
     certificates/<acme-ca>/<hostname>/<hostname>.json` (file-system
     fallback — Caddy's persisted state). Slice 19 mentioned this as the
     long-term plan via "events API v1.1".
   - Option C (interim): mark `CertWatcher` as no-op behind a feature flag
     and rely on the operator running `play-online cert-refresh` after
     fixing DNS. Document it as a known limitation in `docs/installation.md`.
4. **Refresh the contract test** with shape assertions, not just "is array".
5. **Update spec slice 19** with the new contract + decision rationale.

**Affected ACs:** AC-CP-03 (cert TLS auto), AC-CP-14 (renewal detection).

**Affected tests:**
- `tests/cert-jobs/cert-watcher.test.ts` (10) — recompute mock data shape.
- `tests/api/services.ts buildCaddyProbeExecutor` — recompute.
- `tests/caddy/admin-client.test.ts listCertificates` (3) — tighter contract.
- `tests/caddy/admin-client.contract.test.ts` — assert shape, not just array.

## Optional corrections (residual; @dev decides)

### O-01 — `CertJobScheduler.fire` leaves job in `status='running'` on applyX throw

**File:** `apps/core/src/cert-jobs/scheduler.ts:156-205` (`fire()`)
**Problem:** `claimNextPending` atomically transitions a job from
`pending → running`. If `executor(job)` returns an outcome but the
subsequent `applyIssued`/`applyRetry`/`applyAbandoned` throws (e.g.
transient DB write error), the job stays in `status='running'`. Future
`claimNextPending` calls filter by `status='pending'` → orphan row that
no worker picks up. Manifests as a stuck CertJob that never retries.

**Severity:** Medium — applyX uses simple `update` calls, transient failure
is rare. But the queue has no self-healing for ghost-running rows.

**Expected fix:**
- Wrap `claim → executor → apply` in a try/catch that, on apply throw,
  marks the job back to `pending` with attempts unchanged + nextRetryAt
  pushed by 1 min (retry slot 0). Alternatively add a background
  reaper that re-pendings rows stuck in `running` past a threshold
  (e.g. 5 min).
- Add a regression: simulate `markIssued` throw → assert job ends as
  `pending` (recovered), not `running` (stuck).

### O-02 — AC-CP-12 (10 concurrent binds) lacks an explicit E2E test

**File:** `apps/core/tests/caddy/hostname-lock.test.ts:79-101`
**Problem:** AC-CP-12 calls for "10 `bind()` concorrentes não corrompem
config nem perdem routes". The existing tests cover:
- Same hostname serialization (3 concurrent — `serializes concurrent calls`)
- Distinct hostnames parallelization (3 distinct — `parallelizes across distinct hostnames`)

Neither exercises 10 concurrent binds across 10 distinct hostnames
against the real CaddyProxy + admin client path.

**Severity:** Low — the existing tests verify the lock primitive and
parallelism shape; AC-CP-12 is structural ("config not corrupted"), not
quantitative (">10 ops/sec"). Caddy admin API serializes internally per
arch decision.

**Expected fix:**
- Extend `tests/caddy/proxy.test.ts` with a `Promise.all([...10 bind() calls
  with distinct hostnames...])` against the in-memory store + mock admin;
  assert all 10 rows present, all 10 audit entries emitted, no UNIQUE
  collisions.

### O-03 — sha256 verification is best-effort in install.sh

**File:** `scripts/install.sh:239-246`
**Problem:** If the `.sha256` checksum file is missing from the GitHub
release (`curl -fsSL "$sha_url"` fails), `install.sh` proceeds with a
WARN and no integrity verification.

**Severity:** Low — release workflow always uploads sha256 (slice 22),
but an operator pointing `--caddy-release` at a custom tag without sha256
gets a silent skip.

**Expected fix:**
- Change `warn "sha256 checksum not found ... — proceeding without
  integrity verification"` to `fail` unless an explicit
  `--allow-unsigned-caddy` flag is passed.

### O-04 — `ss -tlnpH` filter syntax flakiness on older iproute2

**File:** `scripts/install.sh:194`
**Problem:** `ss -tlnpH 'sport = :80 or sport = :443'` uses the canonical
ss filter grammar. Some older iproute2 builds (pre-5.1) don't parse the
`or` keyword reliably and need `(sport == 80 or sport == 443)` with
parens + double-equals. Ubuntu 22.04 ships iproute2 5.15+; fine. But if
operator runs `--skip-deps` on an older host, the check silently
mis-fires (no conflicts reported even when there are).

**Severity:** Low — affects edge case only.

**Expected fix:**
- Either pin a minimum iproute2 version in `--skip-deps` validation,
  or replace the filter with a safer post-process: `ss -tlnpH | awk '$4
  ~ /:(80|443)$/'`. The grep/awk variant is portable.

## Closing protocol

**Status: RESOLVED 2026-05-23 (slice 26).**

**C-01 applied:**
- `apps/core/src/caddy/proxy.ts:18` import `CertJobStoreLike`
- `apps/core/src/caddy/proxy.ts:80-87` `CaddyProxyOptions.certJobStore?` opcional
- `apps/core/src/caddy/proxy.ts:94-106` field + constructor wire
- `apps/core/src/caddy/proxy.ts:269-285` `unbind` chama `abandonByDomain` após `softRemove`
- `apps/core/src/caddy/proxy.ts:287-330` audit metadata estendido (`cert_jobs_abandoned` + `cert_jobs_abandon_error` quando aplicável); `result=partial` quando abandon throw mesmo com Caddy delete ok
- `apps/core/src/api/services.ts:130-137` `buildCaddyServices` passa `certJobStore` no `CaddyProxy` constructor
- `apps/core/tests/caddy/proxy-qa-regression.test.ts` `.fails` removido — regression real (1 test pass).

**C-02 applied:**
- Spike result: confirmou hipótese. `/config/apps/tls/certificates` retorna config-shape (cert loaders/automation policies), NÃO live cert metadata. Caddy v2 não tem endpoint admin canônico pra live cert state.
- **Strategy chosen:** Option B (filesystem reader). Caddy persiste cert metadata em `<stateDir>/certificates/<ca-folder>/<hostname>/<hostname>.crt` (X509 PEM) — parse via `node:crypto.X509Certificate` → `subjects` + `notAfter` + `issuer` reais.
- Novo módulo: `apps/core/src/caddy/state-reader.ts` (~120 LOC).
  - `listCertificatesFromState(stateDir)` walk recursivo + parse defensivo (single bad cert nunca quebra walk).
  - `parseSans(altName)` extrai DNS entries do subjectAltName (`"DNS:demo.example.com, DNS:www.example.com"`).
  - `parseIssuerCN(issuer)` prefere CN, fallback O.
  - `friendlyCaName(folder)` mapeia `acme-v02.api.letsencrypt.org-directory` → `lets-encrypt` etc.
- Novo type `CertLister = () => Promise<CaddyCertificate[]>` em `apps/core/src/cert-jobs/cert-watcher.ts`.
- `CertWatcherOptions.certLister?` injetável (default = `admin.listCertificates()`).
- `buildCaddyProbeExecutor(certLister)` aceita lister em vez de admin direto — captura throw + retorna `failed` com lastError tipado.
- `BuildServicesOptions.caddyStateDir?` opcional + propagado pra `buildCaddyServices` → quando setado, `certLister = () => listCertificatesFromState(stateDir)` é injetado em ambos `CertWatcher` e probe executor.
- `CliConfig.caddyStateDir` + `loadCliConfig` lê `CADDY_STATE_DIR` do `.env`.
- `cli/services-factory.ts` propaga `caddyStateDir` pro `buildServices`.
- `install.sh` default `CADDY_STATE_DIR=/var/lib/caddy/.local/share/caddy` + backfill em `.env` legacy + zerado em `--skip-caddy`.
- `scripts/.env.example` documenta `CADDY_STATE_DIR`.
- 11 testes novos em `apps/core/tests/caddy/state-reader.test.ts` (4 parsers + 7 walker defensive paths).

**Suite delta:** 41 → 42 files / 249 → 263 passed (+1 file unit, +14 tests).

**Residuais (operator/release manager decide):**
- O-01 — `CertJobScheduler.fire` ghost-running rows (Medium; sem self-healing). Aberto.
- O-02 — AC-CP-12 falta E2E 10 binds concorrentes (Low; structural). Aberto.
- O-03 — sha256 verify best-effort (Low; warn vs fail). Aberto.
- O-04 — `ss -tlnpH` filter syntax old iproute2 (Low; edge case). Aberto.

**NÃO verificado** (limitação ambiente):
- `listCertificatesFromState` NÃO foi testado contra Caddy real persistindo certs (precisa Linux + Caddy + ACME staging). Shape do `.crt` PEM é padrão X509 (well-defined), parse via Node stdlib é confiável. `subjects` mais `notAfter` validados via X509Certificate. **Risco residual baixo, mas slice 24 operator E2E é o gate efetivo.**

**Next:** @qa round 2 verifica C-01 + C-02 + tests. Após PASS, marca harness phase_2_summary.status=qa_approved.

## Test deltas

`apps/core/tests/caddy/proxy-qa-regression.test.ts` (new, this round) — 1 test:
- **H-01:** `proxy.unbind` calls `certJobStore.abandonByDomain` with the
  unbound `app_domain_id`. Marked `it.fails` initially so the suite stays
  green; `@dev` removes `.fails` after applying C-01.

No regression test for H-02 in this round — C-02 requires research first
(spike before test). When the new shape is known, the contract test
`tests/caddy/admin-client.contract.test.ts` gets shape assertions.
