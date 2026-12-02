import { connect, type Socket } from 'node:net';
import { randomUUID, createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { Pm2ProcessEvent } from '../pm2-wrapper/client.js';
import { AppOperationGuard } from './operation-guard.js';

export interface RuntimeApp { appId: string; slug: string }
export interface RuntimeStatus { version: number; ready: boolean; controlReady?: boolean; historicalExposure?: string; phase: string; reasons: string[]; apps: Array<RuntimeApp & { uid?: number; gid?: number; phase?: string; desired?: string; reason?: string }>; operations?: Array<{ slug: string; purpose: string; jobs: number; recovered: boolean }> }
export interface RuntimeFrame { type: string; data?: unknown; code?: string }
export type AppResolver = (slug: string) => Promise<RuntimeApp | null>;

export class AppRuntimeError extends Error {
  constructor(readonly code: string) {
    super(code === 'app_busy'
      ? 'O app está ocupado com outra operação. Aguarde a conclusão e tente novamente. (app_busy)'
      : ['runtime_not_ready', 'operation_recovery_required'].includes(code)
        ? `A proteção dos apps está pendente. Consulte o status de isolamento e tente novamente após a recuperação. (${code})`
        : `app runtime: ${code}`);
    this.name = 'AppRuntimeError';
  }
}

const MAX_FRAME = 1024 * 1024;
const MAX_OUTPUT = 16 * 1024 * 1024;

export class AppRuntimeClient {
  readonly operations = new AppOperationGuard(this);
  readonly root: string;
  readonly socketPath: string;
  private readonly prepared = new Set<string>();

  constructor(opts: { root: string; socketPath?: string; resolveApp: AppResolver }) {
    this.root = resolve(opts.root);
    this.socketPath = opts.socketPath ?? '/run/aioson/app-runtime.sock';
    this.resolveApp = opts.resolveApp;
  }

  private readonly resolveApp: AppResolver;

  async app(slug: string): Promise<RuntimeApp> {
    const app = await this.resolveApp(slug);
    if (!app || app.slug !== slug || !/^[1-9][0-9]*$/.test(app.appId)) throw new AppRuntimeError('unknown_app');
    return app;
  }

  async scope(path: string): Promise<{ app: RuntimeApp; path: string }> {
    const location = relative(join(this.root, 'apps'), resolve(path));
    if (!location || location.startsWith('..') || resolve(location) === location) throw new AppRuntimeError('invalid_path');
    const parts = location.split(sep);
    const name = parts.shift()!;
    try { return { app: await this.app(name), path: parts.join('/') || '.' }; }
    catch (error) {
      if (!(error instanceof AppRuntimeError) || error.code !== 'unknown_app') throw error;
      const alias = /^(.+)\.(backup|delivery-[A-Za-z0-9._-]+|previous-[0-9]+)$/.exec(name);
      if (!alias) throw error;
      return { app: await this.app(alias[1]!), path: ['.runtime-work', alias[2]!, ...parts].join('/') };
    }
  }

  async prepare(app: RuntimeApp): Promise<void> {
    if (this.prepared.has(app.appId)) return;
    await this.request('prepare', {}, app);
    this.prepared.add(app.appId);
  }

  status(): Promise<RuntimeStatus> { return this.request('status'); }

  async file<T>(app: RuntimeApp, op: string, path: string, extras: Record<string, unknown> = {}): Promise<T> {
    if (!['read', 'exists', 'list', 'stat'].includes(op) && !this.operations.tokenFor(app.slug)) {
      return this.operations.run(app.slug, () => this.file<T>(app, op, path, extras));
    }
    await this.prepare(app);
    return this.request('files', { op, path, ...extras }, app);
  }

  async upload(app: RuntimeApp, file: string): Promise<string> {
    await this.prepare(app);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const size = (await stat(file)).size;
    const upload = await this.request<{ token: string; path: string }>('upload', { size, sha256: hash.digest('hex') }, app);
    if (relative(join(this.root, '.runtime-inbox'), upload.path) !== upload.token) throw new AppRuntimeError('invalid_upload');
    await copyFile(file, upload.path);
    return upload.token;
  }

  request<T = unknown>(action: string, data: Record<string, unknown> = {}, app?: RuntimeApp, opts: { timeoutMs?: number; onFrame?: (frame: RuntimeFrame) => void; lease?: string } = {}): Promise<T> {
    if (app && !opts.lease && !this.operations.tokenFor(app.slug) && ['prepare', 'run', 'configure', 'start', 'stop', 'restart', 'remove', 'remove_process', 'purge', 'upload', 'extract'].includes(action)) {
      return this.operations.run(app.slug, () => this.request<T>(action, data, app, opts));
    }
    const lease = opts.lease ?? (app ? this.operations.tokenFor(app.slug) : undefined);
    // Scope with the identity only: callers may pass a status row, whose
    // uid/gid/phase fields the broker refuses as unknown (invalid_field).
    const scope = app ? { appId: app.appId, slug: app.slug } : {};
    const request = JSON.stringify({ version: 1, id: randomUUID(), action, ...scope, data, ...(lease ? { lease } : {}) });
    if (Buffer.byteLength(request) + 1 > MAX_FRAME) return Promise.reject(new AppRuntimeError('request_too_large'));
    return new Promise((resolve, reject) => {
      const socket = connect({ path: this.socketPath });
      let buffer = Buffer.alloc(0);
      const resultChunks: Buffer[] = [];
      let resultBytes = 0;
      let settled = false;
      const fail = (code: string) => { if (settled) return; settled = true; socket.destroy(); reject(new AppRuntimeError(code)); };
      const accept = (frame: RuntimeFrame) => {
        if (frame.type === 'error') { fail(frame.code ?? 'operation_failed'); return; }
        if (frame.type === 'result') { settled = true; socket.end(); resolve(frame.data as T); return; }
        if (frame.type === 'result_chunk' && typeof frame.data === 'string') {
          const chunk = Buffer.from(frame.data, 'base64');
          resultBytes += chunk.length;
          if (resultBytes > MAX_OUTPUT) { fail('response_too_large'); return; }
          resultChunks.push(chunk);
          return;
        }
        if (frame.type === 'result_end') {
          accept(JSON.parse(Buffer.concat(resultChunks).toString('utf8')) as RuntimeFrame);
          return;
        }
        opts.onFrame?.(frame);
      };
      socket.setTimeout(opts.timeoutMs ?? 10000, () => fail('timeout'));
      socket.once('connect', () => socket.write(request + '\n'));
      socket.on('data', (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        try {
          let newline: number;
          while ((newline = buffer.indexOf(10)) >= 0) {
            if (newline > MAX_FRAME) { fail('response_too_large'); return; }
            const frame = JSON.parse(buffer.subarray(0, newline).toString('utf8')) as RuntimeFrame;
            buffer = buffer.subarray(newline + 1);
            accept(frame);
          }
          if (buffer.length > MAX_FRAME) fail('response_too_large');
        } catch { fail('invalid_response'); }
      });
      socket.once('error', () => fail('unavailable'));
      socket.once('end', () => { if (!settled) fail('incomplete_response'); });
    });
  }

  subscribe(listener: (event: Pm2ProcessEvent) => void): () => void {
    let closed = false;
    let socket: Socket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      if (closed) return;
      socket = connect({ path: this.socketPath });
      let buffer = '';
      socket.once('connect', () => socket!.write(JSON.stringify({ version: 1, id: randomUUID(), action: 'events', data: {} }) + '\n'));
      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        if (Buffer.byteLength(buffer) > MAX_FRAME) { socket!.destroy(); return; }
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          try { const frame = JSON.parse(line) as RuntimeFrame; if (frame.type === 'event') listener(frame.data as Pm2ProcessEvent); } catch { socket!.destroy(); }
        }
      });
      socket.on('error', () => undefined);
      socket.once('close', () => { if (!closed) { retry = setTimeout(open, 1000); retry.unref(); } });
    };
    open();
    return () => { closed = true; if (retry) clearTimeout(retry); socket?.destroy(); };
  }
}
