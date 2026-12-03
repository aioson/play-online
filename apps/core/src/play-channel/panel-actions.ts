import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { AppsView } from './apps-view.js';
import type { PlayChannel } from './publish.js';
import { PlayChannelRefusal } from './publish.js';
import { AppNotFoundError } from './apps-view.js';
import type { AppRemoval } from './remove.js';
import type { LifecycleUninstall, UninstallInput, UninstallResult } from '../lifecycle/uninstall.js';
import type { AppWorkerControl } from '../lifecycle/restart.js';
import type { DockerLifecycle } from '../docker/lifecycle.js';
import type { OperationStore } from '../operations/operation-store.js';

// play-desktop-vps-bridge (CAP-pdvb-engine, AC-pdvb-22, AC-pdvb-34,
// RULE-pdvb-07) — on a VPS of the Play, an app "Do Play" runs in a container,
// not in PM2. The panel still starts, stops and restarts it, and saves its
// variables, through the same core calls it uses for every app; here those
// calls reach the Docker engine for an app "Do Play" and stay as they were
// for the others.

type Action = 'start' | 'stop' | 'restart';
type Lifecycle = (input: { slug: string; actorUserId: string }) => Promise<{ ok: boolean; slug: string; errorMessage?: string }>;
type ApplyEnv = (input: { slug: string; env: Record<string, string> }) => Promise<{ ok: boolean; ready?: boolean; errorMessage?: string }>;

export interface PlayPanelActionDeps {
  prisma: PrismaClient;
  audit: AuditLogger;
  apps: Pick<AppsView, 'action'>;
  channel: Pick<PlayChannel, 'applyEnv'>;
  removal?: Pick<AppRemoval, 'remove'>;
  dockerLifecycle?: Pick<DockerLifecycle, 'applyEnv'>;
  workers?: AppWorkerControl;
  operations?: Pick<OperationStore, 'runAppAction'>;
  clearCrash: (slug: string) => Promise<void>;
}

export function routePlayAppsToEngine(
  deps: PlayPanelActionDeps,
  targets: { restart: object; pm2: object; uninstall?: LifecycleUninstall },
): void {
  const isPlay = async (slug: string) =>
    (await deps.prisma.app.findUnique({ where: { slug }, select: { installSource: true } }))?.installSource === 'play';

  const removal = deps.removal;
  if (removal && targets.uninstall) {
    const original = method<LifecycleUninstall['uninstall']>(targets.uninstall, 'uninstall');
    replace(targets.uninstall, 'uninstall', async (input: UninstallInput): Promise<UninstallResult> => {
      if (!deps.dockerLifecycle && !(await isPlay(input.slug))) return original(input);
      try {
        const result = deps.dockerLifecycle
          ? await removal.remove(input.slug, input.actorUserId, { panel: true })
          : await removal.remove(input.slug, input.actorUserId);
        return { ...result, ok: true, slug: input.slug, ranSteps: ['apps_row_deleted'], partialFailures: [] };
      } catch (err) {
        if (err instanceof AppNotFoundError) return { ok: false, slug: input.slug, reason: 'app_not_found' };
        if (err instanceof PlayChannelRefusal) return {
          ok: false, slug: input.slug, reason: 'docker_remove_failed', errorMessage: err.detail,
          ...(err.code === 'disk_low' ? { dumpCause: 'disk_full' } : {}),
        };
        throw err;
      }
    });
  }

  for (const action of ['start', 'stop', 'restart'] as const) {
    const original = method<Lifecycle>(targets.restart, action);
    replace(targets.restart, action, async (input: { slug: string; actorUserId: string }) => {
      if (!deps.dockerLifecycle && !(await isPlay(input.slug))) return original(input);
      return runAction(deps, action, input);
    });
  }

  const applyEnv = method<ApplyEnv>(targets.pm2, 'applyEnv');
  replace(targets.pm2, 'applyEnv', async (input: { slug: string; env: Record<string, string> }) => {
    const work = async () => {
      if (await isPlay(input.slug)) return await deps.channel.applyEnv(input.slug, input.env);
      if (!deps.dockerLifecycle) return applyEnv(input);
      const port = await deps.prisma.appPort.findFirst({ where: { app: { slug: input.slug }, processName: 'default' }, select: { port: true } });
      if (!port) return { ok: false, errorMessage: 'the app has no port' };
      const result = await deps.dockerLifecycle.applyEnv(input.slug, port.port, input.env);
      if (result.ready) await deps.workers?.startWorkers(input.slug);
      return result;
    };
    try {
      return await (deps.operations ? deps.operations.runAppAction(input.slug, work) : work());
    } catch (err) {
      return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) };
    }
  });
}

async function runAction(deps: PlayPanelActionDeps, action: Action, input: { slug: string; actorUserId: string }) {
  const app = await deps.prisma.app.findUnique({ where: { slug: input.slug }, select: { id: true } });
  try {
    await deps.apps.action(input.slug, action, deps.clearCrash);
    deps.audit.log({ appId: app?.id ?? null, appSlug: input.slug, action, actorUserId: input.actorUserId, result: 'success', metadata: { engine: 'docker' } });
    return { ok: true, slug: input.slug };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    deps.audit.log({ appId: app?.id ?? null, appSlug: input.slug, action, actorUserId: input.actorUserId, result: 'fail', errorMessage, metadata: { engine: 'docker' } });
    return { ok: false, slug: input.slug, errorMessage };
  }
}

function method<T>(target: object, name: string): T {
  const original = (target as Record<string, unknown>)[name];
  if (typeof original !== 'function') throw new Error(`missing lifecycle method ${name}`);
  return (original as (...args: unknown[]) => unknown).bind(target) as T;
}

function replace(target: object, name: string, value: unknown): void {
  Object.defineProperty(target, name, { configurable: true, value });
}
