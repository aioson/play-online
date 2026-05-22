import { createReadStream, statSync } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';

// Lightweight log tailer used by `play-online logs`. Reads the last N bytes
// of a file (default 16KB → ~last 200 lines for typical logs) and, when
// follow=true, polls the file size and emits any new bytes.
//
// We poll instead of using fs.watch because pm2-logrotate replaces the file
// (rename + recreate) and fs.watch behavior across that flow is unreliable
// across platforms.

export interface ReadTailOptions {
  maxBytes?: number;
}

export interface FollowOptions {
  pollMs?: number;
  onChunk: (chunk: string) => void;
  signal?: AbortSignal;
}

export async function readTail(path: string, opts: ReadTailOptions = {}): Promise<string> {
  const maxBytes = opts.maxBytes ?? 16 * 1024;
  const stat = safeStat(path);
  if (!stat) return '';
  const start = Math.max(0, stat.size - maxBytes);
  return await new Promise<string>((resolve, reject) => {
    const stream = createReadStream(path, { start, encoding: 'utf8' });
    const chunks: string[] = [];
    stream.on('data', (chunk) =>
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8')),
    );
    stream.once('end', () => resolve(chunks.join('')));
    stream.once('error', reject);
  });
}

export async function followFile(path: string, opts: FollowOptions): Promise<void> {
  const state: { handle: FileHandle | null; position: number; aborted: boolean } = {
    handle: null,
    position: safeStat(path)?.size ?? 0,
    aborted: false,
  };

  const readSince = async () => {
    const stat = safeStat(path);
    if (!stat) return;
    if (stat.size < state.position) {
      // truncated / rotated — restart from beginning
      state.position = 0;
      if (state.handle) {
        await state.handle.close().catch(() => undefined);
        state.handle = null;
      }
    }
    if (stat.size === state.position) return;
    if (!state.handle) state.handle = await open(path, 'r');
    const buf = Buffer.alloc(stat.size - state.position);
    await state.handle.read(buf, 0, buf.length, state.position);
    state.position = stat.size;
    if (!state.aborted) opts.onChunk(buf.toString('utf8'));
  };

  await readSince();

  const pollMs = opts.pollMs ?? 250;

  return new Promise<void>((resolve) => {
    const interval = setInterval(() => {
      if (state.aborted) return;
      void readSince().catch(() => undefined);
    }, pollMs);

    const cleanup = () => {
      if (state.aborted) return;
      state.aborted = true;
      clearInterval(interval);
      if (state.handle) {
        const h = state.handle;
        state.handle = null;
        void h.close().catch(() => undefined);
      }
      resolve();
    };

    if (opts.signal?.aborted) cleanup();
    else opts.signal?.addEventListener('abort', cleanup, { once: true });
  });
}

function safeStat(path: string): { size: number } | null {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
