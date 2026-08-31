---
feature: dokploy-inspired-paas
classification: MEDIUM
gate: A
gate_status: approved
source_prd: ".aioson/context/prd-dokploy-inspired-paas.md"
source_plan: ".aioson/plans/dokploy-inspired-paas/manifest.md"
---

# Requirements — Dokploy-Inspired PaaS

## Feature Summary

Add an AIOSON-first hybrid PaaS layer to Play Online: PM2/Caddy remains the supported path for existing AIOSON apps, while Docker becomes the runtime for generic apps and managed databases. The first release must prove the core loop: enable Docker runtime, organize services by Project/Environment, deploy a generic Git app, create a managed database, route domain/SSL, auto-deploy on push, and operate safely with logs, queue, audit and backup posture.

## Classification Result

Official score: **6 → MEDIUM**.

| Dimension | Score | Rationale |
|---|---:|---|
| User types | 2 | owner, dev AIOSON, operador técnico leve, app/service actors |
| External integrations | 2 | Docker, Git providers, build system, proxy/SSL/DNS, DB engines, webhooks, optional S3 |
| Business rules | 2 | runtime coexistence, deploy queue, secrets, internal networking, rollback and destructive safeguards |

Gate A is blocking and approved by this artifact.

## New Entities And Fields

### Project

Groups services for one owner installation.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| slug | string | no | unique per installation; kebab-case |
| name | string | no | max 120 |
| description | text | yes | |
| status | enum | no | active, archived |
| default_environment_id | uuid | yes | FK to Environment after creation |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |
| archived_at | timestamp | yes | set only when status=archived |

### Environment

Defines deployment context inside a Project.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| project_id | uuid | no | FK Project |
| slug | string | no | unique per project; default production |
| name | string | no | max 120 |
| kind | enum | no | production, staging, development, custom |
| status | enum | no | active, archived |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |
| archived_at | timestamp | yes | |

### Service

Generic root for applications, databases and internal services.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| environment_id | uuid | no | FK Environment |
| slug | string | no | unique per environment; kebab-case |
| name | string | no | max 120 |
| type | enum | no | application, database, internal |
| runtime | enum | no | pm2, docker, external |
| status | enum | no | draft, queued, building, running, stopped, failed, degraded, archived |
| source_kind | enum | yes | aioson_marketplace, github, generic_git, dockerfile, internal |
| app_id | uuid | yes | optional link to existing App |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |
| archived_at | timestamp | yes | |

### RuntimeState

Tracks runtime availability and installation state.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| runtime | enum | no | pm2, docker |
| status | enum | no | missing, installing, healthy, unhealthy, unsupported, disabled |
| version | string | yes | runtime version string |
| enabled_at | timestamp | yes | |
| disabled_at | timestamp | yes | blocked when active services exist |
| last_checked_at | timestamp | yes | |
| last_error | text | yes | sanitized |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### RuntimeHealthCheck

Stores latest check result for runtime components.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| runtime_state_id | uuid | no | FK RuntimeState |
| component | enum | no | daemon, socket_permissions, internal_network, volume_root, proxy_reachability |
| status | enum | no | healthy, unhealthy, unknown |
| detail | text | yes | sanitized |
| checked_at | timestamp | no | default now |

### GitProviderConnection

Represents Git provider access usable by app deploy.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| provider | enum | no | github, generic_git |
| display_name | string | no | |
| status | enum | no | connected, invalid, revoked |
| encrypted_token_ref | string | yes | required for GitHub/private providers |
| provider_account_id | string | yes | |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |
| revoked_at | timestamp | yes | |

### GitRepositorySource

Source configuration for an application service.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service; type=application |
| connection_id | uuid | yes | FK GitProviderConnection |
| repository_url | string | no | HTTPS or provider URL |
| provider_repository_id | string | yes | |
| default_branch | string | no | |
| deploy_branch | string | no | |
| monorepo_root | string | yes | relative path |
| watch_paths | json | yes | deferred; null in MVP unless supported |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### BuildConfig

Defines how an application service builds.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service; unique |
| build_type | enum | no | auto, dockerfile |
| auto_builder | enum | yes | nixpacks, railpack; chosen by @architect |
| dockerfile_path | string | yes | default Dockerfile when build_type=dockerfile |
| build_context | string | yes | relative path |
| build_command | string | yes | |
| start_command | string | yes | |
| output_port | int | yes | required before route activation |
| env_strategy | enum | no | service_only, inherited |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### DeploymentJob

Queue item for build/deploy/redeploy.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service |
| source | enum | no | manual, webhook, retry |
| status | enum | no | queued, running, succeeded, failed, cancelled |
| commit_sha | string | yes | |
| branch | string | yes | |
| actor_type | enum | no | owner, webhook, system |
| actor_id | string | yes | owner id or webhook id |
| started_at | timestamp | yes | |
| finished_at | timestamp | yes | |
| duration_ms | int | yes | |
| error_code | string | yes | |
| error_message | text | yes | sanitized |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### DeploymentLogLine

Persistent deploy/build log.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| deployment_job_id | uuid | no | FK DeploymentJob |
| stream | enum | no | stdout, stderr, system |
| sequence | int | no | unique per deployment job |
| message | text | no | secrets redacted |
| created_at | timestamp | no | default now |

### WebhookEndpoint

Endpoint configuration for auto-deploy.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service |
| provider | enum | no | github, generic |
| secret_hash | string | no | never store raw shared secret |
| status | enum | no | active, disabled, revoked |
| last_triggered_at | timestamp | yes | |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### WebhookEvent

Received webhook audit and dedupe record.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| webhook_endpoint_id | uuid | no | FK WebhookEndpoint |
| provider_event_id | string | yes | dedupe when available |
| event_type | string | no | |
| signature_valid | boolean | no | |
| status | enum | no | rejected, queued, ignored |
| rejection_reason | string | yes | |
| deployment_job_id | uuid | yes | FK DeploymentJob |
| received_at | timestamp | no | default now |

### DatabaseService

Details for Service type `database`.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service; unique |
| engine | enum | no | postgres, mysql, mariadb |
| engine_version | string | yes | image tag |
| internal_hostname | string | no | unique within internal network |
| internal_port | int | no | engine default unless overridden |
| public_port_enabled | boolean | no | default false |
| status | enum | no | provisioning, running, stopped, failed, backup_required, archived |
| volume_name | string | no | Docker volume name |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### DatabaseCredential

Encrypted database credential metadata.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| database_service_id | uuid | no | FK DatabaseService |
| username | string | no | |
| database_name | string | no | |
| encrypted_password | text | no | encrypted at rest |
| credential_kind | enum | no | root, app_user |
| created_at | timestamp | no | default now |
| rotated_at | timestamp | yes | |

### ServiceNetworkBinding

Network membership and alias for a Service.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service |
| network_name | string | no | default Play Online internal network |
| alias | string | no | unique per network |
| exposed_publicly | boolean | no | default false |
| created_at | timestamp | no | default now |

### DomainBinding

Public domain assignment to a Service.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service |
| hostname | string | no | unique |
| target_port | int | no | service internal port |
| status | enum | no | pending_dns, pending_proxy, active, failed, disabled |
| dns_checked_at | timestamp | yes | |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### CertificateState

HTTPS state for a DomainBinding.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| domain_binding_id | uuid | no | FK DomainBinding |
| status | enum | no | pending, active, failed, retrying, http_only |
| provider | enum | no | caddy, traefik, custom |
| last_error | text | yes | sanitized |
| expires_at | timestamp | yes | |
| checked_at | timestamp | yes | |

### BackupDestination

Where backups can be sent.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| kind | enum | no | local, s3_compatible |
| name | string | no | |
| encrypted_config | text | yes | required for S3-compatible |
| status | enum | no | active, invalid, disabled |
| created_at | timestamp | no | default now |
| updated_at | timestamp | no | auto-update |

### BackupJob

Manual backup execution record.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | no | FK Service; database service in MVP |
| destination_id | uuid | yes | FK BackupDestination |
| status | enum | no | queued, running, succeeded, failed |
| artifact_uri | string | yes | not set on failure |
| size_bytes | bigint | yes | |
| started_at | timestamp | yes | |
| finished_at | timestamp | yes | |
| error_message | text | yes | sanitized |
| created_at | timestamp | no | default now |

### MaintenanceTask

Safe operational maintenance task.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| kind | enum | no | docker_prune_images, docker_prune_build_cache, docker_prune_stopped_containers |
| status | enum | no | queued, running, succeeded, failed, blocked |
| requested_by | string | no | owner id |
| dry_run_summary | json | yes | expected impact |
| result_summary | json | yes | actual impact |
| created_at | timestamp | no | default now |
| finished_at | timestamp | yes | |

### ResourceSnapshot

Periodic or on-demand resource snapshot.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| service_id | uuid | yes | null for host-level snapshot |
| scope | enum | no | host, service |
| cpu_percent | decimal | yes | |
| memory_bytes | bigint | yes | |
| disk_bytes | bigint | yes | |
| network_rx_bytes | bigint | yes | |
| network_tx_bytes | bigint | yes | |
| collected_at | timestamp | no | default now |

### DestructiveActionToken

Short-lived confirmation record for destructive operations.

| Field | Type | Nullable | Constraints |
|---|---|---:|---|
| id | uuid | no | primary key |
| action | enum | no | delete_service, reset_database, cleanup_docker |
| target_type | string | no | |
| target_id | uuid | no | |
| required_phrase | string | no | |
| consumed_at | timestamp | yes | |
| expires_at | timestamp | no | |
| created_by | string | no | owner id |
| created_at | timestamp | no | default now |

## Changes To Existing Entities

### App

- Add optional `service_id` link or equivalent mapping table so existing AIOSON apps can appear inside Project/Environment/Service.
- Existing app lifecycle must continue to work if no Project/Environment grouping exists before migration.

### AppDomain / CertJob

- Must be adaptable into the DomainBinding/CertificateState model or mapped by adapter.
- Caddy-specific state must not leak into generic product requirements.

### DeployLog

- Existing DeployLog should either back DeploymentJob/DeploymentLogLine or be explicitly mapped by `@architect`.
- New deploy history must preserve commit, branch, source, duration and result for generic apps.

### GitHubConnection

- May be reused for GitProviderConnection(provider=github).
- Generic Git must not depend on GitHub-only APIs.

### InstallAuditLog

- Must cover Docker runtime operations, Docker service operations, destructive actions, webhook rejects and maintenance tasks.

## Relationships

- Project has many Environments.
- Environment belongs to Project.
- Environment has many Services.
- Service belongs to Environment.
- Service may link to existing App for AIOSON app compatibility.
- Service type application may have one GitRepositorySource and one BuildConfig.
- Service type database has one DatabaseService.
- DatabaseService has many DatabaseCredentials.
- Service has many DeploymentJobs.
- DeploymentJob has many DeploymentLogLines.
- Service has many DomainBindings.
- DomainBinding has one CertificateState.
- Service has many ServiceNetworkBindings.
- Service has many BackupJobs.
- BackupJob may target one BackupDestination.
- WebhookEndpoint belongs to Service.
- WebhookEvent belongs to WebhookEndpoint and may link to DeploymentJob.
- RuntimeHealthCheck belongs to RuntimeState.
- MaintenanceTask and DestructiveActionToken must emit audit entries.

## Migration Additions

Ordered migration plan:

1. Create Project.
2. Create Environment.
3. Create Service.
4. Backfill default Project and `production` Environment for existing installation.
5. Link existing App records to Service records without deleting existing App data.
6. Create RuntimeState and RuntimeHealthCheck.
7. Create GitProviderConnection and GitRepositorySource.
8. Create BuildConfig.
9. Create DeploymentJob and DeploymentLogLine.
10. Create WebhookEndpoint and WebhookEvent.
11. Create DatabaseService and DatabaseCredential.
12. Create ServiceNetworkBinding.
13. Create DomainBinding and CertificateState or adapter mapping for existing AppDomain/CertJob.
14. Create BackupDestination and BackupJob.
15. Create MaintenanceTask, ResourceSnapshot and DestructiveActionToken.
16. Extend audit logging coverage for privileged actions.

## Business Rules

- REQ-dip-001: Existing PM2/Caddy AIOSON app publishing must remain functional after every phase.
- REQ-dip-002: Docker runtime operations require authenticated owner session.
- REQ-dip-003: Docker runtime cannot be disabled while Docker-backed services exist.
- REQ-dip-004: A Project must always have at least one Environment.
- REQ-dip-005: A Service must belong to exactly one Environment.
- REQ-dip-006: Service type controls required child data: application requires build/source config; database requires DatabaseService config.
- REQ-dip-007: MVP must not expose multi-user Organizations/RBAC.
- REQ-dip-008: GitHub is the first-class provider; generic Git URL must work without GitHub-specific APIs.
- REQ-dip-009: Build type must support `auto` and `dockerfile` at minimum.
- REQ-dip-010: Auto builder choice remains an architecture decision; requirements must support either Nixpacks or Railpack.
- REQ-dip-011: All build and deploy logs must persist after job completion.
- REQ-dip-012: Failed builds must leave service recoverable with retry action.
- REQ-dip-013: Webhook-triggered deploys must validate signature or shared secret before queueing.
- REQ-dip-014: Two deploy jobs for the same Service must not mutate runtime concurrently.
- REQ-dip-015: Failed deploy must not replace the last healthy version unless a health check passed.
- REQ-dip-016: Managed databases must not expose public host ports by default.
- REQ-dip-017: Managed database credentials must be generated and encrypted at rest.
- REQ-dip-018: Application services must be able to connect to database services via internal hostname.
- REQ-dip-019: Destructive database actions require high-friction confirmation.
- REQ-dip-020: Domain route mutation must be serialized to avoid proxy config races.
- REQ-dip-021: DNS validation must run before route activation.
- REQ-dip-022: Certificate state must be visible and actionable.
- REQ-dip-023: Manual database backup must create a visible job result or explicit failure record.
- REQ-dip-024: Docker cleanup must never remove active service volumes.
- REQ-dip-025: Every privileged Docker, deploy, domain, backup and cleanup operation must create an audit entry.
- REQ-dip-026: Templates, multi-server, API/CLI/MCP and full RBAC are deferred unless a later artifact explicitly scopes them.

## Acceptance Criteria

- AC-dip-001: Existing PM2/Caddy app lifecycle and domain tests pass after Docker runtime foundation.
- AC-dip-002: Runtime health reports Docker daemon, socket permission, internal network and volume root states.
- AC-dip-003: A Service cannot exist without exactly one Environment.
- AC-dip-004: Every Environment belongs to exactly one Project.
- AC-dip-005: Existing App records are linked/backfilled without loss of app, domain, port or runtime data.
- AC-dip-006: Owner can create a GitHub-backed application service.
- AC-dip-007: Owner can create a generic Git URL application service without GitHub API.
- AC-dip-008: Build type supports `auto` and `dockerfile`.
- AC-dip-009: Priority fixtures report pass/fail with actionable errors for Next.js, Laravel/PHP, Node API, Python/FastAPI and static/Vite.
- AC-dip-010: Build logs stream during deploy and persist after completion.
- AC-dip-011: Successful deploy records branch, commit SHA and runtime artifact reference.
- AC-dip-012: Invalid webhook request is rejected and valid request queues a DeploymentJob.
- AC-dip-013: Per-service deployment concurrency is blocked or serialized.
- AC-dip-014: Failed deploy leaves previous healthy runtime active.
- AC-dip-015: Owner can retry failed deploy.
- AC-dip-016: Postgres database service can be created with encrypted credentials and persistent volume.
- AC-dip-017: MySQL or MariaDB database service can be created with encrypted credentials and persistent volume.
- AC-dip-018: Managed database has no public port binding by default.
- AC-dip-019: Application service connects to managed database through internal hostname.
- AC-dip-020: Database logs are visible in panel/API.
- AC-dip-021: Docker application can be routed through a custom domain.
- AC-dip-022: Certificate state appears as pending, active, failed, retrying or http_only.
- AC-dip-023: Proxy/domain failure does not leave orphan active route state.
- AC-dip-024: Manual database backup produces a visible success or failure record.
- AC-dip-025: Destructive operations fail without confirmation and write audit log when executed.
- AC-dip-026: Cleanup dry-run shows expected impact before execution.
- AC-dip-027: Cleanup cannot delete active service volumes.
- AC-dip-028: Panel surfaces low disk or high resource warning.

## Edge Cases

- Docker is not installed.
- Docker daemon is stopped.
- Docker socket permission denied.
- Docker internal network already exists with incompatible settings.
- Docker volume root is unavailable or low disk.
- Existing App records predate Project/Environment migration.
- Owner archives Project with active services.
- Service slug collides within an Environment.
- GitHub token revoked.
- Private repo access denied.
- Generic Git URL unreachable.
- Branch not found.
- Auto build cannot detect stack.
- Dockerfile path missing.
- Build succeeds but service exposes no port.
- Build logs contain secret-looking values and must be redacted.
- Webhook replay or duplicate delivery.
- Two pushes arrive close together.
- Deploy process crashes mid-job.
- Health check fails after new container starts.
- Database image pull fails.
- Database credentials generation fails.
- Database volume already exists from a previous failed attempt.
- App tries to access DB before DB is ready.
- Domain DNS points elsewhere.
- Certificate issuance fails or rate-limits.
- Proxy route reload fails after config write.
- Backup destination invalid.
- Backup succeeds but artifact is empty.
- Cleanup dry run differs from execution result.
- Destructive confirmation expires before use.

## Out Of Scope For This Feature

- Full Dokploy/Coolify parity.
- Multi-user Organizations, invitations, RBAC, SSO/SAML and custom roles.
- Multi-server/Swarm production rollout.
- Full public OpenAPI, CLI package and MCP server.
- Cloud hosted billing, Stripe and enterprise plans.
- GPU support.
- Large template marketplace.
- Replacing PM2/Caddy for existing AIOSON apps.

## Gate A Assessment

Gate A: **approved**.

- Objectives are clear: AIOSON-first hybrid PaaS.
- Expected behaviors are described through entities, business rules and ACs.
- Constraints and out-of-scope are explicit.
- Open architecture decisions are documented for `@architect`.
- Requirement IDs exist for business rules.
- Acceptance criteria are independently verifiable.

