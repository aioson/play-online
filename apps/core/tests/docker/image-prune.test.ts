import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { appImageHistoryFile, DockerImagePruner } from '../../src/docker/image-prune.js';

describe('AC-pdvb-07 Docker image cleanup', () => {
  it('retains the current and previous image of every app and touches only images and build cache', async () => {
    const stateDir = mkdtempSync(join(tmpdir(), 'image-prune-'));
    const history = appImageHistoryFile(stateDir, 'sqlite');
    mkdirSync(dirname(history), { recursive: true });
    writeFileSync(history, JSON.stringify({ current: 'aioson-app/sqlite:v3', previous: 'aioson-app/sqlite:v2' }));
    const image = (id: string, app: string, tag: string, month = '01') =>
      ({ ID: id, Repository: app, Tag: tag, CreatedAt: '2026-' + month + '-01 00:00:00 +0000 UTC' });
    const lines = (rows: unknown[]) => rows.map((row) => JSON.stringify(row)).join('\n');
    let usageReads = 0;
    const run = vi.fn(async (args: string[]) => {
      let stdout = '';
      switch (args.slice(0, 2).join(' ')) {
        case 'system df': {
          const before = usageReads++ === 0;
          stdout = lines([
            { Type: 'Images', Size: before ? '100MB' : '70MB', TotalCount: before ? '10' : '7' },
            { Type: 'Build Cache', Size: before ? '10MB' : '5MB' },
          ]);
          break;
        }
        case 'image ls':
          stdout = lines([
            image('1', 'aioson-app/sqlite', 'v1'),
            image('2', 'aioson-app/sqlite', 'v2'),
            image('3', 'aioson-app/sqlite', 'v3'),
            image('4', 'aioson-app/catalog', 'previous'),
            image('4', 'aioson-app/catalog', 'v1'),
            image('5', 'aioson-app/catalog', 'v2'),
            image('6', 'aioson-app/legacy', 'v3', '03'),
            image('7', 'aioson-app/legacy', 'v2', '02'),
            image('8', 'aioson-app/legacy', 'v1'),
            image('9', 'aioson-app/orphan', 'v1'),
            image('9', 'tenant-image', 'keep'),
            image('10', '<none>', '<none>'),
          ]);
          break;
        case 'ps -aq': stdout = 'running\nstopped'; break;
        case 'container inspect': stdout = '5\n6'; break;
        case 'image rm':
        case 'builder prune':
          break;
        default: throw new Error('unexpected Docker command: ' + args.join(' '));
      }
      return { stdout, stderr: '' };
    });
    try {
      const result = await new DockerImagePruner({ run }, stateDir).prune();
      expect(result).toEqual({ freedBytes: 35_000_000, removedImages: 3 });
      expect(run.mock.calls.map(([args]) => args).filter((args) => args[1] === 'rm')).toEqual([
        ['image', 'rm', '--no-prune', 'aioson-app/sqlite:v1'],
        ['image', 'rm', '--no-prune', 'aioson-app/legacy:v1'],
        ['image', 'rm', '--no-prune', '10'],
      ]);
      expect(run.mock.calls.map(([args]) => args).filter((args) => args[1] === 'prune')).toEqual([
        ['builder', 'prune', '--all', '--force', '--filter', 'until=24h'],
      ]);
      expect(run.mock.calls.every(([args]) => args[0] !== 'volume' && !args.includes('--volumes'))).toBe(true);
    } finally {
      rmSync(stateDir, { recursive: true, force: true });
    }
  });
});
