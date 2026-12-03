import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createGunzip } from 'node:zlib';

import type { DockerCommandResult, DockerCommandRunner, DockerRunOptions } from './types.js';

const execFileAsync = promisify(execFile);

/** A failed `docker` call, with what it printed (never the environment it got). */
export class DockerCommandError extends Error {
  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly stdout: string,
    readonly stderr: string,
  ) {
    super(message);
    this.name = 'DockerCommandError';
  }
}

export class DockerClient implements DockerCommandRunner {
  constructor(private readonly binary = 'docker') {}

  async run(args: string[], opts: DockerRunOptions = {}): Promise<DockerCommandResult> {
    // play-desktop-vps-bridge (RULE-pdvb-03): a secret reaches a container as
    // `-e NAME` with the value in this call's environment, never in `args` —
    // `ps` and the daemon's event stream show the arguments.
    const env = opts.env ? { ...process.env, ...opts.env } : process.env;
    if (opts.input !== undefined || opts.onOutput) return this.spawn(args, opts, env);
    try {
      const result = await execFileAsync(this.binary, args, {
        encoding: 'utf8',
        timeout: opts.timeoutMs ?? 10_000,
        maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
        windowsHide: true,
        env,
      });
      return { stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
    } catch (err) {
      const failure = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      throw new DockerCommandError(
        `docker ${args[0] ?? ''} failed: ${(failure.stderr || failure.message || '').trim().slice(0, 2000)}`,
        typeof failure.code === 'number' ? failure.code : null,
        failure.stdout ?? '',
        failure.stderr ?? '',
      );
    }
  }

  async runToFile(args: string[], file: string, opts: DockerRunOptions = {}): Promise<{ bytes: number; stderr: string }> {
    const env = opts.env ? { ...process.env, ...opts.env } : process.env;
    const out = createWriteStream(file, { flags: 'wx', mode: 0o600, flush: true });
    const child = spawn(this.binary, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      if (stderr.length < 64 * 1024) stderr += chunk;
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 10 * 60_000);
    const exited = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    const written = pipeline(child.stdout, out).catch((err: unknown) => {
      child.kill('SIGKILL');
      throw err;
    });
    const [writeResult, exitResult] = await Promise.allSettled([written, exited]);
    clearTimeout(timer);
    if (writeResult.status === 'rejected') throw writeResult.reason;
    if (exitResult.status === 'rejected') throw exitResult.reason;
    const code = exitResult.value;
    if (code !== 0) throw new DockerCommandError(`docker ${args[0] ?? ''} exited ${code}: ${stderr.trim().slice(-2000)}`, code, '', stderr);
    return { bytes: out.bytesWritten, stderr };
  }

  async runFromFile(args: string[], file: string, opts: DockerRunOptions & { gzip?: boolean } = {}): Promise<DockerCommandResult> {
    const env = opts.env ? { ...process.env, ...opts.env } : process.env;
    return this.spawn(args, { ...opts, timeoutMs: opts.timeoutMs ?? 10 * 60_000 }, env, { path: file, gzip: opts.gzip });
  }

  private async spawn(args: string[], opts: DockerRunOptions, env: NodeJS.ProcessEnv, file?: { path: string; gzip?: boolean }): Promise<DockerCommandResult> {
    const child = spawn(this.binary, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const output = this.collectOutput(child, args, opts);
    if (file) {
      const input = createReadStream(file.path);
      const written = file.gzip ? pipeline(input, createGunzip(), child.stdin) : pipeline(input, child.stdin);
      const [exited, streamed] = await Promise.allSettled([output, written]);
      if (exited.status === 'rejected') throw exited.reason;
      if (streamed.status === 'rejected') throw streamed.reason;
      return exited.value;
    }
    child.stdin.on('error', () => undefined);
    child.stdin.end(opts.input);
    return output;
  }

  private collectOutput(child: ChildProcessWithoutNullStreams, args: string[], opts: DockerRunOptions): Promise<DockerCommandResult> {
    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const limit = opts.maxBuffer ?? 16 * 1024 * 1024;
      const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 10_000);
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        if (stdout.length < limit) stdout += chunk;
        opts.onOutput?.(chunk);
      });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
        if (stderr.length < limit) stderr += chunk;
        opts.onOutput?.(chunk);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new DockerCommandError(`docker ${args[0] ?? ''} could not start: ${err.message}`, null, stdout, stderr));
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        if (code === 0) resolve({ stdout, stderr });
        else reject(new DockerCommandError(
          `docker ${args[0] ?? ''} ${signal ? `was stopped (${signal})` : `exited ${code}`}: ${stderr.trim().slice(-2000)}`,
          code,
          stdout,
          stderr,
        ));
      });
    });
  }
}
