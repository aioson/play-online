import { createServer, type Server } from 'node:net';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRuntimeClient } from '../../src/app-runtime/client.js';

const servers: Server[] = [];
afterEach(async () => { for (const server of servers.splice(0)) await new Promise<void>((done) => server.close(() => done())); });
async function fixture(reply: (request: Record<string, unknown>) => string) {
  const socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\crp-${randomUUID()}` : join(tmpdir(), `crp-${randomUUID()}.sock`);
  const server = createServer((socket) => {
    socket.once('data', (data) => {
      const input = JSON.parse(data.toString());
      if (input.action === 'lease' || input.action === 'release') {
        socket.end(JSON.stringify({ type: 'result', data: input.action === 'lease' ? { token: 'fence-1' } : true }) + '\n');
      } else socket.end(reply(input));
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(socketPath, done));
  return new AppRuntimeClient({ root: join(tmpdir(), 'play'), socketPath, resolveApp: async (slug) => slug === 'example' ? { appId: '9', slug } : null });
}

describe('app runtime IPC (AC-CRP-01, AC-CRP-06)', () => {
  it('sends only a database identity and the finite operation, never a UID or a root credential', async () => {
    let request: Record<string, unknown> = {};
    const client = await fixture((input) => { request = input; return JSON.stringify({ type: 'result', data: true }) + '\n'; });
    await client.request('stop', { name: 'example' }, await client.app('example'));
    expect(request).toMatchObject({ version: 1, action: 'stop', appId: '9', slug: 'example', data: { name: 'example' } });
    expect(Object.keys(request).sort()).toEqual(['action', 'appId', 'data', 'id', 'lease', 'slug', 'version']);
    await expect(client.app('all')).rejects.toMatchObject({ code: 'unknown_app' });
    await expect(client.scope(join(tmpdir(), 'outside', '.env'))).rejects.toMatchObject({ code: 'invalid_path' });
  });

  it('AC-CRP-12 / AC-CRP-01: a status row used as the app scope sends only appId and slug, which the broker accepts', async () => {
    // The upgrade's migration service scopes requests with rows from
    // `runtime.status()`, which also carry uid/gid/phase/desired/reason. The
    // broker refuses any unknown top-level key (invalid_field), so leaking them
    // turned every conversion into app_preparation_failed.
    const { validateRequest } = await import('../../../../scripts/app-runtime/protocol.cjs');
    let request: Record<string, unknown> = {};
    const client = await fixture((input) => { request = input; return JSON.stringify({ type: 'result', data: true }) + '\n'; });
    const statusRow = { appId: '9', slug: 'example', uid: 50000, gid: 50000, phase: 'files_ready', desired: 'running', reason: 'intent_conflict' };
    await client.request('configure', { processes: [] }, statusRow);
    expect(Object.keys(request).sort()).toEqual(['action', 'appId', 'data', 'id', 'lease', 'slug', 'version']);
    expect(request).toMatchObject({ appId: '9', slug: 'example' });
    expect(() => validateRequest(request)).not.toThrow();
  });

  it('reassembles a chunked response without losing Unicode', async () => {
    const value = JSON.stringify({ type: 'result', data: 'olá 世界' });
    const bytes = Buffer.from(value);
    const client = await fixture(() => [bytes.subarray(0, 33), bytes.subarray(33)].map((part) => JSON.stringify({ type: 'result_chunk', data: part.toString('base64') })).join('\n') + '\n{"type":"result_end"}\n');
    await expect(client.request('status')).resolves.toBe('olá 世界');
  });

  it('fails closed when the broker refuses or disconnects', async () => {
    const denied = await fixture(() => '{"type":"error","code":"runtime_not_ready"}\n');
    await expect(denied.request('status')).rejects.toMatchObject({ code: 'runtime_not_ready' });
    const broken = await fixture(() => '');
    await expect(broken.request('status')).rejects.toMatchObject({ code: 'incomplete_response' });
  });
});
