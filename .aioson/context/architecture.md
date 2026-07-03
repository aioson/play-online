---
feature: dokploy-inspired-paas
generated_by: architect
generated_at: 2026-06-03
classification: MEDIUM
source_prd: .aioson/context/prd-dokploy-inspired-paas.md
source_requirements: .aioson/context/requirements-dokploy-inspired-paas.md
source_plan: .aioson/plans/dokploy-inspired-paas/manifest.md
gate: B
gate_status: approved
---

# Architecture — Dokploy-Inspired PaaS

## Architecture overview

AIOSON Play Online becomes an AIOSON-first hybrid PaaS. Existing AIOSON apps keep the PM2 + Caddy lifecycle, while generic apps and managed databases run through Docker under a separate runtime contract.

The feature is implemented as domain modules inside the existing monorepo: `apps/core` owns runtime, persistence, jobs and tRPC API; `apps/panel` owns the operational UI; `packages/shared` owns reusable schemas and public DTOs.

## Architectural decisions

| Decision | Choice | Rationale |
|---|---|---|
| Docker posture | Explicit owner-enabled feature flag | Avoids changing existing installations silently and lets runtime health fail closed when Docker is unavailable. |
| Proxy strategy | Keep Caddy as the only public reverse proxy | The project already has Caddy admin API, route builder, hostname lock and cert jobs. Adding Traefik would create dual proxy ownership and route races. |
| Docker routing | Route Docker services through Caddy upstreams to container internal IP/alias and port | Preserves the existing domain/SSL surface while adding a Docker adapter behind it. |
| Build system | Nixpacks first for `auto`, Dockerfile fallback | Nixpacks covers the priority fixtures with lower integration cost. Railpack remains deferred until a failing fixture justifies it. |
| Database MVP | Postgres plus MariaDB/MySQL | Matches requirements and current Prisma dual-provider posture. Redis is deferred because it changes service semantics and backup expectations. |
| Deploy queue | Per-service serialized queue with host-level locks for Docker/proxy mutation | Prevents concurrent mutation of one service and avoids proxy/port/network races. |
| Backup gate | Manual backup required for managed DB launch; restore workflow documented and tested later | Lets DB services launch with visible backup evidence while keeping restore UX out of MVP scope. |
| Terminal web | Deferred shared primitive, not owned by this PRD | Avoids duplicating future `play-online-studio` shell/exec work. |

## Folder/module structure

```text
apps/core/
  prisma/
    schema.prisma
    migrations-mysql/
    migrations-postgresql/
  src/
    api/
      routers/
        projects.ts
        services.ts
        runtimes.ts
        deployments.ts
        databases.ts
        domains.ts
        backups.ts
        maintenance.ts
      services.ts
    docker/
      client.ts
      runtime-checks.ts
      network.ts
      volumes.ts
      containers.ts
      image-prune.ts
      types.ts
    projects/
      repository.ts
      service.ts
      validators.ts
    services/
      repository.ts
      service.ts
      status.ts
      validators.ts
    git-sources/
      github-adapter.ts
      generic-git-adapter.ts
      repository.ts
      validators.ts
    builders/
      nixpacks.ts
      dockerfile.ts
      detector.ts
      types.ts
    deploy-queue/
      queue.ts
      locks.ts
      worker.ts
      log-writer.ts
      rollback.ts
    databases/
      provisioner.ts
      credentials.ts
      logs.ts
      backups.ts
      repository.ts
    domains/
      domain-binding.ts
      caddy-docker-adapter.ts
      certificate-state.ts
    maintenance/
      destructive-token.ts
      resource-snapshot.ts
      cleanup.ts
    audit/
      index.ts
      logger.ts
      prisma-adapter.ts

apps/panel/
  app/(panel)/
    projects/page.tsx
    projects/[project]/page.tsx
    projects/[project]/[environment]/services/[service]/page.tsx
    projects/[project]/[environment]/services/[service]/deployments/page.tsx
    projects/[project]/[environment]/services/[service]/logs/page.tsx
    projects/[project]/[environment]/services/[service]/settings/page.tsx
    databases/page.tsx
    domains/page.tsx
    runtime/page.tsx
  components/features/paas/
    project-list.tsx
    service-table.tsx
    service-status-badge.tsx
    deploy-log-pane.tsx
    runtime-health-panel.tsx
    database-connection-card.tsx
    destructive-action-dialog.tsx
  lib/
    paas-actions.ts
    paas-client.ts

packages/shared/src/
  paas/
    schema.ts
    status.ts
    dto.ts
```

Existing modules remain authoritative for their current scope:

- `apps/core/src/pm2-wrapper`, `lifecycle`, `port-allocator`: PM2 AIOSON app lifecycle.
- `apps/core/src/caddy`, `cert-jobs`: public routing and certificate state.
- `apps/core/src/audit`: privileged action logging.
- `apps/panel/components/features`: existing app, domain, logs and wizard UI.

## Migration order

Use the analyst migration order without redesigning entities:

1. Add `Project`, `Environment`, `Service`.
2. Backfill one default project and one `production` environment.
3. Link existing `App` rows to `Service` rows while preserving app id, slug, ports, domains and runtime state.
4. Add `RuntimeState` and `RuntimeHealthCheck`.
5. Add Git source and build records.
6. Add deploy queue records and persistent log lines.
7. Add webhook endpoint and event records.
8. Add database service, credential and internal network records.
9. Add domain binding and certificate state adapters.
10. Add backup, maintenance, resource snapshot and destructive action records.
11. Extend audit action coverage for Docker, deploy, domain, backup and cleanup operations.

Prisma migrations must remain provider-aware: MySQL/MariaDB migrations are committed under `migrations-mysql`, Postgres variants under `migrations-postgresql`, and `schema.postgresql.prisma` is generated by the existing script pattern.

## Models and relationships

The persistence model follows `.aioson/context/requirements-dokploy-inspired-paas.md` as source of truth.

- `Project` has many `Environment`; every project gets a `production` environment at creation.
- `Environment` has many `Service`.
- `Service` is the root operational unit and may represent application, database or internal service.
- Existing `App` links optionally to `Service`; legacy PM2 app lifecycle must continue when the service link is absent during migration.
- Application service has one `GitRepositorySource` and one `BuildConfig`.
- Database service has one `DatabaseService`, many `DatabaseCredential`, one or more `ServiceNetworkBinding`, and many `BackupJob`.
- `DeploymentJob` belongs to `Service`; `DeploymentLogLine` is append-only and ordered by `(deployment_job_id, sequence)`.
- `DomainBinding` belongs to `Service`; `CertificateState` mirrors Caddy/cert-job state without exposing Caddy internals to product entities.
- `WebhookEndpoint` belongs to `Service`; `WebhookEvent` is the durable dedupe and rejection audit record.
- `MaintenanceTask`, `ResourceSnapshot` and `DestructiveActionToken` are host/service operational safety records.

ID strategy: use Prisma-native ids consistent with the existing schema during implementation. Requirements use `uuid` as logical identifiers, but @dev must preserve current BigInt conventions unless a migration ADR explicitly approves uuid adoption across the schema.

## Integration architecture

### Docker runtime

`apps/core/src/docker` is a thin adapter over Docker CLI or daemon API. It must expose typed operations for runtime checks, network creation, volume creation, container lifecycle, logs and prune dry-runs.

The Docker socket is never exposed to the panel. All Docker operations pass through authenticated tRPC/API handlers and are audit logged.

Runtime health checks report:

- daemon availability
- socket permission
- internal network presence
- volume root availability and disk pressure
- Caddy reachability for Docker upstreams

### Internal networking

Create one managed network for Play Online Docker services, for example `aioson-play-online`. Service aliases are derived from `ServiceNetworkBinding.alias` and must be unique within the network.

Managed databases never publish host ports by default. Application containers connect to databases using internal hostname and engine port.

### Build and deploy

`apps/core/src/builders` owns build detection and build execution. `auto` resolves to Nixpacks first. `dockerfile` uses the configured Dockerfile path and build context.

`apps/core/src/deploy-queue` owns deployment jobs:

- queue one job per manual, webhook or retry event
- hold a per-service lock during build/runtime mutation
- hold a proxy mutation lock when writing Caddy routes
- stream build logs to subscribers and persist `DeploymentLogLine`
- promote a new container only after health check passes
- preserve the previous healthy container/route on failure

### Git providers

GitHub remains first-class through existing `GitHubConnection` where possible. Generic Git URL must be implemented without GitHub-only API calls.

Provider-specific secrets are stored encrypted or referenced through encrypted token refs. Webhook secrets are stored as hashes, never raw.

### Proxy, domains and SSL

Caddy remains the public edge. Existing `caddy/route-builder`, `hostname-lock`, `admin-client` and `cert-jobs` are extended through a Docker service adapter.

Domain activation sequence:

1. validate hostname format and uniqueness
2. check DNS before route activation
3. acquire hostname/proxy lock
4. write Caddy route to Docker upstream
5. store `DomainBinding` and `CertificateState`
6. surface pending, active, failed, retrying or http_only in API/UI

Domain failure must not leave an active product state unless Caddy route verification passed.

### Databases and backups

`apps/core/src/databases` provisions Postgres and MariaDB/MySQL containers with persistent Docker volumes and generated credentials.

Credential rules:

- generate root/admin and app user credentials
- encrypt stored passwords at rest
- redact credentials from logs
- expose connection hints through authenticated API only

Manual backup is implemented as a `BackupJob` for database services. A backup produces either an artifact URI with size or an explicit failure record. Restore is not a first-release UI flow, but backup metadata must be designed so restore can be added without schema churn.

## Cross-cutting concerns

### Auth and authorization

This remains a single-owner VPS product in MVP. Every API route that reads or mutates PaaS resources requires the existing owner session/auth path. No multi-user organization or RBAC model is introduced.

Ownership/IDOR checks still apply at the data layer: every service lookup must join through environment/project or otherwise prove it belongs to the single installation context.

### Validation

Use Zod schemas in `packages/shared/src/paas` for request/response shapes shared by `apps/core` and `apps/panel`.

Server-side validation must enforce:

- kebab-case slugs and max lengths
- safe Git URL schemes and host validation
- relative path constraints for monorepo root, Dockerfile path and build context
- hostname syntax and duplicate detection
- destructive confirmation token expiry and phrase match
- maintenance dry-run before execution

### Security baseline

Applies as MEDIUM/audit-blocking:

- SEC-SBD-03: data-layer ownership checks for project, environment, service, deployment, DB, backup and domain endpoints.
- SEC-SBD-04: transactional or locked boundaries for deploy promotion, proxy mutation, DB destructive actions and cleanup.
- SEC-SBD-05: Docker/Git/DB/S3 secrets never committed or logged; loaded from env or encrypted storage.
- SEC-SBD-06: Git repository URLs and webhook callback-derived URLs require allowlists/SSRF controls when followed server-side.
- SEC-SBD-07: managed database volumes and backup destinations default-deny; no public DB port by default.
- SEC-SBD-08: webhook endpoints require signature/shared-secret validation and rate limiting.

### Logging and observability

Operational logs are split by purpose:

- `DeploymentLogLine`: build/deploy streams, redacted.
- database logs: streamed from Docker with redaction and bounded retention.
- `InstallAuditLog`: privileged operations and security-relevant rejects.
- `RuntimeHealthCheck`: current runtime/component state.
- `ResourceSnapshot`: host/service resource readings for UI warnings.

No log line may contain raw credentials, bearer tokens, webhook secrets, DB passwords or private SSH material.

### Error handling

API errors must return actionable categories without leaking secrets:

- runtime_missing
- runtime_unhealthy
- git_access_denied
- build_detection_failed
- build_failed
- healthcheck_failed
- webhook_signature_invalid
- proxy_route_failed
- certificate_failed
- database_provision_failed
- backup_failed
- destructive_confirmation_required

## Phase architecture

### Phase 1 — docker-runtime-foundation

Build `docker` module, runtime enable flag, health checks, network/volume root checks and audit coverage. Existing PM2/Caddy tests are mandatory regression evidence.

### Phase 2 — project-environment-service-model

Add project/environment/service persistence and backfill. Existing `App` rows become service-linked without deleting or rewriting the PM2 lifecycle.

### Phase 3 — generic-git-app-deploy

Add Git source, build config, Nixpacks/Dockerfile build path, deploy queue worker and health-check promotion. Fixtures: Next.js, Laravel/PHP, Node API, Python/FastAPI and static/Vite.

### Phase 4 — managed-databases-networking

Provision Postgres and MariaDB/MySQL containers on the internal Docker network. Generate encrypted credentials and expose connection hints to application services.

### Phase 5 — proxy-domains-ssl

Extend Caddy domain route contracts for Docker-backed services. Keep certificate state visible and serialize route mutation.

### Phase 6 — deploy-queue-logs-rollback

Harden queue semantics, webhook authenticity, persistent logs, retry, cancel posture and failed deploy preservation.

### Phase 7 — ops-safety-backups-maintenance

Add manual DB backup, cleanup dry-runs, destructive confirmations, resource warnings and maintenance audit trail.

## Implementation sequence for @pm and @dev

1. @pm creates `.aioson/context/implementation-plan-dokploy-inspired-paas.md` from the seven Sheldon phases plus this architecture.
2. @dev starts with provider-aware Prisma migrations and tests for Project/Environment/Service backfill.
3. Implement Docker runtime checks before any service creation UI.
4. Add API routers and shared Zod DTOs for projects, services, runtime health and deploy jobs.
5. Implement generic Git + builder abstraction with fixtures before adding broad UI affordances.
6. Implement managed DB provisioning and internal networking before public domain routing for Docker apps.
7. Extend Caddy route adapter for Docker services and verify PM2 route regressions.
8. Add deploy queue, webhook validation, log persistence and failed-deploy preservation.
9. Add backups, cleanup dry-run and destructive confirmation.
10. Run full workspace verification: `pnpm typecheck`, `pnpm build`, `pnpm test`, plus targeted Docker integration tests where available.

## UX/UI handoff

`@ux-ui` must design the PaaS surface as an operational dashboard, not a marketing page or OS shell.

Key screens:

- Runtime health and enablement
- Projects list
- Project detail with environments and services
- Create service flow: application or database
- Service detail with overview, deployments, logs, domains, env vars and settings
- Database detail with credentials, logs and backup action
- Domain/certificate state
- Maintenance and cleanup dry-run

Component constraints:

- Reuse shadcn/ui and existing `apps/panel/components/features` patterns.
- Use dense tables, status badges, split panes, modals for destructive actions and monospace logs.
- State vocabulary must include running, building, failed, queued, degraded, stopped, backup-needed and attention-required.

UX risks:

- Do not hide infrastructure failure behind generic messages.
- Make previous healthy deploy preservation visible after failed deploys.
- Make DB public exposure default-deny obvious.
- Keep destructive actions high-friction but not confusing.

## Explicit non-goals/deferred items

- No full Dokploy/Coolify parity.
- No Traefik adoption in MVP.
- No Docker Swarm, multi-server or cluster scheduling.
- No multi-user organizations, invites, RBAC, SSO or custom roles.
- No public OpenAPI, CLI package or MCP server.
- No Redis-managed service in first release.
- No broad one-click template marketplace.
- No terminal web in this PRD.
- No replacement of PM2/Caddy for existing AIOSON apps.

## Gate B checklist

- Technical approach chosen: Docker adapter + Caddy edge + Nixpacks first + provider-aware Prisma.
- Module/folder structure defined for `apps/core`, `apps/panel` and `packages/shared`.
- Component dependencies explicit across Docker, deploy queue, proxy, DB, audit and UI.
- Risks and non-goals documented.
- Rationale exists for non-obvious decisions.
- @pm can create the implementation plan without inventing architecture.

> **Gate B:** Architecture approved — @dev can proceed.

## SF-04 — Actor provenance for audit (decision 2026-07-03)

**Problema:** `protectedProcedure` autentica apenas o shared secret; mutations PaaS confiam em `input.actorUserId` para o audit — qualquer caller com o secret forja autoria (SF-dokploy-inspired-paas-04, ASVS V7.1.1/V16.x).

**Decisão — actor derivado do transporte, atribuição fora do body (proporcional ao threat model single-tenant):**

1. **`Context.actor` server-side.** `createContext` passa a montar `actor: { kind, userId }`:
   - `kind: 'panel'` fixo para chamadas HTTP (o painel é o único cliente HTTP interno em produção; CLI não usa HTTP — instancia services direto e recebe `kind: 'cli'` na factory; call sites internos do core — webhook handler, cert jobs, resurrect — usam `kind: 'system'`/`'webhook'`).
   - `userId` lido do header **`x-actor-user`**, injetado exclusivamente pelo client central do painel (`apps/panel/lib/internal-api.ts`) a partir da **sessão server-side** (iron-session/OwnerSession) — nunca do payload que atravessa client components.
2. **Superfície PaaS obrigatória:** os routers PaaS (`projects`, `services`, `deployments`, `databases`, `domains`, `runtimes`) deixam de aceitar `actorUserId` no input (schemas em `packages/shared/src/paas/**` removem o campo — sem consumidores externos; a UI PaaS ainda não existe, custo de contrato é zero agora). Mutations PaaS **rejeitam** (`BAD_REQUEST`) requisição HTTP sem `x-actor-user` válido (formato validado por Zod, length cap).
3. **Audit:** rows registram `actorUserId` (do header/factory) + `metadata.actor_kind` + `metadata.actor_transport: 'http'|'in-process'`. Sem migration — `metadata` é JSON existente.
4. **Superfície legada (apps/lifecycle/proxy/wizard, Phases 1-4 qa_approved):** mantém `input.actorUserId` por ora (nota de depreciação; migração oportunista futura). O escopo do SF-04 são os artefatos PaaS listados no finding.

**Racional:** no modelo single-tenant VPS, quem tem o secret já é totalmente confiável para *executar* — o risco real é integridade de *atribuição*. Mover a atribuição para um canal derivado de sessão server-side + provenance tipada elimina o caminho browser→body→audit e torna forja detectável por `actor_kind`, sem introduzir PKI/tokens por caller (complexidade desproporcional v1). Rotação do secret continua cobrindo o comprometimento do canal.

**Implementação (@dev, Docker-free):** shared schemas (drop `actorUserId` PaaS + `actorKind` type) → `context.ts`/`trpc.ts` (`ctx.actor`) → 6 routers PaaS (ctx em vez de input) → `internal-api.ts` do painel (header da sessão) → testes (header ausente rejeita; audit registra kind; CLI factory `cli`).
