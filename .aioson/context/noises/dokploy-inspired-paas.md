---
schema: neural-chain-impact-queue/v2
slug: dokploy-inspired-paas
generated_at: 2026-08-31T23:50:09.041Z
autonomy_mode: guarded
source_files: ["apps/core/src/api/context.ts","apps/core/src/api/server-boot.ts","apps/core/src/api/trpc.ts","apps/core/tests/api/paas-routers.test.ts","apps/core/tests/migrations/paas-backfill-contract.test.ts","apps/panel/app/(panel","apps/panel/lib/internal-api.ts","apps/panel/lib/paas-actions.ts","apps/panel/lib/paas-data.ts","packages/shared/src/paas/schema.ts"]
total_items: 28
resolved_items: 0
claimed_items: 0
blocked_items: 0
---

# Neural Chain — Impact Queue

This file is a human-readable projection of the SQLite work queue. Claim an item before editing, then resolve it with evidence. Manually checking an item remains supported and records `verified_no_change` on the next reconciliation.

- [ ] apps/core/tests/api/paas-routers.test.ts — agent_event 0.20 (source: apps/core/tests/migrations/paas-backfill-contract.test.ts); id: NC-1; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/tests/migrations/paas-backfill-contract.test.ts)
- [ ] apps/core/tests/migrations/paas-backfill-contract.test.ts — agent_event 0.20 (source: apps/core/tests/api/paas-routers.test.ts); id: NC-2; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/tests/api/paas-routers.test.ts)
- [ ] apps/core/src/api/context.ts — agent_event 0.20 (source: apps/core/src/api/server-boot.ts); id: NC-3; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/server-boot.ts)
- [ ] apps/core/src/api/trpc.ts — agent_event 0.20 (source: apps/core/src/api/server-boot.ts); id: NC-4; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/server-boot.ts)
- [ ] apps/panel/lib/internal-api.ts — agent_event 0.20 (source: apps/core/src/api/server-boot.ts); id: NC-5; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/server-boot.ts)
- [ ] packages/shared/src/paas/schema.ts — agent_event 0.20 (source: apps/core/src/api/server-boot.ts); id: NC-6; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/server-boot.ts)
- [ ] apps/core/src/api/context.ts — agent_event 0.20 (source: apps/core/src/api/trpc.ts); id: NC-7; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/trpc.ts)
- [ ] apps/core/src/api/server-boot.ts — agent_event 0.20 (source: apps/core/src/api/trpc.ts); id: NC-8; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/trpc.ts)
- [ ] apps/panel/lib/internal-api.ts — agent_event 0.20 (source: apps/core/src/api/trpc.ts); id: NC-9; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/trpc.ts)
- [ ] packages/shared/src/paas/schema.ts — agent_event 0.20 (source: apps/core/src/api/trpc.ts); id: NC-10; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/trpc.ts)
- [ ] apps/core/src/api/server-boot.ts — agent_event 0.20 (source: apps/core/src/api/context.ts); id: NC-11; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/context.ts)
- [ ] apps/core/src/api/trpc.ts — agent_event 0.20 (source: apps/core/src/api/context.ts); id: NC-12; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/context.ts)
- [ ] apps/panel/lib/internal-api.ts — agent_event 0.20 (source: apps/core/src/api/context.ts); id: NC-13; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/context.ts)
- [ ] packages/shared/src/paas/schema.ts — agent_event 0.20 (source: apps/core/src/api/context.ts); id: NC-14; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/core/src/api/context.ts)
- [ ] apps/core/src/api/context.ts — agent_event 0.20 (source: packages/shared/src/paas/schema.ts); id: NC-15; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: packages/shared/src/paas/schema.ts)
- [ ] apps/core/src/api/server-boot.ts — agent_event 0.20 (source: packages/shared/src/paas/schema.ts); id: NC-16; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: packages/shared/src/paas/schema.ts)
- [ ] apps/core/src/api/trpc.ts — agent_event 0.20 (source: packages/shared/src/paas/schema.ts); id: NC-17; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: packages/shared/src/paas/schema.ts)
- [ ] apps/panel/lib/internal-api.ts — agent_event 0.20 (source: packages/shared/src/paas/schema.ts); id: NC-18; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: packages/shared/src/paas/schema.ts)
- [ ] apps/core/src/api/context.ts — agent_event 0.20 (source: apps/panel/lib/internal-api.ts); id: NC-19; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/internal-api.ts)
- [ ] apps/core/src/api/server-boot.ts — agent_event 0.20 (source: apps/panel/lib/internal-api.ts); id: NC-20; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/internal-api.ts)
- [ ] apps/core/src/api/trpc.ts — agent_event 0.20 (source: apps/panel/lib/internal-api.ts); id: NC-21; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/internal-api.ts)
- [ ] packages/shared/src/paas/schema.ts — agent_event 0.20 (source: apps/panel/lib/internal-api.ts); id: NC-22; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/internal-api.ts)
- [ ] apps/panel/lib/paas-actions.ts — agent_event 0.20 (source: apps/panel/app/(panel); id: NC-23; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/app/(panel)/projects/page.tsx)
- [ ] apps/panel/lib/paas-data.ts — agent_event 0.20 (source: apps/panel/app/(panel); id: NC-24; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/app/(panel)/projects/page.tsx)
- [ ] apps/panel/app/(panel)/projects/page.tsx — agent_event 0.20 (source: apps/panel/lib/paas-actions.ts); id: NC-25; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/paas-actions.ts)
- [ ] apps/panel/lib/paas-data.ts — agent_event 0.20 (source: apps/panel/lib/paas-actions.ts); id: NC-26; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/paas-actions.ts)
- [ ] apps/panel/app/(panel)/projects/page.tsx — agent_event 0.20 (source: apps/panel/lib/paas-data.ts); id: NC-27; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/paas-data.ts)
- [ ] apps/panel/lib/paas-actions.ts — agent_event 0.20 (source: apps/panel/lib/paas-data.ts); id: NC-28; kind: inspect; owner: dev; status: open; reason: Imported legacy impact: agent_event 0.20 (source: apps/panel/lib/paas-data.ts)
