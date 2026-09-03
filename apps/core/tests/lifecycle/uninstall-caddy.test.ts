// Slice 21 — LifecycleUninstall Phase 2 wiring (Caddy unbind + cert-job abandon).

import { describe, expect, it, vi } from 'vitest';

import { LifecycleUninstall, type UninstallDeps } from '../../src/lifecycle/uninstall.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type {
  AppDomainRecord,
  CaddyProxy,
  UnbindResult,
} from '../../src/caddy/index.js';
import type { CertJobStoreLike } from '../../src/cert-jobs/prisma-adapter.js';

// --- fakes --------------------------------------------------------------

class FakePrisma {
  readonly apps = new Map<
    bigint,
    { id: bigint; slug: string; status: string; installDir: string }
  >();

  constructor() {
    this.apps.set(10n, {
      id: 10n,
      slug: 'demo',
      status: 'running',
      installDir: '/tmp/play-online-uninstall-caddy-test',
    });
  }

  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug?: string } }) => {
      for (const row of this.apps.values()) {
        if (row.slug === where.slug) {
          return { id: row.id, installDir: row.installDir };
        }
      }
      return null;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: { status?: string } }) => {
      const row = this.apps.get(where.id);
      if (row && data.status) row.status = data.status;
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.apps.delete(where.id);
    }),
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  readonly events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function makePm2(): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
  };
}

interface FakeCaddyHandle {
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
  unbindCalls: Array<{ slug: string; hostname: string }>;
  abandonCalls: Array<{ appDomainId: bigint; reason: string }>;
}

function makeFakeCaddy(opts: {
  domains?: Array<Partial<AppDomainRecord> & { id: bigint; hostname: string }>;
  unbindResult?: UnbindResult;
  statusThrows?: unknown;
} = {}): FakeCaddyHandle {
  const unbindCalls: FakeCaddyHandle['unbindCalls'] = [];
  const abandonCalls: FakeCaddyHandle['abandonCalls'] = [];
  const domains = (opts.domains ?? []).map(
    (d) =>
      ({
        appId: 10n,
        scheme: 'https',
        caddyRouteId: 'rt',
        certStatus: 'issued',
        certIssuer: null,
        certChallenge: null,
        lastRenewAt: null,
        expiresAt: null,
        boundAt: new Date(),
        removedAt: null,
        updatedAt: new Date(),
        ...d,
      }) as AppDomainRecord,
  );
  const proxy: Partial<CaddyProxy> = {
    status: vi.fn(async () => {
      if (opts.statusThrows) throw opts.statusThrows;
      return domains;
    }),
    unbind: vi.fn(async (input) => {
      unbindCalls.push({ slug: input.slug, hostname: input.hostname });
      return opts.unbindResult ?? { ok: true, appDomainId: 100n };
    }),
  };
  const certJobStore: Partial<CertJobStoreLike> = {
    abandonByDomain: vi.fn(async (appDomainId, reason) => {
      abandonCalls.push({ appDomainId, reason });
      return 1;
    }),
  };
  return {
    proxy: proxy as CaddyProxy,
    certJobStore: certJobStore as CertJobStoreLike,
    unbindCalls,
    abandonCalls,
  };
}

function makeDeps(overrides: { caddy?: FakeCaddyHandle } = {}) {
  const prisma = new FakePrisma();
  const auditAdapter = new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2 = new Pm2AppWrapper({ client: makePm2() });
  const deps: UninstallDeps = {
    prisma: prisma as unknown as UninstallDeps['prisma'],
    pm2,
    audit,
  };
  if (overrides.caddy) {
    deps.caddy = {
      proxy: overrides.caddy.proxy,
      certJobStore: overrides.caddy.certJobStore,
    };
  }
  return { deps, prisma, auditAdapter };
}

// --- tests --------------------------------------------------------------

describe('LifecycleUninstall — Phase 2 wiring (caddy + cert-jobs)', () => {
  it('without caddy deps: Phase-1 behavior intact (no caddy steps in ranSteps)', async () => {
    const { deps } = makeDeps();
    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ranSteps).not.toContain('caddy_unbind');
    expect(result.ranSteps).not.toContain('cert_jobs_abandoned');
    expect(result.ranSteps).toContain('apps_row_deleted');
  });

  it('with caddy + 2 active domains: unbinds both + abandons cert jobs for each', async () => {
    const caddy = makeFakeCaddy({
      domains: [
        { id: 100n, hostname: 'demo.example.com' },
        { id: 101n, hostname: 'www.example.com' },
      ],
    });
    const { deps } = makeDeps({ caddy });
    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(caddy.unbindCalls).toEqual([
      { slug: 'demo', hostname: 'demo.example.com' },
      { slug: 'demo', hostname: 'www.example.com' },
    ]);
    expect(caddy.abandonCalls).toEqual([
      { appDomainId: 100n, reason: 'app uninstalled' },
      { appDomainId: 101n, reason: 'app uninstalled' },
    ]);
    expect(result.ranSteps).toContain('caddy_unbind');
    expect(result.ranSteps).toContain('cert_jobs_abandoned');
  });

  it('with caddy + no active domains: caddy_unbind step still ran (vacuously)', async () => {
    const caddy = makeFakeCaddy({ domains: [] });
    const { deps } = makeDeps({ caddy });
    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(caddy.unbindCalls).toHaveLength(0);
    expect(caddy.abandonCalls).toHaveLength(0);
    expect(result.ranSteps).toContain('caddy_unbind');
    expect(result.ranSteps).toContain('cert_jobs_abandoned');
  });

  it('unbind failure on one domain is captured as partial; DB delete still proceeds', async () => {
    const caddy = makeFakeCaddy({
      domains: [{ id: 100n, hostname: 'demo.example.com' }],
      unbindResult: {
        ok: false,
        reason: 'caddy_unreachable',
        errorMessage: 'ECONNREFUSED',
      },
    });
    const { deps, prisma } = makeDeps({ caddy });
    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.partialFailures.some((f) => f.step === 'caddy_unbind')).toBe(true);
    // DB row still deleted.
    expect(prisma.apps.size).toBe(0);
    expect(result.ranSteps).toContain('apps_row_deleted');
  });

  it('proxy.status throw is captured as partial; uninstall continues', async () => {
    const caddy = makeFakeCaddy({ statusThrows: new Error('caddy down') });
    const { deps, prisma } = makeDeps({ caddy });
    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.partialFailures.some((f) => f.step === 'caddy_unbind')).toBe(true);
    expect(prisma.apps.size).toBe(0);
  });
});
