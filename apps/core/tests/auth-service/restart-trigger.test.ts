// SocketRestartTrigger — the privilege boundary of the Auth restart
// (CAP-ase-service-restart, AC-ase-04, ADR-ase-04, RULE-ase-14).
//
// The socket half runs against a real Unix socket in a temp directory — what
// systemd's `Accept=yes` socket does: accept, run the fixed job, close. The
// unit half reads the two units the installer ships and pins the contract the
// trigger relies on: private socket, one connection at a time, one fixed root
// command that reads nothing from the caller (RULE-ase-05).

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_AUTH_RESTART_SOCKET,
  SocketRestartTrigger,
} from '../../src/auth-service/restart-trigger.js';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..', '..');

// Unix sockets bound to a filesystem path are a Linux/macOS thing; on Windows
// libuv maps the path to a named pipe, which is not the boundary under test.
describe.skipIf(process.platform === 'win32')(
  'SocketRestartTrigger against a real socket — AC-ase-04',
  () => {
    let dir: string | null = null;
    let server: Server | null = null;
    const held: Socket[] = [];

    afterEach(async () => {
      for (const socket of held.splice(0)) socket.destroy();
      if (server) {
        await new Promise<void>((resolve) => server!.close(() => resolve()));
        server = null;
      }
      if (dir) rmSync(dir, { recursive: true, force: true });
      dir = null;
    });

    function scratch(): string {
      dir = mkdtempSync(join(tmpdir(), 'aioson-auth-restart-'));
      return dir;
    }

    function listen(onConnection: (socket: Socket) => void): Promise<string> {
      const path = join(scratch(), 'auth-restart.sock');
      server = createServer(onConnection);
      return new Promise((resolve) => server!.listen(path, () => resolve(path)));
    }

    it('connecting is the trigger and the peer close is the completion — nothing is sent', async () => {
      let connections = 0;
      let received = 0;
      const path = await listen((socket) => {
        connections += 1;
        socket.on('data', (chunk) => {
          received += chunk.length;
        });
        // What the root instance does: run `systemctl restart`, exit, close.
        setTimeout(() => socket.end(), 60);
      });

      const result = await new SocketRestartTrigger({ socketPath: path }).trigger();

      expect(result.ok).toBe(true);
      expect(connections).toBe(1);
      expect(received).toBe(0);
      if (result.ok) expect(result.durationMs).toBeGreaterThanOrEqual(40);
    });

    it('a missing socket is "restart unavailable" material, not a unit failure (BR-ase-17)', async () => {
      const result = await new SocketRestartTrigger({
        socketPath: join(scratch(), 'missing.sock'),
      }).trigger();

      expect(result).toEqual({
        ok: false,
        reason: 'unavailable',
        message: expect.stringContaining('ENOENT'),
      });
    });

    it('a socket file nobody accepts on (the socket unit stopped) is unavailable too', async () => {
      const path = await listen(() => undefined);
      // Closing the server leaves the path behind on some platforms; where it
      // does not, ENOENT is the same verdict.
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;

      const result = await new SocketRestartTrigger({ socketPath: path }).trigger();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('unavailable');
        expect(result.message).toMatch(/ECONNREFUSED|ENOENT/);
      }
    });

    it('a peer that never closes is unavailable after the bound, not a hang', async () => {
      const path = await listen((socket) => {
        held.push(socket);
      });

      const result = await new SocketRestartTrigger({ socketPath: path, timeoutMs: 120 }).trigger();

      expect(result).toEqual({
        ok: false,
        reason: 'unavailable',
        message: expect.stringContaining('no answer within 120ms'),
      });
    });

    it('a connection that breaks after it was established blames the unit, not the path', async () => {
      const path = await listen((socket) => {
        setTimeout(() => socket.destroy(new Error('boom')), 20);
      });

      const result = await new SocketRestartTrigger({ socketPath: path }).trigger();

      // A reset after connect is either 'failed' (ECONNRESET) or a clean close
      // seen as success; both are then checked against the unit's activation
      // instant by the monitor. What must never happen is 'unavailable'.
      if (!result.ok) expect(result.reason).toBe('failed');
    });
  },
);

describe('the systemd units the installer ships — RULE-ase-05, RULE-ase-14', () => {
  const socketUnit = readFileSync(
    join(REPO_ROOT, 'scripts', 'systemd', 'aioson-auth-restart.socket'),
    'utf8',
  );
  const serviceUnit = readFileSync(
    join(REPO_ROOT, 'scripts', 'systemd', 'aioson-auth-restart@.service'),
    'utf8',
  );

  it('the socket listens where the core connects by default, private to the service user, one connection at a time', () => {
    expect(socketUnit).toMatch(new RegExp(`^ListenStream=${DEFAULT_AUTH_RESTART_SOCKET}$`, 'm'));
    expect(socketUnit).toMatch(/^SocketUser=aioson$/m);
    expect(socketUnit).toMatch(/^SocketGroup=aioson$/m);
    expect(socketUnit).toMatch(/^SocketMode=0600$/m);
    expect(socketUnit).toMatch(/^Accept=yes$/m);
    expect(socketUnit).toMatch(/^MaxConnections=1$/m);
    expect(socketUnit).toMatch(/^WantedBy=sockets\.target$/m);
  });

  it('the root instance runs one fixed command and derives nothing from the caller', () => {
    expect(serviceUnit.match(/^ExecStart=.*$/gm)).toEqual([
      'ExecStart=/usr/bin/systemctl restart aioson-auth.service',
    ]);
    expect(serviceUnit).toMatch(/^Type=oneshot$/m);
    expect(serviceUnit).toMatch(/^StandardInput=socket$/m);
    expect(serviceUnit).toMatch(/^StandardOutput=journal$/m);
    // No `%i`/`%I` anywhere: the instance name (the connection counter and the
    // peer) never reaches a command line.
    expect(serviceUnit).not.toMatch(/%[iI]/);
    // No `User=`: root is the privilege the socket brokers, and it stays in
    // this instance — the core process never gains it.
    expect(serviceUnit).not.toMatch(/^User=/m);
    expect(serviceUnit).toMatch(/^NoNewPrivileges=true$/m);
  });
});
