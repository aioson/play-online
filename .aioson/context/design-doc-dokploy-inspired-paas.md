---
description: "Dokploy-inspired PaaS — pre-dev design handoff for runtime, service taxonomy, deploy, database, domain and ops lanes"
scope: "dokploy-inspired-paas"
feature: "dokploy-inspired-paas"
agents: [dev, qa, pentester]
updated: "2026-06-03"
readiness: "ready_with_warnings"
---

# Design Doc — Dokploy-Inspired PaaS

## Problem Statement

AIOSON Play Online must evolve from an AIOSON app publishing panel into an AIOSON-first hybrid PaaS for one owner-controlled VPS. Existing AIOSON apps keep PM2 + Caddy. Generic apps and managed databases add Docker as a parallel runtime with explicit owner enablement, internal networking, Caddy-backed routing, deploy history, logs, audit and operational safety.

## Source Artifacts Consumed

- `.aioson/context/project.context.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
- `.aioson/context/requirements-dokploy-inspired-paas.md`
- `.aioson/context/spec-dokploy-inspired-paas.md`
- `.aioson/context/architecture.md`
- `.aioson/context/design-doc.md`
- `.aioson/context/conformance-dokploy-inspired-paas.yaml`
- `.aioson/context/implementation-plan-dokploy-inspired-paas.md`
- `.aioson/plans/dokploy-inspired-paas/manifest.md`
- `.aioson/plans/dokploy-inspired-paas/harness-contract.json`
- `.aioson/context/features/dokploy-inspired-paas/dossier.md`
- `.aioson/context/parallel/agent-1.status.md`
- `.aioson/context/parallel/agent-2.status.md`
- `.aioson/context/parallel/agent-3.status.md`
- `.aioson/context/parallel/ownership-map.json`
- `.aioson/context/parallel/shared-decisions.md`

## Fixed Decisions

- Docker is an explicit owner-enabled runtime; it must never be silently enabled on existing installs.
- Caddy remains the only public reverse proxy; Docker services route through a Caddy adapter.
- PM2/Caddy AIOSON app lifecycle must remain regression-green after every phase.
- Project -> Environment -> Service is the root taxonomy before broad generic app UX.
- Nixpacks is first for `auto` builds; Dockerfile is the fallback.
- Managed database MVP is Postgres plus MariaDB/MySQL; Redis is deferred.
- Single-owner VPS remains the auth model; no organizations, invites, RBAC, SSO or public API/CLI/MCP in this feature.
- Terminal web is deferred to a shared primitive outside this PRD.
- Prisma migrations stay provider-aware for MySQL/MariaDB and Postgres.

## Implementation Lanes

### Lane 1 — Runtime Foundation

Status: ready for `@dev`.

Write paths:

- `apps/core/src/docker/**`
- `apps/core/src/api/routers/runtimes.ts`
- `apps/core/src/audit/**`

Required modules:

- `apps/core/src/docker/client.ts`
- `apps/core/src/docker/runtime-checks.ts`
- `apps/core/src/docker/network.ts`
- `apps/core/src/docker/volumes.ts`
- `apps/core/src/docker/types.ts`
- `apps/core/src/api/routers/runtimes.ts`
- existing audit adapter files under `apps/core/src/audit/**`

Contracts:

- Docker checks must report daemon, socket permissions, internal network, volume root and proxy reachability.
- Docker socket is never exposed to panel code.
- Runtime mutations require owner authentication and audit log entries.
- Existing PM2, Caddy, app lifecycle, port allocator and cert-job contracts remain authoritative for AIOSON apps.

### Lane 2 — Project, Environment And Service Foundation

Status: ready for `@dev`.

Write paths:

- `apps/core/prisma/schema.prisma`
- `apps/core/prisma/migrations-mysql/**`
- `apps/core/prisma/migrations-postgresql/**`
- `apps/core/src/projects/**`
- `apps/core/src/services/**`
- `apps/core/src/api/routers/projects.ts`
- `apps/core/src/api/routers/services.ts`
- `packages/shared/src/paas/**`

Required modules:

- `apps/core/src/projects/repository.ts`
- `apps/core/src/projects/service.ts`
- `apps/core/src/projects/validators.ts`
- `apps/core/src/services/repository.ts`
- `apps/core/src/services/service.ts`
- `apps/core/src/services/status.ts`
- `apps/core/src/services/validators.ts`
- `packages/shared/src/paas/schema.ts`
- `packages/shared/src/paas/status.ts`
- `packages/shared/src/paas/dto.ts`

Contracts:

- A Project must always have at least one Environment.
- A Service must belong to exactly one Environment.
- Existing App records must be backfilled without loss of app, domain, port or runtime data.
- ID strategy follows existing Prisma conventions unless a separate ADR changes it.
- Shared Zod schemas in `packages/shared/src/paas/**` are the API boundary between core and panel.

### Lane 3 — Deploy, Databases, Domains And Ops Safety

Status: blocked until lane 1 and lane 2 contracts land.

Write paths:

- `apps/core/src/git-sources/**`
- `apps/core/src/builders/**`
- `apps/core/src/deploy-queue/**`
- `apps/core/src/databases/**`
- `apps/core/src/domains/**`
- `apps/core/src/maintenance/**`
- `apps/core/src/api/routers/deployments.ts`
- `apps/core/src/api/routers/databases.ts`
- `apps/core/src/api/routers/domains.ts`
- `apps/core/src/api/routers/backups.ts`
- `apps/core/src/api/routers/maintenance.ts`
- `apps/panel/app/(panel)/projects/**`
- `apps/panel/app/(panel)/databases/**`
- `apps/panel/app/(panel)/domains/**`
- `apps/panel/app/(panel)/runtime/**`
- `apps/panel/components/features/paas/**`
- `apps/panel/lib/paas-actions.ts`
- `apps/panel/lib/paas-client.ts`

Required modules:

- `apps/core/src/git-sources/github-adapter.ts`
- `apps/core/src/git-sources/generic-git-adapter.ts`
- `apps/core/src/builders/nixpacks.ts`
- `apps/core/src/builders/dockerfile.ts`
- `apps/core/src/deploy-queue/queue.ts`
- `apps/core/src/deploy-queue/locks.ts`
- `apps/core/src/deploy-queue/worker.ts`
- `apps/core/src/deploy-queue/log-writer.ts`
- `apps/core/src/deploy-queue/rollback.ts`
- `apps/core/src/databases/provisioner.ts`
- `apps/core/src/databases/credentials.ts`
- `apps/core/src/databases/logs.ts`
- `apps/core/src/databases/backups.ts`
- `apps/core/src/domains/caddy-docker-adapter.ts`
- `apps/core/src/domains/domain-binding.ts`
- `apps/core/src/domains/certificate-state.ts`
- `apps/core/src/maintenance/destructive-token.ts`
- `apps/core/src/maintenance/resource-snapshot.ts`
- `apps/core/src/maintenance/cleanup.ts`

Contracts:

- Generic Git must not depend on GitHub-only APIs.
- Webhooks require signature or shared-secret validation before queueing deploys.
- Per-service deploy mutation is serialized.
- Failed deploys preserve the previous healthy runtime and route.
- Managed databases expose no public host port by default.
- Cleanup must not delete active service volumes.
- Destructive actions require high-friction confirmation and audit.

## Reuse Decisions

- Reuse existing PM2 app lifecycle modules for AIOSON apps; do not route AIOSON apps through Docker in this feature.
- Reuse existing `apps/core/src/caddy/**` and `apps/core/src/cert-jobs/**` through a Docker adapter, not a second proxy.
- Reuse existing `apps/core/src/audit/**`; extend action coverage instead of creating a parallel audit system.
- Reuse existing owner auth path for all PaaS routers; do not add RBAC.
- Reuse existing panel shadcn/ui and `apps/panel/components/features/**` conventions for operational UI.
- Use `packages/shared/src/paas/**` for shared DTO/schema/status vocabulary.

## Componentization And File-Size Notes

- Keep Docker adapter files split by responsibility: client, checks, network, volumes, containers, image prune and types.
- Keep project/service persistence separated into repository, service and validators files.
- Keep deploy queue split into queue, locks, worker, log writer and rollback to avoid large mutation-heavy files.
- Keep panel PaaS components granular: tables, status badges, log panes, health panels, database connection cards and destructive dialogs.
- If any implementation file is estimated above 500 lines, `@dev` must pause with split options before continuing.

## Security And Safety Constraints

- Owner authentication is mandatory for runtime, project, service, deploy, database, domain, backup and maintenance routes.
- Data-layer lookups must enforce ownership or single-installation containment.
- Docker, Git, DB and backup secrets must never be logged; logs must redact secret-like values.
- Git URLs and webhook-derived URLs require SSRF controls before server-side fetch/clone.
- Runtime, deploy, proxy, database destructive and cleanup mutations require locks or transactions.
- Webhook replay/dedupe must be durable through `WebhookEvent`.
- Database credentials are encrypted at rest and exposed only through authenticated API responses.

## Verification Contract

Minimum before `@qa`:

- `pnpm typecheck`
- `pnpm build`
- `pnpm test`
- Provider-aware Prisma migration checks for MySQL/MariaDB and Postgres.
- PM2/Caddy regression evidence after lane 1 and after domain adapter changes.
- Docker integration tests when Docker is available; otherwise document environment skip and keep unit/API tests green.

Acceptance mapping:

- Lane 1 covers AC-dip-001 and AC-dip-002, plus harness C1-C2.
- Lane 2 covers AC-dip-003 through AC-dip-005, plus harness C3.
- Lane 3 covers AC-dip-006 through AC-dip-028, plus harness C4-C15 and advisory A1.

## Warnings

- The Sheldon manifest still has draft metadata, while Gate C and the implementation plan are approved. Treat `.aioson/context/implementation-plan-dokploy-inspired-paas.md` plus `.aioson/context/parallel/*.status.md` as the execution contract unless the workflow CLI requires manifest normalization.
- `ui-spec-dokploy-inspired-paas.md` does not exist. This is not blocking for lane 1 or lane 2. Lane 3 panel work must follow PRD visual identity, architecture UX handoff and `aioson-play-os-ui`.
- Bootstrap memory is missing 0/4. This is advisory for broad work, not a blocker for the lane-scoped implementation package.

## Next Agent

Recommended next agent: `@dev`.

Action: execute lane 1 and lane 2 first. Do not start lane 3 until lane 1 and lane 2 handoff notes confirm runtime and service-taxonomy contracts are implemented and verified.
