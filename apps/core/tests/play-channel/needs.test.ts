import { describe, expect, it } from 'vitest';

import { envExampleKeys, readAppConfig, readPrismaProvider, sqlitePathOf } from '../../src/play-channel/app-config.js';
import { computeNeeds, isProjectKey } from '../../src/play-channel/needs.js';

// CAP-pdvb-do-play-channel (AC-pdvb-30, BR-pdvb-08, BR-pdvb-09, BR-pdvb-16,
// BR-pdvb-24, contract changes 2 and 14) — what a project needs, said before
// it is published, from the files and links the Play sends.

const PRISMA_PG = 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n';
const APP_CONFIG_TWO = 'database:\n  default_url: "sqlite://./data/app.db?mode=rwc"\n  supported_drivers: ["sqlite", "postgres"]\n';

const needs = (input: Partial<Parameters<typeof computeNeeds>[0]>) =>
  computeNeeds({ files: {}, links: [], existing: null, authAddress: null, ...input });

describe('AC-pdvb-30 one database, in the order of BR-pdvb-24', () => {
  it('AC-pdvb-30 Prisma wins over the link and the drivers, and the item says so', () => {
    const { needs: items, plan } = needs({ files: { prisma_schema: PRISMA_PG, app_config: APP_CONFIG_TWO }, links: [{ kind: 'mysql', version: '8.4' }] });
    expect(items.filter((i) => ['postgresql', 'mysql', 'sqlite'].includes(i.kind))).toEqual([
      { kind: 'postgresql', name: 'app', source: 'prisma', state: 'will_create', version: '17' },
    ]);
    expect(plan.database).toEqual({ engine: 'postgresql', version: '17', source: 'prisma' });
  });

  it('without Prisma, the database linked in the Play, at its version', () => {
    const { needs: items } = needs({ files: { app_config: APP_CONFIG_TWO }, links: [{ kind: 'postgres', version: '16' }] });
    expect(items[0]).toEqual({ kind: 'postgresql', name: 'app', source: 'play_binding', state: 'will_create', version: '16' });
  });

  it('AC-pdvb-30 with two drivers and nothing else, the first one: SQLite, with its data folder kept', () => {
    const { needs: items, plan } = needs({ files: { app_config: APP_CONFIG_TWO } });
    expect(items).toEqual([
      { kind: 'sqlite', name: 'data/app.db', source: 'app_config', state: 'will_create' },
      { kind: 'folder', name: 'data', source: 'app_config', state: 'will_create' },
    ]);
    expect(plan.folders).toEqual(['data']);
  });

  it('AC-pdvb-30 BR-pdvb-09: an engine the VPS does not run is unsupported', () => {
    const { needs: items, plan } = needs({ files: { prisma_schema: 'datasource db { provider = "mongodb" }' } });
    expect(items[0]).toMatchObject({ kind: 'mongodb', state: 'unsupported', source: 'prisma' });
    expect(plan.unsupported).toEqual(['mongodb']);
  });

  it('a version the VPS does not offer is unsupported', () => {
    expect(needs({ links: [{ kind: 'postgresql', version: '9.6' }] }).plan.unsupported).toEqual(['postgresql 9.6']);
  });

  it('a later publication finds the database that exists', () => {
    const { needs: items } = needs({
      files: { prisma_schema: PRISMA_PG },
      existing: { slug: 'loja', database: { engine: 'postgresql', name: 'loja' }, redis: false, envKeys: [] },
    });
    expect(items[0]).toMatchObject({ kind: 'postgresql', name: 'loja', state: 'exists' });
  });
});

describe('Redis, variables and the Auth', () => {
  it('Redis from the link or from REDIS_URL in .env.example', () => {
    expect(needs({ links: [{ kind: 'redis' }] }).needs).toEqual([{ kind: 'redis', name: 'redis', source: 'play_binding', state: 'will_create', version: '7' }]);
    expect(needs({ files: { env_example: 'REDIS_URL=redis://localhost\n' } }).needs[0]).toMatchObject({ kind: 'redis', source: 'env_example' });
  });

  it('AC-pdvb-30 BR-pdvb-08: a variable of .env.example without a value is missing; the platform ones are never listed', () => {
    const { needs: items } = needs({
      files: { env_example: '# comment\nSTRIPE_KEY=sk_test\nexport SITE_NAME="Loja"\nDATABASE_URL=postgres://x\nPORT=3000\n' },
      existing: { slug: 'loja', database: null, redis: false, envKeys: ['SITE_NAME'] },
    });
    expect(items).toEqual([
      { kind: 'env', name: 'STRIPE_KEY', source: 'env_example', state: 'missing' },
      { kind: 'env', name: 'SITE_NAME', source: 'env_example', state: 'exists' },
    ]);
  });

  it('AC-pdvb-30 BR-pdvb-16: an app that logs in through the Auth without an address chosen', () => {
    const manifest = JSON.stringify({ slug: 'loja', version: '1.0.0', name: 'Loja', requires_auth_embedded: true });
    expect(needs({ files: { manifest } }).needs).toEqual([{ kind: 'auth_address', name: 'auth', source: 'manifest', state: 'missing' }]);
    expect(needs({ files: { manifest }, authAddress: 'auth.loja.com' }).needs[0]).toMatchObject({ state: 'exists' });
  });

  it('the data folders the manifest declares, never one outside the app', () => {
    const manifest = JSON.stringify({ slug: 'loja', version: '1', name: 'L', data_dirs: ['uploads/', '../etc', '/var', 'data'] });
    expect(needs({ files: { manifest } }).plan.folders).toEqual(['uploads', 'data']);
  });
});

describe('the readers', () => {
  it('parse what they need and ignore what they do not', () => {
    expect(readPrismaProvider(PRISMA_PG)).toBe('postgresql');
    expect(readAppConfig('not: [valid')).toEqual({ supportedDrivers: [], defaultUrl: null });
    expect(sqlitePathOf('file:./data/dev.db')).toBe('data/dev.db');
    expect(envExampleKeys('A=1\nA=2\n  B = 3\n#C=4\n')).toEqual(['A', 'B']);
  });

  it('BR-pdvb-18: only draft:{uuid} is a project key', () => {
    expect(isProjectKey('draft:0b6f1d1c-6b3e-4d3c-9f7a-1c2b3d4e5f60')).toBe(true);
    expect(isProjectKey('draft:123')).toBe(false);
    expect(isProjectKey('project:0b6f1d1c-6b3e-4d3c-9f7a-1c2b3d4e5f60')).toBe(false);
  });
});
