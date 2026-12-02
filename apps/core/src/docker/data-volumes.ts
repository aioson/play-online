import { createHash } from 'node:crypto';

import { appDataPathSchema } from '@aioson-play-online/shared';

import type { EngineVolume } from '../lifecycle/ports.js';
import { APP_LABEL, ROLE_LABEL, appResourceNames, isNoSuchObject } from './app-engine.js';
import { DockerCommandError } from './client.js';
import type { DockerCommandRunner } from './types.js';

export const DATA_PATH_LABEL = 'aioson.data-path';
export const APP_WORK_DIR = '/app';

export interface AppDataRecord {
  sqlite: string | null;
  folders: string[];
  legacyFolders?: string[];
}

export function dataPath(value: string): string | null {
  const parsed = appDataPathSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function appDataMounts(slug: string, data: AppDataRecord): EngineVolume[] {
  const { dataVolume } = appResourceNames(slug);
  const legacy = data.legacyFolders ?? data.folders;
  return data.folders.map((folder) => {
    const index = legacy.indexOf(folder);
    const suffix = index < 0 ? `-${createHash('sha256').update(folder).digest('hex').slice(0, 24)}` : index === 0 ? '' : `-${index}`;
    return { name: dataVolume + suffix, target: `${APP_WORK_DIR}/${folder}` };
  });
}

export class AppDataVolumes {
  constructor(private readonly docker: DockerCommandRunner) {}

  async prepare(slug: string, mounts: EngineVolume[]): Promise<void> {
    for (const mount of mounts) {
      await this.docker.run([
        'volume', 'create', '--label', `${APP_LABEL}=${slug}`, '--label', `${ROLE_LABEL}=data`,
        '--label', `${DATA_PATH_LABEL}=${mount.target.slice(APP_WORK_DIR.length + 1)}`, mount.name,
      ], { timeoutMs: 30_000 });
    }
  }

  async list(): Promise<Map<string, Record<string, string>>> {
    const result = await this.docker.run(['volume', 'ls', '--quiet', '--filter', 'name=^aioson-app-']);
    const volumes = new Map<string, Record<string, string>>();
    const names = result.stdout.trim().split(/\s+/).filter(Boolean);
    for (let index = 0; index < names.length; index += 100) {
      const batch = names.slice(index, index + 100);
      const { stdout } = await this.docker.run(['volume', 'inspect', '--format', '{{json .}}', ...batch]).catch((err: unknown) => {
        if (err instanceof DockerCommandError && isNoSuchObject(err)) return err;
        throw err;
      });
      for (const line of stdout.trim().split('\n').filter(Boolean)) {
        const volume = JSON.parse(line) as { Name: string; Labels: Record<string, string> | null };
        volumes.set(volume.Name, volume.Labels ?? {});
      }
    }
    return volumes;
  }
}
