import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MetricsHistory, ProcHostMetricsReader, type HostMetrics } from '../../src/maintenance/metrics-history.js';

// AC-pdvb-21: `change_7d_mb` and `avg_7d_mb` from a history kept on the VPS;
// with less than 7 days both use the period there is, and right after the
// install the change is 0 and the mean is the memory used now.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function metrics(diskUsedMb: number, memoryUsedMb: number): HostMetrics {
  return { disk: { usedMb: diskUsedMb, totalMb: 40_000 }, memory: { usedMb: memoryUsedMb, totalMb: 1963 } };
}

function historyAt(file: string, nowMs: number) {
  return new MetricsHistory({ file, now: () => new Date(nowMs) });
}

function seed(file: string, samples: { daysAgo: number; disk: number; memory: number }[], nowMs: number) {
  writeFileSync(file, JSON.stringify({
    samples: samples.map((sample) => ({
      at: new Date(nowMs - sample.daysAgo * DAY).toISOString(),
      disk_used_mb: sample.disk,
      memory_used_mb: sample.memory,
    })),
  }));
}

function tempFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'metrics-')), 'history.json');
}

describe('AC-pdvb-21 the 7-day figures of GET /status', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');

  it('with an empty history the change is 0 and the mean is the memory used now', async () => {
    const history = historyAt(tempFile(), now);
    const samples = await history.load();
    expect(samples).toEqual([]);
    expect(history.summarize(samples, metrics(4200, 900))).toEqual({ change7dMb: 0, avg7dMb: 900 });
  });

  it('with 2 days of history both figures use those 2 days', async () => {
    const file = tempFile();
    seed(file, [{ daysAgo: 2, disk: 4000, memory: 800 }, { daysAgo: 1, disk: 4100, memory: 1000 }], now);
    const history = historyAt(file, now);
    expect(history.summarize(await history.load(), metrics(4250, 1200))).toEqual({ change7dMb: 250, avg7dMb: 1000 });
  });

  it('with more than 7 days only the last 7 count, and the disk may shrink', async () => {
    const file = tempFile();
    seed(file, [
      { daysAgo: 7.5, disk: 1000, memory: 100 },
      { daysAgo: 6, disk: 5000, memory: 600 },
      { daysAgo: 3, disk: 4800, memory: 600 },
    ], now);
    const history = historyAt(file, now);
    expect(history.summarize(await history.load(), metrics(4700, 900))).toEqual({ change7dMb: -300, avg7dMb: 700 });
  });

  it('records at most one sample an hour, drops what is past retention, and rewrites the file whole', async () => {
    const file = tempFile();
    seed(file, [{ daysAgo: 9, disk: 1, memory: 1 }, { daysAgo: 1, disk: 4000, memory: 800 }], now);
    const kept = await historyAt(file, now).record(metrics(4100, 900));
    expect(kept.map((sample) => sample.disk_used_mb)).toEqual([4000, 4100]);
    const again = await historyAt(file, now + 30 * 60 * 1000).record(metrics(9999, 9999));
    expect(again).toHaveLength(2);
    const later = await historyAt(file, now + HOUR + 1).record(metrics(4150, 950));
    expect(later).toHaveLength(3);
    expect(JSON.parse(readFileSync(file, 'utf8')).samples).toHaveLength(3);
    expect(statSync(file).isFile()).toBe(true);
  });

  it('reads a corrupt file as an empty history instead of failing the status', async () => {
    const file = tempFile();
    writeFileSync(file, '{"samples": [ {"at": "x"');
    expect(await historyAt(file, now).load()).toEqual([]);
  });

  it('reads used memory as MemTotal minus MemAvailable, in whole MB', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'meminfo-'));
    const meminfo = join(dir, 'meminfo');
    writeFileSync(meminfo, 'MemTotal:        2010112 kB\nMemFree:          100000 kB\nMemAvailable:    1088512 kB\n');
    const read = await new ProcHostMetricsReader({ diskPath: dir, meminfoPath: meminfo }).read();
    expect(read.memory).toEqual({ usedMb: 900, totalMb: 1963, swapFreeMb: 0, swapUsedMb: 0 });
    writeFileSync(meminfo, 'MemTotal:        2010112 kB\nMemAvailable:    1088512 kB\nSwapTotal:       1048572 kB\nSwapFree:        1024000 kB\n');
    expect((await new ProcHostMetricsReader({ diskPath: dir, meminfoPath: meminfo }).read()).memory.swapFreeMb).toBe(1000);
    expect((await new ProcHostMetricsReader({ diskPath: dir, meminfoPath: meminfo }).read()).memory.swapUsedMb).toBe(24);
    expect(Number.isInteger(read.disk.usedMb) && Number.isInteger(read.disk.totalMb)).toBe(true);
    expect(read.disk.totalMb).toBeGreaterThan(0);
  });
});
