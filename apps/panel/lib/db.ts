import { PrismaClient } from '@prisma/client';

// Phase 3 (panel-ui-core, slice 30) — PrismaClient singleton.
// Server-only: imported by Server Components, Server Actions, Route
// Handlers. `globalForPrisma` trick prevents hot-reload from creating
// orphan clients in dev (Next.js dev server reloads modules per request).

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Default datasource pulled from process.env.DATABASE_URL — install.sh
    // writes it in $ROOT/.env which Next loads server-side automatically.
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
