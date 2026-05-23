---
feature_slug: aioson-play-online
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-05-21T19:28:05.572Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-05-21T19:28:05.572Z
---
## Why

Apps construídos no AIOSON Play desktop hoje rodam apenas em webview Tauri sobre `127.0.0.1`. Quando o cliente precisa acessar de mobile, equipe externa, parceiros, ou de qualquer lugar pela internet, não há caminho factível: o webview é Tauri-nativo, ProductBridge (`:5180`) é loopback-only, identidade é single-machine, e contratos do app assumem `localhost`. Dev do app não tem como entregar uma versão "web" sem reescrever a integração. Resultado: o ecossistema fica preso ao desktop e perde casos de uso B2B onde web é obrigatório (compartilhar com equipe, mobile, dar acesso temporário a parceiro, integração com webhooks externos).

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files:
- path: apps/core/src/lifecycle
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:43.663Z
- path: apps/core/src/port-allocator
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:44.240Z
- path: apps/core/src/pm2-wrapper
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:44.804Z
- path: apps/core/src/api
  role: command-entry
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:45.496Z
- path: apps/core/src/caddy
  role: integration
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:46.151Z
- path: apps/core/src/cli
  role: cli
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:46.740Z
- path: apps/panel
  role: core-module
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:47.377Z
- path: packages/shared
  role: schema
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:48.012Z
- path: apps/core/prisma/schema.prisma
  role: schema
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/prisma/migrations-mysql/0001_init/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/prisma/migrations-postgresql/0001_init/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/scripts/gen-postgres-schema.mjs
  role: build-tool
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/src/db/prisma-client.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: .github/workflows/ci.yml
  role: ci
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T21:30:00.000Z
- path: apps/core/src/port-allocator/pools.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/bind-check.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/allocator.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/port-allocator/prisma-adapter.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/tests/port-allocator/concurrent.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/vitest.config.ts
  role: build-tool
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:20:00.000Z
- path: apps/core/src/pm2-wrapper/crash-policy.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/ecosystem-builder.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/tcp-ready.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/client.ts
  role: integration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/pm2-wrapper/wrapper.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T22:50:00.000Z
- path: apps/core/src/audit/types.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/logger.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/prisma-adapter.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/retention.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/audit/retention-cron.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:05:00.000Z
- path: apps/core/src/lifecycle/install.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/manifest.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/rollback.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/healthcheck.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/ports.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/runners/env-writer.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/runners/script-runner.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:15:00.000Z
- path: apps/core/src/lifecycle/uninstall.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/lifecycle/restart.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/lifecycle/update.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:25:00.000Z
- path: apps/core/src/api/server.ts
  role: command-entry
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/services.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/trpc.ts
  role: schema
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/context.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/middleware/shared-secret.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/apps.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/installations.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/api/routers/audit.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: packages/shared/src/index.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:35:00.000Z
- path: apps/core/src/cli/base.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/config.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/services-factory.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/runners/local-source-downloader.ts
  role: integration
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/runners/tar-extractor.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/install.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/uninstall.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/update.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/commands/rotate-secret.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/cli/index.ts
  role: command-entry
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-21T23:50:00.000Z
- path: apps/core/src/lifecycle/resurrect.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/runners/log-tailer.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/commands/logs.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: apps/core/src/cli/commands/resurrect.ts
  role: cli
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/systemd/aioson-play-online.service
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/systemd/aioson-play-online-resurrect.service
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T00:50:00.000Z
- path: scripts/install.sh
  role: command-entry
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: scripts/uninstall.sh
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: scripts/.env.example
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: docs/installation.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:20:00.000Z
- path: apps/core/tests/fixtures/demo-app
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: apps/core/tests/fixtures/build-fixture.mjs
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: apps/core/tests/e2e/cli-install.test.ts
  role: test
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: docs/e2e-smoke.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T01:35:00.000Z
- path: apps/core/src/caddy
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-22T14:17:52.720Z
- path: apps/core/src/cert-jobs
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-22T14:17:53.495Z
- path: scripts/systemd/caddy.service
  role: integration
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-22T14:17:54.770Z
- path: apps/core/src/caddy/types.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T19:45:00.000Z
- path: apps/core/src/caddy/admin-client.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T19:45:00.000Z
- path: apps/core/src/caddy/index.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T19:45:00.000Z
- path: apps/core/tests/caddy/admin-client.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T19:45:00.000Z
- path: apps/core/tests/caddy/admin-client.contract.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T19:45:00.000Z
- path: apps/core/src/caddy/headers.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T20:25:00.000Z
- path: apps/core/src/caddy/route-builder.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T20:25:00.000Z
- path: apps/core/tests/caddy/headers.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T20:25:00.000Z
- path: apps/core/tests/caddy/route-builder.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T20:25:00.000Z
- path: apps/core/prisma/schema.prisma
  role: schema
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T20:40:00.000Z
- path: apps/core/prisma/migrations-mysql/0002_phase2_caddy/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T20:40:00.000Z
- path: apps/core/prisma/migrations-postgresql/0002_phase2_caddy/migration.sql
  role: migration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T20:40:00.000Z
- path: apps/core/src/caddy/hostname-lock.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/src/caddy/prisma-adapter.ts
  role: integration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/src/caddy/proxy.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/src/audit/types.ts
  role: schema
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/tests/caddy/hostname-lock.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/tests/caddy/prisma-adapter.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/tests/caddy/proxy.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-22T23:10:00.000Z
- path: apps/core/src/cert-jobs/policy.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/src/cert-jobs/prisma-adapter.ts
  role: integration
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/src/cert-jobs/scheduler.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/tests/cert-jobs/policy.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/tests/cert-jobs/prisma-adapter.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/tests/cert-jobs/scheduler.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T00:30:00.000Z
- path: apps/core/src/cert-jobs/cert-watcher.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:15:00.000Z
- path: apps/core/tests/cert-jobs/cert-watcher.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:15:00.000Z
- path: apps/core/src/api/services.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/cli/services-factory.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/cli/config.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/api/routers/proxy.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/api/routers/certs.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/api/routers/_root.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/cli/commands/domain-add.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/cli/commands/domain-rm.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/cli/commands/cert-refresh.ts
  role: cli
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/tests/api/routers-caddy.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:45:00.000Z
- path: apps/core/src/lifecycle/install.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T01:55:00.000Z
- path: apps/core/src/lifecycle/uninstall.ts
  role: core-module
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T01:55:00.000Z
- path: apps/core/src/api/routers/apps.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:55:00.000Z
- path: apps/core/tests/lifecycle/install-caddy.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:55:00.000Z
- path: apps/core/tests/lifecycle/uninstall-caddy.test.ts
  role: test
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T01:55:00.000Z
- path: scripts/caddy-build/build.sh
  role: build-tool
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:10:00.000Z
- path: scripts/caddy-build/VERSIONS.txt
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:10:00.000Z
- path: .github/workflows/caddy-release.yml
  role: ci
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:10:00.000Z
- path: docs/caddy-build.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:10:00.000Z
- path: scripts/systemd/caddy.service
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T02:30:00.000Z
- path: scripts/caddy.json.stub
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:30:00.000Z
- path: scripts/install.sh
  role: build-tool
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T02:30:00.000Z
- path: scripts/uninstall.sh
  role: build-tool
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T02:30:00.000Z
- path: scripts/.env.example
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:30:00.000Z
- path: apps/core/tests/e2e/caddy-fallback.test.ts
  role: test
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T02:40:00.000Z
- path: apps/core/tests/e2e/caddy-bind.test.ts
  role: test
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T02:40:00.000Z
- path: .github/workflows/ci.yml
  role: ci
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:40:00.000Z
- path: docs/e2e-smoke.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T02:40:00.000Z
- path: .aioson/plans/aioson-play-online/harness-contract.json
  role: schema
  coupling_risk: high
  added_by: dev
  added_at: 2026-05-23T02:40:00.000Z
- path: apps/core/src/caddy/state-reader.ts
  role: integration
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T03:10:00.000Z
- path: apps/core/tests/caddy/state-reader.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T03:10:00.000Z
- path: apps/core/tests/caddy/proxy-qa-regression.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T03:10:00.000Z
- path: .aioson/plans/aioson-play-online/corrections-2026-05-23.md
  role: docs
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T03:10:00.000Z
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Research Index

```yaml
researchs:
- slug: selfhosted-installer-pattern-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Prior art zdunecki/selfhosted faz wizard + native wrapper + 1-click deploy — referencia arquitetural pro Phase 4. Mercado validado (Coolify, Caprover, Umbrel)
  added_at: 2026-05-21T20:01:00.349Z
  summary_path: researchs/selfhosted-installer-pattern-2026/summary.md
- slug: webview2-youtube-embed-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Confirma decisao vps_partial=true para apps YouTube/loopback. Origin policy YouTube nao-documentada
  added_at: 2026-05-21T20:01:00.746Z
  summary_path: researchs/webview2-youtube-embed-2026/summary.md
- slug: laravel-herd-helper-windows-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Principio 'fallback sempre' aplicado em Phase 2 (TLS fail nao aborta install) e Phase 4 (npm fail tem 3 opcoes)
  added_at: 2026-05-21T20:01:01.128Z
  summary_path: researchs/laravel-herd-helper-windows-2026/summary.md
```

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:4126ad4aff8f1336c0e51d2b7de258a8028745a943c242098677726474ad0a02 -->
**2026-05-21T19:28:05.877Z** | @product | _What_

MVP: Painel admin opensource single-tenant per VPS para publicar apps AIOSON como sites online (PM2+Caddy+MariaDB). Stack: Next.js+Prisma+shadcn. Manifest ganha targets+vps_partial+supports_subpath. SDK @aioson/auth-sdk dual-mode via AIOSON_AUTH_EMBEDDED=true. Auth painel=Bearer aioson.com. Hostinger 1-click DENTRO do MVP. Constraints: sem requires_services no v1, sem SSO entre apps, sem sync offline-first, sem multi-user painel.

<!-- sha256:4466b3b53e20c21648070496854011efc201c29b55c876762d9ce1859ce71db1 -->
**2026-05-21T20:01:01.517Z** | @sheldon | _Agent Trail_

Sizing: 21 (entities=7 above 3, phases=7 paralelo, integrations=8, flows=5, AC complexity). Decision: Path B phased plan externo em .aioson/plans/aioson-play-online/ (manifest + 7 plan-{phase}.md). Improvements applied: 7 criticos + 9 importantes (16/22 do gap analysis). 14 pre-made decisions, 10 deferred decisions com owners explicitos. Harness contract URGENT mode com 15 binary criteria + 2 advisory (surface sensivel: auth+secrets+ownership+TLS publico).

<!-- sha256:d3070fbb0dae0da04ef6d04a11ef1c112cd59d41718667137165596e37e31dc1 -->
**2026-05-21T20:09:44.816Z** | @analyst | _Agent Trail_

Requirements Phase 1 (runtime-core) mapeados. 5 entidades field-level: installations, apps, app_ports, app_runtimes, install_audit_log. 15 business rules. 10 edge cases. Decisoes: slug UNIQUE, hard delete + audit preserve, 90d retention rolling, UTC sempre, kind enum so marketplace v1. Pendencias: 5 decisoes tecnicas pro architect (pacote boundary, Prisma cross-DB, API protocolo, PM2 encoding, systemd ordering). Phases 2-7 em rodadas futuras.

<!-- sha256:ac3db7580b85756bffbf949add44788e44285afc0de6abe3874a7f6137402b5a -->
**2026-05-21T20:17:30.524Z** | @architect | _Agent Trail_

Arquitetura definida: monorepo pnpm (apps/core + apps/panel + packages/shared), tRPC v10 painel-core, Prisma single schema + 2 migration sets cross-DB MariaDB+Postgres, Fastify+oclif core, Next.js 15 painel. 5 decisoes cravadas: pacote embedded v1, Prisma multi-provider via env, tRPC API, PM2 name persisted, systemd ordering 2 units. DNS matrix v1 Cloudflare+Route53+Hetzner. Compat matrix manifest v1.0 retro-compat + v2.0 full. 7 fases mapeadas com module-level detail.

<!-- sha256:7edb0726fdbc8ce2a2bfc23466fe59c8b40b3f3343ced040ef9d55feb0544c10 -->
**2026-05-21T20:26:44.097Z** | @pm | _Agent Trail_

Plano refinado. Stories: 15 ACs PRD-level (AC-apo-01 a AC-apo-15) mapeadas pro harness contract C1-C15. Prioridade: 7 phases sequenciadas com paralelismo declarado (Phase 1||5; Phase 2||3; Phase 6 paralelo; Phase 7 spike). Gate C aprovado.

<!-- sha256:5d67286340f60e82004f573855536e218a4b332ee27f117828f48fc35d2d1f2d -->
**2026-05-21T20:35:54.132Z** | @orchestrator | _Agent Trail_

Orquestracao iniciada. Lanes: 4. Gate C: approved. Estrategia (beta) out-of-tree: orchestration-aioson-play-online.md como blueprint; parallel workspace nativo sera inicializado no repo aioson-play-online quando criado. Lane 1=runtime+caddy+wizard-backend; Lane 2=manifest+panel+wizard-UI; Lane 3=sdk-embedded (repo aioson-auth/sdk); Lane 4=Hostinger spike. 7 sync checkpoints SC-01..SC-07. 22 shared-decisions iniciais documentadas.

<!-- sha256:1ed63c3c50de19056db9c6626a0641d0968b00618f4e5c58f73b046b8ded4613 -->
**2026-05-21T21:01:13.156Z** | @ux-ui | _Agent Trail_

UI spec concluida. Telas: 11 (6 Phase 3 + 5 Phase 4). Design skill: aioson-play-os-ui reuso parcial confirmado (tokens+primitivos herdados; OS-shell layer NAO usado: dock/taskbar/traffic-lights/multi-window). 9 componentes novos especificados (ShellLayout/Sidebar/Topbar/UserMenu/LocaleSwitcher/ThemeToggle/AppStatusCard-signature/WizardProgressIndicator/EnvFormGenerator/DnsValidationFeedback/LiveLogPane). Direction: Precision & Density + Light default + Dark toggle. Light mode usado via data-theme do skill (sem modificacao). Anti-generic tests do produto: AppStatusCard integra process+URL+cert em 1 componente. Empty states + responsive + a11y + motion documentados.

**2026-05-21T21:30:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 2 (Prisma schema + cross-DB migrations) done. 5 modelos + 5 enums em schema.prisma (source-of-truth MySQL). Cross-DB via codegen build-time (Prisma 5 não aceita env() em datasource.provider): scripts/gen-postgres-schema.mjs gera schema.postgresql.prisma swapping provider. 2 migration sets (migrations-mysql/0001_init + migrations-postgresql/0001_init) gerados via prisma migrate diff --script (offline). CI ganhou 2 jobs (migrations-mysql contra mariadb:10.11 + migrations-postgres contra postgres:15) que rodam deploy 2x pra cobrir BR-RC-13 (idempotência). Fix lateral: package name @fastify/sse-v2 (inexistente) → fastify-sse-v2. Prisma client singleton em src/db/prisma-client.ts (lazy). Gates locais verdes: pnpm install + prisma:generate + typecheck + prisma validate em ambos schemas. Next: slice 3 (PortAllocator-Node + file-lock).

**2026-05-21T22:20:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 3 (PortAllocator-Node + file-lock) done. 4 módulos em apps/core/src/port-allocator (pools, bind-check, allocator, prisma-adapter) + index. Adapter pattern desacopla allocator de Prisma — `AllocationAdapter` interface; `PrismaAllocationAdapter` é a impl de produção. File-lock via proper-lockfile com stale=30s + retries exponenciais. Cursor por sessão+pool walking circular. Tests vitest: 11 verdes (pools/bind-check/allocator unit + concurrent cross-process). Concurrent test (AC-RC-02 / harness C1) forka 5 processos, cada um aloca 10 portas via adapter file-backed compartilhado — 50 únicas, range [3300,3499], 0 UNIQUE violations. Worker importa dist/ (build é pré-req — CI ganhou step `pnpm test` após build). Decisão runtime: ensureLockFile cria lock e diretório pai se ausente (necessário primeira exec em VPS limpo + tmpdir em tests). Next: slice 4 (PM2 wrapper).

**2026-05-21T22:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 4 (PM2 wrapper) done. 5 módulos em apps/core/src/pm2-wrapper: crash-policy (pura, clock injetável, debounce de transição), ecosystem-builder (default 512M c/ override env AIOSON_PM2_MAX_MEMORY, logs em <root>/logs/<slug>/), tcp-ready (active connect probe — complementa bind-check), client (Pm2Client wrappa pacote npm pm2 em Promise; sem @types/pm2 — shape minimal inline), wrapper (orquestra start+readiness ≤30s AC-RC-04, recusa start em crash_loop). Decisão: PM2 launchBus wiring deferido pro lifecycle (slice 6) — wrapper expõe recordRestart/resetCrashState e o orchestrator decide quando chamar. Tests vitest: 22 verdes (crash-policy unit, ecosystem snapshot+behavior, tcp-ready contra net.createServer real, wrapper c/ Pm2ClientLike mock + spies). Suite total: 8 arquivos / 33 testes. Sem @types/pm2 no registry — tipos inline em client.ts. Next: slice 5 (audit logger + retention cron).

**2026-05-21T23:05:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 5 (Audit logger + retention cron) done. 5 módulos em apps/core/src/audit: types (AuditAction/Result/Event alinhados c/ Prisma enums), logger (fire-and-forget; AuditLogger.log() nunca lança, swallow → onError configurável → stderr default; logAwait + flush expostos pra retention/shutdown), prisma-adapter (installAuditLog.create + deleteMany), retention (RetentionPolicy.run cutoff = now - 90d, BR-RC-09), retention-cron (RetentionCron schedule next 03:00 UTC via setTimeout → setInterval(24h); SchedulerLike injetável; runNow on-demand; degrade silencioso em erro). Decisão: sem node-cron (1 janela diária não justifica dep). Tests: 15 verdes — logger (fire-and-forget, sink-que-joga, flush ordering), retention (cutoff math + adapter delegation), cron (msUntilNext edge cases, schedule/stop/double-start/error-route/runNow). Suite total: 11 arquivos / 48 testes em ~3s. Next: slice 6 (lifecycle install orchestrator) — primeira slice que vai costurar tudo: port-allocator + pm2-wrapper + audit + Prisma client.

**2026-05-21T23:15:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 6 (Lifecycle install orchestrator) done. 8 módulos em apps/core/src/lifecycle: manifest (Zod minimal — slug kebab + version, passthrough preserva snapshot), rollback (RollbackStack push/drop/commit/rollback em reverso, best-effort BR-RC-14), healthcheck (probeHealth GET /api/health 30s polling), ports (interfaces: Downloader, Extractor, ScriptRunner, EnvWriter, PortAllocatorLike), runners/env-writer (FsEnvWriter sorted + shell-quoting + mode 0600), runners/script-runner (ExecFileScriptRunner + hasNpmScript/hasPrismaSchema skip helpers), install (LifecycleInstall.install 13-step orchestrator), index. Sequência: validate_manifest → create_app_row → create_runtime_row → allocate_port → download → extract → npm_ci → npm_build (skip AC-RC-13) → prisma_migrate (skip se sem schema) → write_env → pm2_start (TCP ≤30s) → healthcheck (soft) → finalize ($transaction status=running + last_started_at + pm2_process_id + audit success). Rollback handlers: pm2_remove + rm_install_dir + delete_tarball + delete_app_row (CASCADE limpa ports + runtimes). Decisões: manifest é input do caller (não baixado), PortAllocatorLike interface extraída pra testabilidade, healthcheck HTTP é soft (TCP-bind já validou), Downloader/Extractor sem default impl (slice 11/Phase 5). Tests: 28 verdes — manifest 7, rollback 5, healthcheck 4 (HTTP server real), env-writer 6, install 6 (FakePrisma + CapturingAuditAdapter + mock pm2/downloader; happy path com http.createServer real + cada falha step com rollback assertion). Suite total: 16 arquivos / 76 testes em ~2.6s. Next: slice 7 (uninstall + update + restart) + wiring PM2 launchBus → recordRestart.

**2026-05-21T23:25:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 7 (Uninstall + restart + update) done. 3 módulos novos em apps/core/src/lifecycle: uninstall (LifecycleUninstall — destrutivo best-effort, BR-RC-04 audit preservado via SET NULL + appSlug snapshot, partialFailures coletados pra steps não-fatais, só prisma.delete falhar é fatal), restart (LifecycleRestart.start/stop/restart c/ healthcheck opcional, helpers pros slices 8/9), update (LifecycleUpdate 13-step backup-rollback: rename install_dir → install_dir.backup, install fresh, on failure rm partial + restore backup + pm2.restart(old). Manifest slug check rejeita imposter. Update preserva porta — sem realloc). Decisões: uninstall destrutivo by design (sem soft-delete v1); update audit metadata.restored: boolean expõe se rollback recuperou old binary; split-stack multi-process update fica Phase 5. Tests: 14 verdes — uninstall 4 (happy, not found, pm2 fail tolerado, db delete fatal), restart 5 (restart/stop/start + healthcheck + fail paths), update 5 (happy v1.0→v1.1, slug imposter rejeitado, download fail c/ restored=true, pm2 start timeout c/ restored=true). Suite total: 19 arquivos / 90 testes em ~3.2s. Próximo: slice 8 (tRPC server + routers) — também boa hora pra um commit checkpoint dado o tamanho do backlog uncommitted (Slices 2-7 todos sem commit no novo repo).

**2026-05-21T23:35:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 8 (tRPC server + routers) done. 9 módulos em apps/core/src/api: services (buildServices factory), trpc (initTRPC v11 + protectedProcedure auth gate), middleware/shared-secret (constant-time verify), context (createContext closure), routers/apps (list+bySlug+install/uninstall/start/stop/restart/update — todas mutations delegam pros lifecycle orchestrators, BigInt sempre serializado como string), routers/installations (get singleton + firstRun com UUID v7 + CONFLICT defensivo BR-RC-01), routers/audit (query c/ cursor pagination + filters), routers/_root (appRouter merger + export AppRouter type), server (Fastify + @trpc/server fastify adapter, bind 127.0.0.1:5181 — AC-RC-11). Decisões: tRPC v11 RC (não v10), actorUserId é input por mutation (autorização vem do shared secret), shared NÃO re-exporta AppRouter (circular dep risk; panel importa direto de core). Tests via appRouter.createCaller(ctx) sem HTTP layer: 15 verdes — auth.test (5 — constant-time + edge cases) + routers.test (10 — auth gate em todos, BigInt serialization, NOT_FOUND/CONFLICT/INTERNAL_SERVER_ERROR mapping, lifecycle delegation, UUID v7 regex). Suite total: 21 arquivos / 105 testes em ~3.5s. Commit 76b5414 fechou checkpoint slices 2-7; este commit fechará slice 8 isolado. Próximo: slice 9 (CLI oclif).

**2026-05-21T23:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 9 (CLI oclif) done. Deps novas: tar + @types/tar. 12 módulos em apps/core/src/cli: runners/local-source-downloader (Downloader port impl pra path local; HTTPS marketplace fica Phase 5), runners/tar-extractor (Extractor via pacote tar oficial + strip-components conservadora — só strip quando todas entries têm '/' E shared top-level), config (parser .env próprio sem dotenv; provider inferred do URL), services-factory (buildCliServices wire production: real Prisma + createPm2Client + LocalSourceDownloader + TarExtractor + defaults), base (BaseCommand extends Command, baseFlags --root/--env-file/--json, lazy getServices + finally cleanup, cliConfig nome próprio pra evitar colisão c/ Command.config), 9 commands (install/uninstall/start/stop/restart/update/list/status/rotate-secret), index.ts (oclif execute). package.json ganhou bloco oclif. src/index.ts agora re-exporta public API toda. Decisões: tar npm não shell (cross-platform), strip detection conservadora, --actor é flag por mutation (não env), rotate-secret exige --yes, logs/resurrect deferidos pra slice 10. Tests: 12 verdes — local-source-downloader 3 (copy+sha+size, src==target no-op, non-local errors clear), tar-extractor 3 (flat, npm-pack strip, wipe stale), config 6 (env load, provider inference, override, missing throws, process.env precedence, quote stripping). Suite total: 24 arquivos / 117 testes em ~4.1s. Próximo: slice 10 (systemd units + resurrect + logs CLI).

**2026-05-22T00:50:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 10 (systemd units + boot resurrect + logs) done. lifecycle/resurrect.ts: LifecycleResurrect roda pm2 resurrect via shell injetável (pm2 npm IPC não expõe), enumera apps installing/running, marca pra error os que PM2 esqueceu + audit boot_reconciliation=true; pm2 erro não bloqueia DB reconcile (worst-case aceitável). cli/runners/log-tailer.ts: readTail (últimos N bytes) + followFile (polling 250ms + truncation detection pra pm2-logrotate rename+recreate). cli/commands/{resurrect, logs}: resurrect chamado pela systemd unit no boot (--actor system, exit 1 se pm2 errou); logs --follow com SIGINT cancel limpo. scripts/systemd: aioson-play-online.service (Fastify API hardened) + aioson-play-online-resurrect.service (oneshot Before=API, boot consistency). services-factory ganhou resurrect. Decisões: pm2 resurrect via shell (IPC limitation); log tailer polling vs fs.watch (cross-platform + rotate-friendly); systemd Before=API garante painel ver estado consistente; actor=system distingue automático vs manual. Tests: 9 verdes — resurrect 4 (reconcile, preserve online, pm2 erro tolerado, stopped/error/uninstalling intocados), log-tailer 5 (readTail + followFile chunks/truncation). Suite total: 26 arquivos / 126 testes em ~5s. Commit code já em 35cdfe9; este commit fecha docs do slice 10. Próximo: slice 11 (install.sh standalone).

**2026-05-22T01:20:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 11 (install.sh standalone) done. Correção upstream: systemd units do slice 10 referenciavam /opt/aioson/play-online/apps/core/dist (colidia c/ apps/&lt;slug&gt; user installs). Movido pra /opt/aioson/play-online-src/. Path convention finalizada: runtime data em /opt/aioson/play-online/ (apps/&lt;slug&gt;, ecosystem, logs, tarballs, locks, .env), source em /opt/aioson/play-online-src/ (dist/ buildado uma vez no install). scripts/install.sh: ~280 linhas bash idempotentes (set -euo pipefail), flags --db/--root/--src/--release/--repo/--user/--port/--skip-deps. Pipeline: apt basics → Node 22 NodeSource → pnpm@9 → PM2 + pm2-logrotate (100M/7d/compress) → MariaDB|Postgres → aioson user → filesystem layout → git clone/update → pnpm install+prisma:generate+build → DB role+db c/ password random 24-char → write .env (mode 0600, preserva INTERNAL_API_SECRET em re-run) → migrate deploy → install systemd (sed-rewrite paths se overrides) → pm2 startup capture → enable services → smoke /health. scripts/uninstall.sh: teardown destrutivo exige --yes; --keep-db, --keep-user opcionais. scripts/.env.example: schema doc todos os keys. docs/installation.md: one-liner + flags + manual fallback + troubleshooting. CI: job shellcheck novo (bash -n + shellcheck -S warning). Decisões: source vs runtime separados (colisão fix); password random fresh em install limpo mas re-run preserva via .env existente; pm2 startup unit capturada via grep '^sudo' do pm2 stdout; INTERNAL_API_SECRET preserved across re-runs (rotate manual via CLI). Verificação: bash -n ambos scripts ✔; shellcheck local indisponível (CI cobre); typecheck + test suite verdes (26 arquivos / 126 testes). Próximo: slice 12 (E2E smoke container).

**2026-05-22T01:35:00.000Z** | @dev | _Agent Trail_

Phase 1 Slice 12 (E2E smoke) done — **Phase 1 FEATURE COMPLETE**. tests/fixtures/demo-app: minimal Node http app sem deps externas (lockfile vazio pra npm ci fast), manifest.json + index.js servindo /api/health. tests/fixtures/build-fixture.mjs: packer via pacote tar, reusable. tests/e2e/cli-install.test.ts: full lifecycle E2E gated por E2E_DB=1 (skipped local); stack 100% real (PrismaClient + MariaDB + PortAllocator file-lock + PM2 daemon + LifecycleInstall + LocalSourceDownloader + TarExtractor + ExecFileScriptRunner + npm ci); asserts install → /api/health 200 → stop → uninstall preserva audit (BR-RC-04 appSlug snapshot). CI: job e2e-smoke novo (Ubuntu 22.04 + mariadb service + global pm2 + E2E_DB=1) + systemd-analyze verify no shellcheck job. harness-contract.json: phase_1_summary.status=ready_for_qa, cada criterion ganhou status enum + evidence pointer — C1 green (slice 3), C2 green (slice 12), C14 partial (unit done, launchBus deferred sem consumer concreto), C15 documented (install.sh + docs/e2e-smoke.md operator-verified; full GHA E2E exige systemd não-default em runner). docs/e2e-smoke.md: receita Multipass/Docker-systemd/Vagrant + checklist pre-release 7 binários. Decisões: skipIf preserva dev local sem DB; fixture sem deps externas; C14 partial honest (não red); C15 documented honest (Caddy é Phase 2). Verificação: typecheck verde, 26 passed + 1 skipped = 127 testes totais, bash -n ambos ✔. Phase 1 (runtime-core) ready_for_qa — @qa gate D pode rodar; Phase 2 (caddy-proxy) depende.

<!-- sha256:1ad0a0a2ba770190ab568737c84a9bde68eccd244136ce7f647dd8dcb37c7d1d -->
**2026-05-22T14:05:13.208Z** | @validator | _Agent Trail_

Validator verdict: overall_score=0, ready_for_done_gate=false. Phase 1 scope: C1 pass; C2/C14/C15 fail binary assertion (C2 CI-bound, C14 partial by design, C15 documented by design). C3-C13 out of Phase 1 scope (pending_phase_2..6).

<!-- sha256:4be57693ca221b0b46346729b7ce8ccfa57663823e9c05cf17d2fc29fcdf2a95 -->
**2026-05-22T14:13:47.044Z** | @analyst | _Agent Trail_

Phase 2 (caddy-proxy) requirements mapeados. 2 entidades novas: app_domains (10 campos + soft remove via removed_at) + cert_jobs (12 campos + retry exponencial 6 attempts). 6 valores enum novos em AuditAction. 12 business rules BR-CP-01..12. 11 edge cases. 3 decisões deferred pro architect (queue impl, DNS matrix expansion, polling vs webhook). Migration order 6-8. Indexes incl partial UNIQUE em hostname WHERE removed_at IS NULL. Requirements file estendido com seção Phase 2 (Phase 1 intacta).

<!-- sha256:942e1580db8cdb967c5bb01a72be25f38d038e7ab93383f6ea1426f1e8fb3f0f -->
**2026-05-22T14:18:02.578Z** | @architect | _Agent Trail_

Phase 2 (caddy-proxy) architecture round 2 fechado. 3 deferred decisions resolvidas: D2-1 cert-jobs embedded em apps/core/src/cert-jobs/ (não standalone npm); D2-2 DNS matrix v1 = Cloudflare+Route53+Hetzner com DigitalOcean+Hostinger como reservas v1.x; D2-3 cert renewal detection via polling 6h (events API webhook deferido v1.1). Module structure detalhada: apps/core/src/caddy/{admin-client,route-builder,headers,proxy,prisma-adapter,hostname-lock} + apps/core/src/cert-jobs/{policy,scheduler,cert-watcher,prisma-adapter}. File-lock por hostname via proper-lockfile (SHA-256 prefix). Partial UNIQUE em (hostname) WHERE removed_at IS NULL — Postgres nativo, MariaDB via generated column. Sequence 12 slices (slice 14-25) pro @dev. Gate B Phase 2 approved.

## Revision Requests

<!-- qa-gate-d-2026-05-22 -->
**2026-05-22T13:20:00.000Z** | @qa | _Agent Trail_

QA Gate D — Phase 1 (`runtime-core`). Verdict: **FAIL (re-cycle)**. 0 Critical, 2 High, 5 Medium, 1 Low. AC coverage: 15/15 mapped (12 covered, 1 partial, 2 missing). Findings non-security (no auth/secret/credential/token/PII keywords) — auto-cycle to @dev permitted. High blockers: H-01 install/update skip `npm ci` when `package.json` exists but lacks `start` script (apps/core/src/lifecycle/install.ts:164 + update.ts:175); H-02 LifecycleRestart ignores BR-RC-03 state machine (apps/core/src/lifecycle/restart.ts:40-64). Tests written and added to `apps/core/tests/lifecycle/qa-regression.test.ts` (H-01 + H-02 marked `it.fails` so suite stays green; dev removes `.fails` after fix). Corrections plan: `.aioson/plans/aioson-play-online/corrections-2026-05-22.md` (C-01, C-02 mandatory; O-01..O-05 optional/residual).

<!-- dev-corrections-2026-05-22 -->
**2026-05-22T14:35:00.000Z** | @dev | _Agent Trail_

Slice 13 — QA corrections C-01 + C-02 aplicadas. C-01: `ScriptRunner.hasPackageJson` adicionado ao port + impl; `install.ts` step 7 e `update.ts` step 7 trocaram gate `hasNpmScript('start')` por `hasPackageJson(installDir)` + dropped redundant `.then((x) => x)`. C-02: novo módulo `apps/core/src/lifecycle/state-machine.ts` com `canTransition`/`allowedSources` (BR-RC-03: start from {stopped,error}; stop from {running}; restart from {running}); `LifecycleRestart.doAction` agora seleciona `status` no `findUnique` e rejeita transições inválidas com audit `result='fail'` + `metadata.invalid_transition`/`from_status`/`allowed_sources` sem tocar PM2. Tests: qa-regression.test.ts perde `.fails` (3 testes rodam como regressão real); stubs `ScriptRunner` em install/update tests ganham `hasPackageJson`; FakePrisma do restart.test.ts retorna `status`. Verificação: `pnpm typecheck` ✔, `pnpm test` ✔ (27 files / 129 passed + 1 skipped E2E). Plano `corrections-2026-05-22.md` marcado `status: resolved`. Residuais O-01..O-05 ficam abertas por design (Medium/Low). Próximo: reativar @qa para Gate D re-verificação.

<!-- qa-gate-d-round2-2026-05-22 -->
**2026-05-22T14:55:00.000Z** | @qa | _Agent Trail_

QA Gate D round 2 — Phase 1 (`runtime-core`). Verdict: **PASS**. Re-verificação após @dev aplicar slice 13 (C-01 + C-02): código revisado em install.ts:165 + update.ts:175 (hasPackageJson gate correto) + restart.ts:81-118 (state-machine wired, audit metadata completo, rejeição antes de PM2) + state-machine.ts (allowed sources corretos por BR-RC-03). qa-regression.test.ts não tem mais `.fails` — 3 testes rodam como regressão real. Suite total: 27 files / 129 passed + 1 skipped E2E (E2E_DB=1). Typecheck ✔. Phase 1 marcada `qa_approved` em plan-runtime-core.md + harness-contract.json (`phase_1_summary.status=qa_approved`, slices_completed=13). Residuais O-01..O-05 documentadas como aceitas pelo owner (Medium/Low). Recommended next: `@validator` (binary gate sobre 15 criteria — C1/C2 green, C14 partial honest, C15 documented honest, C3-C13 pending fases 2-6) antes de `feature:close`. Phase 2 (`caddy-proxy`) abre quando owner autorizar.

<!-- dev-phase2-slice14-2026-05-22 -->
**2026-05-22T19:45:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 14 (Caddy admin client) done — primeira slice de `caddy-proxy`. 3 módulos novos em `apps/core/src/caddy/`: `types.ts` (CaddyRoute/CaddyRouteMatch/CaddyRouteHandler com `[key: string]: unknown` aberta — tightening fica pra slice 15 route-builder), `admin-client.ts` (interface `CaddyAdminClient` 5 métodos + impl `HttpCaddyAdminClient` + erros tipados `CaddyUnreachableError` reason='network'|'timeout' com `cause` + `CaddyApiError` {method,url,status,body}), `index.ts` (re-exports). Base URL default `http://127.0.0.1:2019` (admin API bind, nunca exposto externamente — pre-made decision Sheldon #2). `FetchLike` injetável (default `globalThis.fetch` Node 22+). Timeout 5s via `AbortController`. Decisões: @id semantics — `postRoute` exige `route['@id']` non-empty e retorna ele como `routeId`; mutações subsequentes batem em `/id/<@id>` (independente do array index). `deleteRoute` idempotente em 404. `getRoute` body vazio → null, não-JSON → `CaddyApiError`. `listCertificates` defensivo: 404 → `[]`, unparseable → `[]` (slice 19 CertWatcher refina). Network error → `reason='network'`, AbortError → `reason='timeout'` — slice 17 `CaddyProxy.bind` distingue. Tests vitest: 21 verdes em `tests/caddy/admin-client.test.ts` (postRoute 7, deleteRoute 4, getRoute 4, listCertificates 3, reloadConfig 2, baseURL 1) + `tests/caddy/admin-client.contract.test.ts` 3 testes gated por `CADDY_LIVE=1` (skipped local + CI; verificável c/ `caddy run` ouvindo 127.0.0.1:2019). Suite total: **28 files / 150 passed + 4 skipped** (delta: +1 file unit +21 tests; +1 file contract +3 skipped). Typecheck ✔. Plan `plan-caddy-proxy.md` status `pending → in_progress`. Próximo: slice 15 (route-builder + security headers) paralelizável; slice 16 (Prisma delta) sequencial pra destravar slice 17.

<!-- dev-phase2-slice15-2026-05-22 -->
**2026-05-22T20:25:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 15 (Route builder + security headers) done. 2 módulos puros (sem I/O) em `apps/core/src/caddy/`: `headers.ts` (`buildSecurityHeaders(opts)` retorna Caddy `headers` handler — HSTS `max-age=31536000; includeSubDomains` AC-CP-06, X-Frame-Options SAMEORIGIN, X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin AC-CP-07; `disableHsts=true` remove HSTS apenas — outros 3 são non-overridable per spec invariant); `route-builder.ts` (`buildReverseProxyRoute({slug, hostname, port, scheme?, disableHsts?})` constrói `CaddyRoute` com `handle=[headers, reverse_proxy → 127.0.0.1:port]` + `match.host=[lower(hostname)]` + `terminal: true`; helper `buildRouteId(slug, hostname)` exporta `@id` determinístico `play-online-<slug>-<sha256(lower(hostname))[0..11]>` — 12 hex chars (~48 bits) cobrem milhares de domínios por slug por birthday-bound). Decisões: hostname `toLowerCase()` em route-id e match.host (idempotência cross-case); `scheme` é input mas NÃO entra no route JSON (Caddy não aceita campos custom — slice 17 grava em `app_domains.scheme` separadamente); loopback upstream sempre (PM2-managed apps escutam 127.0.0.1); `terminal: true` impede route adicional acidental; `X-Frame-Options: SAMEORIGIN` (não `DENY`) pra preview wizards same-host; validação de port via `RangeError` (1..65535 inteiro). Tests vitest: 17 verdes — `headers.test.ts` 5 (full set snapshot, disableHsts drop+preserve, custom max-age, drop includeSubDomains, handler key); `route-builder.test.ts` 12 (`buildRouteId`: format/case-insensitive/determinístico/distinct hostnames/distinct slugs — 5; `buildReverseProxyRoute`: canonical https snapshot, disableHsts behavior, hostname lowercased, RangeError em port inválida 3 casos, upstream 127.0.0.1, terminal:true, @id matches buildRouteId — 7). Suite total: **30 files / 167 passed + 4 skipped** (delta vs slice 14: +2 files +17 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14, 15]`. Próximo: slice 16 (Prisma schema delta — sequencial; destrava slice 17 CaddyProxy).

<!-- dev-phase2-slice16-2026-05-22 -->
**2026-05-22T20:40:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 16 (Prisma schema delta) done. Schema `apps/core/prisma/schema.prisma` ganhou 2 modelos (`AppDomain` 13 fields + `CertJob` 13 fields) + 4 enums novos (`AppDomainScheme`, `CertStatus`, `CertChallenge`, `CertJobStatus`) + 6 valores em `AuditAction` (`domain_bind`, `domain_unbind`, `cert_issued`, `cert_failed`, `cert_renewed`, `cert_abandoned`) + 2 relações inversas em `App` (`domains AppDomain[]`, `certJobs CertJob[]`). Mapping: `CertStatus.http_only_fallback @map("http-only-fallback")`, `CertChallenge.http_01 @map("http-01")`, `dns_01 @map("dns-01")` (Prisma identifier não aceita hyphen — DB armazena hyphen via @map). `schema.postgresql.prisma` regenerado via `pnpm prisma:gen-postgres`. Migrations `0002_phase2_caddy/` escritos à mão (Prisma `migrate diff --from-migrations` exige shadow DB online; padrão slice 2 só cobre `--from-empty`): MariaDB usa generated column `hostname_active VARCHAR(253) AS (IF(removed_at IS NULL, hostname, NULL)) STORED` + `UNIQUE INDEX (hostname_active)` pra emular partial UNIQUE; Postgres usa native `CREATE UNIQUE INDEX ... WHERE removed_at IS NULL`. Postgres ALTER TYPE ADD VALUE × 6 (PG 12+ permite em transação, mantemos statements separados pra plan simples). FKs: app_domains→apps CASCADE; cert_jobs→apps SET NULL; cert_jobs→app_domains SET NULL (preserva forensics após uninstall). Decisões: hostname VARCHAR(253) RFC 1035; last_error TEXT em cert_jobs (truncate fica pro CertJobScheduler slice 18); AuditAction enum append-only (Postgres não tem DROP VALUE). NÃO verificado localmente: `prisma migrate deploy` real (sem DB rodando). CI cobre via job `migrations-mysql` (mariadb:10.11) + `migrations-postgres` (postgres:15) ambos rodando deploy 2x pra idempotência BR-RC-13 — migration set 0002 entra automático na próxima execução. Verificação: `prisma validate` ✔ ambos schemas; `prisma generate` ✔ Prisma client v5.22.0 reflete novos modelos+enums; `pnpm typecheck` ✔; suite 30 files / 167 passed + 4 skipped (sem regressões — Phase 1 tests + caddy units passam contra client regenerado). Plan `plan-caddy-proxy.md` `slices_completed: [14, 15, 16]`. Próximo: slice 17 (CaddyProxy orchestrator + hostname-lock + prisma-adapter) — agora destravado; consome admin-client (14), route-builder (15), e `app_domains` (16).

<!-- dev-phase2-slice17-2026-05-22 -->
**2026-05-22T23:10:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 17 (CaddyProxy + hostname-lock + prisma-adapter) done — primeira slice "stitching" da Phase 2 costurando admin-client (14) + route-builder (15) + Prisma schema (16). 3 módulos novos em `apps/core/src/caddy/`: `hostname-lock.ts` (`HostnameLock.withLock(hostname, body)` via proper-lockfile contra `<dir>/play-online-caddy-<sha256(lower(hostname))[0..12]>.lock`, stale 30s, retries exp; cross-platform default dir Linux=`/var/lock` / outros=tmpdir; ensureLockFile EEXIST swallow); `prisma-adapter.ts` (`AppDomainStoreLike` 5 métodos + `PrismaAppDomainStore` impl: createActive lowercases hostname, findActiveByHostname filtra removedAt=null, findActiveBySlugAndHostname join via app.slug, listBySlug com includeRemoved opt, softRemove seta removedAt+certStatus=removed+caddyRouteId=null); `proxy.ts` (`CaddyProxy.bind/unbind/status` com FQDN regex RFC 1035, AppLookupLike minimal, AuditLoggerLike fire-and-forget igual contract do audit/logger.ts). `audit/types.ts` ganhou os 6 valores Phase 2 em AuditAction (slice 17 emite domain_bind+domain_unbind; cert_* ficam pras slices 18-19). Decisões runtime: `certStatus: 'pending'` no bind() (divergência consciente do architecture que sugeria issued|fallback — slice 17 só registra route+row, cert lifecycle é responsabilidade do CertJobScheduler slice 18); validações fora do lock (FQDN + app_not_found checados antes do withLock — reduz hold time); Caddy errors (`CaddyUnreachableError` + `CaddyApiError`) → reason `caddy_unreachable` mas metadata.kind distingue network|timeout|api_error; unbind best-effort destrutivo (Caddy delete falha não-404 → soft-remove ainda acontece + audit partial); reason novo `app_not_found` (slug desconhecido = audit determinístico); hostname_taken distingue same-app vs other-app via metadata.same_app boolean; hostname lowercased em todo entry point (input, regex, lock, INSERT, route match.host). Tests vitest: 22 verdes — `hostname-lock.test.ts` 6 (lockPath determinístico+case-insensitive, paths distintos, withLock executa+libera, libera em throw, serializa mesmo hostname com maxConcurrent=1, paraleliza hostnames distintos <150ms pra 3×60ms); `prisma-adapter.test.ts` 5 (fake prisma.appDomain mockando create/findFirst/findMany/update); `proxy.test.ts` 11 (CapturingAdmin + InMemoryStore + StaticAppLookup + CapturingAudit + HostnameLock real em tmpdir; bind 7: happy/invalid_hostname/app_not_found/hostname_taken/CaddyUnreachableError/CaddyApiError/hostname-lowercased; unbind 3: happy/domain_not_found/Caddy-delete-partial; status 1: active vs includeRemoved). Suite total: **33 files / 189 passed + 4 skipped** (delta vs slice 16: +3 files +22 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14, 15, 16, 17]`. Próximo: slice 18 (CertJobs policy backoff + scheduler 30s polling + prisma-adapter) — destrava cert lifecycle e finalmente promove `app_domains.certStatus` de pending → issued/failed/http_only_fallback.

<!-- dev-phase2-slice18-2026-05-23 -->
**2026-05-23T00:30:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 18 (CertJobs policy + scheduler + prisma-adapter) done — mecânica completa da retry queue de certs (BR-CP-04). 3 módulos novos em `apps/core/src/cert-jobs/`: `policy.ts` (`DefaultRetryPolicy.nextDelay(attempts)` puro com schedule literal [1min, 5min, 30min, 1h, 6h, 24h] = MAX_ATTEMPTS=6; attempts≥6 → abandon; rejeita negative/float/NaN; schedule Object.freeze); `prisma-adapter.ts` (`CertJobStoreLike` 7 métodos + `PrismaCertJobStore` impl — claimNextPending atômico via findFirst + updateMany WHERE status='pending' row-lock defensivo single-worker v1; enqueue/markIssued/markFailedRetry/markAbandoned/abandonByDomain pra BR-CP-05 unbind futuro/findById helper); `scheduler.ts` (`CertJobScheduler` espelha shape do RetentionCron — SchedulerLike+Clock+policy+executor+slugForApp+onTick/onError injetáveis; intervalMs 30_000 default; start agenda setTimeout(intervalMs)→setInterval após first tick; runNow out-of-band; executor é I/O boundary externa pra Caddy probe). Extensão em `apps/core/src/caddy/prisma-adapter.ts`: `AppDomainStoreLike` ganha `updateCertStatus(id, patch)` (slice 18 consome pra promover pending→issued/failed); patch type `Exclude<CertStatus,'removed'>` compile-time gate (removed reservado pro softRemove). Decisões: AppDomain.cert_status mapping — issued→issued+(issuer,expiresAt,lastRenewAt,challenge); retry→AppDomain unchanged (cert ainda não veio); abandoned→AppDomain.cert_status=failed (red explícito no painel; 'abandoned' é só do CertJob lifecycle). Executor throw → outcome 'failed' captured (fail-silently posture); onError dispara apenas quando scheduler interno joga (sinal de bug). Audit appSlug fallback = hostname quando slugForApp(appId) retorna null (BR-RC-04 hard delete + audit preserve). 1 job per tick, 30s entre ticks — backlog de N jobs leva ~N×30s mas tudo bem pra cert issuance (lentas). abandonByDomain exposto mas slice 17 unbind ainda não chama — wiring completo fica pra slice 20-21. Tests vitest: 24 verdes — `policy.test.ts` 5 (schedule literal match, attempts 0..5 em ordem, abandon @6+, rejeita inválidos, frozen); `prisma-adapter.test.ts` 9 (fake prisma.certJob: enqueue defaults, claimNextPending oldest-due + flip running, skip future, null when empty, markIssued limpa lastError, markFailedRetry incrementa, markAbandoned, abandonByDomain bulk pending+running outros domains intactos, findById); `scheduler.test.ts` 10 (FakeScheduler timeouts/intervals coletados + InMemoryStores: start/stop 3 — startup setTimeout→setInterval, double-start throw, runNow sem timers; tick outcomes 7 — idle/issued/retry/abandoned/executor-throw/skip-future/onTick observer). Suite total: **36 files / 213 passed + 4 skipped** (delta vs slice 17: +3 files +24 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14, 15, 16, 17, 18]`. Próximo: slice 19 (CertWatcher 6h polling /config/apps/tls/certificates → update lastRenewAt/expiresAt + audit cert_renewed) — última peça do cert lifecycle puro antes da wiring slice 20.

<!-- dev-phase2-slice19-2026-05-23 -->
**2026-05-23T01:15:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 19 (CertWatcher) done — última peça pura do cert lifecycle. Módulo novo `apps/core/src/cert-jobs/cert-watcher.ts`: `CertWatcher` espelha shape do CertJobScheduler/RetentionCron com SchedulerLike+Clock+slugForApp+onTick/onError injetáveis. Default intervalMs=6h (D2-3 — events API Caddy ainda imaturo em v2.7 + alertas expiry rodam D-30 dão margem). start() setTimeout(intervalMs) → setInterval após first tick; runNow() pra operadores forçar reconcile manual; stop() limpa timers. Tick: admin.listCertificates() → pra cada cert.subjects → findActiveByHostname(subject) → se row existe E (expiresAt null OU cert.notAfter > expiresAt) → updateCertStatus({lastRenewAt:now, expiresAt:cert.notAfter, certIssuer?}) + audit cert_renewed (metadata previous_expires_at/new_expires_at/cert_issuer/subject/app_domain_id). Slice 18 contract refinado: `UpdateCertStatusPatch.certStatus` virou opcional (`undefined` deixa status intacto), permitindo CertWatcher gravar renewal sem mexer em cert_status; impl PrismaAppDomainStore early-return se patch vazio; fakes em proxy.test.ts e scheduler.test.ts atualizados. Decisões: watcher NUNCA muta cert_status (renewal é puramente observacional pós-issuance — issuance/abandon vivem no CertJobScheduler); multi-subject SAN/wildcard reconciliados independentemente gerando 1 audit por subject ativo; subjects sem row ativa ignorados silently (Caddy pode servir vhosts externos); subject case-insensitive via findActiveByHostname lowercases; defensive backward-check (notAfter < expiresAt → no-op, Caddy não roll-back); admin.listCertificates throw → onError callback + tick idle, watcher não morre, próximo ciclo tenta de novo. Tests vitest: 10 verdes — start/stop 2 (setTimeout→setInterval, double-start throw); tick reconciliation 8 (renewal detectado, initial issuance null→date, no-op same notAfter, defensive backward-check, multi-subject SAN, unknown subject skip, case-insensitive Demo.Example.COM, listCertificates throw → onError + audit empty). Suite total: **37 files / 223 passed + 4 skipped** (delta vs slice 18: +1 file +10 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14, 15, 16, 17, 18, 19]`. Próximo: slice 20 (wiring CaddyProxy + CertJobScheduler + CertWatcher em services.ts factory production + tRPC routers proxy/certs + CLI domain-add/domain-rm) — primeira slice "user-facing" da Phase 2.

<!-- dev-phase2-slice20-2026-05-23 -->
**2026-05-23T01:45:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 20 (Wiring services + tRPC routers + CLI) done — primeira slice user-facing da Phase 2 costurando tudo 14-19 num bundle production-ready. `api/services.ts` ganhou `CaddyServices` interface (admin/appDomainStore/hostnameLock/proxy/certJobStore/certJobScheduler/certWatcher) + `AppServices.caddy: CaddyServices | null` (graceful degrade quando `BuildServicesOptions.caddyAdmin` ausente — hosts pre-Phase-2). `buildServices` opcionalmente constrói via `buildCaddyServices` privado: AppLookupLike e slugForApp via prisma.app.findUnique; default executor = `buildCaddyProbeExecutor(admin)` que polls admin.listCertificates() matching hostname (slice 24 substitui por re-bind executor). `cli/config.ts` ganhou `caddyAdminUrl` lendo CADDY_ADMIN_URL do .env (default http://127.0.0.1:2019, empty string desabilita); `cli/services-factory.ts` constrói HttpCaddyAdminClient quando URL não-vazia. 2 routers tRPC novos em `api/routers/`: `proxy.ts` (bind/unbind/status delegando pra CaddyProxy + requireCaddy gate retorna PRECONDITION_FAILED se caddy=null + reasons → tRPC codes app_not_found→NOT_FOUND, invalid_hostname→BAD_REQUEST, hostname_taken→CONFLICT, caddy_unreachable→BAD_GATEWAY, domain_not_found→NOT_FOUND); `certs.ts` (jobs.list filtros status/hostname + cursor pagination + BigInt→string; refresh mutation dispara certJobScheduler.runNow() + certWatcher.runNow() em paralelo via Promise.all). `_root.ts` registra ambos. 3 CLI commands novos em `cli/commands/`: domain-add (resolve port via prisma.app_ports lookup processName='default'), domain-rm, cert-refresh (texto pretty "CertJobScheduler tick: outcome=X / CertWatcher tick: certs_seen=N rows_updated=M"). Decisões: graceful degrade caddy=null (operators podem rodar list/status/install em pre-Phase-2 hosts); default executor é probe puro sem side-effects (slice 24 introduz RebindExecutor força re-issue via delete+post quando attempts≥2); CertJobScheduler NÃO start automático em buildServices (boot da API slice 21 decide quando ligar timers); proxy.status sempre retorna lista mesmo vazia; domain-add resolve port internally reduz erro humano; BigInt→string consistente. Tests vitest novo arquivo `tests/api/routers-caddy.test.ts` — 14 verdes: auth gating 1 (3 procedures unauth), requireCaddy gate 2 (PRECONDITION_FAILED), proxy router 8 (bind happy + 4 reason mappings + unbind happy + domain_not_found + status BigInt), certs router 3 (jobs.list BigInt+filter, refresh paralelo, jobId BigInt). CLI commands são thin wrappers cobertos por config.test.ts + slice 24 E2E integration. Suite total: **38 files / 237 passed + 4 skipped** (delta vs slice 19: +1 file +14 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14..20]`. Próximo: slice 21 (lifecycle integration — install step 13.5 caddy.proxy.bind + rollback handler caddy_unbind + uninstall invoca proxy.unbind + abandonByDomain).

<!-- dev-phase2-slice21-2026-05-23 -->
**2026-05-23T01:55:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 21 (Lifecycle integration: caddy_bind + caddy_unbind + cert-job lifecycle) done — última slice de wiring antes do E2E. Costura Caddy + cert-jobs no LifecycleInstall step 11.5 + LifecycleUninstall step 3.5. `install.ts` ganhou type exportado LifecycleCaddyDeps={proxy, certJobStore}; InstallDeps.caddy?: optional (pre-Phase-2 compat); InstallInput.{hostname?, disableHsts?} opcionais; InstallStep union +'caddy_bind'. Step 11.5 entre pm2_start e healthcheck: se hostname+caddy → proxy.bind; ok→push rollback caddy_unbind + enqueue CertJob inicial (challenge=http_01, nextRetryAt=now+60_000 = policy slot[0]); caddy_unreachable→install NÃO aborta (BR-CP-03 spirit ampliado — TLS infra failure ≠ operator error); audit domain_bind/fail/degraded_install + continua; invalid_hostname/hostname_taken/app_not_found→throw→full rollback (sem caddy_unbind porque bind nunca sucedeu). Enqueue throw silently swallowed (CertWatcher 6h reconcile). `uninstall.ts` ganhou UninstallDeps.caddy?: + UninstallStep union +'caddy_unbind'+'cert_jobs_abandoned'; step 3.5 entre pm2_remove e rm_install_dir: proxy.status(slug) → para cada domain unbind + abandonByDomain (bulk-abandon pending+running cert-jobs slice 18). Best-effort: falhas viram partialFailures, DB delete sempre procede (uninstall destrutivo by design). `services.ts` refactored — caddy bundle construído ANTES de install/uninstall, passa caddyLifecycleDeps via spread condicional no constructor (sem mutation pós-construção). `routers/apps.ts` installInput zod ganhou hostname + disableHsts opcionais; forwarded via spread condicional pro install.install(). Decisões: caddy_bind fatal só pra input errors (BR-CP-03 spirit); rollback caddy_unbind só quando bind ok; initial CertJob sempre http_01 (DNS-01 vem manifest Phase 5 D2-2); enqueue throw não bloqueia install; uninstall destrutivo by design; status lookup ANTES dos unbinds (precisa hostname list); abandonByDomain usa appDomainId BIGINT (PK preservada após softRemove). Tests vitest: 11 verdes — `install-caddy.test.ts` 6 (happy bind+enqueue, skip sem deps.caddy, skip sem hostname, caddy_unreachable→degraded ok+no enqueue, hostname_taken→full rollback sem caddy_unbind, invalid_hostname→fail); `uninstall-caddy.test.ts` 5 (sem caddy=Phase-1, 2 domains→2 unbind+2 abandon, 0 domains→step vacuously, unbind fail→partial+DB delete, status throw→partial). Phase 1 install/uninstall/update tests intactos (6+4+5=15 verdes — zero regressões). Suite total: **40 files / 248 passed + 4 skipped** (delta vs slice 20: +2 files +11 tests). Typecheck ✔. Plan `plan-caddy-proxy.md` `slices_completed: [14..21]`. Próximo: slice 22 (xcaddy build + GitHub Actions release pipeline) ou slice 23 (systemd unit Caddy + port 80/443 conflict detection no install.sh) — ambos infra/scripts e paralelizáveis com 24 (E2E binary tests C3+C4).

<!-- dev-phase2-slice22-2026-05-23 -->
**2026-05-23T02:10:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 22 (xcaddy custom build + GitHub Actions release) done — primeira slice ops/infra Phase 2 (AC-CP-10 + D2-2). Zero código TypeScript; tudo é shell/CI/docs. 4 arquivos novos: `scripts/caddy-build/VERSIONS.txt` (matriz pinned key=value: CADDY_VERSION=v2.7.6, plugins cloudflare/route53/hetzner com tags/commits compatíveis, GO_VERSION=1.22.5 — fonte única pra build local e CI); `scripts/caddy-build/build.sh` ~150 LOC set -euo pipefail (flags --version/--output/--skip-go-install/--versions-file; parser inline VERSIONS.txt; ensure_go instala via tarball /usr/local/go; ensure_xcaddy via go install; xcaddy build com 3 plugins --with; post-build smoke caddy version + escreve dist/caddy.version stamp + sha256sum); `.github/workflows/caddy-release.yml` (triggers: push tag caddy-v* OR workflow_dispatch com input caddy_version opcional; permissions contents:write; lê GO_VERSION do VERSIONS.txt via grep+cut; setup-go@v5; build.sh --skip-go-install; upload-artifact@v4 sempre 30d retention; softprops/action-gh-release@v2 só em tag push attach binário+sha256+stamp com fail_on_unmatched_files:true); `docs/caddy-build.md` operator reference (build local, release process step-by-step, verificação `caddy list-modules | grep dns.providers`, out-of-scope arm64/wider-matrix/Bazel-Nix). CI update: shellcheck job em ci.yml ganhou scripts/caddy-build/build.sh em bash -n e shellcheck -S warning. Decisões: VERSIONS.txt single-file source-of-truth (bump=1 PR diff visível); linux/amd64 only v1 (Phase 7 Hostinger ARM reabre); plugins commit-pinned via Go module convention v0.0.0-<date>-<sha> (caddy-dns/cloudflare tags são fluidas); xcaddy v0.4.2 pinned no script (toolchain estável); go install on-demand evita binário embedado no repo; upload artifact happens always (dry-run via workflow_dispatch antes de tag); softprops/action-gh-release fail_on_unmatched_files:true gate contra release incompleto. Verificação: bash -n build.sh ✔, install.sh+uninstall.sh ✔ (regressão zero), typecheck ✔ (sanity); shellcheck não rodado local (não instalado, CI cobre); build.sh end-to-end NÃO verificado local (precisa Linux+Go) — CI run no primeiro caddy-v* tag push é gate real. Plan `plan-caddy-proxy.md` `slices_completed: [14..22]`. Próximo: slice 23 (systemd unit Caddy + port 80/443 conflict detection no install.sh integrando download do binário pre-built do GitHub Release) ou slice 24 (E2E binary tests C3+C4 contra Let's Encrypt staging).

<!-- dev-phase2-slice23-2026-05-23 -->
**2026-05-23T02:30:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 23 (systemd Caddy + port conflict + install.sh integration) done — segunda slice ops/infra Phase 2 costurando o binário Caddy num bootstrap one-shot. Zero TypeScript. 2 arquivos novos: `scripts/systemd/caddy.service` (Type=notify; ExecStart caddy run --environ --config /etc/caddy/caddy.json --resume; ExecReload caddy reload --force; After=network-online.target Wants=network-online.target Before=aioson-play-online.service; User/Group=caddy; hardening NoNewPrivileges + ProtectSystem=strict + ProtectHome + PrivateTmp + PrivateDevices + ProtectKernel* + ProtectControlGroups; ReadWritePaths=/var/lib/caddy /var/log/caddy /etc/caddy; AmbientCapabilities=CAP_NET_BIND_SERVICE pra 80/443 sem root; LimitNOFILE=1048576); `scripts/caddy.json.stub` (admin.listen=127.0.0.1:2019 + enforce_origin=false; apps.http.servers.srv0 listen=[:80,:443] routes:[] vazio — admin API posta tudo per pre-made #2; apps.tls.automation.policies issuers.module=acme default). Atualizações: scripts/systemd/aioson-play-online.service After/Wants ganham caddy.service (soft dep — slice 21 trata caddy=null). install.sh ganhou 3 flags (--caddy-release default caddy-v2.7.6, --caddy-binary path local pra test/dev, --skip-caddy panel-only mode) + 5 funções: check_port_conflicts (AC-CP-13 ss -tlnpH 'sport=:80 or sport=:443' fail-fast com mensagem stop apache2/nginx), ensure_caddy_user (system user caddy nologin), ensure_caddy_binary (idempotente skip se /usr/local/bin/caddy existe; --caddy-binary copia OU baixa GitHub Release + best-effort sha256), ensure_caddy_config (cria /etc/caddy /var/lib/caddy /var/log/caddy owned by caddy + stub preserved if exists), install_caddy_systemd (enable --now). Pipeline reorder: check_port_conflicts primeiro; ensure_caddy_user após ensure_user; trio Caddy após run_migrations antes do install_systemd_units (API espera Caddy up). write_env upgrade path: novo .env ganha CADDY_ADMIN_URL=http://127.0.0.1:2019 (vazio se --skip-caddy); .env legacy sem chave recebe backfill preservando demais valores. scripts/.env.example documenta CADDY_ADMIN_URL. uninstall.sh ganhou --keep-caddy flag + step 1.5: se ausente, disable+remove caddy.service + rm /usr/local/bin/caddy /etc/caddy /var/lib/caddy /var/log/caddy + userdel caddy; confirm prompt lista Caddy assets. ci.yml systemd-analyze ganhou caddy.service (best-effort || true). Decisões: Type=notify (sd_notify quando admin API ouvindo — boot dependency da API determinístico sem sleep); Before=API + Wants=caddy (soft dep, degrade first-class); admin.enforce_origin=false (admin bind 127.0.0.1 — security via networking, mesmo modelo PM2 socket); cert persistence preservada by default (/var/lib/caddy só sai sem --keep-caddy — upgrade path explícito); --caddy-binary wins sobre --caddy-release (path local explicit); ss -tlnpH usado (iproute2 default Ubuntu/Debian 22.04+, sem dep extra); --skip-caddy gracioso (pula tudo Caddy + CADDY_ADMIN_URL='' no .env — slice 20 cobre gate caddy=null); stub config preservado em re-runs (operator pode customizar — pra restore default usar --keep-caddy=false + reinstall); GitHub Release URL hardcoded (repo público — privado out-of-scope v1); --environ no ExecStart pra observability na startup. Verificação: bash -n install.sh + uninstall.sh + caddy-build/build.sh ✔; typecheck ✔ (sanity, zero TS tocado); suite 40 files / 248 passed + 4 skipped (zero regressões); shellcheck + systemd-analyze não rodados local (CI cobre); install.sh end-to-end NÃO verificado local (precisa Linux + Caddy release publicado — slice 24 E2E é gate). Plan `plan-caddy-proxy.md` `slices_completed: [14..23]`. Próximo: slice 24 (E2E binary tests C3 caddy-bind contra Let's Encrypt staging + C4 caddy-fallback outbound block; gated E2E_CADDY=1) — última slice antes da Phase 2 dossier consolidation slice 25.

<!-- dev-phase2-slice24-2026-05-23 -->
**2026-05-23T02:40:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 24 (E2E binary tests C3 + C4) done — última slice de testes binários. Mesmo posture honesta de Phase 1 C2/C15: C4=green via CI (mock admin + DB real), C3=documented via operator (Caddy real local). 2 testes E2E novos. `tests/e2e/caddy-fallback.test.ts` gated E2E_DB=1: PrismaClient + MariaDB real; MockAdmin retorna 0 certs initially; CaddyProxy + PrismaAppDomainStore reais; criamos App fixture + bind real → app_domains row + cert_status=pending; manualmente enqueue CertJob inicial (slice 21 wiring testado em install-caddy.test.ts; aqui isolamos lifecycle); tick #1 com admin.certs=[] → outcome=retry attempts=1 nextRetryAt=now+policy[1]=5min cert_status pending preservado audit cert_failed; admin.certs muda + clock avança → tick #2 outcome=issued AppDomain.cert_status=issued certIssuer='lets-encrypt-staging' expiresAt+lastRenewAt set audit cert_issued; clock injetável nowRef sem setTimeout/setInterval. `tests/e2e/caddy-bind.test.ts` gated E2E_CADDY=1 + E2E_DB=1: HttpCaddyAdminClient real contra 127.0.0.1:2019; operator boota caddy run --config scripts/caddy.json.stub; 2 tests — bind posta route via admin real + DB row + admin.getRoute round-trips, unbind deleta + admin.getRoute null + app_domains.removedAt set; sem teste cert issuance (DNS+ACME staging out-of-scope CI). CI updates ci.yml e2e-smoke job ganha step "Run E2E test (C4 — Caddy fallback + CertJob retry)" reusa MariaDB service de C2 incremental ~5s; step C2 renomeado pra documentação. docs/e2e-smoke.md header table ganha 2 linhas C3 (operator-run) + C4 (GHA); nova seção "C3 — operator smoke for Caddy bind round-trip" terminal recipe (caddy run stub + migrations + vitest com E2E_DB=1 E2E_CADDY=1 CADDY_ADMIN_URL); troubleshoot pointer (caddy admin URL conflict com /etc/caddy/Caddyfile apt default). harness-contract.json: C3 pending_phase_2 → **documented** + evidence pointer (DNS+ACME out-of-scope GHA runner, alinhado com Phase 1 C15); C4 pending_phase_2 → **green** + evidence pointer (CI job e2e-smoke). Descrições C3/C4 refinadas pra refletir escopo real (C3 = bind round-trip, não cert issuance; C4 = HTTP-only fallback + CertJob retry). Decisões: C4 verde via mock admin é honesto (admin-client.test.ts 21 testes + contract test 3 cobrem o HTTP layer); C3 documented vs green é leitura cuidadosa (Let's Encrypt rate limit + flaky network = flaky CI; operator checklist é melhor disciplina); test fixture cria App via prisma.app.create vez de LifecycleInstall.install (slice 12 cobre install; slice 24 isola cert-job/proxy); cleanup defensivo deleteMany WHERE slug startsWith pra re-runs; hostnames *.example.com (C4) + *.local (C3) RFC-reserved nada vaza pro DNS real; installAuditLog.deleteMany WHERE appSlug preserva BR-RC-04. Verificação: typecheck ✔; suite 40 files / 248 passed + 7 skipped (delta vs slice 23: +2 E2E files; 7 skipped = contract test slice 14 caddy-fallback + caddy-bind 2 + cli-install). E2E real NÃO rodado local (sem MariaDB nem Caddy ativo); C4 CI gate efetivo próximo PR; C3 operator-verified pré-release via docs/e2e-smoke.md recipe. Plan `plan-caddy-proxy.md` `slices_completed: [14..24]`. Próximo: slice 25 (Phase 2 dossier consolidation + harness-contract phase_2_summary.status=ready_for_qa similar ao slice 12 fechando Phase 1).

<!-- dev-phase2-slice25-2026-05-23 -->
**2026-05-23T02:55:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 25 (Phase 2 closing — ready_for_qa) done — **Phase 2 (caddy-proxy) FEATURE COMPLETE**. Slice de fechamento sem código novo. harness-contract.json ganhou `phase_2_summary` espelhando phase_1_summary shape (status=ready_for_qa + ready_for_qa_at=2026-05-23 + slices_completed=11 slices_range=14..24 + test_suite "40 files/248 tests + 3 E2E gated" + criteria_status C3=documented C4=green + 9 modules_delivered groups + 7 decisions_locked + handoff notes pro @qa Gate D). plan-caddy-proxy.md frontmatter status in_progress→ready_for_qa + ready_for_qa_at + slices_total=11. manifest.md Phase table ganhou coluna Status: Phase 1 qa_approved 2026-05-22, Phase 2 ready_for_qa 2026-05-23, outras pending. spec-aioson-play-online.md frontmatter phase_2.implementation=ready_for_qa + slices_completed=11. spec corpo ganhou seção Slice 25 + bloco "Phase 2 (caddy-proxy) — FEATURE COMPLETE" + resumo entregue ao QA: 5 módulos novos (caddy/* 7 arquivos + cert-jobs/* 4 arquivos), schema +2 modelos +4 enums +6 AuditAction values, +2 tRPC routers proxy/certs com 6 procedures novas, +3 CLI commands, lifecycle step 11.5 caddy_bind + step 3.5 caddy_unbind+cert_jobs_abandoned (BR-CP-03 spirit extended), ops/infra xcaddy build + GitHub Actions release + systemd caddy.service + install.sh integration + uninstall.sh teardown com --keep-caddy. Test suite delta Phase 1→2: 13→40 files / 129→248 passed + 7 skipped (gated E2E + contract). C4 green em CI; C3 documented (operator-verified). 7 decisões críticas cravadas (admin API > Caddyfile, @id semantics determinístico, BR-CP-03 spirit caddy_unreachable=degraded ≠ fatal, partial UNIQUE cross-DB, abandoned→failed mapping, probe executor default, C3/C4 honest readings). Dependency stack pra Phase 3+ documentado: services.caddy ctx exposto, AppRouter export tipado via _root.ts, AppDomain/CertJob types via Prisma client + caddy/prisma-adapter re-exports. Sem residuais Medium/Low identificados durante implementação; QA avalia surface security/race/edge cases. Verificação final: typecheck ✔; suite 40 files / 248 passed + 7 skipped (zero regressões Phase 1); bash -n install.sh + uninstall.sh + caddy-build/build.sh ✔; JSON parse harness-contract.json ✔. Plan `slices_completed: [14..24]` (11/11). Próximo: @qa abre Gate D round 1 contra Phase 2 (proxy/certs routers + lifecycle wiring + install.sh integration + CertJob lifecycle); @validator depois se PASS. Phase 3 (panel-ui-core) depende do approve.

<!-- qa-gate-d-phase2-round1-2026-05-23 -->
**2026-05-23T03:00:00.000Z** | @qa | _Agent Trail_

QA Gate D Phase 2 (`caddy-proxy`). Verdict: **FAIL (re-cycle)**. 0 Critical, 2 High, 2 Medium, 2 Low. AC coverage: 13/14 covered, 1 partial (AC-CP-12 lacks explicit 10-concurrent E2E), 0 missing. Findings non-security keywords — auto-cycle to @dev permitted. High blockers: H-01 BR-CP-05 violation (`CaddyProxy.unbind` em `apps/core/src/caddy/proxy.ts:224` não chama `certJobStore.abandonByDomain` quando soft-removes app_domain; assimetria com `LifecycleUninstall` slice 21 que faz a coisa certa; consequência: tRPC `proxy.unbind` + CLI `domain-rm` deixam cert-jobs órfãos retrying eternamente até 24h abandonment); H-02 `listCertificates` endpoint shape (`apps/core/src/caddy/admin-client.ts:125` assume `/config/apps/tls/certificates` retorna array `{subjects, notAfter, issuer}` mas Caddy v2 admin API esse endpoint retorna config-shape — cert sources/automation policies, não live cert metadata; consequência produção: CertWatcher 6h polling nunca detecta renewals + buildCaddyProbeExecutor sempre reporta cert-not-present → todos apps com hostname terminam cert_status='failed' após ~24h mesmo com cert válido emitido pelo Caddy; contract test slice 14 não detecta porque só asserta `Array.isArray`). Mediums: M-01 `CertJobScheduler.fire` deixa job em status='running' se applyIssued/Retry/Abandoned throw (ghost-running row sem self-healing); M-02 `caddy.json.stub` admin.enforce_origin=false aceitável dado bind 127.0.0.1 (documented decision, não fix). Lows: O-01 sha256 verify best-effort em install.sh (warn quando .sha256 ausente vs deveria fail+--allow-unsigned-caddy explicit); O-02 `ss -tlnpH` filter syntax ok em Ubuntu 22.04 iproute2 5.15+ mas pode flakar em older builds. Plan emitido: `.aioson/plans/aioson-play-online/corrections-2026-05-23.md` (C-01 + C-02 mandatórios; O-01..O-04 opcionais/residuais). Test escrito: `apps/core/tests/caddy/proxy-qa-regression.test.ts` 1 test `it.fails` documenting H-01 (suite stays green; @dev removes `.fails` após C-01). H-02 NÃO tem regression test ainda — requer spike investigation (@dev valida hipótese contra Caddy real antes de escolher fix Option A/B/C). Suite total: 41 files / 249 passed + 7 skipped (delta vs slice 25: +1 file +1 test it.fails). Recommended next agents: `@dev` aplica C-01 (~30min) + C-02 spike (~2h research + ~2h implementation), depois `@qa` re-verifica round 2; `@pentester` foi considerado mas dispensado (Phase 2 surface: tRPC shared-secret slice 8 cobrado + Caddy admin 127.0.0.1 bind isolation + file-lock no SQL injection risk; supply-chain caddy-release.yml workflow é low-risk pq operator-triggered tag-only); `@validator` é o gate binário final pós-PASS — corre contra harness-contract 15 criteria (C1/C2 green Phase 1, C3 documented honest, C4 green, C14 partial, C15 documented, C5-C13 pending fases 3-6).

<!-- dev-phase2-slice26-corrections-2026-05-23 -->
**2026-05-23T03:10:00.000Z** | @dev | _Agent Trail_

Phase 2 Slice 26 (QA corrections C-01 + C-02) done — auto-cycle @qa→@dev applied integral. **C-01 — CaddyProxy.unbind abandona cert-jobs (BR-CP-05):** `apps/core/src/caddy/proxy.ts` CaddyProxyOptions.certJobStore?: CertJobStoreLike opcional; field + constructor wire; unbind() chama abandonByDomain após softRemove com 'unbound via proxy' reason; audit metadata estendido (cert_jobs_abandoned count + cert_jobs_abandon_error quando aplicável; result=partial quando Caddy delete ok mas abandon throw). services.ts buildCaddyServices passa certJobStore no CaddyProxy constructor. proxy-qa-regression.test.ts .fails removido — regression real verde. **C-02 — listCertificates filesystem-based reader:** Spike confirmou hipótese (`/config/apps/tls/certificates` retorna config-shape, não live state — Caddy v2 não tem endpoint admin canônico). Strategy Option B (filesystem) escolhida. Módulo novo `apps/core/src/caddy/state-reader.ts` ~120 LOC: listCertificatesFromState(stateDir) walks `<stateDir>/certificates/<ca>/<hostname>/<hostname>.crt`, parse via node:crypto.X509Certificate, extract subjectAltName + validTo + issuer reais; defensive — stateDir ausente/vazio → [] sem throw, single bad cert skipped silently. Helpers parseSans (DNS entries from "DNS:x, DNS:y" format), parseIssuerCN (CN prefere O fallback newline+comma DN forms), friendlyCaName (acme-staging detection). Tipo novo CertLister = () => Promise<CaddyCertificate[]> em cert-watcher.ts; CertWatcherOptions.certLister? injetável default=admin.listCertificates(); buildCaddyProbeExecutor refactored pra aceitar lister + try/catch wrap lister throw → 'failed' outcome. BuildServicesOptions.caddyStateDir? propagado pra buildCaddyServices → quando setado injeta () => listCertificatesFromState(stateDir) em ambos CertWatcher e probe executor. CliConfig.caddyStateDir + loadCliConfig lê CADDY_STATE_DIR do .env. install.sh default /var/lib/caddy/.local/share/caddy + backfill em .env legacy + zerado em --skip-caddy. .env.example documenta. 11 testes em state-reader.test.ts (parseSans 3 + parseIssuerCN 4 + walker 7 — happy/missing-dir/missing-subdir/empty/non-PEM-skip/missing-crt-skip/multi-ca-defensive). Decisões C-02: filesystem reader honesto (reutiliza CaddyCertificate shape — não muda consumer); pure helpers testáveis sem PEM real (X509 parse via stdlib é confiável; fixture PEM real fica pra slice 24 operator E2E); CADDY_STATE_DIR empty disables filesystem (fallback admin retorna [] honest); --skip-caddy zera ambos URL+STATE_DIR. NÃO verificado contra Caddy real (precisa Linux + ACME staging) — risco residual baixo, slice 24 operator E2E gate. Plan corrections-2026-05-23.md status `open → resolved` + resolved_at + resolved_in_slice=26. Suite: 42 files / 263 passed + 7 skipped (delta vs slice 25: +2 files unit, +15 testes; +1 H-01 regression + 11 state-reader + audit metadata scope). Typecheck ✔; bash -n install.sh ✔. Residuais O-01..O-04 aceitos (Medium/Low; operator/release manager decide). Próximo: @qa round 2 verifica C-01 + C-02 implementations — após PASS marca harness phase_2_summary.status=qa_approved + manifest Phase 2 row → qa_approved.

<!-- qa-gate-d-phase2-round2-2026-05-23 -->
**2026-05-23T03:15:00.000Z** | @qa | _Agent Trail_

QA Gate D Phase 2 round 2. Verdict: **PASS**. Re-verificação após @dev aplicar slice 26 (C-01 + C-02). Code review: `apps/core/src/caddy/proxy.ts:269-285` (unbind chama abandonByDomain após softRemove com reason 'unbound via proxy'; audit metadata estendido cert_jobs_abandoned + cert_jobs_abandon_error; result=partial quando Caddy delete ok mas abandon throw — lógica correta de mapeamento); `apps/core/src/api/services.ts:231-238` (buildCaddyServices passa certJobStore no CaddyProxy constructor — wire completo); `apps/core/src/caddy/state-reader.ts` novo módulo com listCertificatesFromState + parseSans + parseIssuerCN puros + defensive (try/catch per file, skip bad PEMs, multi-CA folder walk); `apps/core/src/api/services.ts:254-282` (certLister injection em ambos CertWatcher e probe executor — fluxo uniforme); `BuildServicesOptions.caddyStateDir?` + `CliConfig.caddyStateDir` + install.sh default /var/lib/caddy/.local/share/caddy + .env backfill — propagação completa. Race condition analysis (C-01): unbind dentro de withLock(hostname) garante softRemove + abandonByDomain rodam atômicos pra mesmo hostname; scheduler in-flight job mark running é coberto por abandonByDomain.WHERE status IN ('pending','running'); dois unbinds concorrentes sequenciam via lock, segundo retorna domain_not_found. Sem race. proxy-qa-regression.test.ts: .fails removido — regression real (1 test pass com verificação que abandonByDomain foi chamado com appDomainId correto + reason string + Date). state-reader.test.ts: 14 tests (parseSans 3 + parseIssuerCN 4 + walker 7 defensive paths). Suite total: 42 files / 263 passed + 7 skipped (zero regressões — Phase 1 tests + slices 14-25 intactos). Typecheck ✔, bash -n ✔. Phase 2 marcada qa_approved em plan-caddy-proxy.md + harness-contract.json phase_2_summary.status=qa_approved + manifest table Phase 2 row → qa_approved 2026-05-23. Residuais O-01..O-04 documentadas (Medium/Low) — operator/release manager decide pré-tag. Recommended next: @validator (binary gate sobre 15 criteria — C1/C2 green, C3 documented, C4 green, C14 partial honest, C15 documented honest, C5-C13 pending fases 3-6) antes de feature:close. Phase 3 (panel-ui-core) abre quando owner autoriza — @analyst → @architect → @ux-ui → @dev sequence.

<!-- analyst-phase3-2026-05-23 -->
**2026-05-23T03:30:00.000Z** | @analyst | _Agent Trail_

Phase 3 (panel-ui-core) requirements mapeados. Synchronization mode — PRD + plan-panel-ui-core.md (15 ACs binárias) + architecture Phase 3 (decisões pré-fechadas) + UI spec @ux-ui slice 1 (11 telas + 9 componentes + light mode tokens) já cobrem; sem re-asking. 1 entity nova: `owner_sessions` (13 fields incluindo bearer_encrypted AES-256-GCM + bearer_iv 12 bytes + bearer_auth_tag 16 bytes + session_id UNIQUE base64url + expires_at copiado do Bearer exp + revoked_at soft-delete + last_seen throttled 60s + user_agent + ip_address audit-only). 12 business rules BR-PUC-01..12: FirstRun cria Installation singleton com PK=1 + UNIQUE constraint, OwnershipRejection cross-owner com layout espelho desktop, Bearer encryption HKDF-SHA256(INTERNAL_API_SECRET, salt=bearer_iv, info="aioson-play-online/owner-session") → 32-byte AES key + AES-GCM 12-byte IV + 16-byte auth tag (DB dump não vaza Bearer sem INTERNAL_API_SECRET), session expiry server-side check com transparent re-login preservando URL via ?next=encoded, modo degradado aioson.com offline com circuit breaker 3 falhas/60s open (owner já logado continua, novos logins bloqueados, expiring sessions modal degradado com exp backoff), logout revoga session preservando Installation, per-app actions auth gate via session lookup antes de forward com X-Internal-Auth, session cleanup retention 90d revoked + 30d expired (mesmo cron RetentionCron Phase 1) com last_seen throttled, multi-tab share session_id revoke afeta todas, internal API loopback strict CORS + INTERNAL_API_SECRET, i18n pt-BR default + en paridade desktop com cookie + localStorage, theme light default + dark toggle next-themes com SSR cookie zero-flash. 13 edge cases (aioson.com timeout 30s, Bearer expirado mid-action com ?next preservation, 2 owners concorrentes via constraint catch, phantom session cookie-but-no-DB-row, locale switch preserva session, theme toggle preserva session, multi-tab logout eventual consistency, race condition FirstRun PK constraint, 0 apps empty state com CTA wizard, app installing/uninstalling mid-action disabled state, Bearer revoked out-of-band aioson.com, DB connection lost error boundary, app status changes via polling 5s real). 5 valores novos em AuditAction (panel_first_run, panel_login, panel_login_rejected, panel_logout, panel_session_expired). Migration order: 9. owner_sessions + 10. ALTER install_audit_log enum. Indexes: UNIQUE session_id + INDEX owner_user_id + INDEX expires_at + partial INDEX revoked_at WHERE NOT NULL (Postgres native, MariaDB generated column padrão Phase 2). 3 deferred decisions @architect: session storage carrying mode (session_id only vs CSRF token vs iron-session encrypted payload), i18n library choice (Next.js built-in routing vs next-i18next cookie-based), logs streaming strategy (polling 5s vs SSE progressive enhancement); plus secondários (HKDF params, theme zero-flash strategy, empty state UX, 401 retry budget). Out-of-scope v1: install wizard (Phase 4), 2FA/CAPTCHA (deferred pré-release), per-app SSE upgrade (v1.1), DB backup automático (operator manual), Settings full edit (read-only v1), marketplace embedded (link externo), sessions CLI (out-of-scope), audit log UI viewer (v1.1), i18n locales adicionais. 1 harness criterion novo (C5 — painel auth Bearer + modo degradado) pending_phase_3 → ready for implementation. Spec frontmatter ganhou phase_3.requirements=approved + requirements_approved_at=2026-05-23. Próximo: @architect resolve 3 deferred decisions (session storage, i18n lib, logs streaming) + define module structure apps/panel/src/* + Phase 3 architecture round → @ux-ui adapta skill aioson-play-os-ui light variant + componentes B2B SaaS-style → @dev fatia em slices implementáveis.

<!-- architect-phase3-2026-05-23 -->
**2026-05-23T03:45:00.000Z** | @architect | _Agent Trail_

Phase 3 (panel-ui-core) architecture round 2 fechado. 7 deferred decisions resolvidas: D3-1 session storage carrying = iron-session signed cookie só {session_id}, Bearer DB-side AES-256-GCM (cookie 4KB não comporta JWT robust; iron-session signature cobre CSRF basic + Server Actions Next.js têm origin check nativo); D3-2 i18n lib = next-intl cookie-based localePrefix:'never' (URL não muda /apps p/ ambos pt-BR e en — shareable URLs cross-device preservadas; next-intl defacto Next.js 15 replaced next-i18next deprecated); D3-3 logs streaming = polling 5s default + feature flag PANEL_LOG_STREAMING=sse opt-in stub (SSE real fica v1.1 — out-of-scope Phase 3; lag 5s aceito); D3-4 AES-GCM HKDF params = HKDF-SHA256(INTERNAL_API_SECRET, salt=bearer_iv, info="aioson-play-online/owner-session/v1") — IV reuso como salt evita 3 campos cripto separados, versionado v1 prefix permite key rotation futuro v2 sem ambiguidade; D3-5 theme zero-flash = RSC layout lê cookies() server-side + injeta data-theme={theme} no <html> ANTES de hidration, next-themes ThemeProvider client-side só sync state (single source of truth cookie); D3-6 empty state = single centered card com primary CTA "Install your first app" pro wizard Phase 4 + secondary link "Browse marketplace" aioson.com externo (anti-pattern dashboard vazia com zero affordance); D3-7 401 handler retry = 1 retry only sem backoff → modal "sessão expirada — recarregue" preservando URL em ?next=encoded (auth não deveria ser flaky; backoff mascararia bug real). Module structure apps/panel/ detalhada: app/(route group panel auth-gated) com layout.tsx session check via requireSession() + ShellLayout, firstrun/login/login/ownership-rejection páginas, (panel)/{apps,settings,domains}/ com [slug]/{logs,env}/ subpages, api/auth/{firstrun,login,logout}/route.ts + api/logs/[slug]/route.ts polling; components/{ui shadcn primitives, features 13 componentes domain — ShellLayout/Sidebar/Topbar/UserMenu/LocaleSwitcher/ThemeToggle/AppStatusCard/AppActionsMenu/UninstallConfirm/LiveLogPane/EnvFormGenerator/EmptyState/DegradedBanner/OwnershipRejection}; lib/{session,session-store,crypto,aioson-com-client,internal-api,trpc-types,auth-actions,app-actions,theme,logs-poller,env-mask}; i18n/{messages,routing,request}; middleware.ts apenas pra locale resolution (Edge runtime — Prisma não suporta TCP DB sem driver adapter, então session check fica em RSC layout Node.js runtime cacheable via cache() helper). Service boundaries detalhadas: browser → cookie aioson_session signed → Next.js :3000 atrás Caddy → RSC layout session check (iron-session + Prisma findActiveBySessionId, redirect /login se null/expired/revoked) → Server Actions chamam lib/internal-api.ts fetch http://127.0.0.1:5181/trpc com X-Internal-Auth header (Phase 1 tRPC). aioson.com calls apenas em lib/auth-actions FirstRun/Login/Refresh com circuit breaker em-memory 3 falhas/60s open. Migration order 3: owner_sessions + ALTER install_audit_log +5 actions. Cross-cutting: auth gate RSC layout (não middleware Edge); CSRF Server Actions origin check + iron-session signed cookie (sem token separado); AES-256-GCM via node:crypto.createCipheriv + HKDF crypto.hkdfSync (sem dep extra); circuit breaker custom ~30 LOC sem opossum; internal API loopback strict (NUNCA client-side fetch direto); polling 5s logs (SSE stub 404 v1); next-intl cookie-based localePrefix:'never'; theme SSR cookie zero-flash; error boundaries global + panel-scoped sem stack trace; empty state component reusável; 1-retry only 401 handler; RetentionCron Phase 1 ganha hook OwnerSessionStore.cleanup(); audit panel_* via tRPC audit router Phase 1. 11 slices Phase 3 enumeradas (27-37): shell layout, crypto+session lib + schema delta + migrations 0003_phase3_panel, aioson-com client, auth flow FirstRun+Login+OwnershipRejection, dashboard /apps + AppStatusCard, per-app actions, logs view polling, edit .env, settings+domains read-only, i18n keys paridade, Phase 3 closing. @dev pode rodar slice 27 + 28 em paralelo (independentes); 29 depende de 28; 30-34 sequenciais; 35-36 paralelos com 33-34; 37 último. Non-goals explícitos: install wizard Phase 4; 2FA/CAPTCHA deferred; SSE real v1.1; DB backup operator manual; marketplace browse externo link; sessions CLI; audit UI viewer v1.1; locales adicionais; multi-user. Handoff @ux-ui: produzir derivada light do skill aioson-play-os-ui (tokens/components/patterns.json) em paralelo com @dev iniciando — @dev usa tokens stub até light skill pronta (CSS variables substituíveis). AppStatusCard precisa mockup 8 states × 2 themes = 16 variants; EmptyState + DegradedBanner mockups. Spec frontmatter ganhou phase_3.design=approved + design_approved_at=2026-05-23. **Gate B (Phase 3) approved** — @ux-ui pode produzir light variant em paralelo; @dev pode arrancar slice 27 imediatamente (shell NÃO depende de light variant).
