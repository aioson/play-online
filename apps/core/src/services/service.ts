import type { PaasServiceDto } from '@aioson-play-online/shared';

import { ServiceRepository } from './repository.js';

export class PaasServiceService {
  constructor(private readonly repository: ServiceRepository) {}

  async listByEnvironment(environmentId: bigint): Promise<PaasServiceDto[]> {
    const rows = await this.repository.listByEnvironment(environmentId);
    return rows.map(serializeService);
  }

  async create(input: Parameters<ServiceRepository['create']>[0]): Promise<PaasServiceDto | null> {
    const row = await this.repository.create(input);
    return row ? serializeService(row) : null;
  }
}

function serializeService(row: {
  id: bigint;
  environmentId: bigint;
  slug: string;
  name: string;
  type: 'application' | 'database' | 'internal';
  runtime: 'pm2' | 'docker' | 'external';
  status: 'draft' | 'queued' | 'building' | 'running' | 'stopped' | 'failed' | 'degraded' | 'archived';
  sourceKind: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal' | null;
  appId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
}): PaasServiceDto {
  return {
    id: row.id.toString(),
    environmentId: row.environmentId.toString(),
    slug: row.slug,
    name: row.name,
    type: row.type,
    runtime: row.runtime,
    status: row.status,
    sourceKind: row.sourceKind,
    appId: row.appId?.toString() ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
