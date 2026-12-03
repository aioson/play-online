import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { holdVpsLock, OperationBusyError, OperationStore, operationView } from '../../src/operations/operation-store.js';

// CAP-pdvb-tunnel-api (AC-pdvb-25, RULE-pdvb-22, BR-pdvb-12, BR-pdvb-23) — the
// operations the Play follows, the one lock of the VPS, and an operation cut
// by a restart closed `failed` with its lock released.

const STEPS = [{ id: 'build', name: 'Construindo o app' }, { id: 'health', name: 'Conferindo o app' }];
const dir = () => join(mkdtempSync(join(tmpdir(), 'ops-')), 'operations');

it('AC-vad-19 drains in-flight app actions and keeps new ones out during restore', async () => {
  const store = new OperationStore(dir());
  const op = await store.begin({ kind: 'restore', appId: 'shop', steps: [] });
  const existing = Promise.withResolvers<void>();
  const load = Promise.withResolvers<void>();
  const replacing = Promise.withResolvers<void>();
  const started = store.runAppAction('shop', () => existing.promise);
  const restore = store.duringRestore(op.id, 'shop', async () => {
    await store.runAppAction('shop', async () => replacing.resolve());
    return load.promise;
  });
  await expect(store.runAppAction('shop', async () => 'started')).rejects.toMatchObject({ running: { kind: 'restore' } });
  await expect(store.runAppAction('different-app', async () => 'running')).resolves.toBe('running');
  existing.resolve();
  await started;
  await replacing.promise;
  load.resolve();
  await restore;
  await store.succeed(op.id);
  await expect(store.runAppAction('shop', async () => 'running')).resolves.toBe('running');
});

describe('AC-pdvb-25 the lock of the VPS', () => {
  it('reserves the lock before the winning operation record is written', async () => {
    const path = dir();
    const outcomes = await Promise.allSettled(Array.from({ length: 12 }, () =>
      new OperationStore(path).begin({ kind: 'update', owner: 'host', steps: [] })));
    const accepted = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    expect(accepted).toHaveLength(1);
    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(OperationBusyError);
    }
  });

  it('a second operation while one runs is operation_busy, and the first does not change', async () => {
    const store = new OperationStore(dir());
    const first = await store.begin({ kind: 'publish', steps: STEPS });
    await expect(store.begin({ kind: 'update', steps: [] })).rejects.toBeInstanceOf(OperationBusyError);
    expect((await store.get(first.id))?.state).toBe('running');
    await store.succeed(first.id, { app_id: 'loja' });
    expect((await store.begin({ kind: 'remove', steps: [] })).state).toBe('running');
  });

  it('a failed operation releases the lock and names the step that failed', async () => {
    const store = new OperationStore(dir());
    const op = await store.begin({ kind: 'publish', steps: STEPS });
    await store.step(op.id, 'build', 'running');
    await store.fail(op.id, 'package_invalid', 'npm ERR!');
    const read = await store.get(op.id);
    expect(operationView(read!)).toEqual({
      schema: 1,
      state: 'failed',
      steps: [
        { id: 'build', name: 'Construindo o app', state: 'failed', reason_code: 'package_invalid' },
        { id: 'health', name: 'Conferindo o app', state: 'skipped', reason_code: null },
      ],
      result: { code: 'package_invalid' },
    });
    expect(await store.running()).toBeNull();
  });
});

describe('BR-pdvb-23 an operation cut by a restart', () => {
  it('ends failed at the next boot of the core, and the lock is free again', async () => {
    const path = dir();
    const before = new OperationStore(path, { bootId: 'boot-1' });
    const op = await before.begin({ kind: 'publish', steps: STEPS });
    await before.step(op.id, 'build', 'running');

    const after = new OperationStore(path, { bootId: 'boot-2' });
    expect(await after.recoverOrphans()).toEqual([op.id]);
    expect(await after.get(op.id)).toMatchObject({ state: 'failed', steps: [{ id: 'build', state: 'failed', reason_code: 'unknown' }, { state: 'skipped' }] });
    expect((await after.begin({ kind: 'publish', steps: [] })).state).toBe('running');
  });

  it("leaves alone the host's update, which runs while the core is swapped", async () => {
    const path = dir();
    const op = await new OperationStore(path, { bootId: 'b1' }).begin({ kind: 'update', steps: STEPS, owner: 'host' });
    expect(await new OperationStore(path, { bootId: 'b2' }).recoverOrphans()).toEqual([]);
    expect((await new OperationStore(path).get(op.id))?.state).toBe('running');
  });

  it('writes whole files only: no temporary is left behind', async () => {
    const path = dir();
    const store = new OperationStore(path);
    const op = await store.begin({ kind: 'publish', steps: STEPS });
    await store.step(op.id, 'build', 'done');
    expect(readdirSync(path).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('an id that is not one is not read', async () => {
    expect(await new OperationStore(dir()).get('../../etc/passwd')).toBeNull();
  });
});

describe('RULE-pdvb-22 the panel operations take the VPS lock', () => {
  function lifecycle(answer: () => Promise<unknown>) {
    const target = {
      inner: null as null | (() => Promise<unknown>),
      async install(_input: { slug: string }) {
        if (this.inner) await this.inner();
        return answer();
      },
      async uninstall(_input: { slug: string }) {
        return { ok: true };
      },
    };
    return target;
  }

  it('holds the lock while it runs and records the app and the outcome', async () => {
    const store = new OperationStore(dir());
    let seen: Awaited<ReturnType<OperationStore['running']>> = null;
    const target = lifecycle(async () => {
      seen = await store.running();
      return { ok: true };
    });
    holdVpsLock(store, target, [{ name: 'install', kind: 'install' }]);
    expect(await target.install({ slug: 'loja' })).toEqual({ ok: true });
    expect(seen).toMatchObject({ kind: 'install', app_id: 'loja', state: 'running' });
    expect(await store.running()).toBeNull();
    expect((await store.get(seen!.id))?.state).toBe('succeeded');
  });

  it('a lifecycle answer ok false closes it failed and frees the lock', async () => {
    const store = new OperationStore(dir());
    const target = lifecycle(async () => ({ ok: false, errorMessage: 'npm ci failed' }));
    holdVpsLock(store, target, [{ name: 'install', kind: 'install' }]);
    expect(await target.install({ slug: 'loja' })).toMatchObject({ ok: false });
    expect(await store.running()).toBeNull();
    expect((await store.begin({ kind: 'publish', steps: [] })).state).toBe('running');
  });

  it('a throw closes it failed, frees the lock and reaches the caller', async () => {
    const store = new OperationStore(dir());
    const target = lifecycle(async () => { throw new Error('boom'); });
    holdVpsLock(store, target, [{ name: 'install', kind: 'install' }]);
    await expect(target.install({ slug: 'loja' })).rejects.toThrow('boom');
    expect(await store.running()).toBeNull();
  });

  it('a removal called inside the install runs under the same lock', async () => {
    const store = new OperationStore(dir());
    const target = lifecycle(async () => ({ ok: true }));
    target.inner = () => target.uninstall({ slug: 'loja' });
    holdVpsLock(store, target, [{ name: 'install', kind: 'install' }, { name: 'uninstall', kind: 'remove' }]);
    expect(await target.install({ slug: 'loja' })).toEqual({ ok: true });
  });

  it('waits for nobody: during a publication it is operation_busy and the publication goes on', async () => {
    const store = new OperationStore(dir());
    const publication = await store.begin({ kind: 'publish', steps: STEPS });
    const target = lifecycle(async () => ({ ok: true }));
    holdVpsLock(store, target, [{ name: 'install', kind: 'install' }]);
    await expect(target.install({ slug: 'loja' })).rejects.toBeInstanceOf(OperationBusyError);
    expect((await store.get(publication.id))?.state).toBe('running');
  });
});
