#!/usr/bin/env node
// Applies the Postgres migration set (prisma/migrations-postgresql) against
// DATABASE_URL.
//
// Prisma 5 resolves the migrations directory as the `migrations/` folder that
// sits next to the schema it was given, and offers no flag to point elsewhere.
// `prisma migrate deploy --schema prisma/schema.postgresql.prisma` therefore
// read prisma/migrations — the MySQL set — and died with P3019 (provider
// mismatch against migration_lock.toml). Nothing ever executed the Postgres
// twins. This script stages the generated Postgres schema together with the
// Postgres set in one throwaway directory so Prisma finds the right pair.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const core = resolve(here, '..');
const prismaDir = join(core, 'prisma');
const schemaSource = join(prismaDir, 'schema.postgresql.prisma');
const migrationsSource = join(prismaDir, 'migrations-postgresql');
const stageDir = join(prismaDir, '.postgres-deploy');

if (!existsSync(schemaSource)) {
  console.error(`migrate-deploy-postgres: ${schemaSource} missing — run prisma:gen-postgres first`);
  process.exit(1);
}

rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });
cpSync(schemaSource, join(stageDir, 'schema.prisma'));
cpSync(migrationsSource, join(stageDir, 'migrations'), { recursive: true });

const extraArgs = process.argv.slice(2);
const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['prisma', 'migrate', 'deploy', '--schema', join(stageDir, 'schema.prisma'), ...extraArgs],
  { cwd: core, stdio: 'inherit', shell: process.platform === 'win32' },
);

rmSync(stageDir, { recursive: true, force: true });
process.exit(result.status ?? 1);
