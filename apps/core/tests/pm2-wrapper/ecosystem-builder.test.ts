import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildEcosystem, writeEcosystem } from '../../src/pm2-wrapper/ecosystem-builder.js';

const baseInput = {
  slug: 'demo',
  cwd: '/opt/aioson/play-online/apps/demo',
  script: 'npm',
  args: ['run', 'start'],
  env: { NODE_ENV: 'production', PORT: '3300' },
};

describe('buildEcosystem', () => {
  it('defaults max_memory_restart to 512M (BR-RC-06)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].max_memory_restart).toBe('512M');
  });

  it('honors AIOSON_PM2_MAX_MEMORY override from env', () => {
    const eco = buildEcosystem(
      { ...baseInput, env: { ...baseInput.env, AIOSON_PM2_MAX_MEMORY: '1024M' } },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].max_memory_restart).toBe('1024M');
  });

  it('explicit maxMemory wins over env override', () => {
    const eco = buildEcosystem(
      {
        ...baseInput,
        env: { ...baseInput.env, AIOSON_PM2_MAX_MEMORY: '1024M' },
        maxMemory: '256M',
      },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].max_memory_restart).toBe('256M');
  });

  it('routes logs under <root>/logs/<slug>/ (AC-RC-07)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].out_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/stdout.log',
    );
    expect(eco.apps[0].error_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/stderr.log',
    );
  });

  it('uses single instance + autorestart (v1 no clustering)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].instances).toBe(1);
    expect(eco.apps[0].autorestart).toBe(true);
  });

  it('omits args when not provided', () => {
    const eco = buildEcosystem(
      { slug: 'a', cwd: '/x', script: './server.js', env: {} },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].args).toBeUndefined();
  });
});

describe('writeEcosystem', () => {
  it('writes ecosystem/<slug>.config.js and creates logs/<slug>/', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-'));
    const eco = buildEcosystem(baseInput, root);
    const path = writeEcosystem(root, 'demo', eco);

    expect(path.replace(/\\/g, '/').endsWith('ecosystem/demo.config.js')).toBe(true);
    const body = readFileSync(path, 'utf8');
    expect(body).toContain("'demo'");
    expect(body).toContain('module.exports =');
    expect(body).toContain('512M');
  });
});
