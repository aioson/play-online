---
last_updated: 2026-10-14
active_feature: bancos-gerenciados
active_phase: 8
next_step: "@qa final verification of the QA-BGR-F2/F1 correction: flip qa-finding-wizard-reload.json and qa-servers-lifecycle.json step 18; Dev smoke correction-reload-resume.json 89/89, harness:check 7/7 (run it alone), ac:test-audit --strict PASS"
status: in_progress
---

# Dev State

**Feature:** bancos-gerenciados
**Phase:** 8
**Status:** in_progress
**Next step:** @qa final verification of the QA-BGR-F2/F1 correction: flip qa-finding-wizard-reload.json and qa-servers-lifecycle.json step 18; Dev smoke correction-reload-resume.json 89/89, harness:check 7/7 (run it alone), ac:test-audit --strict PASS

## Context package

1. project.context.md
2. prd-bancos-gerenciados.md
3. implementation-plan-bancos-gerenciados.md

## History

- 2026-10-13: phase 5 — Phase 6 — app Redis: user, prefix and the four variables; uninstall cleans with dump (CAP-bgr-redis-app, 0035_app_redis). Bench is on Debian 12 --db postgres (queue-probe installed on the panel PostgreSQL); switch back to Ubuntu with 'docker compose up -d vps' + reprovision when needed
- 2026-10-13: phase 6 — Phase 7 — Redis workbench /workbench/redis: Cache and Fila tabs, prefix selector, metrics, keys by SCAN 200 at a time, value by type, write seal per prefix and server (WriteGrants kind redis_prefix already exists), TTL, delete with undo, empty prefix with dump, console with allow-list, empty state without Redis, nav entry Dados › Redis; the app card 'Abrir no Redis' links to /workbench/redis?prefix=<slug> and Serviços 'Ver as chaves da fila' to /workbench/redis?server=queue. Bench is Ubuntu 22.04 MariaDB with PostgreSQL 14 and both Redis 6.0 installed by the helper, queue-probe 0.2.0 uninstalled (reinstall it with failed jobs seeded for redis-workbench.json); bench scripts live in /var/tmp (the container's /tmp is a systemd tmpfs)
- 2026-10-13: phase 7 — Phase 8 — integration through the production path in the three install forms: harness-contract.json (aioson harness:init seed; RG-build pnpm typecheck && pnpm build, RG-migrate harness-migrate-fresh --expect=0035_app_redis, RG-boot harness-boot-probe, RG-smoke harness-smoke-bancos-gerenciados.mjs to write), walkthroughs hosted-workbench.json and release-image-workbench.json (also the deferred image-form checks of Phases 4-7: Serviços says servers are VPS-only, wizard external DB and Redis, Dados › Redis empty state), 360 px and reduced-motion runs, VPS memory with everything installed (OQ-bgr-03), visual verification, ac:test-audit --strict. Bench: Ubuntu 22.04 MariaDB with PostgreSQL 14 and both Redis 6.0, queue-probe 0.2.1 installed (prefix flushed by the last run); C: has ~5 GB free, the release image may not fit
- 2026-10-13: phase 8 — @qa independently verifies bancos-gerenciados against the PRD, the plan, the approved prototype and the real app. Evidence in the dossier Agent Trail (Phases 1-8) and .aioson/context/features/bancos-gerenciados/browser/; harness:check 7/7; ac:test-audit --strict PASS. Open for QA: the release image and docker/hosting runs (disk), verify:artifact runtime without a session, OQ-bgr-03 (memory numbers recorded), OQ-bgr-05 (@pentester on the root helper before production)
- 2026-10-14: phase 8 — @qa final verification of the QA-BGR-F2/F1 correction: flip qa-finding-wizard-reload.json and qa-servers-lifecycle.json step 18; Dev smoke correction-reload-resume.json 89/89, harness:check 7/7 (run it alone), ac:test-audit --strict PASS
