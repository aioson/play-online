import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { validateRequest, safeRelativePath, buildLaunch } = require(resolve(process.cwd(), '../../scripts/app-runtime/protocol.cjs'));

const request = () => ({ version: 1, id: 'req-1', action: 'run', appId: '1', slug: 'probe', data: { command: 'node', args: ['index.js'], env: {} } });

describe('app runtime privilege boundary', () => {
  it('AC-CRP-06: refuses caller-selected privileges and absolute working directories', () => {
    expect(() => validateRequest({ ...request(), uid: 0 })).toThrow();
    expect(() => validateRequest({ ...request(), data: { command: 'node', args: [], cwd: '/etc' } })).toThrow();
    expect(() => validateRequest({ ...request(), data: { command: 'node', args: [], uid: 0 } })).toThrow();
  });

  it('AC-CRP-06: rejects malformed identifiers, reserved selectors and overflow', () => {
    for (const slug of ['../core', 'all', 'default', 'panel', 'a'.repeat(129)]) {
      expect(() => validateRequest({ ...request(), slug })).toThrow();
    }
    expect(() => validateRequest({ ...request(), appId: 1 })).toThrow();
    expect(() => validateRequest({ ...request(), action: 'execRoot' })).toThrow();
  });

  it('AC-CRP-02 AC-CRP-06: file operations cannot choose parents or absolute targets', () => {
    for (const path of ['../.env', '/etc/passwd', 'a/../../.env', 'a\\..\\.env', 'a\0b']) {
      expect(() => safeRelativePath(path)).toThrow();
    }
    expect(safeRelativePath('prisma/schema.prisma')).toBe('prisma/schema.prisma');
  });

  it('AC-CRP-01 AC-CRP-04: drops identity/groups/capabilities before loading app environment', () => {
    const launch = buildLaunch({ uid: 1201, gid: 1201 }, '/usr/bin/node', '/usr/local/lib/aioson/app-runtime/run-app.cjs', '/safe/profile.json');
    expect(launch.command).toBe('/usr/bin/setpriv');
    expect(launch.args).toEqual([
      '--reuid=1201', '--regid=1201', '--clear-groups', '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs',
      '--', '/usr/bin/node', '/usr/local/lib/aioson/app-runtime/run-app.cjs', '/safe/profile.json',
    ]);
    expect(launch.env).not.toHaveProperty('INTERNAL_API_SECRET');
    expect(launch.env).not.toHaveProperty('NODE_OPTIONS');
    expect(() => buildLaunch({ uid: 0, gid: 1201 }, '/usr/bin/node', '/safe/run.cjs', '/safe/profile.json')).toThrow();
  });
});
