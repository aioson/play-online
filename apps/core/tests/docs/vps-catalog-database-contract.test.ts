import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { detectDatabaseRequirement } from '../../src/app-database/database-requirement.js';

// banco-do-app (CAP-bda-wizard-step, AC-bda-16) — the publishing contract for
// VPS tells a publisher how an app declares its database and what the Play
// delivers. The PRD reviews it by hand; this keeps the section from drifting
// away from what the code decides: every row of its table is fed to the real
// `detectDatabaseRequirement`, and each promise the AC lists is still written.

const DOC = join(import.meta.dirname, '..', '..', '..', '..', '.aioson', 'docs', 'integrations', 'play-online-vps-catalog.md');
const doc = readFileSync(DOC, 'utf8');

function section(): string {
  const start = doc.indexOf('### 3.2 Banco do app');
  expect(start, 'the database section of the contract').toBeGreaterThan(-1);
  const next = doc.indexOf('\n### ', start + 1);
  return doc.slice(start, next === -1 ? undefined : next);
}

describe('the VPS publishing contract — the app database (AC-bda-16)', () => {
  it('AC-bda-16: says how an app declares it — DATABASE_URL in the .env.example and the engine in the Prisma provider', () => {
    const text = section();
    expect(text).toContain('`DATABASE_URL`');
    expect(text).toContain('`.env.example`');
    expect(text).toContain('`provider = "mysql"`');
    expect(text).toContain('`provider = "postgresql"`');
    expect(text).toContain('`provider = "sqlite"`');
    expect(text).toMatch(/manifest \*\*não\*\* tem campo de banco/);
  });

  it('AC-bda-16: every row of its detection table is what the Play really decides', () => {
    const schema = (provider: string) => `datasource db {\n  provider = "${provider}"\n  url = env("DATABASE_URL")\n}\n`;
    expect(detectDatabaseRequirement({ prismaSchema: schema('mysql') })).toMatchObject({ needed: true, engine: 'mysql' });
    expect(detectDatabaseRequirement({ prismaSchema: schema('postgresql') })).toMatchObject({ needed: true, engine: 'postgresql' });
    expect(detectDatabaseRequirement({ prismaSchema: schema('sqlite') })).toMatchObject({ needed: false });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=mysql://u:p@h:3306/d\n' })).toMatchObject({ needed: true, engine: 'mysql' });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=postgresql://u:p@h:5432/d\n' })).toMatchObject({ needed: true, engine: 'postgresql' });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=\n' })).toEqual({ needed: true, engine: 'unknown', source: 'env_example' });
    expect(detectDatabaseRequirement({ envExample: 'DATABASE_URL=file:./dev.db\n' })).toMatchObject({ needed: false });
    expect(detectDatabaseRequirement({ envExample: 'PORT=3000\n' })).toMatchObject({ needed: false });
  });

  it('AC-bda-16: says what the Play delivers — exclusive database and user, DATABASE_URL in the .env, migrations at install, update and on the app page', () => {
    const text = section();
    expect(text).toContain('`aioson_app_<slug>`');
    expect(text).toMatch(/usuário exclusivo com permissão\s+\*\*só nesse banco\*\*/);
    expect(text).toMatch(/`DATABASE_URL` desse banco no `\.env` do app/);
    expect(text).toContain('na instalação');
    expect(text).toContain('"Reinstalar versão atual"');
    expect(text).toContain('"Aplicar migrations"');
    expect(text).toContain('Desinstalar apaga o banco e o usuário');
  });

  it('AC-bda-16: says the Play applies only Prisma migrations, and apps with another tool apply their own on start', () => {
    const text = section();
    expect(text).toContain('`prisma/schema.prisma` **e** a pasta `prisma/migrations/`');
    expect(text).toContain('`prisma migrate deploy`');
    expect(text).toMatch(/outra ferramenta[\s\S]*aplica as próprias migrations ao iniciar/);
  });

  it('AC-bda-16: says when the owner sees the external connection — and that it is never deleted', () => {
    const text = section();
    expect(text).toContain('Quando o dono vê a conexão externa');
    expect(text).toMatch(/o app usa PostgreSQL e o servidor do Play é MariaDB\/MySQL/);
    expect(text).toMatch(/o servidor do\s+Play é PostgreSQL/);
    expect(text).toMatch(/não tem permissão de criar bancos/);
    expect(text).toMatch(/\*\*nunca\*\* o apaga/);
  });
});
