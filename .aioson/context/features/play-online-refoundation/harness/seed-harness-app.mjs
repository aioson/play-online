// Fixture do RG-smoke: uma linha de App real para que o detalhe do app possa
// ser exercitado num host recém-instalado. `seed` imprime o slug; `clean`
// remove a linha. O pipeline de install de verdade é coberto pelas suítes de
// lifecycle e pelo smoke manual no VPS (ver dossiê).
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..', '..', '..');
const require = createRequire(join(repoRoot, 'apps', 'panel', 'package.json'));
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
const SLUG = 'rg-harness-app';
const mode = process.argv[2];

try {
  if (mode === 'seed') {
    const app = await prisma.app.upsert({
      where: { slug: SLUG },
      create: {
        slug: SLUG,
        version: '1.0.0',
        manifestSchemaVersion: '2.0',
        installDir: join(repoRoot, '.local-runtime', 'apps', SLUG),
        manifestSnapshot: { slug: SLUG, version: '1.0.0', targets: ['vps'] },
        status: 'running',
        installSource: 'marketplace',
        installedAt: new Date(),
      },
      update: { status: 'running', installSource: 'marketplace' },
      select: { id: true, slug: true },
    });
    await prisma.appRuntime.upsert({
      where: { appId: app.id },
      create: { appId: app.id, crashState: 'ok', restartCount60s: 0 },
      update: {},
    });
    console.log(app.slug);
  } else if (mode === 'clean') {
    await prisma.app.deleteMany({ where: { slug: SLUG } });
  } else {
    console.error('usage: seed-harness-app.mjs <seed|clean>');
    process.exitCode = 2;
  }
} finally {
  await prisma.$disconnect();
}
