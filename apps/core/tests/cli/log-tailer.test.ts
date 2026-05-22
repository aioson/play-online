import { appendFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { followFile, readTail } from '../../src/cli/runners/log-tailer.js';

describe('readTail', () => {
  let workdir: string;
  beforeEach(() => {
    workdir = mkdtempSync(join(tmpdir(), 'tail-'));
  });

  it('returns "" for a missing file (logs may not exist yet)', async () => {
    expect(await readTail(join(workdir, 'absent.log'))).toBe('');
  });

  it('returns the full file when smaller than maxBytes', async () => {
    const path = join(workdir, 'app.log');
    writeFileSync(path, 'hello\nworld\n');
    expect(await readTail(path, { maxBytes: 1024 })).toBe('hello\nworld\n');
  });

  it('returns just the trailing maxBytes when file is large', async () => {
    const path = join(workdir, 'big.log');
    const body = 'A'.repeat(2048) + 'TAIL';
    writeFileSync(path, body);
    const tail = await readTail(path, { maxBytes: 8 });
    expect(tail.length).toBe(8);
    expect(tail.endsWith('TAIL')).toBe(true);
    expect(tail).toBe('AAAATAIL');
  });
});

describe('followFile', () => {
  let workdir: string;
  let abort: AbortController;

  beforeEach(() => {
    workdir = mkdtempSync(join(tmpdir(), 'tailf-'));
    abort = new AbortController();
  });

  afterEach(() => {
    abort.abort();
  });

  it('emits appended chunks until the signal aborts', async () => {
    const path = join(workdir, 'live.log');
    writeFileSync(path, 'initial\n');

    const chunks: string[] = [];
    const done = followFile(path, {
      onChunk: (c) => chunks.push(c),
      signal: abort.signal,
      pollMs: 30,
    });

    // Wait a tick so follow's initial read has run (file size already
    // captured pre-append, so initial read should produce 0 chunks).
    await new Promise((r) => setTimeout(r, 60));
    appendFileSync(path, 'first line\n');
    await new Promise((r) => setTimeout(r, 120));
    appendFileSync(path, 'second line\n');
    await new Promise((r) => setTimeout(r, 120));

    abort.abort();
    await done;

    const joined = chunks.join('');
    expect(joined).toContain('first line');
    expect(joined).toContain('second line');
  });

  it('handles file truncation by restarting from offset 0', async () => {
    const path = join(workdir, 'rot.log');
    writeFileSync(path, 'lots of content\n');

    const chunks: string[] = [];
    const done = followFile(path, {
      onChunk: (c) => chunks.push(c),
      signal: abort.signal,
      pollMs: 30,
    });

    await new Promise((r) => setTimeout(r, 60));
    // Simulate rotation — truncate + write fresh content.
    writeFileSync(path, 'fresh\n');
    await new Promise((r) => setTimeout(r, 200));

    abort.abort();
    await done;

    expect(chunks.join('')).toContain('fresh');
  });
});
