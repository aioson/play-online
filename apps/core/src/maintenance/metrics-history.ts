import { mkdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-21) — the history the
// `GET /status` of the Play reads its two 7-day figures from:
//
// - `change_7d_mb`: how much the used disk moved since the oldest sample of the
//   last 7 days;
// - `avg_7d_mb`: the mean used memory over the same samples and now.
//
// With less than 7 days of history both use the period there is. Right after
// the install there is no sample yet: the change is 0 and the mean is the
// memory used now. A file (not a table) because the figures are a rolling
// window the core owns alone; it is rewritten through a renamed temporary, so a
// reader never meets half a file.

export interface HostMetrics {
  disk: { usedMb: number; totalMb: number };
  /** `swapFreeMb`: free swap, which a 1 GB VPS counts on to build (owner, 2026-11-29). */
  memory: { usedMb: number; totalMb: number; swapFreeMb?: number; swapUsedMb?: number };
}

export interface MetricsSample {
  at: string;
  disk_used_mb: number;
  memory_used_mb: number;
}

export interface MetricsSummary {
  change7dMb: number;
  avg7dMb: number;
}

export interface HostMetricsReader {
  read(): Promise<HostMetrics>;
}

const MB = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
export const METRICS_WINDOW_MS = 7 * DAY_MS;
/** One sample an hour is 168 points a week: enough for a mean, small enough to rewrite. */
export const METRICS_SAMPLE_INTERVAL_MS = 60 * 60 * 1000;

/**
 * The VPS itself, seen from the core's container: `/proc/meminfo` is the
 * host's (a container has no memory of its own without a limit), and the disk
 * is the filesystem holding the install root, which is a bind mount of the
 * host's.
 */
export class ProcHostMetricsReader implements HostMetricsReader {
  constructor(private readonly opts: { diskPath: string; meminfoPath?: string }) {}

  async read(): Promise<HostMetrics> {
    const [meminfo, disk] = await Promise.all([
      readFile(this.opts.meminfoPath ?? '/proc/meminfo', 'utf8'),
      statfs(this.opts.diskPath),
    ]);
    const totalKb = meminfoField(meminfo, 'MemTotal');
    const availableKb = meminfoField(meminfo, 'MemAvailable');
    const totalBytes = disk.blocks * disk.bsize;
    const freeBytes = disk.bavail * disk.bsize;
    const swapFreeKb = optionalMeminfoField(meminfo, 'SwapFree');
    const swapTotalKb = optionalMeminfoField(meminfo, 'SwapTotal');
    return {
      disk: { usedMb: Math.round((totalBytes - freeBytes) / MB), totalMb: Math.round(totalBytes / MB) },
      memory: {
        usedMb: Math.round((totalKb - availableKb) / 1024),
        totalMb: Math.round(totalKb / 1024),
        swapFreeMb: Math.round(swapFreeKb / 1024),
        swapUsedMb: Math.round(Math.max(0, swapTotalKb - swapFreeKb) / 1024),
      },
    };
  }
}

function meminfoField(meminfo: string, field: string): number {
  const match = new RegExp(`^${field}:\\s+(\\d+)\\s+kB`, 'm').exec(meminfo);
  if (!match) throw new Error(`/proc/meminfo has no ${field}`);
  return Number(match[1]);
}

function optionalMeminfoField(meminfo: string, field: string): number {
  const match = new RegExp(`^${field}:\\s+(\\d+)\\s+kB`, 'm').exec(meminfo);
  return match ? Number(match[1]) : 0;
}

export class MetricsHistory {
  private readonly now: () => Date;

  constructor(
    private readonly opts: {
      file: string;
      now?: () => Date;
      sampleIntervalMs?: number;
      /** How far back samples are kept; a day past the window so the oldest edge is never short. */
      retentionMs?: number;
    },
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  /** The samples on disk, oldest first; a missing or unreadable file is an empty history. */
  async load(): Promise<MetricsSample[]> {
    let raw: string;
    try {
      raw = await readFile(this.opts.file, 'utf8');
    } catch {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as { samples?: unknown };
      if (!Array.isArray(parsed.samples)) return [];
      return parsed.samples.filter(isSample).sort((a, b) => a.at.localeCompare(b.at));
    } catch {
      return [];
    }
  }

  /**
   * Keeps `current` as a sample when the last one is older than the interval,
   * and drops what fell out of retention. Returns the samples it kept.
   */
  async record(current: HostMetrics): Promise<MetricsSample[]> {
    const samples = await this.load();
    const now = this.now();
    const interval = this.opts.sampleIntervalMs ?? METRICS_SAMPLE_INTERVAL_MS;
    const last = samples.at(-1);
    if (last && now.getTime() - Date.parse(last.at) < interval) return samples;

    const retention = this.opts.retentionMs ?? METRICS_WINDOW_MS + DAY_MS;
    const kept = samples.filter((sample) => now.getTime() - Date.parse(sample.at) <= retention);
    kept.push({ at: now.toISOString(), disk_used_mb: current.disk.usedMb, memory_used_mb: current.memory.usedMb });
    await this.write(kept);
    return kept;
  }

  /** AC-pdvb-21: the two figures over the last 7 days, or over what exists of them. */
  summarize(samples: MetricsSample[], current: HostMetrics): MetricsSummary {
    const now = this.now().getTime();
    const window = samples.filter((sample) => now - Date.parse(sample.at) <= METRICS_WINDOW_MS);
    const oldest = window[0];
    const change7dMb = oldest ? current.disk.usedMb - oldest.disk_used_mb : 0;
    const memory = [...window.map((sample) => sample.memory_used_mb), current.memory.usedMb];
    const avg7dMb = Math.round(memory.reduce((sum, value) => sum + value, 0) / memory.length);
    return { change7dMb, avg7dMb };
  }

  private async write(samples: MetricsSample[]): Promise<void> {
    await mkdir(dirname(this.opts.file), { recursive: true });
    const temporary = `${this.opts.file}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ samples })}\n`, { mode: 0o644 });
    await rename(temporary, this.opts.file);
  }
}

function isSample(value: unknown): value is MetricsSample {
  if (!value || typeof value !== 'object') return false;
  const sample = value as Record<string, unknown>;
  return (
    typeof sample.at === 'string' &&
    !Number.isNaN(Date.parse(sample.at)) &&
    Number.isInteger(sample.disk_used_mb) &&
    Number.isInteger(sample.memory_used_mb)
  );
}
