import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { isPlayDatabaseTarget, redactDatabaseSecrets } from '../app-database/migration-runner.js';
import type { PlayDatabaseTarget } from '../app-database/server-provisioner.js';
import type { StartInput, StartResult } from '../pm2-wrapper/wrapper.js';
import type { OperationStore } from '../operations/operation-store.js';
import { APP_LABEL, appResourceNames, DockerAppEngine, isNoSuchObject } from './app-engine.js';
import { PackageInvalidError, type AppImageBuilder, type BuildAppImageInput, type BuiltAppImage } from './app-image.js';
import type { ContainerScriptRunner } from './container-script-runner.js';
import { previousAppImage } from './image-prune.js';
import type { DockerCommandRunner } from './types.js';

export class DockerLifecycle {
  constructor(
    readonly engine: DockerAppEngine,
    private readonly docker: DockerCommandRunner,
    private readonly images: AppImageBuilder,
    private readonly scripts: ContainerScriptRunner,
    private readonly operations?: OperationStore,
  ) {}

  async build(input: Omit<BuildAppImageInput, 'tag'>, operationId?: string): Promise<BuiltAppImage> {
    try {
      const built = await this.images.build({ ...input, exposeLegacyPort: true, tag: randomUUID() });
      await this.operations?.writeBuildLog(built.log, operationId).catch(() => undefined);
      return built;
    } catch (err) {
      if (err instanceof PackageInvalidError) await this.operations?.writeBuildLog(err.buildLog, operationId).catch(() => undefined);
      throw err;
    }
  }

  async migrate(input: {
    slug: string;
    built: BuiltAppImage;
    dir: string;
    env: Record<string, string>;
    pushWithoutMigrations?: boolean;
    playTarget?: PlayDatabaseTarget | null;
  }): Promise<void> {
    if (!input.built.facts.hasPrisma) return;
    if (input.env['DATABASE_URL'] && isPlayDatabaseTarget(input.env['DATABASE_URL'], input.playTarget ?? null)) {
      throw new Error("the app's DATABASE_URL points at the Play's own database; its migrations were not run");
    }
    const push = input.pushWithoutMigrations && !existsSync(join(input.dir, 'prisma', 'migrations'));
    const command = ['npx', '--no-install', 'prisma', ...(push ? ['db', 'push', '--skip-generate'] : ['migrate', 'deploy'])];
    const result = await this.scripts.run({ slug: input.slug, image: input.built.image, command, env: input.env });
    if (result.exitCode !== 0) {
      const detail = redactDatabaseSecrets(result.stderr, input.env['DATABASE_URL']);
      throw new Error(`Prisma failed (exit=${result.exitCode}): ${detail.slice(0, 1024)}`);
    }
  }

  async removeResources(slug: string): Promise<void> {
    const filter = ['--filter', `label=${APP_LABEL}=${slug}`];
    for (const [list, remove] of [
      [['ps', '-aq'], ['rm', '--force', '--volumes']],
      [['volume', 'ls', '-q'], ['volume', 'rm']],
      [['network', 'ls', '-q'], ['network', 'rm']],
      [['image', 'ls', '-q'], ['image', 'rm', '--force']],
    ] as const) {
      const { stdout } = await this.docker.run([...list, ...filter]);
      const ids = [...new Set(stdout.trim().split(/\s+/).filter(Boolean))];
      if (!ids.length) continue;
      // A database container killed during its first initialization on a busy
      // disk takes longer than the CLI's 10 s default to go away. Giving up
      // there left its volume, with a half-initialized data directory, for the
      // next install of the same slug.
      await this.docker.run([...remove, ...ids], { timeoutMs: 60_000 }).catch((err: unknown) => {
        if (!isNoSuchObject(err)) throw err;
      });
    }
  }

  async start(built: BuiltAppImage, input: StartInput): Promise<StartResult> {
    const defaultCommand = input.ecosystem.script === 'npm' && input.ecosystem.args?.join(' ') === 'start';
    const result = await this.engine.start({
      slug: input.slug,
      image: built.image,
      port: input.port,
      env: input.ecosystem.env,
      ...(input.readyTimeoutMs === undefined ? {} : { readyTimeoutMs: input.readyTimeoutMs }),
      ...(defaultCommand ? {} : { command: [input.ecosystem.script, ...(input.ecosystem.args ?? [])] }),
    });
    return { ready: result.ready, pm2ProcessName: appResourceNames(input.slug).container, ecosystemPath: '' };
  }

  async applyEnv(slug: string, port: number, env: Record<string, string>): Promise<{ ok: boolean; ready: boolean }> {
    const { stdout } = await this.docker.run([
      'inspect', '--format', '{{json .Config.Cmd}} {{.Image}}', appResourceNames(slug).container,
    ]);
    const separator = stdout.trimEnd().lastIndexOf(' ');
    const command = JSON.parse(stdout.slice(0, separator)) as string[] | null;
    const image = stdout.slice(separator + 1).trim();
    const replacement = await this.stageReplacement(slug);
    try {
      const { ready } = await this.engine.start({ slug, port, image, env, ...(command ? { command } : {}) });
      if (!ready) throw new Error('the app did not become ready');
    } catch (err) {
      await replacement.restore();
      throw err;
    }
    await replacement.discard().catch(() => undefined);
    return { ok: true, ready: true };
  }

  /** Keep the old container intact until the replacement is healthy. */
  async stageReplacement(slug: string): Promise<{ restore(): Promise<void>; discard(): Promise<void> }> {
    const { container } = appResourceNames(slug);
    const previous = `${container}-previous-${randomUUID()}`;
    const state = await this.engine.state(slug);
    if (state !== 'missing') {
      await this.engine.stop(slug);
      try { await this.docker.run(['rename', container, previous]); }
      catch (err) {
        if (state === 'running' || state === 'starting') await this.engine.resume(slug);
        throw err;
      }
    }
    return {
      restore: async () => {
        await this.engine.remove(slug);
        if (state === 'missing') return;
        await this.docker.run(['rename', previous, container]);
        if (state === 'running' || state === 'starting') await this.engine.resume(slug);
      },
      discard: async () => {
        if (state === 'missing') return;
        try {
          const { stdout } = await this.docker.run(['inspect', '--format', '{{.Image}}', previous, container]);
          const [oldImage, newImage] = stdout.trim().split(/\s+/);
          if (oldImage && newImage && oldImage !== newImage) {
            await this.docker.run(['image', 'tag', oldImage, previousAppImage(slug)]);
          }
          await this.docker.run(['rm', previous]);
        }
        catch (err) { if (!isNoSuchObject(err)) throw err; }
      },
    };
  }
}
