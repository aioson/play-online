// AIOSON Play Online — core entry.
// Implementação concreta vem nos slices 2-12 de Phase 1 (runtime-core):
//   slice 2: Prisma schema + migrations
//   slice 3: PortAllocator-Node
//   slice 4: PM2 wrapper
//   slice 5: audit logger + retention cron
//   slice 6: lifecycle install orchestrator
//   slice 7: lifecycle uninstall + update
//   slice 8: tRPC server + routers
//   slice 9: CLI oclif
//   slice 10: systemd units + resurrect
//   slice 11: script standalone install.sh
//   slice 12: E2E smoke
// Ver: .aioson/plans/aioson-play-online/plan-runtime-core.md

export const VERSION = '0.0.0';
