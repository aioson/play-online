---
generated: "2026-06-04T03:03:13.9222131Z"
framework: "Next.js + Node"
test_runner: "vitest"
classification: "MEDIUM"
---

# Test Inventory

## Summary
- Total source files scanned: 252
- Test files scanned: 73
- Files with direct coverage: 78
- Files with partial/module coverage: 9
- Files with no detected coverage: 165

## Risk priorities

| Severity | Area | Gap | Why it matters |
|---|---|---|---|
| Critical | Auth / session / ownership | Panel auth routes, middleware, session persistence and ownership rejection need explicit integration coverage beyond library tests. | Public admin panel auth is a critical path. |
| Critical | Deploy queue / webhook / GitHub deploy | Queue concurrency, HMAC webhook checks and deploy-log redaction now have regression tests. | Push-triggered deploys must serialize, reject invalid webhooks, and avoid leaking secrets in logs. |
| High | Docker / managed database runtime | Docker runtime health, internal network creation/reuse, managed DB provisioning, encrypted credentials, no public DB port, and internal DB hostname binding now have regression tests. | PaaS flow depends on non-orphaned runtime state and secret safety. |
| High | Panel UI / server actions | `app-actions.ts` now has partial server-action coverage with one expected-failure for destructive cleanup before auth; most Next app pages and feature components still lack component or route tests. | Owner workflows can regress while core unit tests stay green. |
| Medium | Portal OS shell | Portal shell components have no detected tests. | Lower than admin runtime risk, but user-facing navigation can regress. |

## Coverage map

| Source file | Test file | Status |
|---|---|---|
| apps/core/dev-server.ts | apps/core/tests/api/auth.test.ts, apps/core/tests/api/log-reader.test.ts | partial |
| apps/core/src/api/context.ts | - | missing |
| apps/core/src/api/index.ts | - | missing |
| apps/core/src/api/log-reader.ts | apps/core/tests/api/log-reader.test.ts | covered |
| apps/core/src/api/middleware/shared-secret.ts | - | missing |
| apps/core/src/api/routers/_root.ts | - | missing |
| apps/core/src/api/routers/apps.ts | - | missing |
| apps/core/src/api/routers/audit.ts | apps/panel/tests/lib/audit-emit.test.ts | covered |
| apps/core/src/api/routers/certs.ts | - | missing |
| apps/core/src/api/routers/databases.ts | - | missing |
| apps/core/src/api/routers/deploy.ts | - | missing |
| apps/core/src/api/routers/deployments.ts | - | missing |
| apps/core/src/api/routers/domains.ts | - | missing |
| apps/core/src/api/routers/installations.ts | - | missing |
| apps/core/src/api/routers/projects.ts | - | missing |
| apps/core/src/api/routers/proxy.ts | apps/core/tests/caddy/proxy-qa-regression.test.ts | covered |
| apps/core/src/api/routers/runtimes.ts | - | missing |
| apps/core/src/api/routers/services.ts | - | missing |
| apps/core/src/api/server.ts | - | missing |
| apps/core/src/api/services.ts | - | missing |
| apps/core/src/api/trpc.ts | - | missing |
| apps/core/src/audit/index.ts | - | missing |
| apps/core/src/audit/logger.ts | apps/core/tests/audit/logger.test.ts | covered |
| apps/core/src/audit/prisma-adapter.ts | apps/core/tests/caddy/prisma-adapter.test.ts | covered |
| apps/core/src/audit/retention-cron.ts | apps/core/tests/audit/retention-cron.test.ts | covered |
| apps/core/src/audit/retention.ts | apps/core/tests/audit/retention-cron.test.ts | covered |
| apps/core/src/audit/types.ts | - | missing |
| apps/core/src/builders/dockerfile.ts | - | missing |
| apps/core/src/builders/index.ts | - | missing |
| apps/core/src/builders/nixpacks.ts | - | missing |
| apps/core/src/builders/types.ts | - | missing |
| apps/core/src/caddy/admin-client.ts | apps/core/tests/caddy/admin-client.contract.test.ts | covered |
| apps/core/src/caddy/headers.ts | apps/core/tests/caddy/headers.test.ts | covered |
| apps/core/src/caddy/hostname-lock.ts | apps/core/tests/caddy/hostname-lock.test.ts | covered |
| apps/core/src/caddy/index.ts | - | missing |
| apps/core/src/caddy/prisma-adapter.ts | apps/core/tests/caddy/prisma-adapter.test.ts | covered |
| apps/core/src/caddy/proxy.ts | apps/core/tests/caddy/proxy-qa-regression.test.ts | covered |
| apps/core/src/caddy/route-builder.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/core/src/caddy/state-reader.ts | apps/core/tests/caddy/state-reader.test.ts | covered |
| apps/core/src/caddy/types.ts | - | missing |
| apps/core/src/cert-jobs/cert-watcher.ts | apps/core/tests/cert-jobs/cert-watcher.test.ts | covered |
| apps/core/src/cert-jobs/index.ts | - | missing |
| apps/core/src/cert-jobs/policy.ts | apps/core/tests/cert-jobs/policy.test.ts | covered |
| apps/core/src/cert-jobs/prisma-adapter.ts | apps/core/tests/caddy/prisma-adapter.test.ts | covered |
| apps/core/src/cert-jobs/scheduler.ts | apps/core/tests/cert-jobs/scheduler.test.ts | covered |
| apps/core/src/cli/base.ts | - | missing |
| apps/core/src/cli/commands/cert-refresh.ts | - | missing |
| apps/core/src/cli/commands/domain-add.ts | - | missing |
| apps/core/src/cli/commands/domain-rm.ts | - | missing |
| apps/core/src/cli/commands/install.ts | apps/core/tests/lifecycle/install-caddy.test.ts | covered |
| apps/core/src/cli/commands/list.ts | - | missing |
| apps/core/src/cli/commands/logs.ts | - | missing |
| apps/core/src/cli/commands/restart.ts | apps/core/tests/lifecycle/restart.test.ts | covered |
| apps/core/src/cli/commands/resurrect.ts | apps/core/tests/lifecycle/resurrect.test.ts | covered |
| apps/core/src/cli/commands/rotate-secret.ts | - | missing |
| apps/core/src/cli/commands/start.ts | - | missing |
| apps/core/src/cli/commands/status.ts | - | missing |
| apps/core/src/cli/commands/stop.ts | - | missing |
| apps/core/src/cli/commands/uninstall.ts | apps/core/tests/lifecycle/uninstall-caddy.test.ts | covered |
| apps/core/src/cli/commands/update.ts | apps/core/tests/lifecycle/update.test.ts | covered |
| apps/core/src/cli/config.ts | apps/core/tests/cli/config.test.ts | covered |
| apps/core/src/cli/index.ts | - | missing |
| apps/core/src/cli/runners/local-source-downloader.ts | apps/core/tests/cli/local-source-downloader.test.ts | covered |
| apps/core/src/cli/runners/log-tailer.ts | apps/core/tests/cli/log-tailer.test.ts | covered |
| apps/core/src/cli/runners/tar-extractor.ts | apps/core/tests/cli/tar-extractor.test.ts | covered |
| apps/core/src/cli/services-factory.ts | - | missing |
| apps/core/src/database-services/index.ts | - | missing |
| apps/core/src/database-services/provisioner.ts | apps/core/tests/database-services/provisioner.test.ts | covered |
| apps/core/src/database-services/secret-crypto.ts | apps/core/tests/database-services/provisioner.test.ts | covered |
| apps/core/src/db/prisma-client.ts | - | missing |
| apps/core/src/deploy-queue/index.ts | - | missing |
| apps/core/src/deploy-queue/log-writer.ts | apps/core/tests/deploy-queue/log-writer.test.ts | covered |
| apps/core/src/deploy-queue/queue.ts | apps/core/tests/deploy-queue/queue.test.ts | covered |
| apps/core/src/deploy-queue/webhook-auth.ts | apps/core/tests/deploy-queue/webhook-auth.test.ts | covered |
| apps/core/src/docker/client.ts | - | missing |
| apps/core/src/docker/containers.ts | - | missing |
| apps/core/src/docker/image-prune.ts | - | missing |
| apps/core/src/docker/index.ts | - | missing |
| apps/core/src/docker/network.ts | apps/core/tests/docker/runtime-checks.test.ts | covered |
| apps/core/src/docker/runtime-checks.ts | apps/core/tests/docker/runtime-checks.test.ts | covered |
| apps/core/src/docker/types.ts | - | missing |
| apps/core/src/docker/volumes.ts | - | missing |
| apps/core/src/git-sources/generic-git-adapter.ts | - | missing |
| apps/core/src/git-sources/github-adapter.ts | - | missing |
| apps/core/src/git-sources/index.ts | - | missing |
| apps/core/src/git-sources/types.ts | - | missing |
| apps/core/src/index.ts | - | missing |
| apps/core/src/install-wizard/db-provisioner.ts | apps/core/tests/install-wizard/db-provisioner.test.ts | covered |
| apps/core/src/install-wizard/dns-probe.ts | apps/core/tests/install-wizard/dns-probe.test.ts | covered |
| apps/core/src/install-wizard/env-example-parser.ts | apps/core/tests/install-wizard/env-example-parser.test.ts | covered |
| apps/core/src/install-wizard/index.ts | - | missing |
| apps/core/src/install-wizard/log-emitter.ts | apps/core/tests/install-wizard/log-emitter.test.ts | covered |
| apps/core/src/install-wizard/marketplace-client.ts | apps/core/tests/install-wizard/marketplace-client.test.ts | covered |
| apps/core/src/install-wizard/orchestrator.ts | apps/core/tests/install-wizard/orchestrator.test.ts | covered |
| apps/core/src/install-wizard/resource-estimator.ts | apps/core/tests/install-wizard/resource-estimator.test.ts | covered |
| apps/core/src/install-wizard/session-store.ts | apps/core/tests/install-wizard/session-store.test.ts | covered |
| apps/core/src/install-wizard/state-machine.ts | apps/core/tests/install-wizard/state-machine.test.ts | covered |
| apps/core/src/install-wizard/wizard-router.ts | - | missing |
| apps/core/src/lifecycle/deploy.ts | - | missing |
| apps/core/src/lifecycle/healthcheck.ts | apps/core/tests/lifecycle/healthcheck.test.ts | covered |
| apps/core/src/lifecycle/index.ts | - | missing |
| apps/core/src/lifecycle/install.ts | apps/core/tests/lifecycle/install-caddy.test.ts | covered |
| apps/core/src/lifecycle/manifest.ts | apps/core/tests/lifecycle/manifest.test.ts | covered |
| apps/core/src/lifecycle/ports.ts | - | missing |
| apps/core/src/lifecycle/restart.ts | apps/core/tests/lifecycle/restart.test.ts | covered |
| apps/core/src/lifecycle/resurrect.ts | apps/core/tests/lifecycle/resurrect.test.ts | covered |
| apps/core/src/lifecycle/rollback.ts | apps/core/tests/lifecycle/rollback.test.ts | covered |
| apps/core/src/lifecycle/runners/env-reader.ts | apps/core/tests/lifecycle/env-reader.test.ts | covered |
| apps/core/src/lifecycle/runners/env-writer.ts | apps/core/tests/lifecycle/env-writer.test.ts | covered |
| apps/core/src/lifecycle/runners/git-source-provider.ts | - | missing |
| apps/core/src/lifecycle/runners/script-runner.ts | - | missing |
| apps/core/src/lifecycle/state-machine.ts | apps/core/tests/install-wizard/state-machine.test.ts | covered |
| apps/core/src/lifecycle/uninstall.ts | apps/core/tests/lifecycle/uninstall-caddy.test.ts | covered |
| apps/core/src/lifecycle/update.ts | apps/core/tests/lifecycle/update.test.ts | covered |
| apps/core/src/pm2-wrapper/client.ts | - | missing |
| apps/core/src/pm2-wrapper/crash-policy.ts | apps/core/tests/pm2-wrapper/crash-policy.test.ts | covered |
| apps/core/src/pm2-wrapper/ecosystem-builder.ts | apps/core/tests/pm2-wrapper/ecosystem-builder.test.ts | covered |
| apps/core/src/pm2-wrapper/index.ts | - | missing |
| apps/core/src/pm2-wrapper/tcp-ready.ts | apps/core/tests/pm2-wrapper/tcp-ready.test.ts | covered |
| apps/core/src/pm2-wrapper/wrapper.ts | apps/core/tests/pm2-wrapper/wrapper.test.ts | covered |
| apps/core/src/port-allocator/allocator.ts | apps/core/tests/port-allocator/allocator.test.ts | covered |
| apps/core/src/port-allocator/bind-check.ts | apps/core/tests/port-allocator/bind-check.test.ts | covered |
| apps/core/src/port-allocator/index.ts | - | missing |
| apps/core/src/port-allocator/pools.ts | apps/core/tests/port-allocator/pools.test.ts | covered |
| apps/core/src/port-allocator/prisma-adapter.ts | apps/core/tests/caddy/prisma-adapter.test.ts | covered |
| apps/core/src/projects/index.ts | - | missing |
| apps/core/src/projects/repository.ts | - | missing |
| apps/core/src/projects/service.ts | - | missing |
| apps/core/src/projects/validators.ts | - | missing |
| apps/core/src/services/index.ts | - | missing |
| apps/core/src/services/repository.ts | - | missing |
| apps/core/src/services/service.ts | - | missing |
| apps/core/src/services/status.ts | - | missing |
| apps/core/src/services/validators.ts | - | missing |
| apps/core/src/ssh/index.ts | - | missing |
| apps/core/src/ssh/key-manager.ts | - | missing |
| apps/core/vitest.config.ts | apps/core/tests/api/auth.test.ts, apps/core/tests/api/log-reader.test.ts | partial |
| apps/panel/app/(panel)/apps/[slug]/env/page.tsx | - | missing |
| apps/panel/app/(panel)/apps/[slug]/logs/page.tsx | - | missing |
| apps/panel/app/(panel)/apps/[slug]/page.tsx | - | missing |
| apps/panel/app/(panel)/apps/page.tsx | - | missing |
| apps/panel/app/(panel)/domains/page.tsx | - | missing |
| apps/panel/app/(panel)/install/layout.tsx | - | missing |
| apps/panel/app/(panel)/install/page.tsx | - | missing |
| apps/panel/app/(panel)/install/stream/page.tsx | - | missing |
| apps/panel/app/(panel)/layout.tsx | - | missing |
| apps/panel/app/(panel)/settings/page.tsx | - | missing |
| apps/panel/app/api/github/callback/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/panel/app/api/install/stream/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/panel/app/api/workspaces/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/panel/app/dev-login/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/panel/app/error.tsx | - | missing |
| apps/panel/app/firstrun/page.tsx | - | missing |
| apps/panel/app/firstrun/workspace/page.tsx | - | missing |
| apps/panel/app/layout.tsx | - | missing |
| apps/panel/app/login/ownership-rejection/page.tsx | - | missing |
| apps/panel/app/login/page.tsx | - | missing |
| apps/panel/app/not-found.tsx | - | missing |
| apps/panel/app/page.tsx | - | missing |
| apps/panel/components/features/AppActionsMenu.tsx | - | missing |
| apps/panel/components/features/AppLauncherTile.tsx | - | missing |
| apps/panel/components/features/AppsAutoRefresh.tsx | - | missing |
| apps/panel/components/features/AppStatusCard.tsx | - | missing |
| apps/panel/components/features/AuthForm.tsx | - | missing |
| apps/panel/components/features/DeploySection.tsx | - | missing |
| apps/panel/components/features/EmptyState.tsx | - | missing |
| apps/panel/components/features/EnvFormGenerator.tsx | - | missing |
| apps/panel/components/features/GitHubAccountSwitcher.tsx | - | missing |
| apps/panel/components/features/GitHubConnectButton.tsx | - | missing |
| apps/panel/components/features/GitHubInstallForm.tsx | - | missing |
| apps/panel/components/features/GitHubRepoList.tsx | - | missing |
| apps/panel/components/features/LiveLogPane.tsx | - | missing |
| apps/panel/components/features/LocaleSwitcher.tsx | - | missing |
| apps/panel/components/features/LogoutButton.tsx | - | missing |
| apps/panel/components/features/ShellLayout.tsx | - | missing |
| apps/panel/components/features/Sidebar.tsx | - | missing |
| apps/panel/components/features/ThemeToggle.tsx | - | missing |
| apps/panel/components/features/Topbar.tsx | - | missing |
| apps/panel/components/features/UninstallConfirm.tsx | - | missing |
| apps/panel/components/features/UserMenu.tsx | - | missing |
| apps/panel/components/features/wizard/DnsStatusBadge.tsx | - | missing |
| apps/panel/components/features/wizard/ErrorRecoveryCard.tsx | - | missing |
| apps/panel/components/features/wizard/InstallTerminal.tsx | - | missing |
| apps/panel/components/features/wizard/WizardStepper.tsx | - | missing |
| apps/panel/components/features/WorkspaceSelector.tsx | - | missing |
| apps/panel/components/providers/ThemeProvider.tsx | - | missing |
| apps/panel/components/ui/button.tsx | - | missing |
| apps/panel/components/ui/card.tsx | - | missing |
| apps/panel/i18n/request.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/panel/i18n/routing.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/panel/lib/aioson-com-client.ts | apps/panel/tests/lib/aioson-com-client.test.ts | covered |
| apps/panel/lib/app-actions.ts | apps/panel/tests/lib/app-actions.test.ts | partial - bug-found H-01 |
| apps/panel/lib/audit-emit.ts | apps/panel/tests/lib/audit-emit.test.ts | covered |
| apps/panel/lib/auth-actions.ts | apps/panel/tests/lib/auth-actions.test.ts | covered |
| apps/panel/lib/cn.ts | - | missing |
| apps/panel/lib/crypto.ts | apps/panel/tests/lib/crypto.test.ts | covered |
| apps/panel/lib/db.ts | apps/core/tests/install-wizard/db-provisioner.test.ts | covered |
| apps/panel/lib/deploy-actions.ts | - | missing |
| apps/panel/lib/env-actions.ts | - | missing |
| apps/panel/lib/github-actions.ts | - | missing |
| apps/panel/lib/github-client.ts | - | missing |
| apps/panel/lib/install-actions.ts | - | missing |
| apps/panel/lib/installation-store.ts | apps/panel/tests/lib/installation-store.test.ts | covered |
| apps/panel/lib/internal-api.ts | - | missing |
| apps/panel/lib/locale-actions.ts | - | missing |
| apps/panel/lib/log-actions.ts | - | missing |
| apps/panel/lib/portal-actions.ts | - | missing |
| apps/panel/lib/session-store.ts | apps/core/tests/install-wizard/session-store.test.ts | covered |
| apps/panel/lib/session.ts | apps/panel/tests/lib/session.test.ts | covered |
| apps/panel/lib/theme.ts | - | missing |
| apps/panel/lib/url-safety.ts | - | missing |
| apps/panel/lib/wizard-actions.ts | - | missing |
| apps/panel/middleware.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/panel/next.config.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/panel/tailwind.config.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/panel/vitest.config.ts | apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/tests/lib/audit-emit.test.ts | partial |
| apps/portal/app/(portal)/dashboard/page.tsx | - | missing |
| apps/portal/app/(portal)/layout.tsx | - | missing |
| apps/portal/app/api/portal/widgets/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/portal/app/layout.tsx | - | missing |
| apps/portal/app/page.tsx | - | missing |
| apps/portal/app/sso/callback/route.ts | apps/core/tests/caddy/route-builder.test.ts | covered |
| apps/portal/components/providers/ThemeProvider.tsx | - | missing |
| apps/portal/components/shell/AppSwitcher.tsx | - | missing |
| apps/portal/components/shell/AppWindow.tsx | - | missing |
| apps/portal/components/shell/CommandPalette.tsx | - | missing |
| apps/portal/components/shell/shell-state.ts | - | missing |
| apps/portal/components/shell/shell-types.ts | - | missing |
| apps/portal/components/shell/ShellDock.tsx | - | missing |
| apps/portal/components/shell/ShellRoot.tsx | - | missing |
| apps/portal/components/shell/ShellTaskbar.tsx | - | missing |
| apps/portal/components/shell/ShellWorkspace.tsx | - | missing |
| apps/portal/components/shell/snap-zones.ts | - | missing |
| apps/portal/i18n/request.ts | - | missing |
| apps/portal/i18n/routing.ts | - | missing |
| apps/portal/lib/db.ts | apps/core/tests/install-wizard/db-provisioner.test.ts | covered |
| apps/portal/lib/sso-session.ts | - | missing |
| apps/portal/lib/theme.ts | - | missing |
| apps/portal/lib/widget-fetcher.ts | - | missing |
| apps/portal/middleware.ts | - | missing |
| apps/portal/next.config.ts | - | missing |
| apps/portal/tailwind.config.ts | - | missing |
| packages/shared/src/index.ts | - | missing |
| packages/shared/src/manifest/index.ts | - | missing |
| packages/shared/src/manifest/schema-v2.ts | - | missing |
| packages/shared/src/manifest/types.ts | - | missing |
| packages/shared/src/manifest/validator.ts | packages/shared/tests/manifest/validator.test.ts | covered |
| packages/shared/src/paas/dto.ts | - | missing |
| packages/shared/src/paas/index.ts | - | missing |
| packages/shared/src/paas/schema.ts | - | missing |
| packages/shared/src/paas/status.ts | - | missing |
| packages/shared/src/widget.ts | - | missing |
