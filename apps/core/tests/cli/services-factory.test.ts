import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadCliConfig } from '../../src/cli/config.js';
import { buildCliServicesOptions } from '../../src/cli/services-factory.js';
import type { BuildServicesOptions } from '../../src/api/services.js';

// play-vivo integration: the core port the CLI hands to buildServices is the
// one the apps call back on (PLAY_BACKGROUND_URL) and the one the port
// allocator reserves. An override that lives only in the install's .env must
// reach it — services.ts alone would fall back to process.env and then 5181.

const ORIG_ENV = { ...process.env };
const clients = { prisma: {} as BuildServicesOptions['prisma'], pm2Client: {} as BuildServicesOptions['pm2Client'] };

describe('buildCliServicesOptions', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'svc-'));
    delete process.env.INTERNAL_API_PORT;
    delete process.env.INTERNAL_API_SECRET;
    delete process.env.DATABASE_URL;
    delete process.env.AIOSON_PLAY_ONLINE_ROOT;
  });

  afterEach(() => {
    process.env = { ...ORIG_ENV };
  });

  it('passes the INTERNAL_API_PORT set only in .env as the core port', () => {
    writeFileSync(join(root, '.env'), ['INTERNAL_API_SECRET=s', 'DATABASE_URL=mysql://u:p@127.0.0.1:3306/db', 'INTERNAL_API_PORT=6123'].join('\n'));
    const options = buildCliServicesOptions(loadCliConfig({ root }), clients);
    expect(options.corePort).toBe(6123);
    expect(process.env.INTERNAL_API_PORT).toBeUndefined();
  });

  it('passes the default core port when none is configured', () => {
    writeFileSync(join(root, '.env'), ['INTERNAL_API_SECRET=s', 'DATABASE_URL=mysql://u:p@127.0.0.1:3306/db'].join('\n'));
    const config = loadCliConfig({ root });
    expect(buildCliServicesOptions(config, clients).corePort).toBe(config.internalApiPort);
  });
});
