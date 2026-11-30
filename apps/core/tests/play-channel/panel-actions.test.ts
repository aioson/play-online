import { describe, expect, it } from 'vitest';

import { routePlayAppsToEngine } from '../../src/play-channel/panel-actions.js';

// CAP-pdvb-engine (AC-pdvb-22, AC-pdvb-34, RULE-pdvb-07) — on a VPS of the
// Play the panel's start, stop, restart and saved variables of an app "Do
// Play" reach the Docker engine; every other app keeps the PM2 path.

function setup(opts: { source?: string; actionFails?: boolean } = {}) {
  const calls: string[] = [];
  const audits: Array<Record<string, unknown>> = [];
  const restart = {
    start: async (input: { slug: string }) => { calls.push(`pm2 start ${input.slug}`); return { ok: true, slug: input.slug }; },
    stop: async (input: { slug: string }) => { calls.push(`pm2 stop ${input.slug}`); return { ok: true, slug: input.slug }; },
    restart: async (input: { slug: string }) => { calls.push(`pm2 restart ${input.slug}`); return { ok: true, slug: input.slug }; },
  };
  const pm2 = {
    applyEnv: async (input: { slug: string; rootDir: string }) => { calls.push(`pm2 applyEnv ${input.slug} ${input.rootDir}`); return { ok: true, ready: true }; },
  };
  routePlayAppsToEngine({
    prisma: { app: { findUnique: async () => ({ id: 7n, installSource: opts.source ?? 'play' }) } } as never,
    audit: { log: (entry: Record<string, unknown>) => audits.push(entry) } as never,
    apps: {
      action: async (slug: string, action: string, clearCrash?: (slug: string) => Promise<void>) => {
        if (opts.actionFails) throw new Error('docker stop exited 1');
        if (action !== 'stop') await clearCrash?.(slug);
        calls.push(`docker ${action} ${slug}`);
        return 'running';
      },
    },
    channel: { applyEnv: async (slug: string, env: Record<string, string>) => { calls.push(`docker env ${slug} ${Object.keys(env).join(',')}`); return { ok: true, ready: true }; } },
    clearCrash: async (slug: string) => { calls.push(`clear ${slug}`); },
  }, { restart, pm2 });
  return { restart, pm2, calls, audits };
}

describe('AC-pdvb-34 the panel acts on an app "Do Play" through the Docker engine', () => {
  it('AC-pdvb-22 start, stop and restart reach the engine, clear a crash mark and are audited', async () => {
    const s = setup();
    for (const action of ['start', 'stop', 'restart'] as const) {
      expect(await s.restart[action]({ slug: 'loja', actorUserId: 'usr_1' } as never)).toEqual({ ok: true, slug: 'loja' });
    }
    expect(s.calls).toEqual(['clear loja', 'docker start loja', 'docker stop loja', 'clear loja', 'docker restart loja']);
    expect(s.audits.map((a) => `${a['action']}:${a['result']}`)).toEqual(['start:success', 'stop:success', 'restart:success']);
  });

  it('AC-pdvb-22 an engine failure answers ok false with the reason, audited as fail', async () => {
    const s = setup({ actionFails: true });
    expect(await s.restart.stop({ slug: 'loja', actorUserId: 'u' } as never)).toEqual({ ok: false, slug: 'loja', errorMessage: 'docker stop exited 1' });
    expect(s.audits).toEqual([expect.objectContaining({ action: 'stop', result: 'fail', errorMessage: 'docker stop exited 1' })]);
  });

  it('AC-pdvb-34 RULE-pdvb-07 saved variables recreate the container instead of rewriting a PM2 ecosystem', async () => {
    const s = setup();
    expect(await s.pm2.applyEnv({ slug: 'loja', rootDir: '/opt', env: { STRIPE_KEY: 'x' } } as never)).toEqual({ ok: true, ready: true });
    expect(s.calls).toEqual(['docker env loja STRIPE_KEY']);
  });

  it('an app of the Catalog or the Repository keeps the PM2 path, with its own input', async () => {
    const s = setup({ source: 'marketplace' });
    await s.restart.restart({ slug: 'blog', actorUserId: 'u' } as never);
    await s.pm2.applyEnv({ slug: 'blog', rootDir: '/opt', env: {} } as never);
    expect(s.calls).toEqual(['pm2 restart blog', 'pm2 applyEnv blog /opt']);
    expect(s.audits).toEqual([]);
  });
});
