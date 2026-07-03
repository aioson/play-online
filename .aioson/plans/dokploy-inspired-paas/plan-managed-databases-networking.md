# Plan — Managed Databases And Internal Networking

## Scope

Create managed database services in Docker with generated credentials, persistent volumes and internal hostname access for application services.

## New Or Modified Entities

- DatabaseService
- DatabaseEngine
- DatabaseCredential
- DatabaseVolume
- InternalHostname
- ServiceNetworkBinding
- BackupPolicy placeholder

## User Flows Covered

- Owner creates Postgres or MySQL/MariaDB database.
- System generates credentials and internal hostname.
- Owner links application env vars to database connection.
- App connects to DB through internal network.

## Acceptance Criteria

- AC-MDN-01: Owner can create Postgres database service.
- AC-MDN-02: Owner can create MySQL or MariaDB database service.
- AC-MDN-03: Database credentials are generated and stored as encrypted secrets.
- AC-MDN-04: Database service has persistent volume.
- AC-MDN-05: Database service is not publicly exposed by default.
- AC-MDN-06: Application service can connect to database using internal hostname.
- AC-MDN-07: Database logs are visible in the panel.
- AC-MDN-08: Delete/reset data actions require destructive confirmation.
- AC-MDN-09: Backup posture is visible before service is labeled production-safe.

## Implementation Sequence

1. Define supported database engines for MVP.
2. Implement credential generation and secret storage.
3. Implement Docker volume creation.
4. Implement DB container lifecycle.
5. Implement internal network aliases.
6. Add app env suggestion/linking.
7. Add logs and destructive action confirmations.

## External Dependencies

- Docker runtime foundation
- Postgres image
- MySQL or MariaDB image
- Secret encryption mechanism

## Notes For @dev

- Do not expose DB ports unless an explicit future story enables it.
- Separate generated credentials from displayable connection hints.
- Treat backup/restore as a gate for production safety.

## Notes For @qa

- Verify app-to-DB connectivity inside network.
- Verify public port is closed by default.
- Verify volume survives container restart/recreate.
- Verify secrets do not appear in logs.

## Reference Sources

- `researchs/dokploy/docs/03-gap-analysis.md`
- `researchs/dokploy/docs/06-analise-video-fonte.md`

