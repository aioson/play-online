import { dirname, basename, resolve, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import type { Pm2ClientLike, Pm2Process, Pm2ProcessEventListener, Pm2StartOptions } from '../pm2-wrapper/client.js';
import { AppRuntimeClient, AppRuntimeError, type RuntimeApp } from './client.js';

interface ProcessConfig { name: string; script: string; args?: string[]; env?: Record<string, string>; max_memory_restart?: string }

/** Public PM2 contract; the privileged daemon is never exposed to the core. */
export class AppRuntimePm2Client implements Pm2ClientLike {
  private readonly unsubscribers = new Set<() => void>();
  constructor(readonly runtime: AppRuntimeClient) {}
  async connect(): Promise<void> { /* Status remains available while isolation is blocked. */ }
  disconnect(): void { for (const off of this.unsubscribers) off(); this.unsubscribers.clear(); }

  async startEcosystem(opts: Pm2StartOptions): Promise<void> {
    if (resolve(dirname(opts.config)) !== resolve(join(this.runtime.root, 'ecosystem'))) throw new AppRuntimeError('invalid_ecosystem_path');
    const slug = basename(opts.config).replace(/\.config\.js$/, '');
    const app = await this.runtime.app(slug);
    await this.runtime.prepare(app);
    // Existing ecosystems contain a JSON literal, not executable configuration.
    const text = await readFile(opts.config, 'utf8');
    const start = text.indexOf('module.exports =');
    if (start < 0) throw new AppRuntimeError('invalid_ecosystem');
    const value = JSON.parse(text.slice(start + 'module.exports ='.length).trim().replace(/;\s*$/, '')) as { apps: ProcessConfig[] };
    await this.runtime.request('configure', { processes: value.apps.map((entry) => ({ name: entry.name, command: entry.script, args: entry.args ?? [], env: entry.env ?? {}, maxMemory: entry.max_memory_restart ?? '512M' })) }, app);
    await this.runtime.request('start', opts.only?.length ? { names: opts.only } : {}, app);
  }

  private async target(identifier: string): Promise<RuntimeApp> {
    if (identifier === 'all' || identifier === 'default') throw new AppRuntimeError('invalid_process_name');
    try { return await this.runtime.app(identifier); }
    catch (error) {
      const separator = identifier.indexOf('.worker.');
      if (separator <= 0) throw error;
      return this.runtime.app(identifier.slice(0, separator));
    }
  }

  async stop(identifier: string): Promise<void> { await this.runtime.request('stop', { name: identifier }, await this.target(identifier)); }
  async restart(identifier: string): Promise<void> { await this.runtime.request('restart', { name: identifier }, await this.target(identifier)); }
  async delete(identifier: string): Promise<void> {
    const app = await this.target(identifier);
    if (identifier !== app.slug) {
      await this.runtime.request('remove_process', { name: identifier }, app);
      return;
    }
    await this.runtime.request('remove', {}, app);
  }
  async describe(identifier: string): Promise<Pm2Process | null> { return this.runtime.request('describe', { name: identifier }, await this.target(identifier)); }
  list(): Promise<Pm2Process[]> { return this.runtime.request('list'); }
  async dump(): Promise<void> { await this.runtime.request('dump'); }
  async onProcessEvent(listener: Pm2ProcessEventListener): Promise<() => void> {
    const off = this.runtime.subscribe(listener);
    this.unsubscribers.add(off);
    return () => { this.unsubscribers.delete(off); off(); };
  }
}
