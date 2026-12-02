import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { IMAGES, newMachine, type Machine } from './installer-harness.js';

// CAP-pdvb-self-update (AC-pdvb-27, AC-pdvb-28, BR-pdvb-11) — the installer in
// update mode, run for real against the simulated system: it writes the steps
// of the host's operation as it goes, never touches an app container, and a
// failure after the platform database was copied answers
// `result: {rolled_back: true, version}` with the previous version back.

vi.setConfig({ testTimeout: 180_000 });

const OP = 'aaaaaaaa-1111-2222-3333-444444444444';
const STEPS = ['download', 'backup', 'migrate', 'swap', 'verify'];

function installed(machine: Machine) {
  mkdirSync(machine.paths.root, { recursive: true });
  writeFileSync(join(machine.paths.root, '.env'), 'INTERNAL_API_SECRET=s\nPLAY_RELEASE_VERSION=1.4.0\n');
  writeFileSync(join(machine.paths.root, 'db.env'), 'MARIADB_ROOT_PASSWORD=root-pw\n');
  machine.set('aioson-core.image', IMAGES.core.replace(/1{64}/, 'a'.repeat(64)));
  machine.set('aioson-play-api.image', IMAGES.core.replace(/1{64}/, 'a'.repeat(64)));
  machine.set('aioson-panel.image', IMAGES.panel.replace(/2{64}/, 'b'.repeat(64)));
  machine.set('aioson-proxy.image', IMAGES.proxy);
  const ops = join(machine.paths.state, 'operations');
  mkdirSync(ops, { recursive: true });
  writeFileSync(join(ops, `${OP}.json`), JSON.stringify({
    schema: 1, id: OP, kind: 'update', owner: 'host', state: 'running', app_id: null,
    steps: STEPS.map((id) => ({ id, name: id, state: 'pending', reason_code: null })),
    result: null, detail: null, boot_id: 'b', created_at: 'x', updated_at: 'x',
  }));
  writeFileSync(join(ops, 'lock.json'), JSON.stringify({ operation_id: OP, kind: 'update', acquired_at: 'x' }));
  return ops;
}

const operation = (ops: string) => JSON.parse(readFileSync(join(ops, `${OP}.json`), 'utf8'));
const update = (machine: Machine, extra = '') => machine.call(`DK_LOG_FILE=${JSON.stringify(machine.dir.replace(/\\/g, '/') + '/update.log')} ${extra} dk_update_main --update --operation ${OP}`);

describe('AC-pdvb-27 the update mode', () => {
  it('runs the five steps, swaps the platform containers only, and releases the lock', async () => {
    const machine = await newMachine();
    const ops = installed(machine);
    const run = await update(machine);
    expect(run.status, run.stdout + run.stderr + readFileSync(join(machine.dir, 'update.log'), 'utf8')).toBe(0);
    const op = operation(ops);
    expect(op.state).toBe('succeeded');
    expect(op.steps.map((s: { state: string }) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done']);
    expect(op.result).toEqual({ version: '1.5.0', rolled_back: false });
    expect(() => readFileSync(join(ops, 'lock.json'))).toThrow();
    expect(readFileSync(join(machine.paths.root, '.env'), 'utf8')).toContain('PLAY_RELEASE_VERSION=1.5.0');
    const started = machine.calls().split('\n').filter((line) => line.startsWith('docker\trun -d')).map((line) => line.match(/--name (\S+)/)?.[1]);
    // The Play API last; no app container is ever touched.
    expect(started.at(-1)).toBe('aioson-play-api-next');
    expect(started).toEqual(['aioson-core', 'aioson-panel', 'aioson-play-api-next']);
    const calls = machine.calls();
    expect(calls.indexOf('docker\texec aioson-play-api-next test -f /run/play-api-ready'))
      .toBeLessThan(calls.indexOf('docker\tstop -t 15 aioson-play-api-previous'));
    expect(machine.calls()).not.toMatch(/aioson-app-/);
    expect(readFileSync(join(machine.paths.sysroot, 'etc/systemd/system/aioson-play-online-update.path'), 'utf8')).toContain('PathExists=/var/lib/aioson-play-online/update/request.json');
  });

  it('AC-pdvb-28: a failure after the migrations puts the previous version back and says so', async () => {
    const machine = await newMachine();
    const ops = installed(machine);
    machine.set('fail', 'new-panel\n');
    const run = await update(machine);
    expect(run.status).toBe(1);
    const op = operation(ops);
    expect(op.state).toBe('failed');
    expect(op.result).toEqual({ rolled_back: true, version: '1.4.0', code: 'update_failed_rolled_back' });
    expect(op.steps.find((s: { id: string }) => s.id === 'migrate')).toMatchObject({ state: 'done' });
    expect(op.steps.find((s: { id: string }) => s.id === 'swap')).toMatchObject({ state: 'failed', reason_code: 'update_failed_rolled_back' });
    expect(machine.calls()).toContain('--databases aioson_play_online aioson_auth');
    expect(machine.calls()).toContain('docker\texec -i -e MYSQL_PWD aioson-db mariadb -uroot');
    expect(readFileSync(join(machine.paths.root, '.env'), 'utf8')).toContain('PLAY_RELEASE_VERSION=1.4.0');
    expect(() => readFileSync(join(ops, 'lock.json'))).toThrow();
  });

  it('a pull that fails changes nothing and is rolled back by definition', async () => {
    const machine = await newMachine();
    const ops = installed(machine);
    machine.set('fail', 'docker-pull\n');
    expect((await update(machine)).status).toBe(1);
    expect(operation(ops)).toMatchObject({ state: 'failed', result: { rolled_back: true, version: '1.4.0' } });
    expect(machine.calls()).not.toMatch(/docker\trun -d/);
  });
});
