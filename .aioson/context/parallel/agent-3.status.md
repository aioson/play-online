# Parallel Lane Status - agent-3

## Metadata
- lane: agent-3
- role: @dev
- owner: lane-3
- status: pending
- priority: medium
- updated_at: 2026-06-03T19:31:00.000Z

## Scope
Deploy, databases, domains and operational safety after the foundation lanes.

- Implement GitHub/generic Git sources, Nixpacks-first builder and Dockerfile fallback.
- Implement deploy queue, persistent logs, webhook validation and failed-deploy preservation.
- Implement managed Postgres and MariaDB/MySQL provisioning with internal networking.
- Extend Caddy domain/SSL adapter for Docker-backed services.
- Add manual backup, cleanup dry-run, destructive confirmation and panel finish.

## Context Package
- `.aioson/context/project.context.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
- `.aioson/context/requirements-dokploy-inspired-paas.md`
- `.aioson/context/conformance-dokploy-inspired-paas.yaml`
- `.aioson/context/architecture.md`
- `.aioson/context/spec-dokploy-inspired-paas.md`
- `.aioson/context/implementation-plan-dokploy-inspired-paas.md`
- `.aioson/plans/dokploy-inspired-paas/manifest.md`
- `.aioson/plans/dokploy-inspired-paas/harness-contract.json`
- `.aioson/context/features/dokploy-inspired-paas/dossier.md`
- `.aioson/installed-skills/aioson-play-os-ui/SKILL.md`

## Ownership
- lane_key: lane-3
- scope_keys: phase-3-generic-git-app-deploy, phase-4-managed-databases-networking, phase-5-proxy-domains-ssl, phase-6-deploy-queue-logs-rollback, phase-7-ops-safety-backups-maintenance
- write_scope: Git/build/deploy queue; databases; domains; backups; maintenance; PaaS panel surface.
- write_paths: apps/core/src/git-sources/**, apps/core/src/builders/**, apps/core/src/deploy-queue/**, apps/core/src/databases/**, apps/core/src/domains/**, apps/core/src/maintenance/**, apps/core/src/api/routers/deployments.ts, apps/core/src/api/routers/databases.ts, apps/core/src/api/routers/domains.ts, apps/core/src/api/routers/backups.ts, apps/core/src/api/routers/maintenance.ts, apps/panel/app/(panel)/projects/**, apps/panel/app/(panel)/databases/**, apps/panel/app/(panel)/domains/**, apps/panel/app/(panel)/runtime/**, apps/panel/components/features/paas/**, apps/panel/lib/paas-actions.ts, apps/panel/lib/paas-client.ts

## Dependencies
- lane-1
- lane-2

## Shared Contract Constraints
- Generic Git must not depend on GitHub-only APIs.
- Managed databases expose no public port by default.
- Webhook-triggered deploys require signature or shared-secret validation.
- Failed deploys preserve the previous healthy runtime and route.
- Destructive operations require high-friction confirmation and audit log.

## Merge
- merge_rank: 3
- merge_strategy: lane-index-asc

## Deliverables
- [ ] Code changes completed
- [ ] Deploy/database/domain verification completed
- [ ] Panel states verified
- [ ] Handoff note written

## Blockers
- Waiting for lane-1 and lane-2 contracts before runtime-mutating implementation.

## Notes
- Completion signal: DONE, DONE_WITH_CONCERNS, or BLOCKED.
