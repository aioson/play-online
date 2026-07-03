import type { PrismaClient } from '@prisma/client';

export interface CreateProjectRecordInput {
  slug: string;
  name: string;
  description?: string;
}

export class ProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async list() {
    return this.prisma.project.findMany({
      orderBy: { updatedAt: 'desc' },
      include: { defaultEnvironment: true },
    });
  }

  async createWithDefaultEnvironment(input: CreateProjectRecordInput) {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          slug: input.slug,
          name: input.name,
          description: input.description ?? null,
          status: 'active',
        },
      });
      const environment = await tx.environment.create({
        data: {
          projectId: project.id,
          slug: 'production',
          name: 'Production',
          kind: 'production',
          status: 'active',
        },
      });
      return tx.project.update({
        where: { id: project.id },
        data: { defaultEnvironmentId: environment.id },
        include: { defaultEnvironment: true },
      });
    });
  }

  async createEnvironment(input: {
    projectId: bigint;
    slug: string;
    name: string;
    kind: 'production' | 'staging' | 'development' | 'custom';
  }) {
    const project = await this.prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true },
    });
    if (!project) return null;
    return this.prisma.environment.create({
      data: {
        projectId: input.projectId,
        slug: input.slug,
        name: input.name,
        kind: input.kind,
        status: 'active',
      },
    });
  }
}
