import type { DockerCommandRunner } from '../docker/index.js';

export interface ActiveDatabaseVolume {
  databaseServiceId: bigint;
  volumeName: string;
  serviceSlug: string;
}

export interface CleanupVolume {
  volumeName: string;
  reason?: 'active_database_service' | 'prefix_match';
  databaseServiceId?: bigint;
  serviceSlug?: string;
}

export interface DatabaseVolumeCleanupResult {
  dryRun: boolean;
  volumeNamePrefix: string;
  scannedVolumeCount: number;
  protectedVolumes: CleanupVolume[];
  removableVolumes: CleanupVolume[];
  removedVolumes: CleanupVolume[];
}

export class DatabaseVolumeCleaner {
  constructor(private readonly dockerRunner: DockerCommandRunner) {}

  async cleanup(input: {
    dryRun: boolean;
    volumeNamePrefix: string;
    activeVolumes: ActiveDatabaseVolume[];
  }): Promise<DatabaseVolumeCleanupResult> {
    const hostVolumes = await this.listHostVolumes();
    const activeByName = new Map(input.activeVolumes.map((volume) => [volume.volumeName, volume]));
    const protectedVolumes: CleanupVolume[] = [];
    const removableVolumes: CleanupVolume[] = [];

    for (const volumeName of hostVolumes) {
      if (!volumeName.startsWith(input.volumeNamePrefix)) continue;

      const active = activeByName.get(volumeName);
      if (active) {
        protectedVolumes.push({
          volumeName,
          reason: 'active_database_service',
          databaseServiceId: active.databaseServiceId,
          serviceSlug: active.serviceSlug,
        });
        continue;
      }

      removableVolumes.push({ volumeName, reason: 'prefix_match' });
    }

    const removedVolumes: CleanupVolume[] = [];
    if (!input.dryRun) {
      for (const volume of removableVolumes) {
        await this.dockerRunner.run(['volume', 'rm', volume.volumeName], { timeoutMs: 60_000 });
        removedVolumes.push(volume);
      }
    }

    return {
      dryRun: input.dryRun,
      volumeNamePrefix: input.volumeNamePrefix,
      scannedVolumeCount: hostVolumes.length,
      protectedVolumes,
      removableVolumes,
      removedVolumes,
    };
  }

  private async listHostVolumes(): Promise<string[]> {
    const output = await this.dockerRunner.run(['volume', 'ls', '--format', '{{.Name}}'], { timeoutMs: 30_000 });
    return output.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }
}
