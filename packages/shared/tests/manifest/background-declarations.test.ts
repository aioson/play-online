import { describe, expect, it } from 'vitest';

import {
  RUNTIME_WORKER_NAME,
  parseBackgroundDeclarations,
  validateManifest,
} from '../../src/manifest/index.js';

const BASE_V21 = {
  slug: 'bg-probe',
  version: '0.1.0',
  name: 'Background probe',
  manifest_schema_version: '2.1',
  targets: ['vps'],
};

function errorsOf(raw: Record<string, unknown>, version = '2.1'): string[] {
  const result = parseBackgroundDeclarations(raw, version);
  if (result.ok) throw new Error('expected a refusal');
  return result.errors;
}

describe('parseBackgroundDeclarations — schedules (AC-pv-24)', () => {
  it('accepts a cron and an every schedule and applies the engine defaults', () => {
    const result = parseBackgroundDeclarations(
      {
        schedules: [
          { name: 'tick', route: '/api/cron/tick', every: '1m' },
          {
            name: 'nightly',
            route: '/api/cron/nightly',
            cron: '0  3 * * *',
            timezone: 'UTC',
            method: 'GET',
            timeout: 900,
            missed: 'skip',
            overlap: 'queue',
          },
        ],
      },
      '2.1',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.declarations.schedules).toEqual([
      {
        name: 'tick',
        route: '/api/cron/tick',
        method: 'POST',
        cron: '* * * * *',
        every: '1m',
        timezone: 'America/Sao_Paulo',
        timeout: 60,
        missed: 'catch_up_once',
        overlap: 'skip',
      },
      {
        name: 'nightly',
        route: '/api/cron/nightly',
        method: 'GET',
        cron: '0 3 * * *',
        every: null,
        timezone: 'UTC',
        timeout: 900,
        missed: 'skip',
        overlap: 'queue',
      },
    ]);
    expect(result.declarations.workers).toEqual([]);
    expect(result.declarations.queues).toEqual([]);
  });

  it('accepts a manifest without any declaration (RULE-pv-09)', () => {
    const result = parseBackgroundDeclarations({}, '2.1');
    expect(result).toEqual({ ok: true, declarations: { schedules: [], workers: [], queues: [] } });
  });
});

describe('parseBackgroundDeclarations — refusals name the field (AC-pv-25)', () => {
  it('refuses a route without a leading slash', () => {
    const errors = errorsOf({ schedules: [{ name: 'tick', route: 'api/tick', every: '1m' }] });
    expect(errors).toEqual(['schedules[0].route: must start with "/"']);
  });

  it('refuses a "//host" route', () => {
    const errors = errorsOf({ schedules: [{ name: 'tick', route: '//evil.example/x', every: '1m' }] });
    expect(errors[0]).toMatch(/^schedules\[0\]\.route: /);
  });

  it('refuses an invalid cron expression', () => {
    const errors = errorsOf({ schedules: [{ name: 'tick', route: '/t', cron: '99 * * * *' }] });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^schedules\[0\]\.cron: /);
  });

  it('refuses an every that does not divide the hour', () => {
    const errors = errorsOf({ schedules: [{ name: 'tick', route: '/t', every: '7m' }] });
    expect(errors[0]).toMatch(/^schedules\[0\]\.every: /);
  });

  it('refuses a schedule without cron or every, and with both', () => {
    expect(errorsOf({ schedules: [{ name: 'tick', route: '/t' }] })[0]).toMatch(
      /^schedules\[0\]\.cron: /,
    );
    expect(
      errorsOf({ schedules: [{ name: 'tick', route: '/t', cron: '* * * * *', every: '1m' }] })[0],
    ).toMatch(/^schedules\[0\]\.cron: .*not both/);
  });

  it('refuses an unknown time zone, a timeout out of range and an unknown policy', () => {
    const errors = errorsOf({
      schedules: [
        { name: 'a', route: '/a', every: '1m', timezone: 'Mars/Olympus' },
        { name: 'b', route: '/b', every: '1m', timeout: 901 },
        { name: 'c', route: '/c', every: '1m', missed: 'forget' },
      ],
    });
    expect(errors.map((e) => e.split(':')[0])).toEqual([
      'schedules[0].timezone',
      'schedules[1].timeout',
      'schedules[2].missed',
    ]);
  });

  it('refuses an invalid name and an unknown key', () => {
    const errors = errorsOf({
      schedules: [{ name: 'Tick!', route: '/t', every: '1m', interval: 5 }],
    });
    expect(errors.some((e) => e.startsWith('schedules[0].name: '))).toBe(true);
    expect(errors.some((e) => e.startsWith('schedules[0]: ') && e.includes('interval'))).toBe(true);
  });

  it('refuses a repeated name', () => {
    const errors = errorsOf({
      schedules: [
        { name: 'tick', route: '/a', every: '1m' },
        { name: 'tick', route: '/b', every: '5m' },
      ],
    });
    expect(errors).toEqual(['schedules[1].name: duplicate name "tick"']);
  });

  it('refuses a queue whose worker consumer is not declared', () => {
    const errors = errorsOf({
      workers: [{ name: 'mailer', command: 'node worker.mjs' }],
      queues: [{ name: 'outbox', consumer: 'worker:whatsapp' }],
    });
    expect(errors).toEqual(['queues[0].consumer: worker "whatsapp" is not declared in workers']);
  });

  it('refuses a malformed consumer and a consumer route without slash', () => {
    expect(errorsOf({ queues: [{ name: 'q', consumer: 'http://x' }] })[0]).toMatch(
      /^queues\[0\]\.consumer: must be "route:\/path" or "worker:<name>"/,
    );
    expect(errorsOf({ queues: [{ name: 'q', consumer: 'route:api/q' }] })).toEqual([
      'queues[0].consumer: must start with "/"',
    ]);
  });

  it('refuses a worker command with shell metacharacters and memory above 512M', () => {
    const errors = errorsOf({
      workers: [
        { name: 'a', command: 'node w.mjs; rm -rf /' },
        { name: 'b', command: 'node w.mjs', memory: '1024M' },
      ],
    });
    expect(errors.map((e) => e.split(':')[0])).toEqual(['workers[0].command', 'workers[1].memory']);
  });

  it('refuses declaration fields in a 2.0 manifest naming the field and the version', () => {
    const errors = errorsOf({ schedules: [], queues: [] }, '2.0');
    expect(errors).toEqual([
      'schedules: requires manifest_schema_version "2.1" (manifest declares "2.0")',
      'queues: requires manifest_schema_version "2.1" (manifest declares "2.0")',
    ]);
  });
});

describe('parseBackgroundDeclarations — workers and queues', () => {
  it('accepts workers with default memory and queues for routes and workers', () => {
    const result = parseBackgroundDeclarations(
      {
        workers: [{ name: 'whatsapp-qr', command: 'node workers/whatsapp.mjs --session=main' }],
        queues: [
          { name: 'outbox', consumer: 'route:/api/queues/outbox' },
          { name: 'messages', consumer: 'worker:whatsapp-qr' },
        ],
      },
      '2.1',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.declarations.workers).toEqual([
      {
        name: 'whatsapp-qr',
        command: 'node workers/whatsapp.mjs --session=main',
        memory: '256M',
        source: 'workers',
      },
    ]);
    expect(result.declarations.queues).toEqual([
      { name: 'outbox', consumer: { kind: 'route', route: '/api/queues/outbox' } },
      { name: 'messages', consumer: { kind: 'worker', worker: 'whatsapp-qr' } },
    ]);
  });
});

describe('runtime.worker of 2.0 manifests (AC-pv-24, RULE-pv-09)', () => {
  it('maps runtime.worker to the worker named "worker"', () => {
    const result = parseBackgroundDeclarations({ runtime: { worker: 'node worker.mjs' } }, '2.0');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.declarations.workers).toEqual([
      { name: RUNTIME_WORKER_NAME, command: 'node worker.mjs', memory: '256M', source: 'runtime.worker' },
    ]);
  });

  it('ignores a string runtime (desktop manifests)', () => {
    const result = parseBackgroundDeclarations({ runtime: 'node' }, '2.0');
    expect(result.ok && result.declarations.workers).toEqual([]);
  });

  it('lets a declared workers list win over runtime.worker in 2.1', () => {
    const result = parseBackgroundDeclarations(
      { runtime: { worker: 'node old.mjs' }, workers: [{ name: 'new', command: 'node new.mjs' }] },
      '2.1',
    );
    expect(result.ok && result.declarations.workers.map((w) => w.name)).toEqual(['new']);
  });

  it('a queue may consume the runtime.worker of a 2.1 manifest without workers', () => {
    const result = parseBackgroundDeclarations(
      { runtime: { worker: 'node w.mjs' }, queues: [{ name: 'q', consumer: 'worker:worker' }] },
      '2.1',
    );
    expect(result.ok).toBe(true);
  });
});

describe('validateManifest carries the declarations', () => {
  it('returns the declarations of a valid 2.1 manifest', () => {
    const result = validateManifest({
      ...BASE_V21,
      schedules: [{ name: 'tick', route: '/api/tick', every: '1m' }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.version).toBe('2.1');
    expect(result.declarations.schedules.map((s) => s.name)).toEqual(['tick']);
  });

  it('refuses an invalid 2.1 declaration naming the field', () => {
    const result = validateManifest({
      ...BASE_V21,
      schedules: [{ name: 'tick', route: 'api/tick', every: '1m' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain('schedules[0].route: must start with "/"');
  });
});
