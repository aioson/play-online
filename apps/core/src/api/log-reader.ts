import { statSync } from 'node:fs';
import { join } from 'node:path';

import { readTail } from '../cli/runners/log-tailer.js';
import { workerLogDir } from '../pm2-wrapper/ecosystem-builder.js';

// Phase 3 slice 33 — read pm2-logrotate output from disk for the panel's
// logs view. Path convention is set by `pm2-wrapper/ecosystem-builder.ts`:
//
//   <installRoot>/logs/<slug>/{stdout,stderr}.log
//
// pm2-logrotate may rotate files in place (rename + recreate); we only ever
// read the *current* file. Operators wanting historical archives use the
// filesystem directly. Panel reads the trailing N bytes (default 32KB →
// ~last 400 lines of typical app output, ~AC-PUC-08 "1000 linhas" upper
// bound via maxBytes override).

export type LogStream = 'stdout' | 'stderr';

export interface ReadAppLogsInput {
  /** App slug — used to locate the log directory. */
  slug: string;
  /** Which stream(s) to read. */
  streams: LogStream[];
  /** Bytes to read from the tail of each file. Default 32KB; max 1MB. */
  maxBytes?: number;
  /** Root for `<root>/logs/<slug>/*.log`. */
  installRoot: string;
  /**
   * play-vivo (CAP-pv-app-workers) — a declared worker's name: reads
   * `<root>/logs/<slug>/workers/<name>/*.log` instead of the app's own logs.
   */
  process?: string;
}

export interface LogStreamChunk {
  stream: LogStream;
  /** Tail content (UTF-8). Empty string when the file is missing or empty. */
  content: string;
  /** True when the file did not exist on disk. */
  missing: boolean;
}

export interface ReadAppLogsResult {
  slug: string;
  /** Echo of the worker whose logs were read, when one was asked for. */
  process?: string;
  /** Echo of the byte-cap actually used (after clamping). */
  maxBytes: number;
  chunks: LogStreamChunk[];
}

/** Same format as a declared worker name (`DECLARATION_NAME_RE` in the shared manifest schema). */
const WORKER_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

const DEFAULT_MAX_BYTES = 32 * 1024;
const MAX_BYTES_CEILING = 1024 * 1024;

export async function readAppLogs(input: ReadAppLogsInput): Promise<ReadAppLogsResult> {
  const maxBytes = clamp(input.maxBytes ?? DEFAULT_MAX_BYTES, 1024, MAX_BYTES_CEILING);
  // O nome vira parte do caminho: só o formato de nome declarado passa, então
  // `..` ou uma barra nunca saem do diretório de logs do app.
  if (input.process !== undefined && !WORKER_NAME_RE.test(input.process)) {
    throw new Error(`invalid worker name '${input.process}'`);
  }
  const logDir =
    input.process === undefined
      ? join(input.installRoot, 'logs', input.slug)
      : workerLogDir(input.installRoot, input.slug, input.process);

  const chunks: LogStreamChunk[] = [];
  for (const stream of input.streams) {
    const path = join(logDir, `${stream}.log`);
    const missing = !fileExists(path);
    const content = missing ? '' : await readTail(path, { maxBytes });
    chunks.push({ stream, content, missing });
  }

  return {
    slug: input.slug,
    ...(input.process !== undefined ? { process: input.process } : {}),
    maxBytes,
    chunks,
  };
}

function fileExists(path: string): boolean {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}
