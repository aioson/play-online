# Plan — Proxy Domains SSL

## Scope

Route PM2 applications and Docker services through a unified domain and HTTPS contract without deciding prematurely whether Caddy remains the only proxy or Traefik is introduced for Docker.

## New Or Modified Entities

- ProxyProvider
- ProxyRoute
- DomainBinding
- CertificateState
- ServicePort
- RedirectRule placeholder

## User Flows Covered

- Owner assigns custom domain to Docker application.
- System validates DNS and binds route to service.
- System provisions HTTPS or reports actionable certificate state.
- Existing PM2 app domain flow remains intact.

## Acceptance Criteria

- AC-PDS-01: Existing Caddy PM2 domain flow still passes.
- AC-PDS-02: Docker application can be routed through domain binding.
- AC-PDS-03: DNS validation runs before route activation.
- AC-PDS-04: Certificate state is visible as pending, active, failed or retrying.
- AC-PDS-05: Route mutation is serialized to avoid proxy config races.
- AC-PDS-06: Proxy provider decision is encapsulated behind a service contract.
- AC-PDS-07: Failure to issue HTTPS does not leave orphan route state.

## Implementation Sequence

1. Define proxy provider interface.
2. Adapt current Caddy implementation to interface.
3. Architect decides Caddy-only Docker adapter or Traefik provider.
4. Implement Docker service route binding.
5. Add certificate state reporting.
6. Add route rollback on failure.

## External Dependencies

- Caddy current build
- Optional Traefik decision
- DNS/Let's Encrypt behavior
- Existing AppDomain/CertJob models

## Notes For @dev

- Keep route mutations locked.
- Do not leak provider-specific labels/config into product layer.
- Preserve current Caddy JSON/admin API behavior.

## Notes For @qa

- Test concurrent route creation.
- Test DNS not pointed.
- Test cert failure fallback.
- Test PM2 and Docker route coexistence.

## Reference Sources

- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `.aioson/context/prd-aioson-play-online.md`

