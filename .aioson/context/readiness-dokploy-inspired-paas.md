---
feature: "dokploy-inspired-paas"
classification: "MEDIUM"
status: "ready_with_warnings"
generated_by: "discovery-design-doc"
generated_at: "2026-06-03"
next_agent: "dev"
source_design_doc: ".aioson/context/design-doc-dokploy-inspired-paas.md"
---

# Readiness — Dokploy-Inspired PaaS

## Readiness Status

`ready_with_warnings`

`@dev` can proceed with lane 1 and lane 2. Lane 3 remains blocked until lane 1 and lane 2 contracts land.

## Downstream Recommendation

Next agent: `@dev`.

Recommended action:

1. Execute lane 1: Docker runtime foundation.
2. Execute lane 2: Project/Environment/Service persistence foundation.
3. Stop before lane 3 unless lane 1 and lane 2 are verified and their handoff notes are written.

## Artifacts Consumed

- `.aioson/context/project.context.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
- `.aioson/context/requirements-dokploy-inspired-paas.md`
- `.aioson/context/spec-dokploy-inspired-paas.md`
- `.aioson/context/architecture.md`
- `.aioson/context/design-doc.md`
- `.aioson/context/design-doc-dokploy-inspired-paas.md`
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

## Implementation Paths Proposed

### Lane 1 — Ready

- `apps/core/src/docker/**`
- `apps/core/src/api/routers/runtimes.ts`
- `apps/core/src/audit/**`

Modules to create or update:

- `apps/core/src/docker/client.ts`
- `apps/core/src/docker/runtime-checks.ts`
- `apps/core/src/docker/network.ts`
- `apps/core/src/docker/volumes.ts`
- `apps/core/src/docker/containers.ts`
- `apps/core/src/docker/image-prune.ts`
- `apps/core/src/docker/types.ts`
- `apps/core/src/api/routers/runtimes.ts`
- existing audit files under `apps/core/src/audit/**`

### Lane 2 — Ready

- `apps/core/prisma/schema.prisma`
- `apps/core/prisma/migrations-mysql/**`
- `apps/core/prisma/migrations-postgresql/**`
- `apps/core/src/projects/**`
- `apps/core/src/services/**`
- `apps/core/src/api/routers/projects.ts`
- `apps/core/src/api/routers/services.ts`
- `packages/shared/src/paas/**`

Modules to create or update:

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

### Lane 3 — Not Ready Yet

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

Lane 3 dependency: lane 1 runtime contract and lane 2 service taxonomy contract.

## Reuse Decisions

- Reuse PM2 lifecycle, Caddy admin/route/cert modules and port allocator for existing AIOSON apps.
- Extend audit coverage through the existing audit module.
- Use the existing owner auth path; no RBAC or multi-user model.
- Use shared Zod DTOs in `packages/shared/src/paas/**`.
- Use existing panel component conventions and shadcn/ui primitives.
- Keep Caddy as the edge; do not introduce Traefik.

## Componentization And Split Notes

- Docker logic should be split into client/checks/network/volumes/containers/prune/types.
- Persistence logic should be split into repository/service/validators by domain.
- Deploy queue logic should be split into queue/locks/worker/log-writer/rollback before lane 3.
- Panel work should use focused PaaS components instead of one large service-detail file.
- Any target file projected above 500 lines requires `@dev` file-size alert and split decision.

## Warnings

- `.aioson/plans/dokploy-inspired-paas/manifest.md` still says `status: draft` and phase rows say `draft`, although Gate C is approved and orchestration assigned lanes. If the CLI blocks on manifest metadata, normalize manifest status before implementation.
- `ui-spec-dokploy-inspired-paas.md` is absent. Not blocking lane 1 or lane 2. For lane 3 UI, use PRD visual identity, architecture UX handoff and `aioson-play-os-ui`.
- Bootstrap memory is missing 0/4. Advisory only for this lane-scoped handoff.

## Blockers

- Lane 3 is blocked by lane 1 and lane 2 completion.
- No blocker remains for lane 1 or lane 2.

## Verification Required

- After lane 1: Docker runtime health checks plus PM2/Caddy regression evidence.
- After lane 2: Prisma migration/backfill tests and orphan Project/Environment/Service rejection tests.
- Before QA: `pnpm typecheck`, `pnpm build`, `pnpm test`, plus Docker integration tests or documented Docker environment skip.

## Handoff

Gate status: Gate C approved; pre-dev readiness is `ready_with_warnings`.

Next agent: `@dev`, because lane 1 and lane 2 have exact write paths, reuse contracts and verification criteria.

Action: activate `@dev`.
