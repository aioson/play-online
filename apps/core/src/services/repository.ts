import type { PrismaClient } from '@prisma/client';

export class ServiceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEnvironment(environmentId: bigint) {
    return this.prisma.service.findMany({
      where: { environmentId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async create(input: {
    environmentId: bigint;
    slug: string;
    name: string;
    type: 'application' | 'database' | 'internal';
    runtime: 'pm2' | 'docker' | 'external';
    status: 'draft' | 'queued' | 'building' | 'running' | 'stopped' | 'failed' | 'degraded' | 'archived';
    sourceKind?: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal';
    appId?: bigint;
  }) {
    const environment = await this.prisma.environment.findUnique({
      where: { id: input.environmentId },
      select: { id: true },
    });
    if (!environment) return null;

    return this.prisma.service.create({
      data: {
        environmentId: input.environmentId,
        slug: input.slug,
        name: input.name,
        type: input.type,
        runtime: input.runtime,
        status: input.status,
        sourceKind: input.sourceKind ?? null,
        appId: input.appId ?? null,
      },
    });
  }
}
