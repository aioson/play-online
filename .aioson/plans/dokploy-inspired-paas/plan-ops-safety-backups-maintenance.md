# Plan — Ops Safety Backups Maintenance

## Scope

Add operational guardrails for a VPS-hosted PaaS: backup posture, cleanup, resource visibility, destructive confirmations and audit coverage.

## New Or Modified Entities

- BackupJob
- BackupDestination
- MaintenanceTask
- ResourceSnapshot
- DestructiveActionToken
- AuditLog extension

## User Flows Covered

- Owner sees whether database backup is configured.
- Owner runs manual backup for database.
- Owner performs safe cleanup of Docker build cache or unused images.
- System warns about resource pressure.

## Acceptance Criteria

- AC-OSB-01: Owner can configure at least one backup destination or see backup unavailable state.
- AC-OSB-02: Owner can trigger manual backup for managed database.
- AC-OSB-03: Backup job result is logged and visible.
- AC-OSB-04: Destructive operations require typed confirmation or equivalent high-friction confirmation.
- AC-OSB-05: Docker cleanup actions show expected impact before execution.
- AC-OSB-06: Cleanup action is audit logged.
- AC-OSB-07: Panel surfaces low disk or high resource warning.
- AC-OSB-08: No cleanup command deletes active service volumes.

## Implementation Sequence

1. Define backup posture and destination support.
2. Implement manual DB backup.
3. Add backup job logs.
4. Add resource snapshot collection.
5. Add Docker cleanup safe commands.
6. Add destructive confirmation guard.
7. Add audit log coverage.

## External Dependencies

- Database engine dump tools
- Optional S3-compatible storage
- Docker image/container/volume inspection

## Notes For @dev

- Start with manual backup; schedule can follow.
- Never prune volumes without service ownership checks.
- Keep cleanup allowlist explicit.

## Notes For @qa

- Verify backup file exists and non-empty.
- Verify failed backup surfaces error.
- Verify cleanup cannot remove active DB volume.
- Verify audit logs include actor, action, target and result.

## Reference Sources

- `researchs/dokploy/docs/05-gaps-adicionais.md`
- `researchs/dokploy/docs/06-analise-video-fonte.md`

