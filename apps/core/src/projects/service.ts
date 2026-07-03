import type { PaasEnvironmentDto, PaasProjectDto } from '@aioson-play-online/shared';

import { ProjectRepository } from './repository.js';

export class ProjectService {
  constructor(private readonly repository: ProjectRepository) {}

  async list(): Promise<PaasProjectDto[]> {
    const rows = await this.repository.list();
    return rows.map(serializeProject);
  }

  async create(input: { slug: string; name: string; description?: string }): Promise<PaasProjectDto> {
    return serializeProject(await this.repository.createWithDefaultEnvironment(input));
  }

  async createEnvironment(input: {
    projectId: bigint;
    slug: string;
    name: string;
    kind: 'production' | 'staging' | 'development' | 'custom';
  }): Promise<PaasEnvironmentDto | null> {
    const row = await this.repository.createEnvironment(input);
    return row ? serializeEnvironment(row) : null;
  }
}

function serializeProject(row: {
  id: bigint;
  slug: string;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  defaultEnvironmentId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
}): PaasProjectDto {
  return {
    id: row.id.toString(),
    slug: row.slug,
    name: row.name,
    description: row.description,
    status: row.status,
    defaultEnvironmentId: row.defaultEnvironmentId?.toString() ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeEnvironment(row: {
  id: bigint;
  projectId: bigint;
  slug: string;
  name: string;
  kind: 'production' | 'staging' | 'development' | 'custom';
  status: 'active' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}): PaasEnvironmentDto {
  return {
    id: row.id.toString(),
    projectId: row.projectId.toString(),
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
