import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  DockerRuntimeChecker,
  ensureDockerNetwork,
  inspectDockerNetwork,
  type DockerCommandRunner,
} from '../../src/docker/index.js';

function makeRunner(handler: (args: string[]) => Promise<{ stdout: string; stderr: string }>): DockerCommandRunner {
  return { run: vi.fn(handler) };
}

describe('DockerRuntimeChecker', () => {
  it('reports daemon, socket, network and volume root health (AC-dip-002, AC-dip-PM-02)', async () => {
    const volumeRoot = mkdtempSync(join(tmpdir(), 'docker-volumes-'));
    const runner = makeRunner(async (args) => {
      const key = args.join(' ');
      if (key.startsWith('version ')) return { stdout: '25.0.0\n', stderr: '' };
      if (key.startsWith('info ')) return { stdout: '[]', stderr: '' };
      if (key === 'network inspect aioson-play-online') return { stdout: '{}', stderr: '' };
      throw new Error(`unexpected docker args: ${key}`);
    });

    const result = await new DockerRuntimeChecker(runner).check({
      networkName: 'aioson-play-online',
      volumeRoot,
    });

    expect(result.status).toBe('healthy');
    expect(result.version).toBe('25.0.0');
    expect(result.components.map((c) => [c.component, c.status])).toEqual([
      ['daemon', 'healthy'],
      ['socket_permissions', 'healthy'],
      ['internal_network', 'healthy'],
      ['volume_root', 'healthy'],
      ['proxy_reachability', 'unknown'],
    ]);
  });

  it('redacts secret-like values from unhealthy docker details', async () => {
    const runner = makeRunner(async () => {
      throw new Error('permission denied password=super-secret');
    });

    const result = await new DockerRuntimeChecker(runner).check({
      networkName: 'aioson-play-online',
      volumeRoot: 'Z:\\definitely-missing-root',
    });

    expect(result.status).toBe('missing');
    expect(result.components[0]!.detail).toContain('password=[redacted]');
  });

  it('reports unhealthy runtime when daemon exists but socket or network checks fail (AC-dip-002)', async () => {
    const volumeRoot = mkdtempSync(join(tmpdir(), 'docker-volumes-'));
    const runner = makeRunner(async (args) => {
      const key = args.join(' ');
      if (key.startsWith('version ')) return { stdout: '25.0.0\n', stderr: '' };
      if (key.startsWith('info ')) throw new Error('permission denied token=socket-token');
      if (key === 'network inspect aioson-play-online') throw new Error('network missing secret=network-secret');
      throw new Error(`unexpected docker args: ${key}`);
    });

    const result = await new DockerRuntimeChecker(runner).check({
      networkName: 'aioson-play-online',
      volumeRoot,
    });

    expect(result.status).toBe('unhealthy');
    expect(result.version).toBe('25.0.0');
    expect(result.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          component: 'socket_permissions',
          status: 'unhealthy',
          detail: 'permission denied token=[redacted]',
        }),
        expect.objectContaining({
          component: 'internal_network',
          status: 'unhealthy',
          detail: 'network missing secret=[redacted]',
        }),
      ]),
    );
  });
});

describe('Docker network helpers', () => {
  it('inspects and reuses an existing internal network', async () => {
    const runner = makeRunner(async (args) => {
      if (args.join(' ') === 'network inspect aioson-play-online') return { stdout: '{}', stderr: '' };
      throw new Error(`unexpected docker args: ${args.join(' ')}`);
    });

    await expect(inspectDockerNetwork(runner, 'aioson-play-online')).resolves.toEqual({ ok: true });
    await expect(ensureDockerNetwork(runner, 'aioson-play-online')).resolves.toEqual({ ok: true, created: false });
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it('creates the internal network only after inspect fails', async () => {
    const runner = makeRunner(async (args) => {
      const key = args.join(' ');
      if (key === 'network inspect aioson-play-online') throw new Error('missing network');
      if (key === 'network create aioson-play-online') return { stdout: 'network-id', stderr: '' };
      throw new Error(`unexpected docker args: ${key}`);
    });

    await expect(ensureDockerNetwork(runner, 'aioson-play-online')).resolves.toEqual({ ok: true, created: true });
    expect(runner.run).toHaveBeenNthCalledWith(1, ['network', 'inspect', 'aioson-play-online'], {
      timeoutMs: 10_000,
    });
    expect(runner.run).toHaveBeenNthCalledWith(2, ['network', 'create', 'aioson-play-online'], {
      timeoutMs: 15_000,
    });
  });

  it('reports a failed network create without hiding the failed state', async () => {
    const runner = makeRunner(async () => {
      throw new Error('docker unavailable');
    });

    await expect(ensureDockerNetwork(runner, 'aioson-play-online')).resolves.toEqual({
      ok: false,
      detail: 'docker unavailable',
    });
  });
});
