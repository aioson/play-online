// AuthServiceMonitor — the core half of the Serviços page.
//
// Covers AC-ase-02 (state, version, domain, database engine), AC-ase-03 (the
// three attention signals), AC-ase-04 (restart through the socket unit the
// installer enables — never through sudo: RULE-ase-05, RULE-ase-14, BR-ase-17)
// and AC-ase-30 (auth domain without HTTPS).

import { describe, expect, it, vi } from 'vitest';

import {
  AUTH_SERVICE_ROUTE_ID,
  AuthServiceMonitor,
  type AuthServiceMonitorOptions,
} from '../../src/auth-service/monitor.js';
import type { CaddyAdminClient, CaddyCertificate } from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';
import type { RestartTrigger, TriggerResult } from '../../src/auth-service/restart-trigger.js';
import type { ScriptRunInput, ScriptRunner } from '../../src/lifecycle/ports.js';

const PUBLIC_URL = 'https://auth.example.com';
const INTERNAL_URL = 'http://127.0.0.1:3001';

type ProbeReply = { status: number; body?: unknown } | 'unreachable';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body ?? {}), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeFetch(replies: { health?: ProbeReply; ready?: ProbeReply }) {
  const calls: string[] = [];
  const fetchLike = async (input: string | URL): Promise<Response> => {
    const url = String(input);
    calls.push(url);
    const reply = url.endsWith('/health') ? replies.health : replies.ready;
    if (reply === undefined || reply === 'unreachable') {
      throw new Error('connect ECONNREFUSED 127.0.0.1:3001');
    }
    return jsonResponse(reply.status, reply.body);
  };
  return Object.assign(fetchLike, { calls });
}

interface RunnerReply {
  exitCode?: number;
  stdout?: string;
  stderr?: string;
}

/**
 * The only systemctl the monitor runs itself are unprivileged reads:
 * `show -p ActiveEnterTimestampMonotonic --value` (before and after a restart)
 * and `is-active`. `activation` lists the instants `show` answers in order;
 * the default pair differs, as it does when the unit really cycled.
 */
function makeScripts(
  replies: { activation?: string[]; show?: RunnerReply; isActive?: RunnerReply } = {},
) {
  const calls: ScriptRunInput[] = [];
  const activations = [...(replies.activation ?? ['1000000', '2000000'])];
  const runner: ScriptRunner = {
    async run(input) {
      calls.push(input);
      if (input.args[0] === 'show') {
        const value = activations.length > 1 ? activations.shift()! : (activations[0] ?? '');
        const reply = replies.show ?? {};
        return {
          exitCode: reply.exitCode ?? 0,
          stdout: reply.stdout ?? `${value}\n`,
          stderr: reply.stderr ?? '',
          durationMs: 1,
        };
      }
      const reply = replies.isActive ?? {};
      return {
        exitCode: reply.exitCode ?? 0,
        stdout: reply.stdout ?? 'active\n',
        stderr: reply.stderr ?? '',
        durationMs: 1,
      };
    },
    async hasPackageJson() {
      return false;
    },
    async hasNpmScript() {
      return false;
    },
    async hasPrismaSchema() {
      return false;
    },
  };
  return { runner, calls };
}

/** The socket unit, faked: counts the trigger and answers what the test decides. */
function makeTrigger(
  result: TriggerResult = { ok: true, durationMs: 120 },
): RestartTrigger & { calls: number } {
  const fake = {
    calls: 0,
    async trigger() {
      fake.calls += 1;
      return result;
    },
  };
  return fake;
}

function makeAdmin(overrides: Partial<CaddyAdminClient> = {}): CaddyAdminClient {
  return {
    postRoute: vi.fn().mockResolvedValue({ routeId: AUTH_SERVICE_ROUTE_ID }),
    deleteRoute: vi.fn().mockResolvedValue(undefined),
    getRoute: vi.fn().mockResolvedValue({ '@id': AUTH_SERVICE_ROUTE_ID, handle: [] } as CaddyRoute),
    listCertificates: vi.fn().mockResolvedValue([]),
    reloadConfig: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function cert(...subjects: string[]): CaddyCertificate {
  return { subjects, notAfter: new Date('2027-01-01T00:00:00Z'), issuer: "Let's Encrypt" };
}

function buildMonitor(overrides: Partial<AuthServiceMonitorOptions> = {}): AuthServiceMonitor {
  const base: AuthServiceMonitorOptions = {
    publicUrl: PUBLIC_URL,
    internalUrl: INTERNAL_URL,
    scripts: makeScripts().runner,
    restartTrigger: makeTrigger(),
    fetch: makeFetch({
      health: { status: 200, body: { status: 'ok', version: '1.4.2' } },
      ready: {
        status: 200,
        body: { status: 'ready', version: '1.4.2', databaseProvider: 'mysql' },
      },
    }),
    caddy: { admin: makeAdmin(), certLister: async () => [cert('auth.example.com')] },
    readyTimeoutMs: 0,
    readyIntervalMs: 1,
  };
  return new AuthServiceMonitor({ ...base, ...overrides });
}

describe('AuthServiceMonitor.status — AC-ase-02', () => {
  it('reports active with the version from /health and the engine from /ready', async () => {
    const status = await buildMonitor().status();

    expect(status.state).toBe('active');
    expect(status.version).toBe('1.4.2');
    expect(status.databaseProvider).toBe('mysql');
    expect(status.publicUrl).toBe(PUBLIC_URL);
    expect(status.https).toBe(true);
    expect(status.cause).toBeNull();
  });

  it('probes the internal loopback, never the public domain', async () => {
    const fetchLike = makeFetch({
      health: { status: 200, body: { version: '1.4.2' } },
      ready: { status: 200, body: { databaseProvider: 'postgresql' } },
    });
    await buildMonitor({ fetch: fetchLike }).status();

    expect(fetchLike.calls).toEqual([
      'http://127.0.0.1:3001/health',
      'http://127.0.0.1:3001/ready',
    ]);
  });

  it('reports stopped with a cause when the service does not answer, without throwing', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({ health: 'unreachable', ready: 'unreachable' }),
    }).status();

    expect(status.state).toBe('stopped');
    expect(status.cause).toContain('ECONNREFUSED');
    expect(status.version).toBeNull();
    expect(status.databaseProvider).toBeNull();
  });

  it('reports error when the process answers but readiness fails (database down)', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({
        health: { status: 200, body: { status: 'ok', version: '1.4.2' } },
        ready: { status: 503, body: { error: 'readiness' } },
      }),
    }).status();

    expect(status.state).toBe('error');
    expect(status.version).toBe('1.4.2');
    expect(status.cause).toBe('/ready answered 503');
  });

  it('reports awaiting_setup when the Auth says the owner bootstrap has not run', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({
        health: { status: 200, body: { status: 'ok', version: '1.4.2' } },
        ready: { status: 200, body: { status: 'setup_required', databaseProvider: 'mysql' } },
      }),
    }).status();

    expect(status.state).toBe('awaiting_setup');
    expect(status.cause).toBe('setup_required');
  });

  it('never throws when Caddy itself is unreachable', async () => {
    const status = await buildMonitor({
      caddy: {
        admin: makeAdmin({
          getRoute: vi.fn().mockRejectedValue(new Error('Caddy admin unreachable')),
        }),
        certLister: async () => {
          throw new Error('Caddy admin unreachable');
        },
      },
    }).status();

    expect(status.state).toBe('active');
    expect(status.routePublished).toBeNull();
    expect(status.https).toBe(false);
  });
});

describe('AuthServiceMonitor.status — attention signals, AC-ase-03', () => {
  it('emits no signal when the service, the bindings and the certificate are fine', async () => {
    const status = await buildMonitor().status();
    expect(status.signals).toEqual([]);
  });

  it('blames the service when it is unreachable', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({ health: 'unreachable', ready: 'unreachable' }),
    }).status();

    expect(status.signals).toContainEqual({ kind: 'service_down', cause: 'service_unreachable' });
  });

  it('blames the database when the process answers but readiness fails', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({
        health: { status: 200, body: { version: '1.4.2' } },
        ready: { status: 500, body: {} },
      }),
    }).status();

    expect(status.signals).toContainEqual({ kind: 'service_down', cause: 'database_unreachable' });
  });

  it('emits binding_failed with the count and the apps behind it', async () => {
    const status = await buildMonitor({
      failedBindings: { listFailedBindings: async () => ['loja', 'crm'] },
    }).status();

    expect(status.signals).toContainEqual({
      kind: 'binding_failed',
      count: 2,
      apps: ['loja', 'crm'],
    });
  });

  it('stays quiet when the binding lookup cannot answer yet', async () => {
    const status = await buildMonitor({
      failedBindings: {
        listFailedBindings: async () => {
          // What Prisma does before migration 0019 adds App.authBindingStatus.
          throw new Error('Unknown argument `authBindingStatus`');
        },
      },
    }).status();

    expect(status.state).toBe('active');
    expect(status.signals).toEqual([]);
  });

  it('raises the three signals together when everything is wrong at once', async () => {
    const status = await buildMonitor({
      fetch: makeFetch({ health: 'unreachable', ready: 'unreachable' }),
      caddy: { admin: makeAdmin(), certLister: async () => [] },
      failedBindings: { listFailedBindings: async () => ['loja'] },
    }).status();

    expect(status.signals.map((signal) => signal.kind)).toEqual([
      'service_down',
      'binding_failed',
      'domain_insecure',
    ]);
  });
});

describe('AuthServiceMonitor.status — HTTPS verdict, AC-ase-30', () => {
  it('reports the auth domain as insecure while the certificate has not been issued', async () => {
    const status = await buildMonitor({
      caddy: { admin: makeAdmin(), certLister: async () => [cert('play.example.com')] },
    }).status();

    expect(status.https).toBe(false);
    expect(status.publicUrl).toBe(PUBLIC_URL);
    expect(status.signals).toContainEqual({
      kind: 'domain_insecure',
      cause: 'certificate_pending',
    });
  });

  it('accepts a wildcard certificate that covers the auth hostname', async () => {
    const status = await buildMonitor({
      caddy: { admin: makeAdmin(), certLister: async () => [cert('*.example.com')] },
    }).status();

    expect(status.https).toBe(true);
    expect(status.signals).toEqual([]);
  });

  it('reports no_domain and a null public URL when the Auth is loopback-only', async () => {
    const status = await buildMonitor({ publicUrl: INTERNAL_URL }).status();

    // The card derives the hostname from publicUrl, so the two must agree.
    expect(status.publicUrl).toBeNull();
    expect(status.https).toBe(false);
    expect(status.signals).toContainEqual({ kind: 'domain_insecure', cause: 'no_domain' });
  });

  it('warns about an auth domain served over plain HTTP (fallback)', async () => {
    const status = await buildMonitor({ publicUrl: 'http://auth.example.com' }).status();

    expect(status.publicUrl).toBe('http://auth.example.com');
    expect(status.https).toBe(false);
    expect(status.signals).toContainEqual({
      kind: 'domain_insecure',
      cause: 'certificate_pending',
    });
  });

  it('trusts the scheme when Caddy is not wired and no certificate can be read', async () => {
    const status = await buildMonitor({ caddy: null }).status();

    expect(status.https).toBe(true);
    expect(status.routePublished).toBeNull();
    expect(status.signals).toEqual([]);
  });
});

describe('AuthServiceMonitor.restart — AC-ase-04 / RULE-ase-14', () => {
  it('fires the socket unit the installer enabled and proves the unit cycled — never sudo', async () => {
    const scripts = makeScripts();
    const trigger = makeTrigger();
    const result = await buildMonitor({ scripts: scripts.runner, restartTrigger: trigger }).restart();

    expect(trigger.calls).toBe(1);
    expect(result).toEqual({ ok: true, state: 'active' });
    // The activation instant read before and after is the proof the restart
    // happened — QA-ASE-401 was a 200 with the unit untouched.
    expect(scripts.calls.map((call) => call.args[0])).toEqual(['show', 'show']);
    for (const call of scripts.calls) expect(call.command).toBe('systemctl');
  });

  it('only unprivileged systemctl reads reach the runner across status, restart and recover (RULE-ase-14)', async () => {
    const scripts = makeScripts();
    const monitor = buildMonitor({
      scripts: scripts.runner,
      fetch: makeFetch({ health: 'unreachable', ready: 'unreachable' }),
    });
    await monitor.restart();
    await monitor.status();
    await monitor.recover();

    expect(scripts.calls.length).toBeGreaterThan(0);
    for (const call of scripts.calls) {
      expect(call.command).toBe('systemctl');
      expect(['show', 'is-active']).toContain(call.args[0]);
      expect(call.args.at(-1)).toBe('aioson-auth.service');
      expect(call.args).not.toContain('restart');
      expect(call.args).not.toContain('sudo');
    }
  });

  it('reports restart_unavailable when the privilege path is missing and leaves the service as it was (BR-ase-17)', async () => {
    const trigger = makeTrigger({
      ok: false,
      reason: 'unavailable',
      message: '/run/aioson/auth-restart.sock: ENOENT',
    });
    const result = await buildMonitor({ restartTrigger: trigger }).restart();

    expect(result).toEqual({
      ok: false,
      state: 'active',
      reason: 'restart_unavailable',
      message: '/run/aioson/auth-restart.sock: ENOENT',
    });
  });

  it('reports unit_failed when the connection broke after the trigger fired', async () => {
    const trigger = makeTrigger({
      ok: false,
      reason: 'failed',
      message: '/run/aioson/auth-restart.sock: ECONNRESET',
    });
    const result = await buildMonitor({ restartTrigger: trigger }).restart();

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unit_failed');
    expect(result.message).toContain('ECONNRESET');
  });

  it('reports unit_failed when the trigger completed but the unit never re-entered active (QA-ASE-401)', async () => {
    const scripts = makeScripts({ activation: ['5000000', '5000000'] });
    const result = await buildMonitor({ scripts: scripts.runner }).restart();

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unit_failed');
    expect(result.message).toContain('did not restart');
    expect(result.state).toBe('active');
  });

  it('trusts the trigger where systemd cannot answer the activation read (no systemctl on a dev box)', async () => {
    const scripts = makeScripts({ show: { exitCode: 1, stderr: 'systemctl: not found' } });
    const result = await buildMonitor({ scripts: scripts.runner }).restart();

    expect(result).toEqual({ ok: true, state: 'active' });
  });

  it('falls back to systemctl is-active when /ready stays silent past the deadline', async () => {
    const scripts = makeScripts({ isActive: { exitCode: 3, stdout: 'inactive\n' } });
    const result = await buildMonitor({
      scripts: scripts.runner,
      fetch: makeFetch({ health: 'unreachable', ready: 'unreachable' }),
    }).restart();

    expect(scripts.calls.map((call) => call.args[0])).toEqual(['show', 'show', 'is-active']);
    expect(result).toEqual({ ok: true, state: 'stopped' });
  });

  it('reports error when the unit is up but readiness never returns', async () => {
    const scripts = makeScripts({ isActive: { exitCode: 0, stdout: 'active\n' } });
    const result = await buildMonitor({
      scripts: scripts.runner,
      fetch: makeFetch({
        health: { status: 200, body: { version: '1.4.2' } },
        ready: { status: 503, body: {} },
      }),
    }).restart();

    expect(result).toEqual({ ok: true, state: 'error' });
  });
});

describe('AuthServiceMonitor.recover — IF-ase-02', () => {
  it('republishes the auth route with the shape the installer owns', async () => {
    const admin = makeAdmin();
    const result = await buildMonitor({
      caddy: { admin, certLister: async () => [cert('auth.example.com')] },
    }).recover();

    expect(admin.deleteRoute).toHaveBeenCalledWith(AUTH_SERVICE_ROUTE_ID);
    expect(admin.postRoute).toHaveBeenCalledWith({
      '@id': AUTH_SERVICE_ROUTE_ID,
      match: [{ host: ['auth.example.com'] }],
      handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:3001' }] }],
    });
    expect(result).toEqual({ ok: true, state: 'active' });
  });

  it('reports caddy_unavailable when Caddy is not configured', async () => {
    const result = await buildMonitor({ caddy: null }).recover();

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('caddy_unavailable');
    expect(result.state).toBe('active');
  });

  it('reports caddy_unavailable when the admin API refuses the route', async () => {
    const admin = makeAdmin({
      postRoute: vi.fn().mockRejectedValue(new Error('Caddy admin PUT → 400: bad route')),
    });
    const result = await buildMonitor({
      caddy: { admin, certLister: async () => [cert('auth.example.com')] },
    }).recover();

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('caddy_unavailable');
    expect(result.message).toContain('bad route');
  });

  it('refuses to republish when there is no auth domain to publish', async () => {
    const admin = makeAdmin();
    const result = await buildMonitor({
      publicUrl: INTERNAL_URL,
      caddy: { admin, certLister: async () => [] },
    }).recover();

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('caddy_unavailable');
    expect(admin.postRoute).not.toHaveBeenCalled();
  });
});
