import { existsSync, readdirSync, readlinkSync } from 'node:fs';
import { join, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { PrismaClient } from '@prisma/client';

import type { AppDatabaseService } from '../app-database/app-database-service.js';
import type { AuditLogger } from '../audit/index.js';
import type { Pm2Process } from '../pm2-wrapper/client.js';
import { buildEcosystem, isReservedAppSlug, readEcosystem, rewriteEcosystemEnv, writeEcosystem } from '../pm2-wrapper/ecosystem-builder.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { ScriptRunner } from './ports.js';
import { isSealedGitHubToken, openGitHubToken, sealGitHubToken } from './github-token-crypto.js';
import { repositoryStartArgs } from './repository-install.js';
import { readEnvFile } from './runners/env-reader.js';

// SF-canal-repositorio-02 and -08 — what a correction in the code cannot reach by
// itself, because it was done to an app before the correction existed:
//   - its PM2 process keeps the Play's secrets. `pm2 restart` reuses the
//     environment of the first start, so only stop + start from a rewritten
//     ecosystem clears them.
//   - its remote keeps the owner's token in `.git/config`.
// A Repository install from before SF-canal-repositorio-07 and -11 also has its
// database under the Play's own user and password, and a process the panel left
// detached, which nothing can stop and no reboot brings back.
// An upgrade always restarts the core, on the VPS and on the release image alike,
// so the core repairs these at boot. Everything here is idempotent: the next boot
// finds nothing to do and restarts nothing.

export interface RepairDeps {
  prisma: Pick<PrismaClient, 'app' | 'gitHubConnection'>;
  /** Seals the GitHub tokens stored in the clear (SF-canal-repositorio-09). */
  rootSecret?: string;
  pm2: Pick<Pm2AppWrapper, 'describe' | 'workerProcesses' | 'applyEnv' | 'start'>;
  audit: Pick<AuditLogger, 'log'>;
  scripts: ScriptRunner;
  rootDir: string;
  appDatabases: Pick<AppDatabaseService, 'adoptRepositoryDatabase' | 'narrowDatabaseGrants'>;
  /** Test seam; production signals every process running from the directory, and says how many. */
  stopProcessesIn?: (dir: string) => Promise<number>;
}

export interface RepairResult {
  /** Apps restarted so a Play secret left their process. */
  restarted: string[];
  /** Apps whose git remote lost a credential. */
  remotesCleaned: string[];
  /** Repository apps that got a database user of their own or came under PM2. */
  adopted: string[];
  /** Apps the repair could not finish; the next boot tries again. */
  failed: string[];
  /** GitHub tokens that were still in the clear in the database. */
  tokensSealed: number;
  /** Database users whose grant reached other databases through a `_` wildcard. */
  grantsNarrowed: number;
}

export async function repairInstalledApps(deps: RepairDeps): Promise<RepairResult> {
  const result: RepairResult = { restarted: [], remotesCleaned: [], adopted: [], failed: [], tokensSealed: 0, grantsNarrowed: 0 };
  result.tokensSealed = await sealStoredTokens(deps).catch(() => 0);
  result.grantsNarrowed = await deps.appDatabases.narrowDatabaseGrants().catch(() => 0);
  const apps = await deps.prisma.app.findMany({
    select: {
      id: true,
      slug: true,
      status: true,
      version: true,
      installSource: true,
      installDir: true,
      gitRepoUrl: true,
      manifestSnapshot: true,
      ports: { select: { port: true }, where: { processName: 'default' } },
    },
  });

  for (const app of apps) {
    // Each repair on its own: one that cannot finish now must not keep the others,
    // on this app or the next, from running.
    const attempt = async (repair: () => Promise<void>): Promise<void> => {
      try {
        await repair();
      } catch {
        if (!result.failed.includes(app.slug)) result.failed.push(app.slug);
      }
    };
    const record = (metadata: Record<string, unknown>) =>
      deps.audit.log({ appSlug: app.slug, action: 'env_change', result: 'success', actorUserId: 'system', metadata: { boot_repair: true, ...metadata } });

    // A row from before these names were refused. Under its name PM2 finds every
    // process, or on the release image the Play's own: nothing here may start, stop or
    // restart it. It shows up as failed on every boot until the owner reinstalls it.
    const reserved = isReservedAppSlug(app.slug);
    if (reserved) result.failed.push(app.slug);

    if (app.installSource === 'github') {
      if (!reserved) {
        await attempt(async () => {
          const adoption = await adoptRepositoryApp(deps, app);
          if (adoption.length === 0) return;
          result.adopted.push(app.slug);
          record({ repository_adoption: adoption });
        });
      }
      await attempt(() => removeRecordedCredential(deps, app));
    }
    if (!reserved) {
      await attempt(async () => {
        const leaked = await shadowProcessEnv(deps, app.slug);
        if (leaked.length === 0) return;
        result.restarted.push(app.slug);
        record({ keys: leaked });
      });
    }
    if (app.installSource === 'github') {
      await attempt(async () => {
        if (!(await removeRemoteCredential(deps, app))) return;
        result.remotesCleaned.push(app.slug);
        record({ git_remote_credential_removed: true });
      });
    }
  }
  return result;
}

async function sealStoredTokens(deps: RepairDeps): Promise<number> {
  if (!deps.rootSecret) return 0;
  const connections = await deps.prisma.gitHubConnection.findMany({ select: { id: true, accessToken: true } });
  let sealed = 0;
  for (const connection of connections) {
    if (isSealedGitHubToken(connection.accessToken)) continue;
    await deps.prisma.gitHubConnection.update({
      where: { id: connection.id },
      data: { accessToken: sealGitHubToken(connection.accessToken, deps.rootSecret) },
    });
    sealed += 1;
  }
  return sealed;
}

/** What changed for this Repository app; nothing on the boots after the first. */
async function adoptRepositoryApp(
  deps: RepairDeps,
  app: { id: bigint; slug: string; status: string; version: string; installDir: string; ports: Array<{ port: number }> },
): Promise<string[]> {
  // An install or uninstall in progress is not ours. `pending` is an install that
  // never finished, whatever status a reboot gave it: its build may not even exist.
  if (app.status === 'installing' || app.status === 'uninstalling' || app.version === 'pending') return [];

  const changes: string[] = [];
  const { adopted: databaseAdopted } = await deps.appDatabases.adoptRepositoryDatabase({ slug: app.slug, actorUserId: 'system' });
  if (databaseAdopted) changes.push('database_user');
  const env = (await readEnvFile(join(app.installDir, '.env')).catch(() => null))?.values ?? {};

  if (readEcosystem(deps.rootDir, app.slug)) {
    // Already under PM2: the process only has to see the database's new credential.
    if (databaseAdopted) {
      const applied = await deps.pm2.applyEnv({ slug: app.slug, rootDir: deps.rootDir, env });
      if (!applied.ok) throw new Error(applied.errorMessage);
    }
    return changes;
  }

  const port = app.ports[0]?.port;
  if (!port || !existsSync(join(app.installDir, 'package.json'))) return changes;

  const stopped = await (deps.stopProcessesIn ?? stopProcessesIn)(app.installDir);
  const args = await repositoryStartArgs(app.installDir);
  changes.push('pm2');
  // 'error' is what a reboot left: PM2 did not know the app. A process still running
  // under 'stopped' is the old install's probe failing on a slow start: nobody could
  // have stopped that app, since PM2 did not know it either. It was serving, so it
  // goes on serving. Only with no process at all did it really stop.
  if (stopped === 0 && app.status !== 'running' && app.status !== 'error') {
    writeEcosystem(
      deps.rootDir,
      app.slug,
      buildEcosystem({ slug: app.slug, cwd: app.installDir, script: 'npm', args, env: { ...env, PORT: String(port) } }, deps.rootDir),
    );
    return changes;
  }
  const started = await deps.pm2.start({
    slug: app.slug,
    port,
    rootDir: deps.rootDir,
    readyTimeoutMs: 30_000,
    ecosystem: { cwd: app.installDir, script: 'npm', args, env },
  });
  await deps.prisma.app.update({
    where: { id: app.id },
    data: { status: started.ready ? 'running' : 'error', ...(started.ready ? { lastStartedAt: new Date() } : {}) },
  });
  return changes;
}

/** SF-canal-repositorio-16 — a URL recorded with a credential in it. */
async function removeRecordedCredential(deps: RepairDeps, app: { id: bigint; gitRepoUrl: string | null }): Promise<void> {
  const clean = app.gitRepoUrl ? withoutCredential(app.gitRepoUrl) : null;
  if (clean) await deps.prisma.app.update({ where: { id: app.id }, data: { gitRepoUrl: clean } });
}

/** The processes running from the directory: the detached `npm start` and its children. */
function processesIn(dir: string): number[] {
  const pids: number[] = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry) || Number(entry) === process.pid) continue;
    try {
      const cwd = readlinkSync(`/proc/${entry}/cwd`);
      if (cwd === dir || cwd.startsWith(dir + sep)) pids.push(Number(entry));
    } catch {
      // Gone, or another user's: not ours to stop.
    }
  }
  return pids;
}

async function stopProcessesIn(dir: string): Promise<number> {
  if (process.platform !== 'linux') return 0;
  const found = processesIn(dir).length;
  if (found === 0) return 0;
  const signal = (name: NodeJS.Signals) => {
    for (const pid of processesIn(dir)) {
      try {
        process.kill(pid, name);
      } catch {
        // Already gone.
      }
    }
  };
  signal('SIGTERM');
  await sleep(1_500);
  signal('SIGKILL');
  await sleep(200);
  return found;
}

/** Returns the Play-only keys that were still in the app's processes. */
async function shadowProcessEnv(deps: RepairDeps, slug: string): Promise<string[]> {
  const ecosystem = readEcosystem(deps.rootDir, slug);
  const env = ecosystem?.apps[0]?.env;
  if (!env) return [];

  const workers = await deps.pm2.workerProcesses(slug);
  const main = await deps.pm2.describe(slug);
  const running: Pm2Process[] = [main, ...workers.map((worker) => worker.process)].filter(
    (process): process is Pm2Process => process?.status === 'online',
  );
  // A key with a value in the ecosystem is the app's own, and it wins over the
  // inherited one, so only a key the ecosystem leaves empty is a leak.
  const leaked = [...new Set(running.flatMap((process) => process.playOnlyEnvKeys ?? []))]
    .filter((key) => !env[key])
    .sort();

  if (leaked.length === 0) {
    rewriteEcosystemEnv(deps.rootDir, slug, env);
    return [];
  }
  const applied = await deps.pm2.applyEnv({ slug, rootDir: deps.rootDir, env });
  if (!applied.ok) throw new Error(applied.errorMessage);
  return leaked;
}

async function removeRemoteCredential(deps: RepairDeps, app: { id: bigint; installDir: string; manifestSnapshot: unknown }): Promise<boolean> {
  const { installDir } = app;
  const current = await deps.scripts
    .run({ cwd: installDir, command: 'git', args: ['remote', 'get-url', 'origin'] })
    .catch(() => null);
  if (!current || current.exitCode !== 0) return false;

  const remote = current.stdout.trim();
  const clean = withoutCredential(remote);
  if (clean === null) return false;
  // The token in the remote says which account sees this repository. That goes on
  // record before the token goes away: the redeploy keeps using that account.
  // Never in the way of removing the token, which is what matters most here.
  await recordInstallingAccount(deps, app, remote).catch(() => undefined);
  const updated = await deps.scripts.run({
    cwd: installDir,
    command: 'git',
    args: ['remote', 'set-url', 'origin', clean],
  });
  if (updated.exitCode !== 0) throw new Error('git remote set-url failed');
  return true;
}

async function recordInstallingAccount(deps: RepairDeps, app: { id: bigint; manifestSnapshot: unknown }, remote: string): Promise<void> {
  const embedded = decodeURIComponent(new URL(remote).password);
  if (!embedded) return;
  const connections = await deps.prisma.gitHubConnection.findMany({ select: { githubLogin: true, accessToken: true } });
  const owner = connections.find((connection) => openGitHubToken(connection.accessToken, deps.rootSecret) === embedded);
  if (!owner) return;
  const snapshot = (app.manifestSnapshot ?? {}) as Record<string, unknown>;
  await deps.prisma.app.update({
    where: { id: app.id },
    data: { manifestSnapshot: { ...snapshot, githubLogin: owner.githubLogin } as object },
  });
}

/** The URL with no userinfo, or `null` when it carries none or is not an http(s) URL. */
function withoutCredential(remote: string): string | null {
  let url: URL;
  try {
    url = new URL(remote);
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(url.protocol) || (!url.username && !url.password)) return null;
  url.username = '';
  url.password = '';
  return url.toString();
}
