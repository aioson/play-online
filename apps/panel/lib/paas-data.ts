// Server-only por convenção do painel (mesma constraint do internal-api.ts):
// nunca importar deste módulo em Client Components.
import type { PaasProjectDto, PaasServiceDto } from '@aioson-play-online/shared';

import { queryCall } from './internal-api.js';

// UI PaaS — leituras via API interna (tRPC) em vez de Prisma direto: a
// superfície PaaS é contrato do core (SF-04, audit, taxonomia) e o painel
// não deve acoplar no schema dessas tabelas.

export interface ProjectWithServices {
  project: PaasProjectDto;
  services: PaasServiceDto[];
}

export async function listProjects(): Promise<PaasProjectDto[]> {
  const result = await queryCall<PaasProjectDto[]>('projects.list', {});
  return result.ok ? result.data : [];
}

export async function listServicesByEnvironment(environmentId: string): Promise<PaasServiceDto[]> {
  const result = await queryCall<PaasServiceDto[]>('services.listByEnvironment', { environmentId });
  return result.ok ? result.data : [];
}

/** Projects + services do environment default de cada um, em paralelo. */
export async function listProjectsWithServices(): Promise<ProjectWithServices[]> {
  const projects = await listProjects();
  return Promise.all(
    projects.map(async (project) => ({
      project,
      services: project.defaultEnvironmentId
        ? await listServicesByEnvironment(project.defaultEnvironmentId)
        : [],
    })),
  );
}
