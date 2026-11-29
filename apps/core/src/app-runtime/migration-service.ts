import { join } from 'node:path';
import type { AppServices } from '../api/services.js';
import { AppRuntimeError, type RuntimeStatus } from './client.js';
import { AppEnvironmentStore } from './environment.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import { buildEcosystem, PLAY_ONLY_ENV_KEYS, readEcosystem, writeEcosystem } from '../pm2-wrapper/ecosystem-builder.js';
import { isSealedGitHubToken, sealGitHubToken } from '../lifecycle/github-token-crypto.js';

/** Trusted control-plane preparation. No app command is allowed before activate. */
export class AppIsolationService {
  private pending?: Promise<RuntimeStatus>;
  constructor(private readonly services: AppServices) {}

  async status(): Promise<RuntimeStatus> {
    return this.services.runtime?.status().catch(() => blocked()) ?? blocked();
  }

  resume(): Promise<RuntimeStatus> {
    if (this.pending) return this.pending;
    this.pending = this.prepare().finally(() => { this.pending = undefined; });
    return this.pending;
  }

  private async prepare(): Promise<RuntimeStatus> {
    const { runtime, prisma, installRoot, appDatabases } = this.services;
    if (!runtime) return blocked();
    let status = await this.status();
    if (status.operations?.length && status.operations.every((operation) => operation.recovered)) {
      status = await runtime.request<RuntimeStatus>('migration', { op: 'recover' });
    }
    if (status.ready || !status.controlReady || status.operations?.length) return status;
    const ownEnv = new AppEnvironmentStore(runtime);
    const rootEnv = (await readEnvFile(join(installRoot, '.env')))?.values ?? {};
    if (rootEnv.INTERNAL_API_SECRET) {
      for (const connection of await prisma.gitHubConnection.findMany({ select: { id: true, accessToken: true } })) {
        if (!isSealedGitHubToken(connection.accessToken)) await prisma.gitHubConnection.update({ where: { id: connection.id }, data: { accessToken: sealGitHubToken(connection.accessToken, rootEnv.INTERNAL_API_SECRET) } });
      }
    }
    let failed = false;
    for (const app of status.apps.filter((row) => row.phase === 'files_ready')) {
      try {
      await runtime.operations.forMigration(() => runtime.operations.run(app.slug, async () => {
        await appDatabases.adoptRepositoryDatabase({ slug: app.slug, actorUserId: 'system' });
        const path = join(installRoot, 'apps', app.slug, '.env');
        const env = (await ownEnv.read(path))?.values ?? {};
        if (sameCredential(env.DATABASE_URL, rootEnv.DATABASE_URL)) throw new AppRuntimeError('database_owner_recovery_required');
        for (const key of PLAY_ONLY_ENV_KEYS) if (key !== 'DATABASE_URL' && (env[key] === rootEnv[key] || key === 'PLAY_DB_ADMIN_URL')) delete env[key];
        for (const [key, value] of Object.entries(rootEnv)) if (value && /SECRET|TOKEN|PASSWORD/.test(key) && env[key] === value) delete env[key];
        await ownEnv.write({ path, values: env });
        const previous = readEcosystem(installRoot, app.slug)?.apps[0];
        const row = await prisma.app.findUniqueOrThrow({ where: { slug: app.slug }, select: { id: true, status: true, installSource: true, gitRepoUrl: true, ports: { where: { processName: 'default' }, select: { port: true } } } });
        if (app.desired === 'stopped' && row.status === 'running') await prisma.app.update({ where: { id: row.id }, data: { status: 'stopped' } });
        if (row.gitRepoUrl && await runtime.file<boolean>(app, 'exists', '.git/config')) {
          const remote = new URL(row.gitRepoUrl); remote.username = ''; remote.password = '';
          if (remote.protocol !== 'https:' || remote.hostname !== 'github.com') throw new AppRuntimeError('repository_origin_unknown');
          // Replace only control metadata; authenticated redeploy uses a new
          // private clone and never reads a hook/helper from this app tree.
          await runtime.file(app, 'write', '.git/config', { content: `[core]\n repositoryformatversion = 0\n bare = false\n[remote "origin"]\n url = ${remote.toString()}\n fetch = +refs/heads/*:refs/remotes/origin/*\n` });
          await prisma.app.update({ where: { id: row.id }, data: { gitRepoUrl: remote.toString() } });
        }
        const workers = await prisma.backgroundWorker.findMany({ where: { appId: row.id }, orderBy: { declaredOrder: 'asc' } });
        let args = previous?.args;
        if (!previous) {
          if (row.installSource !== 'github') throw new AppRuntimeError('app_preparation_failed');
          const pkg = JSON.parse(await runtime.file<string>(app, 'read', 'package.json')) as { scripts?: Record<string, string> };
          args = pkg.scripts?.start ? ['start'] : ['run', 'dev'];
        }
        const port = row.ports[0]?.port;
        if (!port) throw new AppRuntimeError('app_port_unknown');
        const ecosystem = buildEcosystem({ slug: app.slug, cwd: join(installRoot, 'apps', app.slug), script: previous?.script ?? 'npm', args, env: { ...env, PORT: String(port) }, workers: workers.map((worker) => ({ name: worker.name, command: worker.command, memory: worker.memory })) }, installRoot);
        writeEcosystem(installRoot, app.slug, ecosystem);
        await runtime.request('configure', { processes: ecosystem.apps.map((entry) => ({ name: entry.name, command: entry.script, args: entry.args ?? [], env: entry.env, maxMemory: entry.max_memory_restart })) }, app);
      }));
      await runtime.request('migration', { op: 'protect', appId: app.appId, slug: app.slug });
      } catch (error) {
        failed = true;
        const code = error instanceof AppRuntimeError ? error.code : '';
        const reason = ['database_owner_recovery_required', 'repository_origin_unknown', 'app_port_unknown'].includes(code) ? code : 'app_preparation_failed';
        await runtime.request('migration', { op: 'fail', appId: app.appId, slug: app.slug, reason });
      }
    }
    if (failed) return this.status();
    await appDatabases.narrowDatabaseGrants();
    status = await runtime.request<RuntimeStatus>('migration', { op: 'activate' });
    return status;
  }
}

function blocked(): RuntimeStatus { return { version: 1, ready: false, phase: 'unavailable', reasons: ['runtime_unavailable'], apps: [] }; }
function sameCredential(app?: string, root?: string): boolean {
  if (!app || !root) return false;
  try { const a = new URL(app); const b = new URL(root); return a.hostname === b.hostname && a.port === b.port && a.username === b.username && a.password === b.password; }
  catch { return true; }
}
