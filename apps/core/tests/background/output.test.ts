import { describe, expect, it } from 'vitest';

import {
  OutputTail,
  appendAttemptOutput,
  attemptSeparator,
  truncateOutputTail,
} from '../../src/background/output.js';
import { RUN_OUTPUT_LIMIT_BYTES } from '../../src/background/types.js';

const bytes = (s: string) => Buffer.byteLength(s, 'utf8');

describe('output cut at 32 KiB keeps the tail (AC-pv-23)', () => {
  it('the limit is 32 KiB', () => {
    expect(RUN_OUTPUT_LIMIT_BYTES).toBe(32 * 1024);
  });

  it('short output is stored as is and not marked truncated', () => {
    expect(truncateOutputTail('ok\n')).toEqual({ output: 'ok\n', truncated: false });
    const exact = 'x'.repeat(RUN_OUTPUT_LIMIT_BYTES);
    expect(truncateOutputTail(exact)).toEqual({ output: exact, truncated: false });
  });

  it('long output keeps the final part and is marked truncated', () => {
    const text = `${'HEAD'.repeat(10_000)}${'y'.repeat(RUN_OUTPUT_LIMIT_BYTES - 5)}FINAL`;
    const cut = truncateOutputTail(text);
    expect(cut.truncated).toBe(true);
    expect(bytes(cut.output)).toBe(RUN_OUTPUT_LIMIT_BYTES);
    expect(cut.output.endsWith('FINAL')).toBe(true);
    expect(cut.output.includes('HEAD')).toBe(false);
  });

  it('never splits a multi-byte UTF-8 character', () => {
    // "ç" is 2 bytes, "🙂" is 4: a cut at any byte offset must land on a character start.
    for (const ch of ['ç', '🙂', 'ação']) {
      for (let pad = 0; pad < 4; pad += 1) {
        const text = 'a'.repeat(pad) + ch.repeat(20_000);
        const cut = truncateOutputTail(text);
        expect(cut.truncated).toBe(true);
        expect(cut.output.includes('�'), `${ch}/${pad}`).toBe(false);
        expect(bytes(cut.output)).toBeLessThanOrEqual(RUN_OUTPUT_LIMIT_BYTES);
        expect(bytes(cut.output)).toBeGreaterThan(RUN_OUTPUT_LIMIT_BYTES - 4);
        expect(text.endsWith(cut.output)).toBe(true);
      }
    }
  });

  it('honours a custom limit', () => {
    expect(truncateOutputTail('abcdefghij', 4)).toEqual({ output: 'ghij', truncated: true });
    expect(truncateOutputTail('ééé', 3)).toEqual({ output: 'é', truncated: true });
  });
});

describe('retries append output per attempt', () => {
  it('attempt 1 has no separator; later attempts add "tentativa N"', () => {
    const first = appendAttemptOutput(null, 1, 'boom 1');
    expect(first).toEqual({ output: 'boom 1', truncated: false });
    const second = appendAttemptOutput(first, 2, 'boom 2');
    expect(second.output).toBe(`boom 1${attemptSeparator(2)}boom 2`);
    expect(second.output).toContain('tentativa 2');
  });

  it('the appended total is cut to the tail and the flag sticks', () => {
    const big = appendAttemptOutput(null, 1, 'z'.repeat(RUN_OUTPUT_LIMIT_BYTES + 10));
    expect(big.truncated).toBe(true);
    const next = appendAttemptOutput(big, 2, 'last words');
    expect(next.truncated).toBe(true);
    expect(next.output.endsWith('last words')).toBe(true);
    expect(bytes(next.output)).toBeLessThanOrEqual(RUN_OUTPUT_LIMIT_BYTES);
    const tiny = appendAttemptOutput({ output: 'x', truncated: true }, 3, 'y');
    expect(tiny.truncated).toBe(true);
  });
});

describe('OutputTail streams with bounded memory', () => {
  it('keeps the tail of many chunks and marks truncated', () => {
    const tail = new OutputTail(16);
    for (let i = 0; i < 100; i += 1) tail.push(`line ${i}\n`);
    const result = tail.result();
    expect(result.truncated).toBe(true);
    expect(result.output.endsWith('line 99\n')).toBe(true);
    expect(bytes(result.output)).toBeLessThanOrEqual(16);
  });

  it('a multi-byte character split across chunks is reassembled', () => {
    const tail = new OutputTail();
    const smile = Buffer.from('🙂', 'utf8');
    tail.push(smile.subarray(0, 2));
    tail.push(smile.subarray(2));
    expect(tail.result()).toEqual({ output: '🙂', truncated: false });
  });

  it('never starts on a broken character after dropping', () => {
    const tail = new OutputTail(7);
    tail.push('🙂🙂🙂🙂'); // 16 bytes > 2 * 7: drops to the last 7 raw bytes
    const result = tail.result();
    expect(result.truncated).toBe(true);
    expect(result.output).toBe('🙂');
  });
});
