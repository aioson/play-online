# Plan — Deploy Queue Logs Rollback

## Scope

Make deploys operable: queue jobs, cancel or fail safely, persist logs, validate webhooks and expose deploy history.

## New Or Modified Entities

- DeployQueue
- DeployJob
- DeployJobStatus
- BuildLog
- AppLog
- WebhookEvent
- RollbackCandidate placeholder

## User Flows Covered

- Push triggers webhook deploy.
- Owner watches deploy logs.
- Owner cancels queued/running deploy when supported.
- Failed deploy leaves actionable recovery state.

## Acceptance Criteria

- AC-DQL-01: Webhook deploy validates provider signature or shared secret.
- AC-DQL-02: Deploy jobs have queued, running, succeeded, failed and cancelled states.
- AC-DQL-03: Two deploys for same service cannot mutate runtime concurrently.
- AC-DQL-04: Build logs persist after job completes.
- AC-DQL-05: Owner can retry failed deploy.
- AC-DQL-06: Owner can cancel queued deploy.
- AC-DQL-07: Running deploy cancellation is either supported or explicitly blocked with reason.
- AC-DQL-08: Deploy history includes commit, branch, actor/source, duration and result.
- AC-DQL-09: Failed deploy does not replace a previously healthy service unless health check passed.

## Implementation Sequence

1. Choose queue implementation.
2. Define job state machine.
3. Wire Git webhook events to queue.
4. Add per-service concurrency lock.
5. Persist build logs.
6. Add retry/cancel actions.
7. Add health check and rollback candidate strategy.

## External Dependencies

- Redis or chosen queue store
- Git provider webhooks
- Docker runtime
- Existing DeployLog model

## Notes For @dev

- Queue must be recoverable after process restart.
- Avoid losing logs when build process exits early.
- Health checks should be explicit per service.

## Notes For @qa

- Test duplicate webhook events.
- Test two pushes in quick succession.
- Test process crash during running job.
- Test unhealthy deploy does not replace healthy one.

## Reference Sources

- `researchs/dokploy/docs/03-gap-analysis.md`
- `researchs/dokploy/docs/05-gaps-adicionais.md`

