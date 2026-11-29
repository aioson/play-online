import type { PoolKind } from '../port-allocator/pools.js';

// Ports for the install orchestrator. Each side-effect that touches the
// filesystem, the network, or a child process is behind a contract so the
// orchestrator stays unit-testable and the real impls can evolve (or be
// swapped — e.g., the marketplace downloader gets its own slice in Phase 5).

export interface PortAllocatorLike {
  allocate(input: {
    pool: PoolKind;
    appId: bigint;
    processName?: string;
  }): Promise<{ port: number; appPortId: bigint }>;
}

export interface DownloadInput {
  /** Marketplace slug OR absolute URL OR local tarball path. */
  source: string;
  /** Where to drop the downloaded tarball. */
  tarballPath: string;
}

export interface DownloadResult {
  /** Path to the downloaded tarball (== `tarballPath` for non-local sources). */
  tarballPath: string;
  /** SHA-256 of the tarball content, as a hex string. */
  sha256: string;
  /** Bytes downloaded. 0 when the source was already local. */
  bytes: number;
}

export interface Downloader {
  download(input: DownloadInput): Promise<DownloadResult>;
}

export interface ExtractInput {
  tarballPath: string;
  /** Where the extracted contents must live (= install_dir). */
  targetDir: string;
}

export interface Extractor {
  extract(input: ExtractInput): Promise<void>;
}

export interface ScriptRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface ScriptRunInput {
  cwd: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  timeoutMs?: number;
}

export interface ScriptRunner {
  run(input: ScriptRunInput): Promise<ScriptRunResult>;
  /** Returns true when `package.json` exists at `cwd` (gates `npm ci` — apps may have deps but no `start` script). */
  hasPackageJson(cwd: string): Promise<boolean>;
  /** Returns true when the given npm script is present in package.json (used to skip optional steps like `build`). */
  hasNpmScript(cwd: string, scriptName: string): Promise<boolean>;
  /** Returns true when prisma/schema.prisma exists (used to skip migrate when no schema). */
  hasPrismaSchema(cwd: string): Promise<boolean>;
}

export interface EnvWriteInput {
  path: string;
  values: Record<string, string>;
}

export interface EnvWriter {
  write(input: EnvWriteInput): Promise<void>;
  read?(path: string): Promise<import('./runners/env-reader.js').ParsedEnv | null>;
}
