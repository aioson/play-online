# Plan — Project Environment Service Model

## Scope

Introduce the minimum product taxonomy needed to manage apps, databases and future services without adding full multi-user organizations/RBAC.

## New Or Modified Entities

- Project
- Environment
- Service
- ServiceType
- ServiceRuntime
- ServiceStatus
- EnvironmentVariableScope

## User Flows Covered

- Owner creates a Project.
- System creates a default `production` Environment.
- Owner creates app or database Services inside an Environment.
- Dashboard groups services by Project and Environment.

## Acceptance Criteria

- AC-PES-01: Owner can create, list, rename and archive a Project.
- AC-PES-02: Every Project has at least one Environment.
- AC-PES-03: Default Environment is `production`.
- AC-PES-04: Service belongs to exactly one Environment.
- AC-PES-05: Service has type `application`, `database`, or `internal`.
- AC-PES-06: Existing AIOSON app records can be represented or linked without data loss.
- AC-PES-07: No multi-user role model is exposed in MVP UI.

## Implementation Sequence

1. Model Project and Environment.
2. Model Service as generic container for app/database records.
3. Map existing App records to the new taxonomy.
4. Add dashboard grouping.
5. Add migration/backfill plan for existing installations.

## External Dependencies

- Existing Prisma schema
- Existing App/AppDomain/AppRuntime records

## Notes For @dev

- Use snake_case DB naming and camelCase TS APIs.
- Migration must be idempotent for existing single-app installations.
- Avoid introducing Organization/RBAC until explicitly scoped.

## Notes For @qa

- Test migration with existing App records.
- Verify archived Project behavior does not delete services.
- Verify empty states for first Project and first Environment.

## Reference Sources

- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `researchs/dokploy/docs/03-gap-analysis.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`

