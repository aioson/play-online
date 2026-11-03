import { describe, expect, it } from 'vitest';

import {
  datasourceProvider,
  detectDatabaseRequirement,
  engineOfUrl,
} from '../../src/app-database/database-requirement.js';

// banco-do-app (CAP-bda-wizard-step) — BR-bda-01 and BR-bda-03 decide that the
// wizard shows the "Banco de dados" step (AC-bda-01); BR-bda-02 keeps the steps
// of today for everything else (AC-bda-02).

function schema(provider: string): string {
  return [
    'generator client {',
    '  provider = "prisma-client-js"',
    '}',
    '',
    '// the database of the app',
    'datasource db {',
    `  provider = "${provider}"`,
    '  url      = env("DATABASE_URL")',
    '}',
    '',
    'model Note {',
    '  id Int @id @default(autoincrement())',
    '}',
  ].join('\n');
}

describe('detectDatabaseRequirement — BR-bda-01 / BR-bda-03 (AC-bda-01)', () => {
  it('AC-bda-01: a MySQL Prisma schema needs a database, engine mysql', () => {
    expect(detectDatabaseRequirement({ prismaSchema: schema('mysql') })).toEqual({
      needed: true,
      engine: 'mysql',
      source: 'prisma_schema',
    });
  });

  it('AC-bda-01: a PostgreSQL Prisma schema needs a database, engine postgresql', () => {
    expect(detectDatabaseRequirement({ prismaSchema: schema('postgresql') })).toMatchObject({
      needed: true,
      engine: 'postgresql',
    });
    expect(detectDatabaseRequirement({ prismaSchema: schema('postgres') })).toMatchObject({
      needed: true,
      engine: 'postgresql',
    });
  });

  it('AC-bda-08: the schema alone is enough — a build without DATABASE_URL in .env.example still gets the step', () => {
    expect(
      detectDatabaseRequirement({ prismaSchema: schema('mysql'), envExample: 'APP_KEY=changeme\n' }),
    ).toMatchObject({ needed: true, engine: 'mysql', source: 'prisma_schema' });
  });

  it('the schema wins over the scheme of the DATABASE_URL default', () => {
    expect(
      detectDatabaseRequirement({
        prismaSchema: schema('mysql'),
        envExample: 'DATABASE_URL=postgresql://u:p@h:5432/d\n',
      }),
    ).toMatchObject({ needed: true, engine: 'mysql' });
  });

  it('AC-bda-01: without a schema, the DATABASE_URL default names the engine', () => {
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=mysql://u:p@h:3306/d\n' })).toEqual({
      needed: true,
      engine: 'mysql',
      source: 'env_example',
    });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=mariadb://u:p@h/d\n' })).toMatchObject({
      engine: 'mysql',
    });
    expect(
      detectDatabaseRequirement({ envExample: 'DATABASE_URL="postgresql://u:p@h:5432/d"\n' }),
    ).toMatchObject({ needed: true, engine: 'postgresql' });
  });

  it('BR-bda-03: an empty DATABASE_URL needs a database without naming the engine', () => {
    expect(detectDatabaseRequirement({ envExample: '# the app database\nDATABASE_URL=\n' })).toEqual({
      needed: true,
      engine: 'unknown',
      source: 'env_example',
    });
    // An inline comment is not a value.
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL= # set by the Play\n' })).toMatchObject({
      needed: true,
      engine: 'unknown',
    });
  });
});

describe('detectDatabaseRequirement — BR-bda-02 (AC-bda-02)', () => {
  it('AC-bda-02: no schema and no DATABASE_URL — the steps of today', () => {
    expect(detectDatabaseRequirement({ envExample: 'APP_KEY=changeme\n' })).toEqual({
      needed: false,
      engine: 'unknown',
      source: 'none',
    });
    expect(detectDatabaseRequirement({})).toMatchObject({ needed: false });
  });

  it('AC-bda-02: a SQLite schema needs no database step, even with DATABASE_URL declared', () => {
    expect(
      detectDatabaseRequirement({ prismaSchema: schema('sqlite'), envExample: 'DATABASE_URL=file:./dev.db\n' }),
    ).toEqual({ needed: false, engine: 'unknown', source: 'prisma_schema' });
  });

  it('AC-bda-02: a DATABASE_URL default in a file needs no database step', () => {
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=file:./data.db\n' })).toMatchObject({
      needed: false,
    });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=sqlite:./data.db\n' })).toMatchObject({
      needed: false,
    });
  });

  it('an engine the Play neither creates nor tests keeps the wizard of today', () => {
    expect(detectDatabaseRequirement({ prismaSchema: schema('mongodb') })).toMatchObject({ needed: false });
    expect(detectDatabaseRequirement({ prismaSchema: schema('sqlserver') })).toMatchObject({ needed: false });
  });
});

describe('datasourceProvider / engineOfUrl', () => {
  it('reads the provider of the datasource block and skips commented-out lines', () => {
    const commented = [
      'datasource db {',
      '  // provider = "sqlite"',
      '  provider = "mysql" // the server of the Play',
      '  url = env("DATABASE_URL")',
      '}',
    ].join('\n');
    expect(datasourceProvider(commented)).toBe('mysql');
    expect(datasourceProvider('generator client { provider = "prisma-client-js" }')).toBeNull();
  });

  it('only MySQL/MariaDB and PostgreSQL schemes are engines', () => {
    expect(engineOfUrl('mysql://u:p@h/d')).toBe('mysql');
    expect(engineOfUrl('POSTGRES://u:p@h/d')).toBe('postgresql');
    expect(engineOfUrl('file:./x.db')).toBeNull();
    expect(engineOfUrl('mongodb://h/d')).toBeNull();
    expect(engineOfUrl('not a url')).toBeNull();
  });
});
