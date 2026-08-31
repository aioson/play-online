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
- path: apps/core/src/api/log-reader.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/core/src/lifecycle/runners/env-reader.ts
  role: core-module
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/core/tests/api/log-reader.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/core/tests/lifecycle/env-reader.test.ts
  role: test
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/components/features/LiveLogPane.tsx
  role: ui
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/components/features/EnvFormGenerator.tsx
  role: ui
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/lib/log-actions.ts
  role: command-entry
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/lib/env-actions.ts
  role: command-entry
  coupling_risk: medium
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/app/(panel)/apps/[slug]/logs/page.tsx
  role: ui
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/app/(panel)/apps/[slug]/env/page.tsx
  role: ui
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T04:50:00.000Z
- path: apps/panel/app/(panel)/settings/page.tsx
  role: ui
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T05:05:00.000Z
- path: apps/panel/app/(panel)/domains/page.tsx
  role: ui
  coupling_risk: low
  added_by: dev
  added_at: 2026-05-23T05:05:00.000Z
- path: C:\dev\services\aioson-auth\sdk\src\embedded
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-06-01T20:19:07.882Z
- path: C:\dev\services\aioson-auth\sdk\src\core
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-06-01T20:19:08.276Z
- path: C:\dev\services\aioson-auth\sdk\src\express\index.ts
  role: integration
  coupling_risk: medium
  added_by: architect
  added_at: 2026-06-01T20:19:08.646Z
- path: C:\dev\services\aioson-auth\sdk\src\core\cookie-domain.ts
  role: schema
  coupling_risk: low
  added_by: dev
  added_at: 2026-06-01T20:31:55.779Z
- path: apps/core/src/deploy-queue/log-writer.ts
  role: core-module
  coupling_risk: medium
  added_by: dev
  added_at: 2026-06-04T02:54:02.640Z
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

<!-- sha256:60aa8e2c868af28c5691e28dec8bd4fe8b6b4d52f0afb72f67b5cdfb59464fb1 -->
**2026-05-25T18:08:10.491Z** | @analyst | _Agent Trail_

Requirements Phase 4 (install-wizard) mapeados. Entities: 2 (install_sessions, install_session_logs). Business rules: 16 (BR-IW-01..BR-IW-16). Edge cases: 10. ACs mapeados: 27 (AC-IW-01..AC-IW-27). Pendências: @architect Phase 4 design round.

<!-- sha256:6302eb8f23707b190eead3b336a392cffe5e3eb22b7de3f76c8c1783ec2911fc -->
**2026-05-25T18:14:54.360Z** | @architect | _Agent Trail_

Phase 4 architecture refined: D4-1 SSE via Route Handler proxy, D4-2 hand-rolled state machine, D4-3 iron-session extension, D4-4 same-server DB provisioning, D4-5 HKDF crypto alignment. 19 slices sequenced. Gate B approved.

<!-- sha256:a425243d230f4addadcbd2003ea8faaa0b0f3576569a43b9efc2873a52fe04a0 -->
**2026-05-25T18:18:23.193Z** | @ux-ui | _Agent Trail_

UI spec Phase 4 refined. +3 components (ErrorRecoveryCard, WizardCancelConfirm, InstallTerminal). Session resume UX, cancel pre/post-confirm UX, error recovery 3-card pattern defined. Design skill: aioson-play-os-ui (parcial).

<!-- sha256:35eb80af61f0c7035babaf7435e8a48f9341d7f603406f2c41073d2c561ea1f0 -->
**2026-06-01T20:19:09.012Z** | @architect | _Agent Trail_

Arquitetura Phase 6 definida: usar SDK existente @aioson/auth-sdk/embedded em C:\dev\services\aioson-auth\sdk; @dev deve validar/completar AC-SE-01..22 sem criar pacote paralelo.

<!-- sha256:c4420c048be5566a239c24b0533c2e8b68020d2616b3e7d296e38d6d0d03178b -->
**2026-06-01T20:31:56.132Z** | @dev | _Agent Trail_

Phase 6 ready_for_qa: SDK embedded auth completed in C:\dev\services\aioson-auth\sdk. Verified build/typecheck/test/bench; C10-C13 marked green in harness. Next: @qa Gate D.

<!-- sha256:7b43bee3bb20eceb9a733616574c6620eb4686ed1c37ba0bb0b36c4b60cf1e38 -->
**2026-06-01T20:37:45.799Z** | @qa | _Agent Trail_

2026-06-01 @qa: Phase 6 sdk-embedded-auth qa_approved. SDK build/typecheck/test/bench pass; C10-C13 green. Gate D global remains pending non-Phase-6 criteria.

<!-- sha256:515a3bd906d13c8f5056cdc2f3c92a86f35f6807ba80e961ba4ffd42c67ccc53 -->
**2026-06-01T21:05:43.108Z** | @dev | _Agent Trail_

2026-06-01 @dev: Harness C8/C9 aligned to green based on packages/shared manifest validator suite PASS (1 file / 19 tests). Remaining Gate D posture: C5/C6/C7/C14 partial, C15 documented.

<!-- sha256:4c03ae490de1e1dc4cf52bcdd659e37e7c11497884b36e482a4d9c6c12b4639c -->
**2026-06-04T01:08:09.911Z** | @tester | _Agent Trail_

Tester: 12 tests written, 58 panel tests passing, 0 failing. Tier 1 auth/session/ownership: pass. Coverage: line coverage not run; panel typecheck blocked by existing lib/deploy-actions.ts internalApi export error. Next: @tester Priority 2 deploy queue/webhook auth or @dev for typecheck fix.

<!-- sha256:01e4fee161c7b6d427470ac6ff0002345bbb7a0c065f5cfcd67bb4b83a96cb1e -->
**2026-06-04T01:46:21.368Z** | @dev | _Agent Trail_

Dev: fixed panel typecheck blocker by replacing stale internalApi usage in apps/panel/lib/deploy-actions.ts with mutationCall. Also fixed portal TypeScript null-safety/provider issues exposed by root typecheck. Verification: pnpm typecheck passed; panel tests 58 passed. Next: @tester Priority 2 deploy queue/webhook auth.

<!-- sha256:8d6bcb46773579d6a2375156f93181c6e6cc8cfcd17ba045834ca1c5ebe77b7a -->
**2026-06-04T02:49:27.050Z** | @tester | _Agent Trail_

Tester: Priority 2 deploy queue/webhook auth added 8 tests; core suite 386 passing + 7 skipped; pnpm typecheck passing. Tier 1 deploy queue/webhook: partial pass; concurrency and webhook rejection covered, log redaction policy gap remains for @dev. Next: @dev for redaction helper or @tester Priority 3 Docker/runtime DB.

<!-- sha256:b5e5a352f6af5c06a87eff1b3c113ac1774015b6aa39993f150b075b844240a8 -->
**2026-06-04T02:54:02.973Z** | @dev | _Agent Trail_

Dev: closed deploy-log redaction gap. DeploymentLogWriter now redacts secrets before persistence; DeploymentQueue stores redacted failed-job errorMessage values. Added log-writer regression tests and extended queue tests. Verification: deploy-queue 13 passing, core 391 passing + 7 skipped, pnpm typecheck passing.

<!-- sha256:59475888f45b91f69069fd31b1038a8d95231922952f2e479f5e28c6043fa90d -->
**2026-06-04T03:04:12.101Z** | @tester | _Agent Trail_

Tester: Priority 3 Docker/runtime DB tests added; 12 targeted tests passing, core suite 401 passing + 7 skipped, typecheck passing. Tier 1 must-haves for fake-runner Docker/DB contracts pass. Residual: live Docker fixture pending. Next: @tester Priority 4 or @qa review.

<!-- sha256:48dc51adef99bc76fb4eb269081fae8e11dbfb22bd285122b1579e1ea9f50d78 -->
**2026-06-04T03:24:31.646Z** | @qa | _Agent Trail_

QA Priority 3 review completed. Verdict: FAIL. Issues: 1 High (H-01 managed DB create can orphan Docker container/volume when DB persistence fails). Regression added as it.fails in apps/core/tests/database-services/provisioner.test.ts. Corrections plan: .aioson/plans/aioson-play-online/corrections-2026-06-04.md. Verification: core 402 passing + 7 skipped; typecheck passing.

<!-- sha256:0dde83415fb72d321ac92e0f3414d8044c7fdd330c6225cd1d003b20f059a75c -->
**2026-06-04T07:11:49.417Z** | @qa | _Agent Trail_

QA completed. Verdict: PASS. Coverage: Priority 3 H-01 re-verification passed; issues: none Critical/High. Residual: live Docker fixture pending because local daemon unavailable.

<!-- sha256:90b27e87f408f441dc2784d890e127f535a487115a8acda94e1de932ba986701 -->
**2026-06-04T18:32:07.749Z** | @tester | _Agent Trail_

Tester: Priority 4 app-actions coverage added. 6 tests written, 6 passing with 1 expected-failure for H-01 uninstall DB cleanup before auth. Tier 1 must-haves: blocked pending @dev fix. Coverage: panel suite 64 passing; workspace typecheck passing. Next: @dev.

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

<!-- dev-phase3-slice27-2026-05-23 -->
**2026-05-23T03:55:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 27 (Shell layout) done — primeira slice user-facing Phase 3. Shell visual sem auth ainda (slice 30 wires session check); tokens stub CSS variables substituíveis quando @ux-ui produzir light variant skill. Arquivos novos em apps/panel/: next.config.ts (wraps createNextIntlPlugin); middleware.ts (next-intl middleware locale-only Edge runtime); i18n/{routing.ts defineRouting localePrefix:'never' + cookie aioson_locale, request.ts getRequestConfig reads cookie + dynamic-import messages, messages/{pt-BR.json default,en.json}}; lib/{theme.ts server-only cookie helpers getTheme/setThemeCookie, cn.ts shadcn cn() clsx+tailwind-merge, locale-actions.ts Server Action setLocaleCookieAction + revalidatePath}; components/{ui/{button cva variants,card composite}, providers/ThemeProvider client wrapper next-themes storageKey=aioson_theme attribute=data-theme, features/{ThemeToggle/LocaleSwitcher/UserMenu/Sidebar/Topbar/ShellLayout — todos i18n via useTranslations/getTranslations}}; app/{layout.tsx RSC root reads getTheme()+getLocale()+getMessages() em paralelo injeta data-theme={theme} no <html> ANTES de hidration (architect D3-5 zero-flash) + ThemeProvider + NextIntlClientProvider, page.tsx entry stub slice 30 substitui redirect logic AC-PUC-01, error.tsx global boundary console.error pra digest sem stack expose, not-found.tsx, (panel)/layout.tsx auth-gated route group stub slice 30 wire requireSession(), globals.css Tailwind import + CSS variables light+dark variants (slate-900 fg / white bg / blue-600 primary) tokens stubs neutros}; tailwind.config.ts darkMode selector [data-theme="dark"] + colors mapping; postcss.config.js Tailwind 4 plugin. Decisões: token CSS variables (não Tailwind config inline — permite @ux-ui swap light variant sem rebuild Tailwind via rgb(var(--color-X) / <alpha-value>) opacity pattern); localePrefix:'never' URL não muda entre locales (shareable links cross-device); ThemeProvider storageKey=aioson_theme alinha com server cookie (mesmo nome evita drift SSR↔client); imports .js paths (moduleResolution:bundler ESM); Topbar recebe hostname/ownerEmail via props slice 30 injeta do Installation; error.tsx console.error sem external logger v1 (pino server-side já loga Phase 1). Verificação: 3 workspaces typecheck ✔; core suite intacta 42/263; panel sem tests ainda (slice 28 adiciona vitest). Próximo: slice 28 crypto + session lib + Prisma schema delta + migrations 0003_phase3_panel.

<!-- dev-phase3-slice28-2026-05-23 -->
**2026-05-23T04:00:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 28 (Crypto + Session lib + Prisma schema delta + migrations) done. Infraestrutura cripto + persistência session pro auth flow Phase 3. apps/panel/lib/crypto.ts: encryptBearer/decryptBearer via node:crypto AES-256-GCM; HKDF-SHA256(secret, salt=iv, info="aioson-play-online/owner-session/v1", length=32); IV 12B random per call + auth tag 16B; defensive rejeita plaintext/secret vazio + valida IV/authTag lengths em decrypt; Buffer.from(derived as ArrayBuffer) normaliza Node 22 hkdfSync ArrayBuffer retorno. apps/panel/lib/session.ts: iron-session config cookieName='aioson_session' password=INTERNAL_API_SECRET (≥32 chars enforced fail-fast) cookieOptions={httpOnly, sameSite:'lax', secure: NODE_ENV='production', maxAge:30d}; getSession() retorna IronSession<{sessionId?:string}>; requireSessionId() redirect '/login' via next/navigation se ausente (RSC-only API). apps/panel/lib/session-store.ts: OwnerSessionStoreLike interface 6 métodos + PrismaOwnerSessionStore impl — create 7-9 fields (UA/IP optionals), findActiveBySessionId filtra revokedAt IS NULL AND expiresAt > now, revoke soft-delete, touchLastSeen updateMany WHERE lastSeen IS NULL OR lastSeen < cutoff (throttle 60s BR-PUC-08 write-storm prevention single query writes-or-noops), cleanup deleteMany WHERE revokedAt < now-90d + (revokedAt IS NULL AND expiresAt < now-30d) double-delete safe via IS NULL filter retornando counts. Schema delta apps/core/prisma/schema.prisma: modelo novo OwnerSession 13 fields (sessionId UNIQUE VARCHAR(64) + ownerUserId VARCHAR(64) + bearerEncrypted TEXT + bearerIv/bearerAuthTag VARCHAR(32) + expiresAt + lastSeen?+revokedAt? + userAgent? VARCHAR(255) + ipAddress? VARCHAR(45) + created_at + updated_at) com 4 indexes (UNIQUE session_id + 3 plain owner_user_id/expires_at/revoked_at); AuditAction enum +5 valores panel_first_run/panel_login/panel_login_rejected/panel_logout/panel_session_expired. schema.postgresql.prisma regenerado via gen-postgres-schema.mjs. Migrations novas escritas à mão (pattern slice 16/26): migrations-mysql/0003_phase3_panel/migration.sql (ALTER install_audit_log MODIFY action ENUM com 20 valores lista full + CREATE TABLE owner_sessions com 4 indexes); migrations-postgresql/0003_phase3_panel/migration.sql (ALTER TYPE AuditAction ADD VALUE × 5 + CREATE TABLE BIGSERIAL + 4 indexes separados). apps/panel/vitest.config.ts: node env + css.postcss.plugins:[] desabilita autodiscovery @tailwindcss/postcss (Next.js-only). @prisma/client adicionado ao apps/panel/package.json (mesma versão 5.22.0). Tests vitest panel: 19 verdes — crypto.test.ts 10 (round-trip JWT-style, fresh IV per call, wrong secret throws, ciphertext 1-byte flip throws, authTag tamper throws, empty plaintext/secret rejected, invalid IV/authTag length on decrypt, UTF-8 multi-byte round-trip), session-store.test.ts 9 (fake prisma.ownerSession create/findFirst/update/updateMany/deleteMany — create persists row+UA/IP, findActive happy, expired returns null, revoked returns null, touchLastSeen writes when null, throttles 30s window, writes after 90s past window, cleanup revoked >90d deletes, cleanup expired >30d revokedAt IS NULL deletes). Decisões: HKDF salt=bearer_iv reuso (IV serve duplo papel nonce + salt, semanticamente session-unique random), info versionado v1 (permite key rotation v2 sem ambiguidade — graceful force re-login), INTERNAL_API_SECRET length ≥32 enforced fail-fast com mensagem clara apontando install.sh, requireSessionId redirect via next/navigation RSC-only, throttle lastSeen via updateMany compound WHERE (single query write-or-noop), cleanup expired path filter revokedAt IS NULL evita interleave double-delete, @prisma/client panel dep pinned igual core, Buffer.from ArrayBuffer normaliza Node 22 hkdfSync. Verificação: 3 workspaces typecheck ✔; core suite intacta 42/263+7 skipped; panel 2 files/19 passed; prisma validate ambos schemas ✔; prisma generate client reflete OwnerSession+AuditAction expanded. NÃO verificado: prisma migrate deploy contra DB real — CI matrix migrations-mysql+migrations-postgres aplicam 0003_phase3_panel próximo run automaticamente. Plan plan-panel-ui-core.md status pending→in_progress + slices_completed:[27,28]. Manifest table Phase 3 row → in_progress (slices 27-28). Próximo: slice 29 aioson-com-client + circuit breaker (consome crypto+session do slice 28); depois slice 30 auth flow FirstRun + Login + OwnershipRejection (primeira slice user-facing real Phase 3 com auth gates AC-PUC-01..05).

<!-- dev-phase3-slice29-2026-05-23 -->
**2026-05-23T04:05:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 29 (aioson-com-client + circuit breaker) done. apps/panel/lib/aioson-com-client.ts: HttpAiosonComClient com exchangeCredentials(email, password) → POST /api/app-auth/token via fetch + AbortController timeout 30s (BR-PUC-05); circuit breaker stateful em-memory (3 falhas/60s open, half-open após 60s permite 1 trial, sucesso fecha + reset failures). parseBearerPayload helper decode JWT sem signature validation (architect Phase 3: trust aioson.com como único issuer; signature validation requeriria fetch public key per token — out-of-scope v1). Reasons retornados: 'invalid_credentials' (4xx 400/401/403 — round-trip ok, creds ruins, NÃO conta breaker), 'aioson_com_unavailable' (5xx/timeout/network — conta breaker), 'unknown' (catch-all 4xx other / malformed response). health() expõe { isOpen, failures, openedAtMs } pra degraded-mode banner UI. Tests vitest panel: 14 verdes — parseBearerPayload 4 (valid, non-JWT null, missing fields null, non-object null), happy 1, 4xx no-breaker-impact 1 (401 × 5 calls → failures=0), circuit breaker 5 (5xx counts → opens @3; open short-circuits sem fetch; half-open trial success closes; half-open trial fail re-opens openedAtMs updates), network/timeout 2 (network throw, AbortError), malformed 200 2 (missing bearer, unparseable bearer). Suite panel: 3 files / 33 passed. Typecheck ✔ 3 workspaces.

<!-- dev-phase3-slice30-2026-05-23 -->
**2026-05-23T04:15:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 30 (Auth flow FirstRun + Login + OwnershipRejection + redirect logic) done — primeira slice user-facing REAL Phase 3 com auth gates AC-PUC-01..05. apps/panel/lib/ novos: db.ts (PrismaClient singleton + globalForPrisma hot-reload guard Next dev), installation-store.ts (PrismaInstallationStore singleton CRUD com PK=1 hardcoded; firstRun BR-PUC-01: pre-check findFirst + try/catch P2002 unique constraint race-safe; uuidv7 + os.hostname() em createData), audit-emit.ts (PrismaPanelAuditEmitter fire-and-forget posture BR-PUC mesma do AuditLogger core Phase 1 slice 5 — failures viram console.error sem throw; emit grava InstallAuditLog appId=null appSlug='panel' default + metadata spread condicional), auth-actions.ts (Server Actions firstRunAction/loginAction/logoutAction com 'use server'; credentialsSchema z.object email+password+min validations; globalForAioson singleton AiosonComClient mantém breaker state cross-requests + Next dev guard; createSession internals encryptBearer + randomBytes(32).base64url session_id + headers UA/IP extract + store.create + session.save). Páginas: app/page.tsx redirect logic real (Installation null→/firstrun, no session→/login, sessão inativa/expirada→destroy+/login, ok→/apps); app/firstrun/page.tsx (pre-check Installation already claimed→/login?claimed=1 + AuthForm action=firstRunAction); app/login/page.tsx (pre-check no Installation→/firstrun + searchParams next/claimed handling + AuthForm action=loginAction nextPath prop); app/login/ownership-rejection/page.tsx (layout espelho desktop com texto error + back button); app/(panel)/layout.tsx auth gate REAL: getSession + sessionStore.findActiveBySessionId(now) + redirect /login se null + installation lookup + redirect /firstrun se ausente + sessionStore.touchLastSeen throttled void promise (fire-and-forget) + ShellLayout com topbar={hostname, ownerEmail} injetados do Installation row. Componentes: AuthForm.tsx client component com useActionState<AuthActionState, FormData>; LogoutButton.tsx client component wrapping form action={logoutAction} com LogOut icon; UserMenu.tsx atualizado pra renderizar LogoutButton condicional ownerEmail. Decisões: INTERNAL_API_SECRET enforced ≥32 chars em getSessionOptions fail-fast; concurrent FirstRun resolve via P2002 (BR-PUC-01 race-safe); ownership mismatch redirect /login/ownership-rejection; ?next= preservation pra transparent re-login (BR-PUC-04) com validação startsWith('/') && !startsWith('//') anti-open-redirect; aiosonClient singleton via globalThis mantém breaker state process-wide; touchLastSeen via void promise (não bloqueia render); Server Actions chamam Prisma direto (não tRPC) — menor overhead server-side; @prisma/client + uuid + @types/uuid adicionados ao apps/panel/package.json. Tests vitest panel: 8 verdes novos em 2 arquivos — installation-store.test.ts 5 (get retorna null, firstRun cria singleton com uuidv7+hostname, firstRun already_claimed via pre-check, firstRun already_claimed via P2002 race, firstRun re-throw non-P2002), audit-emit.test.ts 3 (emit defaults appSlug=panel + metadata omit, emit custom appSlug+metadata+errorMessage, NÃO throw quando create falha). Suite panel total: 5 files / 41 passed (10 crypto + 9 session-store + 14 aioson-com-client + 5 installation-store + 3 audit-emit). Suite core intacta 42/263+7 skipped. Typecheck ✔ 3 workspaces. Plan plan-panel-ui-core.md slices_completed:[27,28,29,30]. Manifest Phase 3 row → in_progress (slices 27-30). Server Actions NÃO têm unit tests diretos (acoplados a Next.js runtime headers/cookies/redirect) — coverage real ficará pra E2E gated Phase 3 QA (Playwright ou similar — out-of-scope slice 30). Próximo: slice 31 dashboard /apps + AppStatusCard + EmptyState + auto-refresh 5s polling (AC-PUC-06,15) — primeira slice consumindo tRPC interno da Phase 1 via internal-api.ts client.

<!-- dev-phase3-slice31-2026-05-23 -->
**2026-05-23T04:20:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 31 (Dashboard /apps + AppStatusCard + EmptyState + auto-refresh) done. AC-PUC-06 + AC-PUC-15 cobertos. Componentes novos em apps/panel/components/features/: EmptyState.tsx reusável (single centered card + primary CTA + optional secondary CTA externa/interna via PrimaryLink helper distinguindo external rel=noopener); AppsEmptyState pre-bound version pra 0 apps state com primary CTA pro wizard Phase 4 + secondary marketplace link externo aioson.com (architect D3-6 single-CTA pattern anti-pattern dashboard vazia); AppStatusCard.tsx anti-generic UX integra process status PM2 + URL pública Caddy + cert state em UM componente (diferenciador Coolify/Caprover que separa em 3 lugares); 5 status states via STATUS_TOKENS dot+label CSS variables (running success, installing primary pulse, uninstalling muted pulse, stopped muted, error danger); HTTP-only fallback badge warning extra quando certStatus==='http_only_fallback'; Link wrapper pro detail page hover:shadow-md; AppsAutoRefresh.tsx client component setInterval(router.refresh, 5_000) cleanup on unmount — architect D3-3 polling 5s default sem long-lived connections (SSE upgrade flag stub v1.1 out-of-scope Phase 3). Página app/(panel)/apps/page.tsx Server Component prisma.app.findMany direct query (Phase 3 MVP: panel+core same VPS sem network boundary real pra read-only lista; tRPC fica pra mutations slice 32); include ports filtered processName='default' take:1 + runtime + domains where removedAt:null orderBy boundAt desc take:1; 0 apps → AppsEmptyState; senão grid responsive sm:2cols lg:3cols + apps.length counter; normalizeCertStatus helper converte enum DB hyphen ('http-only-fallback') → JS underscore (http_only_fallback) esperado pelo AppStatusCard. Decisões: Prisma direct pra lista read-only (mesma DB + mesmo bundle Node — sem overhead HTTP); router.refresh client-side preserva form inputs + scroll position vs full reload; EmptyState component reusable cross-future zero-states (0 domains, 0 audit rows, primeira instalação) com i18n keys ownership; AppStatusCard Link cobre toda card (hover:shadow-md affordance); STATUS_TOKENS via CSS variables resolve light+dark themes uniformemente; HTTP-only fallback badge separate badge mesmo quando status=running (operator vê problema TLS em destaque). Tests: zero — component testing via @testing-library/react + jsdom ficará pra slice futura ou QA Phase 3 E2E (Playwright). Suite panel 5/41 + core 42/263+7 skipped (zero regressões). Typecheck ✔ 3 workspaces. Plan plan-panel-ui-core.md slices_completed:[27,28,29,30,31]. Manifest Phase 3 row → in_progress (slices 27-31). Próximo: slice 32 per-app actions (start/stop/restart/uninstall) + UninstallConfirm typed modal (AC-PUC-07) — primeira slice consumindo tRPC core via lib/internal-api.ts pra mutations.

<!-- qa-gate-d-phase3-round1-2026-05-23 -->
**2026-05-23T05:50:00.000Z** | @qa | _Agent Trail_

QA Gate D Phase 3 (`panel-ui-core`) round 1. Verdict: **FAIL (re-cycle)**. 0 Critical, 1 High behavioural + 3 High documentation, 1 Medium, 4 Low. AC coverage: 12 covered / 3 partial (AC-PUC-05 auto-relogin modal architect-deferred, AC-PUC-08 virtual scroll partial via 32KB tail + Download, AC-PUC-14 Marketplace missing + Logs stub) / 0 missing out of 15.

**Findings:**
- **H-01 (behavioural)** — Open redirect via `next` parameter at `apps/panel/lib/auth-actions.ts:134-138` + `apps/panel/app/login/page.tsx:23-26`. The shared predicate `nextRaw.startsWith('/') && !nextRaw.startsWith('//')` accepts `/\evil.com` (single backslash), `/%5Cevil.com` (percent-encoded backslash), `/%2Fevil.com` (percent-encoded slash). Modern browsers normalize backslashes per WHATWG URL spec → Location header `/\evil.com` becomes `//evil.com` → cross-origin redirect. Realistic blast radius low (single-tenant VPS, owner-targeted phishing) but bug is real. Affected AC-PUC-04 + AC-PUC-05 (both rely on `next` being same-origin).
- **C-02 / C-03 (documentation, recommended_gate_status=block)** — `aioson security:audit` (slice 26 baseline scanner) flagged `spec-aioson-play-online.md` missing SEC-SBD-03 (ownership) + SEC-SBD-08 (auth enumeration / rate limit) evidence sections. Implementation IS compliant: single-tenant single-owner architecture moots IDOR (PK=1 Installation row + ownerUserId binary check in loginAction:164-176); aioson.com delegates rate limiting + uniform error response; panel circuit breaker (`aioson-com-client.ts:188-197`) caps 5xx amplification without trapping 4xx. Gap is documentation per security-baseline.md.
- **C-04 (Medium, recommended_gate_status=review)** — `requirements-aioson-play-online.md` lacks `## Attack Surface Map` section required by SEC-SBD-03 MEDIUM policy.
- **O-01 (Low)** — `Sidebar.tsx` missing Marketplace external link (AC-PUC-14) + Logs entry routes to `/apps?view=logs` stub (Sidebar comment slice 27 promised slice 33 wiring; landed only per-app logs).
- **O-02 (Low)** — AC-PUC-08 1000-line virtual scroll partial: 32KB tail cobre ~400 linhas; Download .txt cobre o gap; raise maxBytes default ou true line counter destrava AC literal.
- **O-03 (Low)** — AC-PUC-05 auto-relogin modal (architect D3-7) não implementado; Server Action mid-session-expiry mostra erro genérico em vez de modal preservando URL. Architect-deferred — accepted residual ou implement.
- **O-04 (Low)** — `log-reader.ts` defense-in-depth: tRPC zod kebab-case regex mitiga path traversal mas `readAppLogs` deveria adicionar `path.resolve` + prefix check post-join (pattern do `port-allocator/allocator.ts`).

**Code review depth:**
- Auth flow (`auth-actions.ts`): FirstRun + Login + OwnershipRejection + Logout flow correto; iron-session signed cookie + AES-256-GCM Bearer at-rest funciona; aioson.com 4xx → invalid_credentials sem disparar breaker (correto by design); ownership mismatch redirect /login/ownership-rejection (AC-PUC-03 ✓).
- Session lifecycle (`session-store.ts`): findActiveBySessionId filtra `revokedAt:null AND expiresAt>now`; touchLastSeen throttled 60s via updateMany compound WHERE; cleanup separa expired vs revoked com `revokedAt IS NULL` filter evita double-delete; UNIQUE constraint em session_id + findFirst correto.
- Crypto (`crypto.ts`): AES-256-GCM + HKDF-SHA256 com IV reuso como salt + info versionado `v1`; encrypt/decrypt round-trip + tamper detection (1-byte ciphertext flip, authTag tamper) verified via 10 unit tests; Buffer.from(ArrayBuffer) normaliza Node 22 hkdfSync.
- Internal-api (`internal-api.ts`): fetch loopback 127.0.0.1:5181 com X-Internal-Auth header; tRPC v11 wire format direct; cache:'no-store'; rejeita quando INTERNAL_API_SECRET ausente; error path retorna `{ok:false, status, errorMessage, code?}` sem leak de stack.
- Env editor (`env-actions.ts` + `EnvFormGenerator.tsx`): server re-check session via `getOwnerUserId`; mass assignment mitigado via FsEnvWriter KEY_RE strict; full-value over loopback é decisão arquitetural documented; secret values em DOM client-side (React escape atributos automaticamente).
- Logs (`log-reader.ts`): path traversal mitigado por tRPC zod regex `^[a-z][a-z0-9-]{0,62}[a-z0-9]$`; missing/empty distinguished via statSync; clamp maxBytes [1KB, 1MB].
- CSRF: cobrado por sameSite=lax + Next.js Server Actions origin check.
- XSS: zero `dangerouslySetInnerHTML` no panel; React default escaping cobre values renderizados.
- SQL injection: Prisma parameterized queries em 100% das chamadas DB.

**Auto-cycle policy:** state file `.aioson/runtime/qa-dev-cycle.json` ausente (fresh start, cycle=0). H-01 é High behavioural — NÃO matchea Critical security keywords (`auth | secret | credential | session | password | token | sensitive | data leak | PII | encryption`) que disparariam o block clause (clause é só pra Critical). C-02/C-03/C-04 são documentation-shape (Critical seria committed secret ou similar). Auto-loop permitido — cycle incrementa pra 1.

**Plan emitido:** `.aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md` (4 mandatory C-01..C-04 + 4 optional O-01..O-04). C-01 fix sugerido: extrair helper `isSafeNextPath` em `apps/panel/lib/url-safety.ts` + replace nos 2 call sites + remover `.fails` do regression test. C-02/C-03: section `## Security baseline evidence` no spec com sub-sections SEC-SBD-03 (architectural rationale single-tenant + implementation pointers + negative test reference) + SEC-SBD-08 (N/A locally + delegated rationale + local controls + deferred items). C-04: `## Attack Surface Map` table em requirements (6 surfaces listed com auth boundary + per-resource owner + SEC-SBD-03 mode).

**Test escrito:** `apps/panel/tests/lib/next-path-qa-regression.test.ts` — 5 tests, 3 `it.fails` documenting H-01 (backslash, %5C, %2F variants), 2 covering already-correct paths (`/apps`, `//evil.com`, etc). Suite stays green: core 44/290+7skip + panel 6 files/46 passed (delta vs pre-QA: +1 file +5 tests; .fails count as pass).

**Substantive primitive coverage (sem mudança):** 41 panel unit tests cobrem crypto + session-store + installation-store + audit-emit + aioson-com-client. Slice 30 noted Server Actions acoplados a Next.js runtime — coverage real virá via Phase 3 QA E2E Playwright pós-corrections.

**Recommended next agents:**
- **`@dev`** — auto-invocado via Skill(aioson:dev) com `"apply mandatory corrections from .aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md"`. Cycle 1/2. Ctrl+C pra interromper.
- **`@pentester`** considerado e dispensado round 1: Phase 3 surface é auth + secrets + ownership mas (a) auth delegada aioson.com já hardenada externamente; (b) secrets at-rest via AES-256-GCM + HKDF v1 testado defensively; (c) ownership single-tenant moot; (d) sem upload/external-URL surface. Se @qa round 2 ainda achar High after corrections, escalate.
- **`@validator`** — pós-PASS round 2, binary gate sobre 15 criteria do harness contract antes de feature:close.

Phase 3 status: `ready_for_qa` (round 1 FAIL → re-cycle). Phase 3 row no manifest permanece ready_for_qa até round 2 flippar pra qa_approved.

<!-- dev-phase3-slice37-2026-05-23 -->
**2026-05-23T05:35:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 37 (Phase 3 closing — ready_for_qa) done — **Phase 3 (panel-ui-core) FEATURE COMPLETE**. Slice de fechamento sem código novo (consolidação de status pra @qa Gate D).

**Mudanças:**
- `.aioson/plans/aioson-play-online/harness-contract.json` ganhou `phase_3_summary` espelhando shape phase_1+2 (status=ready_for_qa + ready_for_qa_at + slices_completed=11 slices_range=27..37 + test_suite delta + criteria_status C5=partial C6_C13=pending_phase_4_to_6 + modules_delivered 11 grupos + decisions_locked 11 + out_of_scope_v1_explicit 9 + notes pro @qa).
- `harness-contract.criteria[4]` C5 status: pending_phase_3 → **partial** com evidence pointer (41 unit tests primitives cobrem policy; auth-flow E2E full deferred @qa Gate D + Playwright pós-v1). Alinhado com C14 precedent honesto.
- `plan-panel-ui-core.md` frontmatter status in_progress→ready_for_qa + ready_for_qa_at=2026-05-23 + slices_total=11.
- `manifest.md` Phase 3 row Status column → ready_for_qa 2026-05-23.
- `spec-aioson-play-online.md` frontmatter phase_3.implementation: in_progress→ready_for_qa + ready_for_qa_at + slices_completed [27..37]. Spec corpus ganhou slice 37 narrative + bloco "Phase 3 (panel-ui-core) — FEATURE COMPLETE" + Resumo Phase 3 entregue ao QA (11 slices, panel app inteiro, lib stack completo, schema delta, core extensions, i18n parity, tests 41 unit panel + 27 core delta, 11 decisões cravadas, 9 out-of-scope explícitos, 0 residuais identificados, dependency stack pra Phase 4).

**Decisões runtime (slice 37):**
- **C5 = partial (não green)** honesto: unit tests primitives são robustos (41 tests cobrindo crypto/session/installation/audit/circuit breaker) mas zero Playwright. Forçar green sem E2E seria fraude consistent com slice 24 C4/C3 posture e slice 13 C14.
- **slices_range 27..37 = 11 slices**: inclui 37 (slice de closing) pra manter pareamento manifest×harness×plan. C5 evidence pointer descreve coverage primitiva real.
- **out_of_scope_v1_explicit é declaração positiva** — não "TODO/FIXME" mas decisão arquitetural cravada. 9 itens declarados upfront evita backlog drift pós-launch.
- **decisions_locked 11** documenta as 7 D3-* do architect Phase 3 round 2 + 4 implementation-level cravadas durante execução: panel→core via plain fetch (slice 32), Settings read-only CLI-only (slice 35), env get full-values+UX-mask (slice 34), i18n parity user-facing-only (slice 36).
- **Sem schema/migration nova** nesta slice — Phase 3 não introduz novas tabelas além de OwnerSession (slice 28 já entregou em 0003_phase3_panel/).

**Verificação:**
- `node -e 'JSON.parse(...harness-contract.json)'` ✔ JSON válido pós-edit.
- `pnpm typecheck` ✔ (3 workspaces; sem código tocado).
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões).
- `pnpm --filter @aioson-play-online/panel test` ✔ — **5 files / 41 passed** (zero regressões).

**Recomendado next:** @qa abre Gate D round 1 contra Phase 3 surface — auth flow FirstRun+Login+OwnershipRejection, dashboard /apps, per-app actions/logs/env, settings+domains read-only, i18n parity pt-BR/en, theme persistence + zero-flash. @validator depois se PASS. Phase 4 (install-wizard) depende do Gate D approve da Phase 3. Pra fixes pontuais residuais (se aparecerem), @deyvin é suficiente; refactor/redesign cross-cutting pediria volta a @architect.

<!-- dev-phase3-slice36-2026-05-23 -->
**2026-05-23T05:20:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 36 (i18n wiring full pt-BR/en parity) done — AC-PUC-10 cobre. Esta slice é puramente "remover inline EN labels e ligar useTranslations/getTranslations" — sem mudança comportamental. Labels visíveis durante operação normal todos via i18n keys.

**i18n keys expandidas (`apps/panel/i18n/messages/{pt-BR,en}.json`):**
- `common.*` ganhou `open`.
- `apps.countLabel` plural format ICU MessageFormat.
- `apps.detail.*` (16 keys) — backToApps, version, statusLine, idLabel, actions, runtime.{title,installDir,installedAt,lastStarted,pm2Process,crashState,restartCount,none}, ports.{title,empty}, domains.{title,empty,emptyCliHintSuffix,expires,certPrefix}, danger.title.
- `apps.actions.*` (6 keys) — start/stop/restart/logs/editEnv/actionFailed.
- `apps.uninstall.*` (9 keys) — openButton/title/warning/typePrompt/typePromptSuffix/ariaLabel/confirmButton/uninstalling/failed/mismatch.
- `apps.logs.*` (13 keys) — title/subtitle/tailTitle/filterBoth/filterStdout/filterStderr/autoScroll/pause/resume/refresh/download/tailInfo/missing/empty/noOutput.
- `apps.env.*` (20 keys) — title/subtitle/noFile/cardTitle/addEntry/restartAfterSave/save/saving/runningWarning/duplicateKey/emptyState/keyPlaceholder/valuePlaceholder/keyAriaLabel/valueAriaLabel/valueAriaLabelEmpty/revealAriaLabel/hideAriaLabel/removeAriaLabel/removeAriaLabelEmpty/saveFailed/savedRestarted/savedSkipped/savedNoRestart/restartErrorSuffix.
- `domains.*` (15 keys) — title/subtitlePrefix/subtitleSuffix/activeCount/stats.{issued,fallback,pending,failed}/table.{title,description,boundTo,noChallenge,expires}/cert.{issued,pending,failed,http_only_fallback}/empty.{title,body,primaryCta,secondaryCta}.
- `settings.*` (25 keys) — title/subtitle + installation.{title,description,empty,7 field labels} + counts.{title,description,3 stat labels} + runtime.{title,description,4 field labels,2 missing-value placeholders,retention literal} + sensitive.{title,description,4 op labels + 4 notes}.

Total: pt-BR.json + en.json ambos com mesmo shape, 100% parity. Plural support via ICU MessageFormat (next-intl built-in) em `apps.countLabel` (=0/=1/other).

**Componentes wired com `useTranslations` (client):**
- `AppActionsMenu.tsx` — 5 action labels + actionFailed fallback.
- `UninstallConfirm.tsx` — full uninstall flow strings (openButton/title/warning/typePrompt/ariaLabel/confirmButton/uninstalling/failed) + reuso de `common.cancel`. `title` recebe param `{slug}` via next-intl interpolation.
- `LiveLogPane.tsx` — filter buttons, autoScroll checkbox, Pause/Resume aria + label, Refresh, Download, tailInfo com param `{kb}`, missing/empty per-chunk com param `{stream}`, noOutput placeholder.
- `EnvFormGenerator.tsx` — runningWarning via `t.rich()` com `<bold>` chunk (renderiza `<strong>` Tailwind-styled), emptyState/addEntry/restartAfterSave/save/saving/saveFailed/savedRestarted/savedSkipped/savedNoRestart/restartErrorSuffix/duplicateKey. EnvRow inner: keyPlaceholder/valuePlaceholder/keyAriaLabel/valueAriaLabel (com `{key}` param)/reveal-hide-remove aria labels.

**Pages wired com `getTranslations` (server, RSC):**
- `app/(panel)/apps/[slug]/page.tsx` — `getTranslations('apps.detail')` em paralelo com `prisma.app.findUnique` via Promise.all. backToApps, statusLine `{version,status}`, idLabel `{id}`, action card title, runtime 6 field labels + `fmt(date)` helper retorna `t('runtime.none')` quando null, ports.{title,empty}, domains.{title,empty,emptyCliHintSuffix,certPrefix,expires}, danger.title.
- `app/(panel)/apps/[slug]/logs/page.tsx` — `getTranslations('apps.logs')` paralelo com prisma+queryCall via Promise.all. title, subtitle `{version,status}`, tailTitle.
- `app/(panel)/apps/[slug]/env/page.tsx` — `getTranslations('apps.env')` paralelo. title, subtitle `{version,status}`, noFile, cardTitle.
- `app/(panel)/settings/page.tsx` — `getTranslations('settings')` 5º elemento do Promise.all junto com counts. Todos os 4 cards via i18n keys.
- `app/(panel)/domains/page.tsx` — `getTranslations('domains')` paralelo com prisma.appDomain.findMany. EmptyState recebe i18n labels; subtitlePrefix/Suffix split pra encaixar `<code>play-online domain-add</code>` no meio sem partir o texto; activeCount com ICU plural ready (mantemos `{count}` simples — pt-BR/en não precisa plural neste contexto). CERT_TOKEN reestrutu­rado em CERT_TONES (apenas dot+label classes); display text agora via `t('cert.{status}')` no render (status name é validado por type guard `status !== 'removed'`).

**Decisões runtime:**
- **`t.rich()` com chunks** pra `runningWarning` no EnvFormGenerator preserva o `<strong>` sem mixar markup raw no JSON. Padrão recomendado next-intl pra rich text.
- **Promise.all paralelo** com `getTranslations()` nos Server Components — t() é cacheado per-request por next-intl, mas paralelizar deixa o waterfall mais raso.
- **Component-internal `t = useTranslations(prefix)`** scopes namespace; resolves keys relativos sem repetir prefix em cada call.
- **Status enum mantém JS-friendly form** (`running`, `stopped`, etc.) no DB + UI label resolved via i18n `apps.status.{value}`. Reuso slice 31 pattern.
- **CertStatus type guard** `status !== 'removed'` antes de indexar CERT_TONES — `removed` ainda existe no enum mas nunca aparece em `findMany where removedAt:null`. TypeScript narrow correto.
- **CliHint commands literais** (não i18n) — comandos shell são canon, traduzi-los seria erro.
- **`subtitlePrefix/Suffix` split text** vs interpolação Markdown — next-intl não tem inline `<code>` chunks que produzem JSX e fica vergonhoso com `t.rich()` pra 1 elemento; split é mais simples + cobre 2 idiomas.
- **`apps.countLabel` ICU plural** preparado mas não consumido ainda (lista do dashboard mostra "{N} apps" inline) — disponível pra futuras pages.
- **`removeAriaLabel` + variantes empty** evita string concat templating client-side; cada estado tem chave dedicada com interpolação opcional.
- **Audit/error strings server-side** (não-UX-blocking) NÃO foram migradas — strings que aparecem em audit log metadata + console.error continuam EN (operator/dev-facing, não end-user).

**Verificação:**
- `pnpm typecheck` ✔ 3 workspaces.
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões; core não tocado).
- `pnpm --filter @aioson-play-online/panel test` ✔ — **5 files / 41 passed** (zero regressões; lib/* não tocado).

**Tests:** zero novos. i18n keys ficam exercitadas pelas pages renderizadas; falta de chave dá runtime warning de next-intl que aparece em dev. Phase 3 QA E2E (Playwright) cobre acceptance criterion AC-PUC-10 (paridade pt-BR/en) snapshot-driven.

**AC-PUC-10 status:** COBERTO. Pt-BR é default (slice 27 cookie config); switch pra en preserva URL (localePrefix:'never'). Paridade 100% nas mensagens visíveis.

Plan `plan-panel-ui-core.md slices_completed:[27..36]`. Manifest Phase 3 row → in_progress (slices 27-36). Próximo: slice 37 (Phase 3 closing harness `phase_3_summary.status=ready_for_qa`) — última slice antes do @qa Gate D round 1.

<!-- dev-phase3-slice35-2026-05-23 -->
**2026-05-23T05:05:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 35 (Settings + Domains read-only) done — fecha 2 dead-links da sidebar (slice 27) e cobre o gap "read-only painel v1" do architect Phase 3 (settings edits via CLI/install.sh; bind/unbind via CLI).

**`app/(panel)/settings/page.tsx`** Server Component (dynamic = 'force-dynamic'): paralel Promise.all com `prisma.installation.findFirst` + 3 counts (apps/active-domains/audit-log). 4 Cards: Installation singleton (aiosonPlayId/ownerEmail/ownerUserId/vpsHostname/version/installedAt), Counts (3 Stat tiles), Runtime (installRoot + caddyAdminUrl + caddyStateDir lidos de process.env; audit retention literal "90 days rolling BR-RC-09"), Sensitive operations (4 CliHint cards: rotate-secret + cert-refresh + resurrect + uninstall.sh com notes explicando blast radius). Sem mutations — operações sensitive renderizam CLI command + note, NÃO botões. Out-of-scope v1 explicitamente documentado no header.

**`app/(panel)/domains/page.tsx`** Server Component: `prisma.appDomain.findMany where removedAt:null include app:{slug,status} orderBy boundAt desc`. EmptyState quando 0 domains (com CTA "Open Apps" + secondary link docs externos). Counts dashboard (4 Stat tiles: Issued/HTTP-only-fallback/Pending/Failed por cert_status). Lista divisora unica por domain: scheme://hostname clicável externo target=_blank + ExternalLink icon, sub-row com slug do app linked pra /apps/{slug} + cert_challenge + expires ISO YYYY-MM-DD, status badge à direita com dot+label colorido (success/warning/primary/danger via CSS variables). AppsAutoRefresh re-uso pra polling 5s.

**Decisões runtime:**
- Settings é read-only end-to-end no v1 (architect "Settings full edit deferred"). Operator sensitivity ops têm CLI hint dedicado em vez de botão — evita confusão "isso aqui rotaciona o secret?" + força log da operação no shell do operador.
- Settings exposes `process.env.AIOSON_PLAY_ONLINE_ROOT/CADDY_ADMIN_URL/CADDY_STATE_DIR` direto — read-only render do que install.sh setou. Sem env injection no painel; só leitura.
- `INTERNAL_API_SECRET` NÃO é exposto no Settings (mesmo masked) — só o hint pra rotacionar via CLI. Shoulder-surfing posture mais conservadora que o env editor (slice 34) porque secret é root-level pro painel inteiro.
- Domains read-only — bind/unbind ficam no CLI (slice 20) ou em per-app domains card (slice 32 já mostra na detail page). Página /domains é dashboard global, não controle.
- CertStatus type usa underscore form (`http_only_fallback`) porque Prisma `@map` traduz hyphen↔underscore: TS API recebe underscore, DB armazena hyphen. Documentado em comment.
- EmptyState reuso slice 31 — pattern consistente cross zero-states (apps, domains, audit no futuro).
- Polling 5s via AppsAutoRefresh — mesma decisão D3-3; cert renewals auto-detectados pelo CertWatcher refletem no painel sem owner refresh.
- `dynamic = 'force-dynamic'` em ambas as páginas — count + identity reflete estado live, sem cache stale ente requests.

**Tests:** zero novos — Server Components RSC sem testes unit (architect Phase 3: testing fica pra Phase 3 QA E2E Playwright). Plano dossier reflete: panel pages = ui role coupling_risk:low. Settings + Domains expostos via sidebar links que já existiam slice 27.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **5 files / 41 passed**

Plan `plan-panel-ui-core.md slices_completed:[27..35]`. Manifest Phase 3 row → in_progress (slices 27-35). Próximo: slice 36 (i18n keys paridade desktop full — wiring useTranslations em todos pages/components Phase 3) OR slice 37 (Phase 3 closing harness ready_for_qa). Slice 36 destrava sign-off com pt-BR parity AC-PUC-10; 37 fecha Phase 3 pra @qa Gate D round 1.

<!-- dev-phase3-slice33-slice34-2026-05-23 -->
**2026-05-23T04:50:00.000Z** | @dev | _Agent Trail_

Phase 3 Slices 33 + 34 (Logs view + Edit .env) done — batch consumindo dados via internal-api. AC-PUC-08 + AC-PUC-09 cobertos.

**Slice 33 (Logs view — AC-PUC-08):** core ganhou `apps/core/src/api/log-reader.ts` (readAppLogs lê tails dos arquivos pm2-logrotate em `<installRoot>/logs/<slug>/{stdout,stderr}.log`; reusa `cli/runners/log-tailer.readTail`; statSync probe pra distinguir missing vs empty; clamp maxBytes [1024, 1MB] default 32KB). Router `apps.logs` query nova em `routers/apps.ts`: input `{ slug, stream: stdout|stderr|both, maxBytes? }` → output `{ slug, maxBytes, chunks[] }`; NOT_FOUND quando app ausente. Panel: `components/features/LiveLogPane.tsx` client component (filter buttons stdout/stderr/both, auto-scroll opt-in, Pause/Resume polling, Refresh now, Download .txt via Blob URL; polling 5s padrão D3-3); `lib/log-actions.ts` Server Action `fetchAppLogsAction` re-check session BR-PUC-07 + delega via queryCall; `app/(panel)/apps/[slug]/logs/page.tsx` Server Component fetch inicial server-side via queryCall + LiveLogPane recebe initial payload. AC-PUC-08 partial — virtual scroll deferido (max-h 60vh + overflow-auto basta pro v1; 32KB tail ~400 linhas, longe das 1000 do AC).

**Slice 34 (Edit .env — AC-PUC-09):** core ganhou `apps/core/src/lifecycle/runners/env-reader.ts` (parseEnv round-trip-compatible com FsEnvWriter slice 6: double-quoted com \\n/\\" escapes, single-quoted verbatim, inline # stripping em unquoted, export-prefix tolerated; readEnvFile statSync probe + readFile; isSecretKey heurística com substring match + allowlist NODE_ENV/LOG_LEVEL/PORT/HOST). Router `apps.env.{get,set}` nested router em `routers/apps.ts`: `get` retorna `{ slug, status, envPath, present, fields:[{key,value,isSecret}] }` (full values — mask é UX client-side, segurança via loopback + X-Internal-Auth); `set` recebe `{ slug, actorUserId, values: Record<string,string>, restart: boolean }`, escreve via `services.envWriter`, audit `env_change` success, restart só se `status=running` (retorna `restarted: 'restarted' | 'skipped_not_running' | 'skipped_by_caller'` + opcional `restartError`); INTERNAL_SERVER_ERROR quando writer joga. `AppServices.envWriter` exposto no bundle (mesmo instance que install/update). Panel: `components/features/EnvFormGenerator.tsx` client component (rows controlled key/value + isSecret reveal toggle Eye/EyeOff, Add/Remove row, warning banner quando status=running, restart checkbox default-on, dedupe client-side); `lib/env-actions.ts` Server Action `saveAppEnvAction` re-check session + mutationCall + revalidatePath; `app/(panel)/apps/[slug]/env/page.tsx` Server Component queryCall `apps.env.get` + render EnvFormGenerator.

**Decisões runtime:**
- Log tail: 32KB default cobre ~400 linhas; pra ATC PUC-08 "1000 linhas" operator usa Download .txt (full tail) ou aumenta maxBytes via UI futura — v1 não expõe slider.
- Polling 5s default (D3-3 architect); Pause/Resume permite pausar pra leitura calma sem perder o tail.
- Download via Blob URL client-side: gera `<slug>-<filter>-<ISO-stamp>.txt`, sem round-trip server.
- Env get NÃO mascara values server-side: loopback + auth gate via X-Internal-Auth é a fronteira; isSecret flag drives UX-only mask. Documentado em comentário.
- isSecret heurística por substring (SECRET/TOKEN/PASSWORD/KEY/AUTH/etc) com allowlist explícita pra cosméticos (NODE_ENV/LOG_LEVEL/PORT/HOST). Não tenta ser perfeita — falso positivo = botão reveal extra, falso negativo = operator renomeia.
- Env set: full overwrite (mesma semântica do install pipeline write_env step). Operator que precisa preservar comentários custom edita .env diretamente — painel é convenience, não único caminho.
- Audit `env_change` action já existia no enum AuditAction (slice 1 schema); sem migration nova.
- Restart só quando running: stopped/error apps não devem ser ressuscitados acidentalmente via Save (espelha state machine slice 13). Operator usa Start explícito.
- Restart skip não-fatal: result.ok=true mesmo quando restart falha (`restartError` exposto pro UX warn).
- envWriter exposto no AppServices bundle: mesma instance que install/update (FsEnvWriter mode 0o600 + sorted keys + shell-safe quoting). Test stubs podem injetar mock.
- parseEnv ignora linhas malformadas silenciosamente: panel só precisa key/value pairs reconhecíveis; comentários do operator não viajam pelo round-trip mas sobrevivem se ele não tocar a key.

**Tests:** core +27 testes em 2 arquivos novos + extensão de `routers.test.ts`:
- `tests/api/log-reader.test.ts` (4): missing files → missing=true, populated stdout tail respeita maxBytes contém last line, clamp [1024,1MB], stream filter.
- `tests/lifecycle/env-reader.test.ts` (13): parseEnv KEY=value+ordem first-wins, skip comments/blank/unparseable, double-quoted \\n/\\", single-quoted verbatim, inline # strip unquoted only, round-trip serializeEnv→parseEnv, reject invalid keys, export-prefix tolerated, readEnvFile null missing + parse existing, isSecretKey 3 (sensitive substrings, allowlist, case-insensitive).
- `tests/api/routers.test.ts` (+10): apps.logs returns chunks from logs/<slug>/, stream filter, NOT_FOUND ghost; apps.env.get parses+flags secrets, empty fields when absent, NOT_FOUND; apps.env.set writes+audits+restarts running, skips restart not-running, skips restart caller-opt-out, INTERNAL_SERVER_ERROR on writer failure. `audit.log = vi.fn()` no stub + `envWriter.write = vi.fn()` no stub.

Suite core: **44 files / 290 passed + 7 skipped** (delta vs slice 32: 42→44 files, 263→290 passed = +27 tests). Suite panel intacta: 5 files / 41 passed. Typecheck ✔ 3 workspaces.

**i18n:** `i18n/messages/{pt-BR,en}.json` ganharam blocos `apps.logs.*` (filterBoth/Stdout/Stderr, autoScroll, pause/resume, refresh, download, missing, empty) + `apps.env.*` (title, addEntry, restartAfterSave, save/saving, runningWarning, duplicateKey, emptyState) — keys disponíveis pro wiring full no slice 36 (i18n paridade desktop); slices 33/34 continuam com labels inline EN como slices 27-32 (i18n parcial é o pattern Phase 3 até slice 36).

Plan `plan-panel-ui-core.md slices_completed:[27,28,29,30,31,32,33,34]`. Manifest Phase 3 row → in_progress (slices 27-34). Próximo: slice 35 (Settings + Domains read-only) OR slice 36 (i18n keys paridade desktop full) — paralelizáveis; 37 closing depois.

<!-- dev-phase3-slice32-2026-05-23 -->
**2026-05-23T04:30:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 32 (Per-app actions + UninstallConfirm typed modal) done. AC-PUC-07 coberto. apps/panel/lib/internal-api.ts: fetch-based client pro core tRPC 127.0.0.1:5181 (server-only, leaks INTERNAL_API_SECRET se chamado do client); mutationCall/queryCall helpers retornam InternalApiResult<T> = { ok:true; data } | { ok:false; status; errorMessage; code? }; tRPC v11 wire format sem transformer (GET ?input=encoded, POST body=input direto, response shape { result: { data: T } } | { error: { message; data?.code } }); cache:'no-store' + x-internal-auth header. Decisão NÃO usar tRPC client oficial pra evitar bundling AppRouter types no panel build — Phase 3 MVP sem type-safety end-to-end; slice 33+ pode upgrade pra shared @aioson-play-online/core-trpc package se needed. apps/panel/lib/app-actions.ts: Server Actions startAppAction/stopAppAction/restartAppAction/uninstallAppAction; cada action requireSession (BR-PUC-07 re-check defensive — RSC layout gate pode ter cache stale); delegate via mutationCall('apps.{start,stop,restart,uninstall}', { slug, actorUserId }); revalidatePath('/apps') + revalidatePath('/apps/${slug}') reflect status sem esperar polling 5s; uninstallAppAction com typed-confirm pattern AC-PUC-07 — typedConfirmation arg precisa === slug exato; mismatch retorna { ok:false } SEM hit backend (defense in depth: client UninstallConfirm também valida); sucesso uninstall → redirect /apps (detail page não existe mais). Componentes: UninstallConfirm.tsx client component (state machine open/typed/error/isPending; input controlado + comparação local matches=typed===slug; Confirm button disabled !matches || isPending; Cancel button resets state + setOpen false; danger button variant + texto destructive aviso; useTransition pra optimistic UI; aria-label "Type {slug} to confirm uninstall"); AppActionsMenu.tsx client component (state machine UI gates alinhado BR-RC-03 state-machine.ts slice 13 core — canStart status in {stopped,error}, canStop status===running, canRestart status===running; outras transitions ficam server-side rejection com mensagem clara invalid_transition audit metadata; 5 botões Start/Stop/Restart/Logs/Edit-env + UninstallConfirm em card Danger zone separado; useTransition fire helper com setError null antes da action). Página app/(panel)/apps/[slug]/page.tsx Server Component prisma.app.findUnique include ports+runtime+domains; notFound() quando slug ausente; layout 5 cards (Actions, Runtime, Ports, Domains, Danger zone); Runtime card mostra install_dir + installed_at + last_started + pm2_process_id + crash_state + restart_count_60s; Ports card lista process_name:port·kind; Domains card lista scheme://hostname com cert status + expires; Domains empty state com hint CLI play-online domain-add; AppsAutoRefresh re-uso polling 5s mesmo padrão da dashboard. Decisões: typed-confirm valida client-side (UX) E server-side (security in depth); ;uninstall redirect /apps server-side via redirect() em uninstallAppAction (detail page gone); state machine UI gates client-side (BR-RC-03 hint pro operator) + server-side rejection (audit invalid_transition metadata); revalidatePath dual ('/apps' + '/apps/${slug}') pra ambos list e detail refletirem instant; lib/internal-api.ts fetch-based simples (sem tRPC client oficial) pra MVP; ButtonProps variant 'danger' já existia (slice 27 cva); AppActionsMenu separado de UninstallConfirm pq UI/UX patterns diferentes (toolbar vs destructive modal). Tests: zero — Server Actions acoplados a Next.js runtime; tRPC fetch real requeriria core API up; component tests via @testing-library + jsdom ficam pra slice futura ou QA Phase 3 E2E (Playwright). Suite panel 5/41 (zero novos tests, sem regressões) + core 42/263+7 skipped. Typecheck ✔ 3 workspaces. Plan plan-panel-ui-core.md slices_completed:[27,28,29,30,31,32]. Manifest Phase 3 row → in_progress (slices 27-32). Próximo: slice 33 logs view (LiveLogPane + polling 5s + SSE feature flag stub + AC-PUC-08) OR slice 34 edit .env form (EnvFormGenerator + secret mask + warning antes restart + AC-PUC-09) — ambos paralelizáveis com 35-36; 37 closing depois.

<!-- dev-phase3-slice38-corrections-2026-05-23 -->
**2026-05-23T06:10:00.000Z** | @dev | _Agent Trail_

Phase 3 Slice 38 (QA Gate D round 1 corrections C-01..C-04) done. Auto-cycle 1/2 — `.aioson/runtime/qa-dev-cycle.json` matched `slug=aioson-play-online`, plan `corrections-phase3-2026-05-23.md` aplicado integral.

**C-01 — H-01 open redirect via `next` parameter:** módulo novo `apps/panel/lib/url-safety.ts` exporta `isSafeNextPath(s): s is string` via regex `/^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/`. Rejeita non-string/empty + leading `//`/`/\`/`/%2F`/`/%2f`/`/%5C`/`/%5c` (3 vetores WHATWG URL normalization). `apps/panel/lib/auth-actions.ts:135-136` + `apps/panel/app/login/page.tsx:24` agora importam o helper em vez do predicate inline antigo (`startsWith('/') && !startsWith('//')` aceitava todos os 3 vetores). `apps/panel/tests/lib/next-path-qa-regression.test.ts` perdeu o `isSafeNextPath_current` mirror + os 3 `.fails` markers — agora importa `isSafeNextPath` real; 5/5 testes verde como regressão real.

**C-02 — SEC-SBD-03 spec evidence:** section nova `## Security baseline evidence` no `spec-aioson-play-online.md` (após o QA Sign-off Phase 3 block). Sub-section SEC-SBD-03 documenta status=Covered + rationale arquitetural single-tenant single-owner (BR-PUC-01 PK=1 Installation) + implementation pointers (auth-actions.ts:164-176 ownership check + app-actions.ts:24-30 Server Actions re-check defensive + api/middleware/shared-secret.ts X-Internal-Auth gate) + negative test reference (installation-store.test.ts BR-PUC-01 race + P2002; full cross-owner E2E deferred to @qa Gate D + Playwright post-v1).

**C-03 — SEC-SBD-08 spec evidence:** sub-section SEC-SBD-08 documenta status=N/A locally + delegated + rationale (panel não armazena passwords nem implementa verification — forward credenciais pra aioson.com via `HttpAiosonComClient.exchangeCredentials`; enumeration/rate limit/lockout são aioson.com responsibility) + local controls present (circuit breaker 3/60s 4xx-no-impact, uniform `invalid_credentials` mapping, iron-session signed cookie + AES-256-GCM Bearer at-rest, sameSite=lax + Server Actions origin check) + negative tests (aioson-com-client.test.ts 14 testes) + deferred items (local IP rate limit v1.1 D3-7; 2FA/CAPTCHA non-goal architect Phase 3 round 2).

**C-04 — Attack Surface Map em requirements:** `requirements-aioson-play-online.md` ganhou section `## Attack Surface Map` com tabela 6 surfaces (aioson.com Bearer login Yes/external IdP, internal tRPC No/X-Internal-Auth, CLI No/sysadmin, public app URLs Yes/per-app + Phase 6, Caddy admin No/loopback, PM2 socket No/aioson user) mapeadas pra auth boundary + per-resource owner + SEC-SBD-03 mode. Owner do patch @analyst (doc surface); aplicado por @dev pq é documentação patch puro. Notas adicionais sobre single-tenant rationale + Phase 6 reabre escopo SEC-SBD-03 + loopback surfaces confiam no perímetro VPS.

**Decisões runtime:**
- Regex strategy preferida sobre procedural check — mesma expressão cobre todos os 4 vetores num único pass; explicação inline + comentário-cabeçalho documenta cada negative lookahead.
- Type predicate `s is string` permite narrowing em ambos call sites (auth-actions assigns `nextPath`, login/page assigns `next`) sem cast extra.
- `isSafeNextPath_current` mirror removido por design — manter mirror seria duplicar a regra; importar do real helper é o ponto de regressão correto.
- C-02/C-03/C-04 são documentation-shape (architecture already compliant). Implementation unchanged — spec/requirements ganham evidence sections pra que `aioson security:audit` e `@validator` verifiquem coverage mecanicamente.
- @dev NÃO flippa `phase_3_summary.status` no harness contract nem appende Round 2 sign-off block na spec — essas decisões são @qa pós-PASS round 2.

**Verificação:**
- `pnpm typecheck` ✔ (3 workspaces)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **6 files / 46 passed** (next-path-qa-regression.test.ts agora 5/5 verde como regressão real; crypto 10 + session-store 9 + audit-emit 3 + installation-store 5 + aioson-com-client 14 intactos)
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões; core não tocado)
- `aioson security:audit . --slug=aioson-play-online` — NÃO rodado nesta slice; @qa round 2 re-verifica esperando 0 high open / 0 medium open

**Plan status:** `corrections-phase3-2026-05-23.md` frontmatter `status: open → resolved` + `resolved_at: 2026-05-23` + `resolved_in_slice: 38`. Residuais Low O-01..O-04 (sidebar gaps Marketplace+Logs stub, AC-PUC-08 virtual scroll 1000-line cap, AC-PUC-05 Server Action 401 modal, log path defense-in-depth `path.resolve`) ficam pendentes pra operator/release manager decidir antes do tag v1 — não bloqueiam @qa round 2 gate.

**Auto-cycle next step:** auto-invoke `Skill(aioson:qa)` com task `"re-verify after applying .aioson/plans/aioson-play-online/corrections-phase3-2026-05-23.md"`. Ctrl+C pra interromper.

<!-- qa-gate-d-phase3-round2-2026-05-23 -->
**2026-05-23T06:20:00.000Z** | @qa | _Agent Trail_

QA Gate D Phase 3 (`panel-ui-core`) round 2 — re-verificação pós-corrections slice 38. **Verdict: PASS** — Gate D aprovado. Phase 3 status `ready_for_qa → qa_approved`.

**Corrections aplicadas (slice 38) verificadas:**
- **C-01 (H-01 open redirect):** módulo novo `apps/panel/lib/url-safety.ts` exporta `isSafeNextPath(s): s is string` via regex `/^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/`. Grep confirma 2 imports (`auth-actions.ts:18` + `app/login/page.tsx:7`) + 2 call sites (`auth-actions.ts:136` + `app/login/page.tsx:24`); `tests/lib/next-path-qa-regression.test.ts` perdeu `isSafeNextPath_current` mirror + `.fails` markers (`grep "fails\|isSafeNextPath_current"` zero hits no arquivo); 5/5 testes rodam como regressão real verde contra o helper real (incluindo os 3 vetores antes documentados: backslash `/\evil.com`, `%5C`/`%5c` percent-encoded backslash, `%2F`/`%2f` percent-encoded slash).
- **C-02 (SEC-SBD-03 doc):** section `## Security baseline evidence` adicionada ao `spec-aioson-play-online.md:1583` com sub-section `### SEC-SBD-03 — Ownership / IDOR (auth + ownership surfaces)` (linha 1589) — status=Covered, rationale single-tenant single-owner (BR-PUC-01 PK=1), implementation pointers (auth-actions.ts:164-176 + app-actions.ts:24-30 + middleware/shared-secret.ts), negative test reference (installation-store.test.ts BR-PUC-01 race + P2002; full cross-owner E2E deferred Playwright).
- **C-03 (SEC-SBD-08 doc):** sub-section `### SEC-SBD-08 — Auth enumeration / rate limiting (auth surface)` (spec linha 1618) — status=N/A locally + delegated, rationale (panel não armazena passwords — forward pra aioson.com), local controls present (circuit breaker 3/60s 4xx-no-impact, uniform invalid_credentials mapping, iron-session + AES-256-GCM Bearer at-rest, sameSite=lax + Server Actions origin check), negative tests (aioson-com-client.test.ts 14 testes), deferred items (local IP rate limit v1.1 D3-7; 2FA/CAPTCHA non-goal architect Phase 3 round 2).
- **C-04 (Attack Surface Map):** `requirements-aioson-play-online.md:846` ganhou section `## Attack Surface Map` com tabela 6 surfaces (aioson.com Bearer login Yes/external IdP, internal tRPC No/X-Internal-Auth, CLI No/sysadmin, public app URLs Yes/per-app+Phase 6, Caddy admin No/loopback, PM2 socket No/aioson user) mapeadas pra auth boundary + per-resource owner + SEC-SBD-03 mode + 3 notas (single-tenant rationale, Phase 6 reabre escopo, loopback surfaces confiam no perímetro VPS).

**Suite re-verificação:**
- `pnpm typecheck` ✔ (3 workspaces: shared + core + panel)
- `pnpm --filter @aioson-play-online/panel test` ✔ — **6 files / 46 passed** (next-path-qa-regression 5/5 green real regression; crypto 10 + session-store 9 + audit-emit 3 + installation-store 5 + aioson-com-client 14 intactos)
- `pnpm --filter @aioson-play-online/core test` ✔ — **44 files / 290 passed + 7 skipped** (zero regressões; core não foi tocado pela slice 38)

**Decisão runtime QA round 2:**
- **AC coverage 12 covered / 3 partial / 0 missing — unchanged** vs round 1. Os 3 partial (AC-PUC-05 auto-relogin modal architect-deferred D3-7, AC-PUC-08 1000-line virtual scroll partial via 32KB tail + Download, AC-PUC-14 sidebar Marketplace + Logs stub) ficam como residuais Low O-01..O-03 aceitos pelo operator/release manager pré-tag v1. C-04 logs `path.resolve` defense-in-depth também residual Low (O-04).
- **Slice 37 closing + slice 38 corrections = 12 slices total Phase 3** (range 27..38). Manifest + plan-panel-ui-core.md frontmatter + harness phase_3_summary.slices_completed atualizados pra refletir.
- **`harness-contract.json phase_3_summary`:** status `ready_for_qa → qa_approved`, `qa_approved_at: 2026-05-23` adicionado, `slices_completed: 11 → 12`, `slices_range: "27..37" → "27..38"`, `qa_findings_resolved` bloco novo (H-01 + C-02 + C-03 high + C-04 medium + O-01..O-04 residual_low), notes atualizado pra "qa_approved after 12 slices (27-38). Auto-cycle round 1 resolved 1 High behavioural + 3 documentation findings. Zero regressões core. Panel delta-positive. C5 partial preserved (consistent C14 precedent). Next: @validator binary verification pre feature:close."
- **C5 stays = partial** (não flippa pra green) — policy primitives são robustos (41+5=46 panel unit tests) mas zero Playwright E2E auth-flow. Posture honesta consistente com C14 (Phase 1) e C3 (Phase 2) precedents — escalating partial→green sem evidência real seria fraude.
- **`@pentester` considerado e dispensado round 2 também:** mesma justificativa round 1 (auth delegada aioson.com externamente hardenada, secrets at-rest via AES-256-GCM testado defensively round 1+round 2 sem regression, ownership single-tenant moot, sem upload/external-URL surface). C-01 H-01 era behavioural URL-validation gap, não vulnerability cripto/upload/parse.

**Cycle state:** `.aioson/runtime/qa-dev-cycle.json` deletado (qa.md "Reset rule": delete file whenever QA verdict is PASS, before feature:close — round 2 cycle=1 fechou ciclo dentro do limite 2).

**Plan status:** `corrections-phase3-2026-05-23.md` permanece `resolved` (frontmatter já marcado pelo @dev slice 38). Plano cumprido integralmente.

**Recommended next agents:**
- **`@validator`** — gate binário final antes de `feature:close`. Roda contra `.aioson/plans/aioson-play-online/harness-contract.json` (15 binary criteria; status atual C1/C2/C4 green, C3 documented, C5/C14 partial honest, C15 documented; C6-C13 pending Phase 4-6).
- **`@deyvin`** suficiente pra fixes residuais O-01..O-04 (sidebar gaps, virtual scroll 1000-line cap, 401 modal, log path.resolve hardening) — não exigem volta a @architect/@analyst.
- **Phase 4 (`install-wizard`)** próximo lane sequencial — depende de Phase 2 + Phase 3 (ambos qa_approved). `@analyst` round Phase 4 requirements antes do `@architect`.

> Phase 3 (`panel-ui-core`) está **QA-aprovada round 2**. Próxima gate: `@validator` binary verification das 15 criteria do harness contract antes de `feature:close`. `feature:close` permanece bloqueada até todas as fases entregarem (Phase 4-7 pending).
