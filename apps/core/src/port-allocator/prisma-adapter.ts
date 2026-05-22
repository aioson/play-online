import type { PrismaClient } from '@prisma/client';

import { POOLS, type PoolKind } from './pools.js';
import type { AllocationAdapter } from './allocator.js';

const KIND_TO_PRISMA: Record<PoolKind, 'marketplace'> = {
  marketplace: 'marketplace',
};

export class PrismaAllocationAdapter implements AllocationAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async getUsedPorts(pool: PoolKind): Promise<Set<number>> {
    const { start, end } = POOLS[pool];
    const rows = await this.prisma.appPort.findMany({
      where: {
        kind: KIND_TO_PRISMA[pool],
        port: { gte: start, lte: end },
      },
      select: { port: true },
    });
    return new Set(rows.map((r) => r.port));
  }

  async recordAllocation(input: {
    pool: PoolKind;
    port: number;
    appId: bigint;
    processName: string;
  }): Promise<{ appPortId: bigint }> {
    const row = await this.prisma.appPort.create({
      data: {
        appId: input.appId,
        port: input.port,
        processName: input.processName,
        kind: KIND_TO_PRISMA[input.pool],
      },
      select: { id: true },
    });
    return { appPortId: row.id };
  }
}
