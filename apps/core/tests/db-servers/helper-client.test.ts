import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { helperOp, parseAdmin, parseStatus, SocketDbHelper } from '../../src/db-servers/helper-client.js';
import { installForm } from '../../src/db-servers/install-form.js';

// bancos-gerenciados (CAP-bgr-servidores, IF-bgr-08, RULE-bgr-11) — the
// core's side of the helper: the operation names, the status lines, the
// credential file, a real Unix socket (Linux only: on Windows libuv maps the
// path to a named pipe, which is not the boundary under test), and the three
// install forms.

describe('helper files', () => {
  it('reads the status lines of a run, skipping what is not one', () => {
    const text = [
      '{"at":"2026-10-13T12:00:00Z","run":"r1","step":"requested","detail":"postgresql-install"}',
      '{"at":"2026-10-13T12:00:01Z","run":"r1","step":"apt_wait","detail":"waiting"}',
      'garbage',
      '{"at":"x","run":"r1","step":"bogus","detail":""}',
      '{"at":"2026-10-13T12:00:09Z","run":"r1","step":"done","detail":"postgresql 14"}',
      '{"at":"2026-10-13T12:00:10Z","run":"r1","step":"pack',
    ].join('\n');
    expect(parseStatus(text).map((line) => line.step)).toEqual(['requested', 'apt_wait', 'done']);
  });

  it('reads the credential file', () => {
    expect(parseAdmin('user=aioson_admin\npassword=abc=def\nport=5432\nunit=postgresql@14-main\ndata_dir=/var/lib/postgresql/14/main\n')).toEqual({
      user: 'aioson_admin',
      password: 'abc=def',
      port: 5432,
      unit: 'postgresql@14-main',
      dataDir: '/var/lib/postgresql/14/main',
    });
    expect(parseAdmin('user=x\n')).toBeNull();
  });

  it('builds only the fixed operations', () => {
    expect(helperOp('redis-queue', 'install')).toBe('redis-queue-install');
    expect(helperOp('mariadb', 'logs')).toBe('mariadb-logs');
    expect(() => helperOp('mariadb', 'purge')).toThrow();
  });

  it('reads status, credential and log files from its folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bgr-helper-'));
    writeFileSync(join(dir, 'redis-cache-install.status'), '{"at":"t","run":"r","step":"done","detail":"ok"}\n');
    writeFileSync(join(dir, 'redis-cache.admin'), 'user=aioson_admin\npassword=p\nport=6379\nunit=redis-server@cache\ndata_dir=/var/lib/redis/cache\n');
    writeFileSync(join(dir, 'redis-cache.log'), 'Ready to accept connections');
    const helper = new SocketDbHelper({ dir });
    expect(await helper.status('redis-cache-install')).toHaveLength(1);
    expect(await helper.admin('redis-cache')).toMatchObject({ port: 6379, unit: 'redis-server@cache' });
    expect(await helper.log('redis-cache')).toBe('Ready to accept connections');
    expect(await helper.status('postgresql-install')).toEqual([]);
    expect(helper.available()).toBe(false);
  });
});

describe('install form (RULE-bgr-11)', () => {
  it('the image says so; a VPS with the sockets installs; one without them is a legacy VPS', () => {
    expect(installForm({ env: { PLAY_INSTALL_FORM: 'image' }, helperAvailable: true })).toBe('image');
    expect(installForm({ env: {}, helperAvailable: true })).toBe('vps');
    expect(installForm({ env: {}, helperAvailable: false })).toBe('legacy_vps');
  });
});

describe.skipIf(process.platform === 'win32')('the socket trigger', () => {
  let server: Server | null = null;
  afterEach(() => server?.close());

  it('connects, writes nothing, and resolves when the helper closes the connection', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bgr-sock-'));
    let received = '';
    server = createServer((socket) => {
      socket.on('data', (chunk) => (received += chunk.toString()));
      setTimeout(() => socket.end(), 50);
    });
    await new Promise<void>((resolve) => server!.listen(join(dir, 'postgresql-install.sock'), resolve));
    const helper = new SocketDbHelper({ dir });
    expect(helper.available()).toBe(true);
    expect(await helper.trigger('postgresql-install')).toEqual({ ok: true });
    expect(received).toBe('');
  });

  it('a missing socket is unavailable; an operation off the list never connects', async () => {
    const helper = new SocketDbHelper({ dir: mkdtempSync(join(tmpdir(), 'bgr-sock-')) });
    expect(await helper.trigger('postgresql-install')).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(await helper.trigger('rm-rf')).toMatchObject({ ok: false, reason: 'failed' });
  });
});
