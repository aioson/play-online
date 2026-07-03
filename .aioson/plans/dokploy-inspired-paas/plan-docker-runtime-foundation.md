# Plan — Docker Runtime Foundation

## Scope

Add Docker as a supported runtime foundation for generic apps and managed services while preserving PM2/Caddy behavior for existing AIOSON apps.

## New Or Modified Entities

- RuntimeProvider
- DockerRuntime
- RuntimeCapability
- RuntimeHealth
- RuntimeInstallState
- AuditLog extension for runtime operations

## User Flows Covered

- Owner enables Docker runtime.
- System validates Docker availability, version, network and volume paths.
- Owner sees runtime health and can proceed to Project creation.

## Acceptance Criteria

- AC-DRF-01: Existing PM2 app lifecycle tests still pass.
- AC-DRF-02: Docker runtime can be detected as installed, missing, unhealthy or unsupported.
- AC-DRF-03: Docker enablement creates or verifies the internal Play Online Docker network.
- AC-DRF-04: Runtime operations require owner authentication.
- AC-DRF-05: Runtime enablement writes an audit event with actor, action and result.
- AC-DRF-06: Docker disablement is blocked while Docker services exist.
- AC-DRF-07: Health check reports Docker daemon, network and volume root status.

## Implementation Sequence

1. Define runtime abstraction contract.
2. Implement DockerRuntime detection and health check.
3. Add runtime state persistence.
4. Add authenticated API/CLI actions for enable/check.
5. Add audit events.
6. Verify PM2/Caddy regression suite.

## External Dependencies

- Docker Engine
- Host Linux permissions for Docker socket
- Existing Play Online auth/session layer

## Notes For @dev

- Do not mount broad Docker socket access into frontend contexts.
- Keep Docker calls behind a service boundary in `apps/core`.
- Treat Docker socket access as privileged host control.

## Notes For @qa

- Validate PM2 regression before and after Docker enablement.
- Test missing Docker, stopped daemon and permission-denied cases.
- Verify audit logs for success and failure.

## Reference Sources

- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `researchs/dokploy/docs/02-aioson-current-state.md`
- `researchs/dokploy/docs/04-implementation-roadmap.md`

