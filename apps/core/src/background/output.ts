// Run output storage (play-vivo, AC-pv-23).
//
// A run keeps at most RUN_OUTPUT_LIMIT_BYTES of output. When it is cut, the
// tail is what survives (the end of a log explains the failure), the cut never
// splits a UTF-8 character and `truncated` drives the `output_truncated`
// column so the detail can say only the final part was kept. Retries append
// their output after a "tentativa N" separator.

import { RUN_OUTPUT_LIMIT_BYTES } from './types.js';

export interface StoredOutput {
  output: string;
  truncated: boolean;
}

/** Drops leading UTF-8 continuation bytes so the slice starts on a character. */
function alignToCharStart(bytes: Buffer): Buffer {
  let start = 0;
  while (start < bytes.length && ((bytes[start] as number) & 0xc0) === 0x80) start += 1;
  return start === 0 ? bytes : bytes.subarray(start);
}

function tailOfBytes(bytes: Buffer, limitBytes: number): StoredOutput {
  if (bytes.length <= limitBytes) return { output: bytes.toString('utf8'), truncated: false };
  const tail = alignToCharStart(bytes.subarray(bytes.length - limitBytes));
  return { output: tail.toString('utf8'), truncated: true };
}

/** Keeps the last `limitBytes` bytes of `text`, cut on a character boundary. */
export function truncateOutputTail(text: string, limitBytes: number = RUN_OUTPUT_LIMIT_BYTES): StoredOutput {
  if (text.length * 3 <= limitBytes) return { output: text, truncated: false };
  return tailOfBytes(Buffer.from(text, 'utf8'), limitBytes);
}

export function attemptSeparator(attempt: number): string {
  return `\n--- tentativa ${attempt} ---\n`;
}

/**
 * Appends one attempt's output to what the run already stored. Attempt 1 has
 * no separator; later attempts are introduced by "tentativa N". Once a run
 * was truncated it stays truncated.
 */
export function appendAttemptOutput(
  previous: StoredOutput | null,
  attempt: number,
  chunk: string,
  limitBytes: number = RUN_OUTPUT_LIMIT_BYTES,
): StoredOutput {
  const before = previous?.output ?? '';
  const joined = attempt > 1 ? `${before}${attemptSeparator(attempt)}${chunk}` : `${before}${chunk}`;
  const cut = truncateOutputTail(joined, limitBytes);
  return { output: cut.output, truncated: cut.truncated || Boolean(previous?.truncated) };
}

/**
 * Bounded collector for streamed output (HTTP body, child stdout): memory
 * stays near twice the limit however much is written.
 */
export class OutputTail {
  private chunks: Buffer[] = [];
  private size = 0;
  private dropped = false;

  constructor(private readonly limitBytes: number = RUN_OUTPUT_LIMIT_BYTES) {}

  push(chunk: string | Uint8Array): void {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
    if (bytes.length === 0) return;
    this.chunks.push(bytes);
    this.size += bytes.length;
    if (this.size > this.limitBytes * 2) {
      const all = Buffer.concat(this.chunks);
      const kept = all.subarray(all.length - this.limitBytes);
      this.chunks = [kept];
      this.size = kept.length;
      this.dropped = true;
    }
  }

  result(): StoredOutput {
    const all = Buffer.concat(this.chunks);
    if (this.dropped && all.length <= this.limitBytes) {
      return { output: alignToCharStart(all).toString('utf8'), truncated: true };
    }
    const cut = tailOfBytes(all, this.limitBytes);
    return { output: cut.output, truncated: cut.truncated || this.dropped };
  }
}
