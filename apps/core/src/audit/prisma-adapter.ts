import type { PrismaClient, Prisma } from '@prisma/client';

import type { AuditAdapter } from './logger.js';
import type { AuditEvent } from './types.js';

export class PrismaAuditAdapter implements AuditAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async write(event: AuditEvent): Promise<void> {
    await this.prisma.installAuditLog.create({
      data: {
        appId: event.appId ?? null,
        appSlug: event.appSlug,
        action: event.action,
        actorUserId: event.actorUserId,
        result: event.result,
        errorMessage: event.errorMessage ?? null,
        metadata: (event.metadata ?? null) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async deleteOlderThan(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.installAuditLog.deleteMany({
      where: { timestamp: { lt: cutoff } },
    });
    return count;
  }
}
