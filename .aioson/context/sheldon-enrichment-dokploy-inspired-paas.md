---
target_prd: ".aioson/context/prd-dokploy-inspired-paas.md"
feature: dokploy-inspired-paas
rounds: 1
last_enrichment_date: 2026-06-03
plan_path: ".aioson/plans/dokploy-inspired-paas/manifest.md"
sizing_score: 24
sizing_decision: "Path B — external phased plan"
---

# Sheldon Enrichment — Dokploy-Inspired PaaS

## Source Context

- PRD: `.aioson/context/prd-dokploy-inspired-paas.md`
- Briefing source: `.aioson/briefings/dokploy-inspired-paas/briefings.md`
- Fresh research cache: `researchs/dokploy/summary.md` and docs `01` through `06`, created 2026-06-03
- Feature dossier: `.aioson/context/features/dokploy-inspired-paas/dossier.md`
- Brain query: no matching procedural nodes for `sdd,classification,ordering`; loaded architecture-decision brain defaults from index

No new web search was run. The Dokploy research cache is current for this session and already covers architecture, current state, gap analysis, roadmap, OpenAPI-derived gaps, and user-value analysis.

## Sizing

Score: **24** → **Path B: external phased plan**.

Sizing drivers:
- Main entities above 3: Project, Environment, Service, Runtime, Deployment, Database, Domain, Backup, GitProvider, BuildConfig, QueueJob, AuditLog.
- Distinct delivery phases above 1: foundation, model, app deploy, databases, proxy, operations, safety.
- External integrations: Docker, Git providers, buildpacks, DNS/SSL/proxy, DB engines, webhooks, S3-compatible backup.
- User flows above 3: enable runtime, create project/db, deploy app, auto-deploy, operate/maintain.
- AC complexity above 10: yes.

Decision: this cannot be safely enriched only inside the PRD. The work needs a phase manifest and phase files before `@analyst` turns it into requirements.

## Improvements Applied

### Critical

1. **Phase boundary defined.**
   - Applied through `.aioson/plans/dokploy-inspired-paas/manifest.md`.
   - Why: the PRD scope spans runtime, data model, deploy pipeline, databases, proxy, queue, logs, backups, and safety.

2. **MVP tightened around AIOSON-first hybrid PaaS.**
   - Decision: preserve PM2/Caddy for apps AIOSON and add Docker for generic apps/databases.
   - Why: avoids clone-by-checklist competition with Dokploy while preserving existing product value.

3. **Verification shifted from feature list to binary criteria.**
   - Added harness contract with `URGENT` mode.
   - Why: Docker socket, secrets, webhooks, databases, and DNS/SSL create a sensitive operational surface.

4. **Architecture choices deferred to owners.**
   - Caddy vs Traefik, Nixpacks vs Railpack, Docker default vs optional, backup gate and terminal sharing are deferred.
   - Why: these are architectural or business trade-offs, not product copy decisions.

### Important

5. **Risk sequencing clarified.**
   - Foundation must land before Project/Environment/Service model.
   - App deploy must land before templates and broad provider support.
   - Databases must include backup posture before being treated as production-safe.

6. **Current Play Online compatibility made non-negotiable.**
   - Regression zero for PM2/Caddy app publishing is a plan-level acceptance criterion.
   - Why: the current shipped path cannot be broken by the PaaS expansion.

7. **Templates, API/CLI/MCP, multi-user and multi-server explicitly deferred.**
   - Why: valuable, but they amplify scope before the core app+database+domain+webhook loop is proven.

## Improvements Discarded

- Full Dokploy parity as a success condition.
- Multi-server/Swarm production support in the first delivery plan.
- Multi-user organizations/RBAC as MVP requirement.
- OpenAPI/CLI/MCP as first-release deliverables.
- GPU, SSO enterprise, white-label and billing.

## Premade Decisions

1. The feature is **MEDIUM** and requires full downstream workflow.
2. The first release is **AIOSON-first hybrid PaaS**, not Dokploy parity.
3. PM2/Caddy compatibility for existing apps is mandatory.
4. Docker is introduced for generic apps and managed databases.
5. The plan uses an external phased plan in `.aioson/plans/dokploy-inspired-paas/`.
6. Gate A remains pending until `@analyst` produces requirements and spec skeleton.

## Deferred Decisions

1. **Docker install posture:** optional, default, or feature flag.
   - Owner: `@architect` with product input.
   - Due: before Phase 1 implementation.
2. **Proxy strategy:** Caddy adapter vs Traefik for Docker services.
   - Owner: `@architect`.
   - Due: before Phase 5.
3. **Build system:** Nixpacks, Railpack, both, or staged adoption.
   - Owner: `@architect` + `@analyst`.
   - Due: before Phase 3.
4. **Database launch set:** Postgres + MySQL/MariaDB vs including Redis.
   - Owner: `@product` + `@analyst`.
   - Due: before Phase 4.
5. **Backup gate:** whether DB managed services can launch without restore.
   - Owner: `@product` + `@architect`.
   - Due: before Phase 4 acceptance.
6. **Terminal ownership:** this PaaS PRD vs `play-online-studio`.
   - Owner: `@product` + `@architect`.
   - Due: before any terminal phase.

## Reference Sources

- `researchs/dokploy/summary.md`
- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `researchs/dokploy/docs/02-aioson-current-state.md`
- `researchs/dokploy/docs/03-gap-analysis.md`
- `researchs/dokploy/docs/04-implementation-roadmap.md`
- `researchs/dokploy/docs/05-gaps-adicionais.md`
- `researchs/dokploy/docs/06-analise-video-fonte.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
- `.aioson/briefings/dokploy-inspired-paas/briefings.md`

