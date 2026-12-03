import type { PaasResourceSnapshotDto, PaasResourceWarningDto } from '@aioson-play-online/shared';

import type { DockerCommandRunner } from '../docker/index.js';

export interface ResourceSnapshotThresholds {
  dockerDiskUsageWarningBytes: number;
  containerCpuWarningPercent: number;
  containerMemoryWarningPercent: number;
}

export class DockerResourceSnapshotReader {
  constructor(private readonly dockerRunner: DockerCommandRunner) {}

  async read(thresholds: ResourceSnapshotThresholds): Promise<PaasResourceSnapshotDto> {
    const [diskOutput, statsOutput] = await Promise.all([
      this.dockerRunner.run(['system', 'df', '--format', '{{json .}}'], { timeoutMs: 30_000 }),
      this.dockerRunner.run(['stats', '--no-stream', '--format', '{{json .}}'], { timeoutMs: 30_000 }),
    ]);

    const dockerDiskUsageBytes = parseDockerDiskUsage(diskOutput.stdout);
    const containers = parseDockerStats(statsOutput.stdout);
    const warnings: PaasResourceWarningDto[] = [];

    if (dockerDiskUsageBytes >= thresholds.dockerDiskUsageWarningBytes) {
      warnings.push({
        kind: 'disk',
        subject: 'docker',
        value: dockerDiskUsageBytes,
        threshold: thresholds.dockerDiskUsageWarningBytes,
        message: 'Docker disk usage is above the configured warning threshold',
      });
    }

    for (const container of containers) {
      if (container.cpuPercent >= thresholds.containerCpuWarningPercent) {
        warnings.push({
          kind: 'cpu',
          subject: container.name,
          value: container.cpuPercent,
          threshold: thresholds.containerCpuWarningPercent,
          message: 'Container CPU usage is above the configured warning threshold',
        });
      }
      if (container.memoryPercent >= thresholds.containerMemoryWarningPercent) {
        warnings.push({
          kind: 'memory',
          subject: container.name,
          value: container.memoryPercent,
          threshold: thresholds.containerMemoryWarningPercent,
          message: 'Container memory usage is above the configured warning threshold',
        });
      }
    }

    return {
      checkedAt: new Date(),
      dockerDiskUsageBytes,
      containers,
      warnings,
    };
  }
}

function parseDockerDiskUsage(output: string): number {
  return parseJsonLines(output).reduce((total, row) => {
    const size = typeof row.Size === 'string' ? parseDockerSize(row.Size) : 0;
    return total + size;
  }, 0);
}

function parseDockerStats(output: string): PaasResourceSnapshotDto['containers'] {
  return parseJsonLines(output)
    .map((row) => ({
      name: stringField(row.Name),
      cpuPercent: parsePercent(row.CPUPerc),
      memoryPercent: parsePercent(row.MemPerc),
    }))
    .filter((row) => row.name.length > 0);
}

function parseJsonLines(output: string): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rows.push(parsed as Record<string, unknown>);
    } catch {
      // Ignore malformed Docker output lines; the snapshot remains best-effort.
    }
  }
  return rows;
}

function parsePercent(value: unknown): number {
  if (typeof value !== 'string') return 0;
  const parsed = Number.parseFloat(value.replace('%', '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseDockerSize(value: string): number {
  const match = value.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*([kmgt]?i?b)$/i);
  if (!match) return 0;

  const size = Number.parseFloat(match[1] ?? '0');
  const unit = (match[2] ?? '').toLowerCase();
  const multipliers: Record<string, number> = {
    b: 1,
    kb: 1024,
    kib: 1024,
    mb: 1024 ** 2,
    mib: 1024 ** 2,
    gb: 1024 ** 3,
    gib: 1024 ** 3,
    tb: 1024 ** 4,
    tib: 1024 ** 4,
  };

  return Math.round(size * (multipliers[unit] ?? 0));
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
