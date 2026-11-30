import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { promisify } from 'node:util';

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

  runToFile(args: string[], file: string, opts: DockerRunOptions = {}): Promise<{ bytes: number; stderr: string }> {
    const env = opts.env ? { ...process.env, ...opts.env } : process.env;
    return new Promise((resolve, reject) => {
      const out = createWriteStream(file, { mode: 0o600 });
      const child = spawn(this.binary, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let bytes = 0;
      let stderr = '';
      let writeError: Error | null = null;
      const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 10 * 60_000);
      out.on('error', (err) => {
        writeError = err;
        child.kill('SIGKILL');
      });
      child.stdout.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
      });
      child.stdout.pipe(out);
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
        if (stderr.length < 64 * 1024) stderr += chunk;
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new DockerCommandError(`docker ${args[0] ?? ''} could not start: ${err.message}`, null, '', stderr));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        out.end(() => {
          if (writeError) reject(writeError);
          else if (code === 0) resolve({ bytes, stderr });
          else reject(new DockerCommandError(`docker ${args[0] ?? ''} exited ${code}: ${stderr.trim().slice(-2000)}`, code, '', stderr));
        });
      });
    });
  }

  private spawn(args: string[], opts: DockerRunOptions, env: NodeJS.ProcessEnv): Promise<DockerCommandResult> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binary, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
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
      if (opts.input !== undefined) child.stdin.end(opts.input);
      else child.stdin.end();
    });
  }
}
