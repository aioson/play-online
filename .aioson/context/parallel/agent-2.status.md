# Parallel Lane Status - agent-2

## Metadata
- lane: agent-2
- role: @dev
- owner: lane-2
- status: DONE_WITH_CONCERNS
- priority: high
- updated_at: 2026-06-03T20:31:00.000Z

## Scope
Project, Environment and Service persistence foundation.

- Add provider-aware Prisma model changes and migrations.
- Backfill existing AIOSON apps into the service taxonomy without data loss.
- Add project/service repositories, validators and API routers.
- Add shared PaaS schemas and DTOs needed by core and panel.

## Context Package
- `.aioson/context/project.context.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
- `.aioson/context/requirements-dokploy-inspired-paas.md`
- `.aioson/context/conformance-dokploy-inspired-paas.yaml`
- `.aioson/context/architecture.md`
- `.aioson/context/spec-dokploy-inspired-paas.md`
- `.aioson/context/implementation-plan-dokploy-inspired-paas.md`
- `.aioson/plans/dokploy-inspired-paas/harness-contract.json`

## Ownership
- lane_key: lane-2
- scope_keys: phase-2-project-environment-service-model, models-and-relationships, validation, shared-paas-schemas
- write_scope: Project/Environment/Service model; shared PaaS schemas; project/service routers.
- write_paths: apps/core/prisma/schema.prisma, apps/core/prisma/migrations-mysql/**, apps/core/prisma/migrations-postgresql/**, apps/core/src/projects/**, apps/core/src/services/**, apps/core/src/api/routers/projects.ts, apps/core/src/api/routers/services.ts, packages/shared/src/paas/**

## Dependencies

## Shared Contract Constraints
- A Service must belong to exactly one Environment.
- Every Project must have at least one Environment.
- Existing App records must retain app, domain, port and runtime data.
- ID strategy follows existing Prisma conventions unless an ADR changes it.

## Merge
- merge_rank: 2
- merge_strategy: lane-index-asc

## Deliverables
- [x] Code changes completed
- [x] Migration/backfill verification completed
- [x] Orphan rejection tests completed
- [x] Handoff note written

## Blockers
- [none]

## Notes
- Completion signal: DONE, DONE_WITH_CONCERNS, or BLOCKED.
- DONE_WITH_CONCERNS: Prisma schema, MySQL/Postgres migration SQL, shared schemas, repositories and routers implemented. Orphan rejection tests pass. Provider migration SQL was not applied against live MySQL/Postgres in this session.
