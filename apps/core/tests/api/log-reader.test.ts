import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { readAppLogs } from '../../src/api/log-reader.js';

function makeInstallRoot(): { root: string; logDir: (slug: string) => string } {
  const root = mkdtempSync(join(tmpdir(), 'logs-'));
  return {
    root,
    logDir: (slug: string) => {
      const dir = join(root, 'logs', slug);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

describe('readAppLogs', () => {
  it('returns missing=true for absent files', async () => {
    const { root } = makeInstallRoot();
    const result = await readAppLogs({
      slug: 'demo',
      streams: ['stdout', 'stderr'],
      installRoot: root,
    });
    expect(result.chunks).toHaveLength(2);
    expect(result.chunks[0]).toEqual({ stream: 'stdout', content: '', missing: true });
    expect(result.chunks[1]).toEqual({ stream: 'stderr', content: '', missing: true });
  });

  it('reads the last maxBytes of a populated stdout file', async () => {
    const { root, logDir } = makeInstallRoot();
    const dir = logDir('demo');
    const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n');
    writeFileSync(join(dir, 'stdout.log'), lines, 'utf8');

    const result = await readAppLogs({
      slug: 'demo',
      streams: ['stdout'],
      installRoot: root,
      maxBytes: 1024,
    });
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.missing).toBe(false);
    expect(result.chunks[0]!.content.length).toBeLessThanOrEqual(1024);
    // The tail must include the last line (line 199) and end with it.
    expect(result.chunks[0]!.content).toContain('line 199');
  });

  it('clamps maxBytes to [1024, 1 MB]', async () => {
    const { root } = makeInstallRoot();
    const tooSmall = await readAppLogs({
      slug: 'demo',
      streams: ['stdout'],
      installRoot: root,
      maxBytes: 1,
    });
    expect(tooSmall.maxBytes).toBe(1024);

    const tooBig = await readAppLogs({
      slug: 'demo',
      streams: ['stdout'],
      installRoot: root,
      maxBytes: 10 * 1024 * 1024,
    });
    expect(tooBig.maxBytes).toBe(1024 * 1024);
  });

  it('only reads the streams requested', async () => {
    const { root, logDir } = makeInstallRoot();
    const dir = logDir('demo');
    writeFileSync(join(dir, 'stdout.log'), 'out\n', 'utf8');
    writeFileSync(join(dir, 'stderr.log'), 'err\n', 'utf8');

    const result = await readAppLogs({
      slug: 'demo',
      streams: ['stderr'],
      installRoot: root,
    });
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.stream).toBe('stderr');
    expect(result.chunks[0]!.content).toBe('err\n');
  });
});

describe('readAppLogs — log do worker (CAP-pv-app-workers)', () => {
  it('com process lê logs/<slug>/workers/<nome>/ e não o log do app', async () => {
    const { root, logDir } = makeInstallRoot();
    writeFileSync(join(logDir('bg-probe'), 'stdout.log'), 'app line\n', 'utf8');
    const workerDir = join(root, 'logs', 'bg-probe', 'workers', 'probe-worker');
    mkdirSync(workerDir, { recursive: true });
    writeFileSync(join(workerDir, 'stdout.log'), 'consumed job 1\n', 'utf8');
    writeFileSync(join(workerDir, 'stderr.log'), 'boom\n', 'utf8');

    const result = await readAppLogs({
      slug: 'bg-probe',
      process: 'probe-worker',
      streams: ['stdout', 'stderr'],
      installRoot: root,
    });

    expect(result.process).toBe('probe-worker');
    expect(result.chunks).toEqual([
      { stream: 'stdout', content: 'consumed job 1\n', missing: false },
      { stream: 'stderr', content: 'boom\n', missing: false },
    ]);
  });

  it('worker ainda sem log devolve missing', async () => {
    const { root } = makeInstallRoot();
    const result = await readAppLogs({
      slug: 'bg-probe',
      process: 'probe-worker',
      streams: ['stdout'],
      installRoot: root,
    });
    expect(result.chunks[0]).toEqual({ stream: 'stdout', content: '', missing: true });
  });

  it('sem process o resultado não traz o campo', async () => {
    const { root } = makeInstallRoot();
    const result = await readAppLogs({ slug: 'bg-probe', streams: ['stdout'], installRoot: root });
    expect(result).not.toHaveProperty('process');
  });

  it.each(['../other', 'a/b', '..', 'Upper', ''])('recusa nome de worker fora do formato: %s', async (name) => {
    const { root } = makeInstallRoot();
    await expect(
      readAppLogs({ slug: 'bg-probe', process: name, streams: ['stdout'], installRoot: root }),
    ).rejects.toThrow(/invalid worker name/);
  });
});
