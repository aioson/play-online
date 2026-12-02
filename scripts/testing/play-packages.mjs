#!/usr/bin/env node
// play-desktop-vps-bridge (CAP-pdvb-app-image, AC-pdvb-05, AC-pdvb-06,
// CAP-pdvb-security-gate) — the sample packages of the "Do Play" bench, in the
// Catálogo format the Play desktop sends (a zip with `manifest.json`, the
// code and the lockfile, no Dockerfile):
//
// - `npm-pg`: npm, PostgreSQL through Prisma (one migration) and a seed script;
// - `pnpm` and `yarn`: no dependencies, the lockfile of each manager;
// - `broken`: a build script that fails (AC-pdvb-06);
// - `probe`: the isolation probe — it answers, on `/probe`, what it could reach
//   of the platform: the Docker socket, the core, the platform database, the
//   Play API and another app (RULE-pdvb-16).
//
//   node scripts/testing/play-packages.mjs [--out=dist/bench-packages]
//
// The npm lockfile with Prisma is resolved once with `npm install
// --package-lock-only` and kept next to the zips.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const SERVER = (name) => `const http = require('node:http');
const port = Number(process.env.PORT || 3000);
http.createServer((req, res) => {
  if (req.url === '/api/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, app: '${name}', version: require('./package.json').version, database: Boolean(process.env.DATABASE_URL) })); }
  res.writeHead(200, { 'content-type': 'text/plain' }); res.end('${name} is up\\n');
}).listen(port, process.env.HOST || '0.0.0.0', () => console.log('${name} listening on ' + port));
`;

const PROBE = `const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
function gateway() {
  const line = fs.readFileSync('/proc/net/route', 'utf8').split('\\n').find((l) => l.split('\\t')[1] === '00000000');
  const hex = line ? line.split('\\t')[2] : '0100000A';
  return [3, 2, 1, 0].map((i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)).reverse().reverse().join('.');
}
function reach(host, port) {
  return new Promise((done) => {
    const socket = net.connect({ host, port, timeout: 1500 }, () => { socket.destroy(); done(true); });
    socket.on('error', () => done(false));
    socket.on('timeout', () => { socket.destroy(); done(false); });
  });
}
const port = Number(process.env.PORT || 3000);
http.createServer(async (req, res) => {
  if (req.url === '/api/health') { res.writeHead(200); return res.end('{"ok":true}'); }
  if (req.url.startsWith('/probe')) {
    const other = new URL(req.url, 'http://x').searchParams.get('other') || 'aioson-app-loja';
    const otherPort = Number(new URL(req.url, 'http://x').searchParams.get('port') || 3300);
    const gw = gateway();
    const result = {
      gateway: gw,
      docker_socket: fs.existsSync('/var/run/docker.sock'),
      core: await reach(gw, 5181),
      platform_db: await reach(gw, 3306),
      play_api: await reach(gw, 3004),
      panel: await reach(gw, 3003),
      other_app_by_name: await reach(other, otherPort),
      other_app_by_gateway: await reach(gw, otherPort),
      internet: await reach('1.1.1.1', 443),
    };
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(result));
  }
  res.writeHead(404); res.end();
}).listen(port, '0.0.0.0', () => console.log('probe listening on ' + port));
`;

const PRISMA_SCHEMA = `datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Visit {
  id        Int      @id @default(autoincrement())
  createdAt DateTime @default(now())
}
`;

const MIGRATION = `-- CreateTable
CREATE TABLE "Visit" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);
`;

const SQLITE_MIGRATION = 'CREATE TABLE records (id INTEGER PRIMARY KEY, value TEXT NOT NULL);\n';
const SQLITE_SERVER = `const http = require('node:http');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATABASE_URL.replace(/^file:/, ''));
db.exec('PRAGMA journal_mode=WAL');
http.createServer((req, res) => {
  if (req.method === 'POST') {
    db.prepare('INSERT INTO records (value) VALUES (?)').run(req.url.slice(1));
    fs.appendFileSync('/app/uploads/updates.txt', req.url.slice(1) + '\\n');
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ version: require('./package.json').version, rows: db.prepare('SELECT value FROM records ORDER BY id').all().map((row) => row.value) }));
}).listen(Number(process.env.PORT), '0.0.0.0');`;

const NPM_LOCK_EMPTY = (name, version) => JSON.stringify({ name, version, lockfileVersion: 3, requires: true, packages: { '': { name, version } } }, null, 2);
const PNPM_LOCK = "lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\n\nimporters:\n\n  .: {}\n";
const YARN_LOCK = '# THIS IS AN AUTOGENERATED FILE. DO NOT EDIT THIS FILE DIRECTLY.\n# yarn lockfile v1\n\n\n';

function manifest(slug, version, name, extra = {}) {
  return JSON.stringify({ slug, version, name, manifest_schema_version: '2.0', ...extra }, null, 2);
}

/** The npm lockfile of the Prisma package, resolved once against the registry. */
function npmPrismaLock(pkg, out) {
  const cached = join(out, 'npm-pg.package-lock.json');
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'npm-pg-lock-'));
  writeFileSync(join(dir, 'package.json'), pkg);
  const npm = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' });
  if (npm.status !== 0) throw new Error(`npm install --package-lock-only failed: ${npm.stderr}`);
  const lock = readFileSync(join(dir, 'package-lock.json'), 'utf8');
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(cached, lock);
  return lock;
}

export function packages({ out, version = '1.0.0' } = {}) {
  const npmPkg = JSON.stringify({
    name: 'loja-pg', version, private: true,
    scripts: { start: 'node server.js' },
    prisma: { seed: 'node seed.js' },
    devDependencies: { prisma: '5.22.0' },
    engines: { node: '22' },
  }, null, 2);
  const lock = npmPrismaLock(npmPkg, out);
  function sqlite(slug, seed) {
    return {
      'manifest.json': manifest(slug, version, slug, { data_dirs: version.endsWith('1') ? ['uploads', 'data'] : ['data', 'uploads'] }),
      'package.json': JSON.stringify({ ...JSON.parse(npmPkg), name: slug, ...(seed ? {} : { prisma: undefined }) }),
      'package-lock.json': lock,
      'server.js': SQLITE_SERVER,
      'seed.js': "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.env.DATABASE_URL.replace(/^file:/, '')); db.prepare('INSERT INTO records (value) VALUES (?)').run('seed'); db.close();\n",
      'prisma/schema.prisma': PRISMA_SCHEMA.replace('postgresql', 'sqlite').replace(/model Visit[\s\S]+/, 'model records {\n  id Int @id @default(autoincrement())\n  value String\n}\n'),
      'prisma/migrations/20261129000000_init/migration.sql': SQLITE_MIGRATION,
      'prisma/migrations/migration_lock.toml': 'provider = "sqlite"\n',
      '.env.example': 'DATABASE_URL=file:./data/store.db\n',
    };
  }
  return {
    'npm-pg': {
      'manifest.json': manifest('loja-pg', version, 'Loja PG'),
      'package.json': npmPkg,
      'package-lock.json': lock,
      'server.js': SERVER('loja-pg'),
      'seed.js': "console.log('seed ran with ' + (process.env.DATABASE_URL ? 'a database' : 'no database'));\n",
      'prisma/schema.prisma': PRISMA_SCHEMA,
      'prisma/migrations/20261129000000_init/migration.sql': MIGRATION,
      'prisma/migrations/migration_lock.toml': 'provider = "postgresql"\n',
    },
    sqlite: sqlite('loja-sqlite', true),
    'sqlite-empty': sqlite('loja-sem-seed', false),
    mysql: {
      'manifest.json': manifest('loja-mysql', version, 'Loja MySQL'),
      'package.json': JSON.stringify({ name: 'loja-mysql', version, private: true, scripts: { start: 'node server.js' } }),
      'package-lock.json': NPM_LOCK_EMPTY('loja-mysql', version),
      'server.js': SERVER('loja-mysql'),
      'app-config.yaml': 'database:\n  supported_drivers: [mysql]\n',
      '.env.example': 'PROJECT_QUEUE_REDIS_URL=\n',
    },
    empty: {
      'manifest.json': manifest('loja-sem-dados', version, 'Loja sem dados'),
      'package.json': JSON.stringify({ name: 'loja-sem-dados', version, private: true, scripts: { start: 'node server.js' } }),
      'package-lock.json': NPM_LOCK_EMPTY('loja-sem-dados', version),
      'server.js': SERVER('loja-sem-dados'),
    },
    pnpm: {
      'manifest.json': manifest('notas-pnpm', version, 'Notas pnpm'),
      'package.json': JSON.stringify({ name: 'notas-pnpm', version, private: true, packageManager: 'pnpm@9.15.9', scripts: { start: 'node server.js', build: 'node -e "console.log(\'built\')"' } }, null, 2),
      'pnpm-lock.yaml': PNPM_LOCK,
      'server.js': SERVER('notas-pnpm'),
    },
    yarn: {
      'manifest.json': manifest('agenda-yarn', version, 'Agenda yarn'),
      'package.json': JSON.stringify({ name: 'agenda-yarn', version, private: true, packageManager: 'yarn@1.22.22', scripts: { start: 'node server.js' } }, null, 2),
      'yarn.lock': YARN_LOCK,
      'server.js': SERVER('agenda-yarn'),
    },
    broken: {
      'manifest.json': manifest('loja-pg', version, 'Loja PG'),
      'package.json': JSON.stringify({ name: 'loja-pg', version, private: true, scripts: { start: 'node server.js', build: 'node -e "process.exit(1)"' } }, null, 2),
      'package-lock.json': NPM_LOCK_EMPTY('loja-pg', version),
      'server.js': SERVER('loja-pg'),
    },
    probe: {
      'manifest.json': manifest('sonda', version, 'Sonda de isolamento'),
      'package.json': JSON.stringify({ name: 'sonda', version, private: true, scripts: { start: 'node server.js' } }, null, 2),
      'package-lock.json': NPM_LOCK_EMPTY('sonda', version),
      'server.js': PROBE,
    },
  };
}

/** A zip with the files stored as they are (no compression). */
export function zipOf(path, files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = Buffer.from(body, 'utf8');
    const crc = crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const size = centrals.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([...locals, ...centrals, end]));
}

export function writePackages({ out = join(REPO, 'dist/bench-packages'), version = '1.0.0' } = {}) {
  mkdirSync(out, { recursive: true });
  const written = {};
  for (const [name, files] of Object.entries(packages({ out, version }))) {
    const path = join(out, `${name}-${version}.zip`);
    zipOf(path, files);
    written[name] = path;
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
  const written = writePackages({ ...(args.out ? { out: resolve(args.out) } : {}), ...(args.version ? { version: args.version } : {}) });
  console.log(JSON.stringify(written, null, 2));
}
