import { AsyncLocalStorage } from 'node:async_hooks';
import type { AppRuntimeClient } from './client.js';
import type { AppServices } from '../api/services.js';
import { parseManifest } from '../lifecycle/manifest.js';

/** A lease spans the whole user operation, including nested lifecycle services. */
export class AppOperationGuard {
  private readonly context = new AsyncLocalStorage<Map<string, string>>();
  private readonly purpose = new AsyncLocalStorage<'mutation' | 'migration'>();
  constructor(private readonly runtime: Pick<AppRuntimeClient, 'request'>) {}
  tokenFor(slug: string): string | undefined { return this.context.getStore()?.get(slug); }

  async acquire(slug: string): Promise<string> {
    const { token } = await this.runtime.request<{ token: string }>('lease', { slug, purpose: this.purpose.getStore() ?? 'mutation', ownerPid: process.pid });
    if (typeof token !== 'string' || !token || token.length > 80) throw new Error('invalid runtime lease response');
    return token;
  }

  release(slug: string, token: string): Promise<unknown> { return this.runtime.request('release', { slug, token }); }
  forMigration<T>(execute: () => Promise<T>): Promise<T> { return this.purpose.run('migration', execute); }

  withLease<T>(slug: string, token: string, execute: () => Promise<T>): Promise<T> {
    const tokens = new Map(this.context.getStore());
    tokens.set(slug, token);
    return this.context.run(tokens, execute);
  }

  async run<T>(slug: string, execute: () => Promise<T>): Promise<T> {
    if (this.tokenFor(slug)) return execute();
    const token = await this.acquire(slug);
    return this.withLease(slug, token, async () => {
      try { return await execute(); }
      finally { await this.release(slug, token); }
    });
  }
}

type LifecycleServices = Pick<AppServices, 'pm2' | 'install' | 'uninstall' | 'restart' | 'update' | 'deploy' | 'workerSupervisor' | 'appDatabases'>;
export function protectLifecycleServices(runtime: AppRuntimeClient, services: LifecycleServices): void {
  guardMutations(runtime, services.pm2, ['start', 'restart', 'stop', 'remove', 'applyEnv', 'startWorkers', 'stopWorker']);
  guardMutations(runtime, services.install, ['install'], (input) => parseManifest((input as { manifest: string | Record<string, unknown> }).manifest).parsed.slug);
  guardMutations(runtime, services.uninstall, ['uninstall']);
  guardMutations(runtime, services.restart, ['start', 'stop', 'restart']);
  guardMutations(runtime, services.update, ['update']);
  if (services.deploy) guardMutations(runtime, services.deploy, ['deploy']);
  guardMutations(runtime, services.workerSupervisor, ['start', 'stop', 'restart', 'keepStopped', 'startWorkers', 'stopWorkers']);
  guardMutations(runtime, services.appDatabases, ['create', 'applyMigrations', 'connectExternal', 'registerUnrecorded', 'provisionForInstall', 'provisionForRepository', 'adoptRepositoryDatabase', 'removeForUninstall', 'dumpForApp']);
}

/** Keep CLI, HTTP and background callers on the same operation boundary. */
export function guardMutations(runtime: AppRuntimeClient, target: object, methods: string[], selectSlug: (input: unknown) => string = inputSlug): void {
  for (const name of methods) {
    const original = (target as Record<string, (...args: unknown[]) => Promise<unknown>>)[name];
    if (typeof original !== 'function') throw new Error(`missing lifecycle method ${name}`);
    Object.defineProperty(target, name, { configurable: true, value: (...args: unknown[]) => runtime.operations.run(selectSlug(args[0]), () => original.apply(target, args)) });
  }
}

function inputSlug(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object' && 'slug' in input && typeof input.slug === 'string') return input.slug;
  throw new Error('app operation requires a slug');
}
