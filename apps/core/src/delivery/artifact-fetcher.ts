import { createHash, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { cp, mkdir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

import type { Extractor } from '../lifecycle/ports.js';

// project-deploy-channel (CAP-pdc-staged-deploy) — how a delivery's build
// reaches the VPS.
//
// RULE-pdc-09 governs this file end to end: the artifact travels through
// aioson.com and is verified by checksum **before** being extracted, and the
// customer's VPS never receives a credential for the dev's repository. That is
// why nothing here speaks git — the Projects channel does not `git pull`.
//
// Two guarantees the pipeline leans on:
//   AC-pdc-14 — an artifact whose checksum does not match is never extracted.
//               The failure belongs to verification, not to the app.
//   AC-pdc-09 — the new version is unpacked next to the live directory and only
//               swapped in afterwards, so a failure further down the pipeline
//               can put the previous version back.

/** What a `PendingDelivery` row carries about its build. */
export interface ArtifactReference {
  deliveryId: string;
  /** Nullable in the schema: a delivery may arrive before its build does. */
  artifactUrl: string | null;
  artifactSha256: string | null;
}

export interface ArtifactFetchInput extends ArtifactReference {
  /** Where the downloaded tarball lands, outside the live install directory. */
  tarballPath: string;
  /** Where the verified artifact is unpacked. Never the live install dir. */
  stagingDir: string;
}

export type ArtifactFailureReason =
  /** The delivery has no artifact or no checksum: there is nothing to verify. */
  | 'artifact_missing'
  /** The URL is not the transport RULE-pdc-09 allows. */
  | 'artifact_url_rejected'
  | 'download_failed'
  /** The bytes are not the ones the delivery announced (AC-pdc-14). */
  | 'checksum_mismatch'
  /** Verified bytes that are not a readable package. */
  | 'extract_failed';

export interface ArtifactFetchOk {
  ok: true;
  tarballPath: string;
  stagingDir: string;
  sha256: string;
  bytes: number;
}

export interface ArtifactFetchFail {
  ok: false;
  reason: ArtifactFailureReason;
  errorMessage: string;
}

export type ArtifactFetchResult = ArtifactFetchOk | ArtifactFetchFail;

export interface ArtifactActivation {
  installDir: string;
  /** Where the version being replaced was moved to, or null on a first install. */
  previousDir: string | null;
}

export interface ArtifactWorkPaths {
  tarballPath: string;
  stagingDir: string;
}

/**
 * What the install directory owns and the artifact cannot carry: the `.env`
 * this repo writes at install time (`lifecycle/install.ts`, step 10) with the
 * app's port, database URL and JWT secret. A publication that dropped it would
 * hand the app a directory it cannot start from.
 */
export const CARRY_OVER_ENTRIES = ['.env'];

export interface ArtifactFetcherLike {
  fetch(input: ArtifactFetchInput): Promise<ArtifactFetchResult>;
  activate(input: {
    stagingDir: string;
    installDir: string;
    carryOver?: string[];
  }): Promise<ArtifactActivation>;
  restore(activation: ArtifactActivation): Promise<void>;
  discard(input: Partial<ArtifactWorkPaths> & { previousDir?: string | null }): Promise<void>;
}

export interface ArtifactFetcherDeps {
  runtime?: import('../app-runtime/client.js').AppRuntimeClient;
  extractor: Extractor;
  /** Injected for tests; production uses the global `fetch`. */
  http?: typeof fetch;
  timeoutMs?: number;
  /** Ceiling for a single artifact, so a bad URL cannot fill the VPS disk. */
  maxBytes?: number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_BYTES = 512 * 1024 * 1024;

export class ArtifactFetcher implements ArtifactFetcherLike {
  constructor(private readonly deps: ArtifactFetcherDeps) {}

  /**
   * Downloads the delivery's artifact, verifies its checksum, and only then
   * unpacks it into the staging directory. A mismatch never reaches the
   * extractor and leaves nothing behind (AC-pdc-14).
   */
  async fetch(input: ArtifactFetchInput): Promise<ArtifactFetchResult> {
    input = { ...input, tarballPath: this.privateTarball(input.tarballPath) };
    if (!input.artifactUrl || !input.artifactSha256) {
      return {
        ok: false,
        reason: 'artifact_missing',
        errorMessage: `delivery '${input.deliveryId}' carries no verifiable artifact`,
      };
    }

    const expected = input.artifactSha256.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(expected)) {
      return {
        ok: false,
        reason: 'checksum_mismatch',
        errorMessage: `delivery '${input.deliveryId}' announced a checksum that is not a sha-256 digest`,
      };
    }

    const url = parseArtifactUrl(input.artifactUrl);
    if (!url) {
      return {
        ok: false,
        reason: 'artifact_url_rejected',
        errorMessage:
          `artifact of delivery '${input.deliveryId}' is not served over https ` +
          '(RULE-pdc-09: the artifact travels through aioson.com)',
      };
    }

    let downloaded: { sha256: string; bytes: number };
    try {
      downloaded = await this.download(url, input.tarballPath);
    } catch (err) {
      await rm(input.tarballPath, { force: true }).catch(() => undefined);
      return {
        ok: false,
        reason: 'download_failed',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }

    if (!digestMatches(downloaded.sha256, expected)) {
      // The corrupted bytes go away with the verdict: nothing that failed
      // verification stays on disk to be published by a later attempt.
      await rm(input.tarballPath, { force: true }).catch(() => undefined);
      return {
        ok: false,
        reason: 'checksum_mismatch',
        errorMessage:
          `artifact checksum mismatch for delivery '${input.deliveryId}': ` +
          `announced ${expected}, received ${downloaded.sha256}`,
      };
    }

    try {
      await this.deps.extractor.extract({
        tarballPath: input.tarballPath,
        targetDir: input.stagingDir,
      });
    } catch (err) {
      await this.removeDirectory(input.stagingDir).catch(() => undefined);
      return {
        ok: false,
        reason: 'extract_failed',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }

    return {
      ok: true,
      tarballPath: input.tarballPath,
      stagingDir: input.stagingDir,
      sha256: downloaded.sha256,
      bytes: downloaded.bytes,
    };
  }

  /**
   * Puts the verified version in place by swapping directories, so the path PM2
   * runs from never changes and the version being replaced stays recoverable
   * until the pipeline reaches its outcome (AC-pdc-09).
   */
  async activate(input: {
    stagingDir: string;
    installDir: string;
    carryOver?: string[];
  }): Promise<ArtifactActivation> {
    const runtime = this.deps.runtime;
    if (runtime) {
      const live = await runtime.scope(input.installDir);
      const stage = await runtime.scope(input.stagingDir);
      if (live.app.appId !== stage.app.appId || live.path !== '.') throw new Error('artifact scope mismatch');
      const previousDir = `${input.installDir}.previous-${Date.now()}`;
      const backup = await runtime.scope(previousDir);
      await runtime.file(live.app, 'activate', stage.path, { destination: backup.path });
      const activation = { installDir: input.installDir, previousDir };
      try { await this.carryOver(previousDir, input.installDir, input.carryOver ?? CARRY_OVER_ENTRIES); }
      catch (error) { await this.restore(activation); throw error; }
      return activation;
    }
    const live = await stat(input.installDir).catch(() => null);
    let previousDir: string | null = null;

    if (live) {
      previousDir = `${input.installDir}.previous-${Date.now()}`;
      await rm(previousDir, { recursive: true, force: true });
      await rename(input.installDir, previousDir);
    }

    try {
      await rename(input.stagingDir, input.installDir);
    } catch (err) {
      // The swap is the only step that can leave the app without a directory.
      // Undo it here rather than letting the caller find an empty install dir.
      if (previousDir) await rename(previousDir, input.installDir).catch(() => undefined);
      throw err;
    }

    const activation: ArtifactActivation = { installDir: input.installDir, previousDir };

    if (previousDir) {
      try {
        await this.carryOver(previousDir, input.installDir, input.carryOver ?? CARRY_OVER_ENTRIES);
      } catch (err) {
        // An app without its `.env` is an app that will not start. Put the
        // working version back and let the caller report the failure.
        await this.restore(activation);
        throw err;
      }
    }

    return activation;
  }

  /** Puts the replaced version back where PM2 expects it. */
  async restore(activation: ArtifactActivation): Promise<void> {
    if (!activation.previousDir) return;
    if (this.deps.runtime) {
      const backup = await this.deps.runtime.scope(activation.previousDir);
      await this.deps.runtime.file(backup.app, 'restore', backup.path);
      return;
    }
    await rm(activation.installDir, { recursive: true, force: true });
    await rename(activation.previousDir, activation.installDir);
  }

  async discard(
    input: Partial<ArtifactWorkPaths> & { previousDir?: string | null },
  ): Promise<void> {
    if (input.tarballPath) await rm(this.privateTarball(input.tarballPath), { force: true }).catch(() => undefined);
    if (input.stagingDir) {
      await this.removeDirectory(input.stagingDir).catch(() => undefined);
    }
    if (input.previousDir) {
      await this.removeDirectory(input.previousDir).catch(() => undefined);
    }
  }

  /**
   * Moves across what belongs to the installation rather than to the build. The
   * artifact never overwrites what it does carry: a delivery that ships its own
   * `.env` keeps it, so the dev can change the file deliberately.
   */
  private async carryOver(previousDir: string, installDir: string, entries: string[]): Promise<void> {
    const runtime = this.deps.runtime;
    if (runtime) {
      for (const entry of entries) {
        const from = await runtime.scope(join(previousDir, entry));
        const to = await runtime.scope(join(installDir, entry));
        if (from.app.appId !== to.app.appId) throw new Error('artifact scope mismatch');
        if (await runtime.file(from.app, 'exists', from.path) && !await runtime.file(to.app, 'exists', to.path)) {
          await runtime.file(from.app, 'copy', from.path, { destination: to.path });
        }
      }
      return;
    }
    for (const entry of entries) {
      const from = join(previousDir, entry);
      const to = join(installDir, entry);
      const exists = await stat(from).catch(() => null);
      if (!exists) continue;
      const alreadyShipped = await stat(to).catch(() => null);
      if (alreadyShipped) continue;
      await cp(from, to, { recursive: true });
    }
  }

  private privateTarball(path: string): string {
    if (!this.deps.runtime) return path;
    if (resolve(dirname(path)) === resolve(join(this.deps.runtime.root, 'tarballs')) && /^delivery-[a-f0-9]{64}\.tgz$/.test(basename(path))) return path;
    return join(this.deps.runtime.root, 'tarballs', `delivery-${createHash('sha256').update(path).digest('hex')}.tgz`);
  }

  private async removeDirectory(path: string): Promise<void> {
    if (!this.deps.runtime) { await rm(path, { recursive: true, force: true }); return; }
    const scope = await this.deps.runtime.scope(path);
    await this.deps.runtime.file(scope.app, 'remove', scope.path);
  }

  private async download(url: URL, tarballPath: string): Promise<{ sha256: string; bytes: number }> {
    const http = this.deps.http ?? fetch;
    const response = await http(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(this.deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!response.ok || !response.body) {
      throw new Error(`artifact download failed: HTTP ${response.status}`);
    }

    await mkdir(dirname(tarballPath), { recursive: true });

    const hash = createHash('sha256');
    const maxBytes = this.deps.maxBytes ?? DEFAULT_MAX_BYTES;
    let bytes = 0;
    const meter = new Transform({
      transform(chunk, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > maxBytes) {
          callback(new Error(`artifact exceeds the ${maxBytes} byte limit`));
          return;
        }
        hash.update(chunk);
        callback(null, chunk);
      },
    });

    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream),
      meter,
      createWriteStream(tarballPath),
    );

    return { sha256: hash.digest('hex'), bytes };
  }
}

/**
 * Where the tarball and the staged version live while the pipeline runs: beside
 * the install directory, never inside it. The delivery identifier comes from an
 * external signal, so it is reduced to a filename-safe token before it can
 * touch a path.
 */
export function artifactWorkPaths(installDir: string, deliveryId: string): ArtifactWorkPaths {
  const token = deliveryId.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 64) || 'delivery';
  return {
    tarballPath: `${installDir}.delivery-${token}.tgz`,
    stagingDir: `${installDir}.delivery-${token}`,
  };
}

function parseArtifactUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol === 'https:') return url;
  // Plain HTTP is only tolerated against the loopback interface, which is what
  // the simulated marketplace of the dev environment serves on.
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1';
  return url.protocol === 'http:' && loopback ? url : null;
}

function digestMatches(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  if (receivedBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(receivedBuffer, expectedBuffer);
}
