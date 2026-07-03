# Plan — Generic Git App Deploy

## Scope

Deploy generic applications from Git into Docker runtime using auto-detect build for priority stacks and Dockerfile fallback.

## New Or Modified Entities

- GitProviderConnection
- GitRepository
- BuildConfig
- BuildType
- GenericApplicationService
- DeploymentJob
- DeploymentArtifact
- WebhookEndpoint

## User Flows Covered

- Owner connects GitHub or enters a generic Git URL.
- Owner selects repository, branch and build type.
- System builds app using Nixpacks/Railpack or Dockerfile fallback.
- System deploys container and reports status/logs.

## Acceptance Criteria

- AC-GAD-01: Owner can create an application service from GitHub repository.
- AC-GAD-02: Owner can create an application service from generic Git URL.
- AC-GAD-03: Build type supports `auto` and `dockerfile` at minimum.
- AC-GAD-04: Priority fixtures pass or fail with actionable errors: Next.js, Laravel/PHP, Node API, Python/FastAPI, static/Vite.
- AC-GAD-05: Build logs stream to the panel and persist after completion.
- AC-GAD-06: Failed build leaves service in failed state with retry action.
- AC-GAD-07: Successful deploy records commit SHA, branch and deployed image/container reference.

## Implementation Sequence

1. Define build config and provider abstractions.
2. Implement GitHub source first.
3. Implement generic Git clone flow.
4. Add build strategy interface.
5. Add auto-detect runner after `@architect` chooses Nixpacks/Railpack.
6. Add Dockerfile fallback.
7. Add fixture suite.

## External Dependencies

- GitHub API/OAuth or app connection
- Git CLI or provider SDK
- Nixpacks/Railpack/Docker build system
- Docker runtime foundation

## Notes For @dev

- Keep provider credentials encrypted.
- Validate webhook signatures before triggering deploy.
- Do not support all providers until GitHub + generic Git are stable.

## Notes For @qa

- Run fixture matrix on clean environment.
- Test private repo auth failure.
- Test branch not found, build script missing and Dockerfile missing.

## Reference Sources

- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `researchs/dokploy/docs/06-analise-video-fonte.md`

