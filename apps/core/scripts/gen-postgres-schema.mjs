#!/usr/bin/env node
// Generates prisma/schema.postgresql.prisma from prisma/schema.prisma by
// swapping the datasource provider. Source-of-truth is the MySQL schema; the
// Postgres variant is a derived artifact (committed for traceability + diffing).
//
// Prisma 5 does not accept env() in datasource.provider, so we cannot switch
// at runtime. Build-time codegen is the chosen workaround (architecture decision
// — see architecture-aioson-play-online.md § "Decisões Phase 1").

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const srcPath = resolve(here, '..', 'prisma', 'schema.prisma');
const outPath = resolve(here, '..', 'prisma', 'schema.postgresql.prisma');

const src = readFileSync(srcPath, 'utf8');

const out = src.replace(
  /datasource db \{\s*provider = "mysql"\s*url\s*=\s*env\("DATABASE_URL"\)\s*\}/,
  'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}',
);

if (out === src) {
  console.error('gen-postgres-schema: provider swap did not apply — check schema.prisma datasource block');
  process.exit(1);
}

const header =
  '// GENERATED FILE — do not edit by hand.\n' +
  '// Source: prisma/schema.prisma (MySQL).\n' +
  '// Regenerate via: pnpm --filter @aioson-play-online/core run prisma:gen-postgres\n\n';

writeFileSync(outPath, header + out, 'utf8');
console.log('wrote', outPath);
