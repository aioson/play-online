---
feature: dokploy-inspired-paas
status: approved
created_by: pm
created_at: 2026-06-03
classification: MEDIUM
gate: C
gate_status: approved
---

# Implementation Plan — Dokploy-Inspired PaaS

## Gate C Summary

Gate C is approved. Gate A is covered by `.aioson/context/requirements-dokploy-inspired-paas.md`; Gate B is covered by `.aioson/context/architecture.md`. The scope is MEDIUM, implementation must preserve existing PM2/Caddy behavior after every phase, and @dev must not proceed without phase-local verification evidence.

No feature-specific `ui-spec-dokploy-inspired-paas.md` exists yet. This is not blocking Gate C because the PRD `Visual identity` section and architecture `UX/UI handoff` define the UI constraints; @dev must keep panel work dense, operational, shadcn-based, and aligned with `aioson-play-os-ui`.

## Required Context Package

1. `.aioson/context/project.context.md`
2. `.aioson/context/prd-dokploy-inspired-paas.md`
3. `.aioson/context/requirements-dokploy-inspired-paas.md`
4. `.aioson/context/conformance-dokploy-inspired-paas.yaml`
5. `.aioson/context/architecture.md`
6. `.aioson/context/spec-dokploy-inspired-paas.md`
7. `.aioson/plans/dokploy-inspired-paas/manifest.md`
8. `.aioson/plans/dokploy-inspired-paas/harness-contract.json`
9. `.aioson/context/features/dokploy-inspired-paas/dossier.md`
10. `.aioson/installed-skills/aioson-play-os-ui/SKILL.md`

## Pre-Taken Decisions

- Docker is explicit owner-enabled runtime, never silently enabled.
- Caddy remains the only public reverse proxy; no Traefik in MVP.
- Generic app builds use Nixpacks first and Dockerfile fallback.
- Managed database MVP is Postgres plus MariaDB/MySQL; Redis is deferred.
- Existing PM2/Caddy AIOSON app lifecycle must stay green in every phase.
- Single-owner VPS model remains; no organizations, invites, RBAC, SSO or public API/CLI/MCP in this feature.
- Terminal web is deferred to a shared primitive and is not owned by this PRD.
- Prisma migrations must stay provider-aware for MySQL/MariaDB and Postgres.

## Execution Sequence

| Phase | Scope | Primary files | Done criteria |
|---|---|---|---|
| 1 | Docker runtime foundation | `apps/core/src/docker/*`, `apps/core/src/api/routers/runtimes.ts`, `apps/core/src/audit/*` | Docker health covers daemon, socket, network and volume root; owner auth + audit enforced; PM2/Caddy regression tests pass. |
| 2 | Project/Environment/Service model | `apps/core/prisma/schema.prisma`, migrations, `apps/core/src/projects/*`, `apps/core/src/services/*`, `packages/shared/src/paas/*` | Backfill links existing `App` rows without data loss; orphan Project/Environment/Service cases are rejected. |
| 3 | Generic Git app deploy | `apps/core/src/git-sources/*`, `apps/core/src/builders/*`, `apps/core/src/deploy-queue/*`, `apps/core/src/api/routers/deployments.ts` | GitHub and generic Git create application services; `auto` and `dockerfile` build types work; priority fixture matrix reports actionable pass/fail. |
| 4 | Managed databases and networking | `apps/core/src/databases/*`, `apps/core/src/docker/network.ts`, `apps/core/src/docker/volumes.ts` | Postgres and MariaDB/MySQL provision with encrypted credentials, persistent volume, no public port, internal hostname connectivity and redacted logs. |
| 5 | Proxy, domains and SSL | `apps/core/src/domains/*`, existing `apps/core/src/caddy/*`, `apps/core/src/cert-jobs/*` | Docker-backed services route through Caddy; DNS/proxy/cert state is visible; failed route activation leaves no orphan active state. |
| 6 | Queue, webhooks, logs and rollback | `apps/core/src/deploy-queue/*`, `apps/core/src/api/routers/deployments.ts`, webhook handlers, `apps/panel/lib/paas-actions.ts` | Per-service deploy mutation is serialized; invalid webhooks are rejected; logs persist; failed deploy preserves previous healthy runtime; retry is available. |
| 7 | Ops safety, backups, maintenance and panel finish | `apps/core/src/maintenance/*`, `apps/core/src/databases/backups.ts`, `apps/panel/app/(panel)/projects/*`, `apps/panel/components/features/paas/*` | Manual DB backup records success/failure; cleanup dry-run cannot delete active volumes; destructive actions require confirmation; panel surfaces resource warnings. |

## Checkpoints

- After each phase: update `.aioson/context/spec-dokploy-inspired-paas.md` with implemented entities, decisions, verification and residual risks.
- After each phase: update `.aioson/plans/dokploy-inspired-paas/manifest.md` and `harness-contract.json` with honest status for covered criteria.
- Before broad UI work: verify the design skill and reuse existing panel patterns; do not create an OS-shell or marketing surface.
- Before any Docker, webhook, DB, backup or cleanup mutation ships: add security-baseline evidence for auth, ownership, locking, secret redaction and audit.
- Minimum verification before handoff to @qa: `pnpm typecheck`, `pnpm build`, `pnpm test`, plus targeted Docker integration tests or documented environment skip.
