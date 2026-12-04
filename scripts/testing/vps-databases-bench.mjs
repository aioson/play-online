#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

import { packages, writePackages, zipOf } from './play-packages.mjs';

const VPS = 'aioson-plain-os';
const DESKTOP = 'aioson-play-desktop';
const DATABASE_PORTS = { postgresql: 5432, mysql: 3306 };
// The Docker image build alone has a 20-minute deadline in the core.
const FIXTURE_INSTALL_TIMEOUT_MS = 25 * 60_000;

function docker(args, input, timeout = 30_000) {
  return spawnSync('docker', args, { encoding: 'utf8', input, timeout });
}

function requireOutput(result, description) {
  if (result.status !== 0) {
    throw new Error(`${description} (exit ${result.status ?? result.error?.code ?? 'unknown'})`);
  }
  return result.stdout.trim();
}

function onVps(...args) {
  return docker(['exec', VPS, ...args]);
}

function inspect(name, template) {
  return requireOutput(onVps('docker', 'inspect', '--format', template, name), `Could not inspect ${name}`);
}

function findDatabases(apps) {
  const output = requireOutput(onVps('docker', 'ps', '--filter', 'label=aioson.role=database',
    '--format', '{{.Names}} {{.Label "aioson.app"}} {{.Label "aioson.database"}}'),
  'Start the installed Plain OS bench before running reach');
  return output.split(/\r?\n/).flatMap((line) => {
    const [name, slug, engine] = line.split(' ');
    if (!Object.hasOwn(DATABASE_PORTS, engine) || name !== `aioson-app-${slug}-db`
      || (apps.length > 0 && !apps.includes(slug))) return [];
    const networks = JSON.parse(inspect(name, '{{json .NetworkSettings.Networks}}'));
    const address = networks[`aioson-app-${slug}`]?.IPAddress;
    if (!isIPv4(address)) throw new Error(`${name} has no IPv4 address on the app network`);
    return [{ name, slug, engine, address, port: DATABASE_PORTS[engine] }];
  });
}

const CORE_PROBE = `
  const socket = require('node:net').createConnection({ host: process.argv[1], port: Number(process.argv[2]) });
  socket.setTimeout(5000);
  socket.once('connect', () => socket.destroy());
  socket.once('timeout', () => socket.destroy(new Error('TCP timeout')));
  socket.once('error', (error) => { console.error(error.code ?? error.message); process.exitCode = 1; });
`;

// A forward can accept its local socket even when sshd fails to connect to the
// destination. Read bytes from a database handshake to prove the forwarded path.
const SSH_PROBE = String.raw`
set -eu
address=$1
port=$2
engine=$3
control_dir=$(mktemp -d)
control="$control_dir/ssh"
ssh_options='-o StrictHostKeyChecking=yes -o UserKnownHostsFile=/root/known_hosts -o ConnectTimeout=5 -o BatchMode=yes'
cleanup() {
  ssh $ssh_options -S "$control" -O exit root@vps-bench >/dev/null 2>&1 || true
  rmdir "$control_dir" 2>/dev/null || true
}
trap cleanup EXIT
local_port=15433
ssh $ssh_options -i /root/play-key -o ExitOnForwardFailure=yes -M -S "$control" \
  -fN -L "127.0.0.1:$local_port:$address:$port" root@vps-bench

if [ "$engine" = postgresql ]; then
  reply=$(printf '\000\000\000\010\004\322\026\057' | nc -w 5 127.0.0.1 "$local_port" | dd bs=1 count=1 2>/dev/null)
  [ "$reply" = S ] || [ "$reply" = N ]
else
  version=$(nc -w 5 127.0.0.1 "$local_port" </dev/null | dd bs=1 count=5 2>/dev/null | od -An -tu1 | awk '{ print $5 }')
  [ "$version" = 10 ]
fi
`;

function probeDatabase(database) {
  const { name, engine, address, port } = database;
  const direct = onVps('docker', 'exec', 'aioson-core', 'node', '-e', CORE_PROBE, address, String(port));
  const forward = docker(['exec', '-i', DESKTOP, 'sh', '-s', '--', address, String(port), engine], SSH_PROBE);
  const bindings = requireOutput(onVps('docker', 'port', name), `Could not read port bindings for ${name}`);
  const checks = [
    ['core reaches the database IP', direct.status === 0],
    ['SSH local forward reaches the database protocol', forward.status === 0],
    ['database has no published ports', bindings === ''],
  ];

  for (const [description, passed] of checks) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}: ${description}`);
  return checks.every(([, passed]) => passed);
}

function checkMysqlJournal(name) {
  if (inspect(name, '{{.HostConfig.LogConfig.Type}}') !== 'journald') {
    throw new Error(`${name} does not use journald`);
  }
  const logEvidence = requireOutput(onVps('bash', '-o', 'pipefail', '-c',
    'journalctl --no-pager --quiet -o cat "CONTAINER_NAME=$1" | awk \'/GENERATED ROOT PASSWORD/ { found=1 } END { print NR ? (found ? "present" : "absent") : "no entries" }\'',
    'bash', name), `Could not check the MySQL journal for ${name}`);
  console.log(`OQ2   ${name}: generated root password marker ${logEvidence}`);
}

function reach(apps) {
  const firewall = requireOutput(onVps('ufw', 'status'), 'Could not read the installer firewall state');
  if (!/^Status: active\b/m.test(firewall)) throw new Error('UFW is not active in the installed VPS');
  if (inspect('aioson-core', '{{.HostConfig.NetworkMode}}') !== 'host') throw new Error('Core is not using host networking');
  const databases = findDatabases(apps);
  if (databases.length === 0) throw new Error('Publish a database-backed app on the installed bench before running reach');

  let passed = true;
  for (const database of databases) {
    if (!probeDatabase(database)) passed = false;
    if (database.engine === 'mysql') checkMysqlJournal(database.name);
  }
  if (!databases.some(({ engine }) => engine === 'mysql')) console.log('OQ2   no running MySQL app available');
  return passed;
}

function workbench(procedure, input, method = 'POST') {
  return coreRequest(`sqlWorkbench.${procedure}`, input, method);
}

// The first Auth start on a fresh VPS pulls its image; the panel's call to the
// core has no deadline of its own beyond fetch's 300 s, so the bench waits as long.
const AUTH_START_SECONDS = 300;

function coreRequest(procedure, input, method = 'POST', session = 'vad-bench', maxSeconds = 15) {
  const route = `http://127.0.0.1:5181/trpc/${procedure}`;
  const url = method === 'GET' && input ? `${route}?input=${encodeURIComponent(JSON.stringify(input))}` : route;
  const result = docker(['exec', '-i', VPS, 'bash', '-s', '--', method, url, session, String(maxSeconds)], String.raw`
set -euo pipefail
secret=$(grep '^INTERNAL_API_SECRET=' /opt/aioson/play-online/.env | cut -d= -f2- | tr -d '"')
method=$1
url=$2
set -- --max-time "$4" -sS -X "$method" -H "x-actor-user: session:$3"
if [ "$method" = POST ]; then
  body=$(mktemp)
  trap 'rm -f "$body"' EXIT
  cat > "$body" <<'VAD_BENCH_REQUEST'
${JSON.stringify(input ?? {})}
VAD_BENCH_REQUEST
  set -- "$@" -H 'content-type: application/json' --data-binary "@$body"
fi
printf 'header = "x-internal-auth: %s"\n' "$secret" | curl -K - "$@" "$url"
`, (maxSeconds + 15) * 1000);
  const output = JSON.parse(requireOutput(result, `The core did not answer ${procedure}`));
  if (!output.result) {
    const code = output.error?.data?.code ?? 'no result';
    const detail = procedure === 'installWizard.prepare' ? output.error?.message : null;
    throw new Error(`${procedure} returned ${code}${detail ? `: ${detail}` : ''}`);
  }
  return output.result.data;
}

function requireCheck(name, passed) {
  if (!passed) throw new Error(name);
  console.log(`PASS  ${name}`);
}

function snapshot() {
  const containers = requireOutput(onVps('docker', 'ps', '--format', '{{.Names}} {{.ID}}'), 'Could not snapshot VPS containers');
  const processes = requireOutput(onVps('ps', '-eo', 'comm='), 'Could not snapshot VPS processes')
    .split('\n').filter((name) => name !== 'ps').sort();
  const listeners = requireOutput(onVps('bash', '-c', 'ss -ltnH | awk \'{ print $4 }\' | sort'), 'Could not snapshot VPS listeners');
  return JSON.stringify({ containers: containers.split('\n').sort(), processes, listeners });
}

// A PostgreSQL autovacuum worker or a session still closing shows up in one
// read and is gone in the next; a forward, listener or container left running
// stays. Both reads therefore wait for the VPS to settle before comparing.
async function settledSnapshot() {
  let previous = snapshot();
  for (let attempt = 0; attempt < 5; attempt++) {
    await delay(1_000);
    const current = snapshot();
    if (current === previous) return current;
    previous = current;
  }
  return previous;
}

async function unchangedSince(before) {
  let after = snapshot();
  for (let attempt = 0; attempt < 5 && after !== before; attempt++) {
    await delay(2_000);
    after = snapshot();
  }
  if (after !== before) {
    const [was, now] = [JSON.parse(before), JSON.parse(after)];
    // Counted per name: one more `postgres` among six is still a difference.
    const counts = (value) => (Array.isArray(value) ? value : String(value).split('\n'))
      .reduce((map, item) => map.set(item, (map.get(item) ?? 0) + 1), new Map());
    for (const key of Object.keys(was)) {
      const [old, fresh] = [counts(was[key]), counts(now[key])];
      const changed = [...new Set([...old.keys(), ...fresh.keys()])]
        .filter((item) => old.get(item) !== fresh.get(item))
        .map((item) => `${item} ${old.get(item) ?? 0}→${fresh.get(item) ?? 0}`);
      if (changed.length) console.log(`DIFF  ${key}: ${changed.join(', ')}`);
    }
  }
  return after === before;
}

const PROBE_TABLE = 'vad_workbench_probe';

function seedWorkbenchTable(name) {
  const result = docker(['exec', '-i', VPS, 'docker', 'exec', '-i', name, 'sh', '-c',
    'user="$POSTGRES_USER"; if [ "$AIOSON_DB_OWNER_SPLIT" = 1 ]; then user="$POSTGRES_DB"; fi; exec psql -X -q --no-password -v ON_ERROR_STOP=1 -U "$user" -d "$POSTGRES_DB"'], `
    CREATE TABLE IF NOT EXISTS ${PROBE_TABLE} (id integer PRIMARY KEY, title text NOT NULL);
    INSERT INTO ${PROBE_TABLE} (id, title) VALUES (1, 'before') ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title;
  `);
  requireOutput(result, 'Could not migrate the PostgreSQL app fixture');
}

function editProbeRow(databaseKey, name) {
  const query = (sql) => workbench('execute', { databaseKey, tabId: 'vad-bench-query', sql });
  const table = { schema: 'public', name: PROBE_TABLE };
  const read = () => query(`SELECT title FROM ${PROBE_TABLE} WHERE id = 1`);
  requireCheck('AC-vad-06 grants cover a table created after opening the database', read()?.rows?.[0]?.[0] === 'before');
  requireCheck('AC-vad-08 writing is protected', query(`UPDATE ${PROBE_TABLE} SET title = 'after' WHERE id = 1`).kind === 'refused');
  applyWorkbenchEdit(databaseKey, name, table, { pk: '1', column: 'title', original: 'before', value: 'after' });
  requireCheck('AC-vad-08 edit persists through a new session', read()?.rows?.[0]?.[0] === 'after');
}

function applyWorkbenchEdit(databaseKey, name, table, edit) {
  workbench('grantWrite', { databaseKey, typedName: name });
  try {
    const result = workbench('applyEdits', { databaseKey, table, primaryKey: 'id', edits: [edit] });
    requireCheck('AC-vad-08 the Workbench applies the cell edit', result.kind === 'applied');
  } finally {
    workbench('revokeWrite', { databaseKey });
  }
  requireCheck('AC-vad-08 the database returns to protected', workbench('writeStatus', { databaseKey }, 'GET').state === 'protected');
}

function assertWorkbenchSecretIsPrivate(database) {
  const credential = `
import { PrismaClient } from '@prisma/client';
import { decryptDatabaseSecret } from './dist/database-services/secret-crypto.js';
const prisma = new PrismaClient();
try {
  const app = await prisma.app.findUniqueOrThrow({ where: { slug: process.argv[1] }, select: { id: true } });
  const row = await prisma.workbenchCredential.findFirstOrThrow({ where: { serverKey: 'app:' + app.id } });
  process.stdout.write(decryptDatabaseSecret(row));
} finally {
  await prisma.$disconnect();
}
`;
  const result = docker(['exec', '-i', VPS, 'bash', '-s', '--', database.slug, database.name, credential], String.raw`
set -euo pipefail
password=$(docker exec -w /opt/aioson/play-online-src/apps/core aioson-core node --input-type=module -e "$3" "$1")
[ -n "$password" ]
if ps -eo args | grep -F -f <(printf '%s\n' "$password") >/dev/null; then exit 1; fi
for service in aioson-core "$2"; do
  if journalctl --quiet --no-pager -o cat "CONTAINER_NAME=$service" | grep -F -f <(printf '%s\n' "$password") >/dev/null; then
    exit 1
  fi
done
`);
  requireCheck('AC-vad-06 the workbench password stays out of process arguments and journals', result.status === 0);
}

async function workbenchSmoke(apps) {
  const fixtures = findDatabases(apps);
  const pg = fixtures.find(({ engine, slug }) => engine === 'postgresql' && slug === 'loja-pg')
    ?? fixtures.find(({ engine }) => engine === 'postgresql');
  const mysql = fixtures.find(({ engine }) => engine === 'mysql');
  if (!pg || !mysql) throw new Error('The workbench smoke needs one installed app per database engine');

  const databaseKey = `app:${pg.slug}`;
  const before = await settledSnapshot();
  const catalog = workbench('catalog', undefined, 'GET');
  const entries = catalog.origins.find(({ kind }) => kind === 'app_container')?.databases ?? [];
  const entry = entries.find(({ key }) => key === databaseKey);
  requireCheck('AC-vad-01 both real app databases are in the Docker catalog', !!entry && entries.some(({ key }) => key === `app:${mysql.slug}`));
  requireCheck('AC-vad-02 the platform database is protected', catalog.platformReason === 'platform_protected' && !catalog.origins.some(({ kind }) => kind === 'play_server'));
  requireCheck('AC-vad-06 PostgreSQL opens through the Workbench', workbench('inspect', { databaseKey }, 'GET').kind === 'tables');
  requireCheck('AC-vad-01 MySQL opens through the Workbench', workbench('inspect', { databaseKey: `app:${mysql.slug}` }, 'GET').kind === 'tables');
  seedWorkbenchTable(pg.name);
  editProbeRow(databaseKey, entry.name);
  assertWorkbenchSecretIsPrivate(pg);
  requireCheck('AC-vad-05 opening and closing creates no persistent process, port or container', await unchangedSince(before));

  requireOutput(onVps('docker', 'stop', pg.name), 'Could not stop the disposable PostgreSQL fixture');
  try {
    const state = workbench('inspect', { databaseKey }, 'GET');
    requireCheck('AC-vad-12 the stopped container is reported as stopped', state.kind === 'unavailable' && state.reason === 'database_stopped');
  } finally {
    requireOutput(onVps('docker', 'start', pg.name), 'Could not restart the disposable PostgreSQL fixture');
  }
  return true;
}

async function smoke(apps) {
  if (apps.length === 0) await prepareSmokeApps();
  return reach(apps) && await workbenchSmoke(apps) && await ownerSplit() && copies() && await removed() && await tunnel() && await services() && await restore();
}

async function prepareSmokeApps() {
  const installed = findDatabases([]);
  if (!installed.some(({ engine }) => engine === 'mysql')) await installCatalogApp();
  if (installed.some(({ engine }) => engine === 'postgresql')) return;

  const paths = writePackages();
  const fixture = { file: paths['npm-pg'], name: 'Loja PG', key: 'draft:3cb652a4-bb01-49da-b0ff-991f75b8d901' };
  return publishThroughTunnel(fixture);
}

async function publishThroughTunnel(fixture) {
  return withPlayTunnel((credential) => publishSmokeApp(fixture, credential));
}

async function withPlayTunnel(runTest) {
  const { secrets: { credential } } = JSON.parse(readFileSync(new URL('../../dist/bench-release/installed-secrets.json', import.meta.url), 'utf8'));
  const run = docker(['exec', '-i', DESKTOP, 'sh', '-s'], String.raw`
set -eu
control_dir=$(mktemp -d)
control="$control_dir/ssh"
ssh -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/root/known_hosts -o ConnectTimeout=5 -o BatchMode=yes \
  -o ExitOnForwardFailure=yes -i /root/play-key -M -S "$control" -fN -L 127.0.0.1:15434:127.0.0.1:3004 root@vps-bench
printf '%s\n' "$control"
`);
  const control = requireOutput(run, 'Could not open the fixture publication tunnel');
  try {
    return await runTest(credential, control);
  } finally {
    docker(['exec', DESKTOP, 'ssh', '-S', control, '-O', 'exit', 'root@vps-bench']);
    docker(['exec', DESKTOP, 'rmdir', control.slice(0, -4)]);
  }
}

// While the core builds an image, or right after the bench reinstalls the
// platform, a single status read can outlast the 30-second Docker call or get
// no answer. The read is idempotent and the loop deadline still bounds the wait.
function slowRead(read) {
  try {
    return read();
  } catch (error) {
    if (/^(The core did not answer \S+|Could not call the disposable Play API) \(exit [^)]+\)$/.test(error.message)) return null;
    throw error;
  }
}

// A removal first copies the app's data and then removes its containers; on a
// loaded bench that takes far longer than a status read.
function removeFixture(slug) {
  return coreRequest('playDesktop.removeApp', { id: slug }, 'POST', 'vad-bench', 180);
}

async function installCatalogApp(slug = 'db-probe') {
  const mark = JSON.parse(requireOutput(onVps('cat', '/etc/aioson-play-online/install.json'), 'Could not read the test installation owner'));
  const marketplace = process.env.BENCH_MARKETPLACE_INTERNAL_URL ?? 'http://aioson-marketplace:8080';
  const signIn = docker(['exec', '-i', VPS, 'curl', '-fsS', '--max-time', '15', '-H', 'content-type: application/json',
    '--data-binary', '@-', `${marketplace}/api/app-auth/token`],
  JSON.stringify({ email: 'dono-vps@simulacao.test', password: 'simulacao-2026' }));
  const { bearer: ownerBearer } = JSON.parse(requireOutput(signIn, 'Could not sign in to the test marketplace'));
  const { sessionId } = coreRequest('installWizard.create', { appSlug: slug, manifestVersion: '0.1.0', ownerUserId: mark.owner_user_id });
  const advance = (action, data) => coreRequest('installWizard.advance', { sessionId, action, data });
  try {
    advance('advance', { hostname: `${slug}.vad.test` });
    const preparation = coreRequest('installWizard.prepare', { sessionId, ownerBearer });
    if (!preparation.ok) throw new Error(`Catalog fixture preparation failed: ${preparation.reason}`);
    const next = advance('advance', { env: {} });
    if (next.step === 'database') advance('advance');
    advance('advance');
    advance('start_install');
    console.log(`Installing the Catalog fixture ${slug}`);
    const deadline = performance.now() + FIXTURE_INSTALL_TIMEOUT_MS;
    while (performance.now() < deadline) {
      const session = slowRead(() => coreRequest('installWizard.get', { sessionId }, 'GET'));
      if (session?.step === 'done') return;
      if (session?.step === 'error') throw new Error(`The Catalog fixture failed at ${session.errorStep ?? 'unknown'}`);
      await delay(2_000);
    }
    throw new Error('The Catalog fixture did not finish installing');
  } catch (error) {
    try {
      coreRequest('installWizard.cancel', { sessionId, actorUserId: mark.owner_user_id });
    } catch {
      // The install may already have reached a terminal state.
    }
    throw error;
  }
}

async function publishSmokeApp(fixture, credential) {
  const artifact = '/tmp/vad-workbench-smoke.zip';
  requireOutput(docker(['cp', fixture.file, `${DESKTOP}:${artifact}`]), 'Could not stage the database-backed test app');
  const api = (path, args = []) => JSON.parse(requireOutput(docker(
    ['exec', '-i', DESKTOP, 'curl', '-sS', '--max-time', '20', '--config', '-', ...args, `http://127.0.0.1:15434/api/play-desktop/v1${path}`],
    `header = "Authorization: Bearer ${credential}"\n`,
  ), 'Could not call the disposable Play API'));
  try {
    const meta = JSON.stringify({ project_key: fixture.key, project_label: fixture.name, app_name: fixture.name, seed: fixture.seed ?? false });
    const started = api('/publish', ['--form-string', `meta=${meta}`, '-F', `artifact=@${artifact};type=application/zip`]);
    if (!started.operation_id) throw new Error(`The fixture publication was rejected: ${started.code ?? 'no operation'}`);
    console.log(`Publishing the Play fixture ${fixture.name}`);
    const deadline = performance.now() + FIXTURE_INSTALL_TIMEOUT_MS;
    while (performance.now() < deadline) {
      const operation = slowRead(() => api(`/operations/${started.operation_id}`));
      if (operation?.state === 'succeeded') return;
      if (operation?.state === 'failed') {
        const step = operation.steps?.find((item) => item.state === 'failed')?.id ?? 'unknown';
        throw new Error(`Fixture publication failed for ${fixture.name} at ${step} (${operation.result?.code ?? operation.error?.code ?? 'no code'})`);
      }
      await delay(2_000);
    }
    throw new Error(`Fixture publication timed out for ${fixture.name}`);
  } finally {
    docker(['exec', DESKTOP, 'rm', '-f', artifact]);
  }
}

// Each case installs an isolated copy of the real notes app. Unique slugs keep
// existing bench apps available, including the legacy credential walkthrough.
const marketplaceApps = fileURLToPath(new URL('../../docker/dev-vps/marketplace/apps/', import.meta.url));
const migrationFile = 'prisma/migrations/20260911000001_init/migration.sql';

function ownerFixture(slug, engine, channel) {
  const files = {};
  for (const name of ['manifest.json', 'package.json', 'package-lock.json', 'server.mjs', 'prisma/schema.prisma', migrationFile, 'prisma/migrations/migration_lock.toml']) {
    files[name] = readFileSync(join(marketplaceApps, 'db-probe', name), 'utf8');
  }
  files['manifest.json'] = JSON.stringify({ ...JSON.parse(files['manifest.json']), slug, name: slug });
  files['server.mjs'] = files['server.mjs'].replace("listen(PORT, '127.0.0.1'", "listen(PORT, '0.0.0.0'");
  const pkg = JSON.parse(files['package.json']);
  pkg.prisma = { seed: 'node seed.mjs' };
  files['seed.mjs'] = "import { PrismaClient } from '@prisma/client'; const db = new PrismaClient(); try { await db.note.upsert({ where: { id: 1 }, update: {}, create: { text: 'fixture-seed' } }); } finally { await db.$disconnect(); }";
  // Play runs the declared Prisma seed; Catalog runs the app's start script.
  if (channel === 'catalog') pkg.scripts.start = 'node seed.mjs && node server.mjs';
  files['package.json'] = JSON.stringify(pkg);
  if (engine === 'postgresql') {
    files['prisma/schema.prisma'] = files['prisma/schema.prisma'].replace('provider = "mysql"', 'provider = "postgresql"');
    files['prisma/migrations/migration_lock.toml'] = 'provider = "postgresql"';
    files[migrationFile] = 'CREATE TABLE notes (id SERIAL PRIMARY KEY, text VARCHAR(500) NOT NULL, created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);';
  }
  return files;
}

async function installOwnerFixture(slug, engine, channel, worker = false) {
  const out = resolve('dist/bench-packages');
  if (engine === 'sqlite') mkdirSync(out, { recursive: true });
  const files = engine === 'sqlite' ? packages({ out }).sqlite : ownerFixture(slug, engine, channel);
  if (worker) {
    files['manifest.json'] = JSON.stringify({
      ...JSON.parse(files['manifest.json']), manifest_schema_version: '2.1',
      workers: [{ name: 'consumer', command: 'node worker.mjs', memory: '64M' }],
    });
    files['worker.mjs'] = "import { PrismaClient } from '@prisma/client'; const db = new PrismaClient(); setInterval(() => db.$queryRaw`SELECT 1`.catch(() => {}), 200);\n";
  }
  if (engine === 'sqlite') {
    files['manifest.json'] = JSON.stringify({ ...JSON.parse(files['manifest.json']), slug, name: slug });
    files['.env.example'] += 'REDIS_URL=redis://localhost:6379\n';
  }
  if (channel === 'play') {
    const dir = mkdtempSync(join(tmpdir(), 'vad-owner-'));
    try {
      const file = join(dir, 'fixture.zip');
      zipOf(file, files);
      await publishThroughTunnel({ file, name: slug, key: `draft:${randomUUID()}`, seed: true });
    } finally { rmSync(dir, { recursive: true, force: true }); }
    return;
  }
  const dir = join(marketplaceApps, slug);
  mkdirSync(dir);
  try {
    for (const [name, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), contents);
    }
    const marketplace = process.env.BENCH_MARKETPLACE_INTERNAL_URL ?? 'http://aioson-marketplace:8080';
    const packed = JSON.parse(requireOutput(onVps('curl', '-fsS', `${marketplace}/__repack`), 'Could not register the disposable test app'));
    requireCheck('Catalog serves the new Prisma fixture', packed.packed.includes(slug));
    await installCatalogApp(slug);
  } finally {
    if (dirname(resolve(dir)) === resolve(marketplaceApps)) rmSync(dir, { recursive: true, force: true });
  }
}

function checkAppWrite(slug, engine) {
  // Execute inside the running app, with precisely its DATABASE_URL. The same
  // Prisma client and HTTP handler that serve the user's notes perform the write.
  const probe = `
    import { PrismaClient } from '@prisma/client';
    const db = new PrismaClient();
    try {
      if (process.argv[1] === 'postgresql') {
        const [role] = await db.$queryRawUnsafe('SELECT rolsuper FROM pg_roles WHERE rolname = current_user');
        if (role.rolsuper !== false) process.exitCode = 1;
      }
      const url = 'http://127.0.0.1:' + process.env.PORT + '/api/notes';
      const before = await (await fetch(url)).json();
      if (!before.notes.some((note) => note.text === 'fixture-seed')) throw Error('Missing seed');
      const added = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'owner-split-write' }) });
      if (added.status !== 201 || !await db.note.count({ where: { text: 'owner-split-write' } })) throw Error('Missing write');
    } finally { await db.$disconnect(); }
  `;
  requireCheck(`AC-vad-13 ${slug} applies migrations and seed and writes through its HTTP handler`, onVps('docker', 'exec', `aioson-app-${slug}`, 'node', '--input-type=module', '-e', probe, engine).status === 0);
}

function ownerStore(slug, afterRemoval, serverKey) {
  const code = `
    import { PrismaClient } from '@prisma/client';
    import { decryptDatabaseSecret } from './dist/database-services/secret-crypto.js';
    const db = new PrismaClient();
    try {
      if (process.argv[2]) {
        if (await db.workbenchCredential.count({ where: { serverKey: process.argv[2] } })) throw Error('Credential survived removal');
      } else {
        const row = await db.appDatabase.findFirstOrThrow({ where: { app: { slug: process.argv[1] } } });
        const key = 'app:' + row.appId;
        const wb = await db.workbenchCredential.findFirstOrThrow({ where: { serverKey: key } });
        const admin = decryptDatabaseSecret({ secretEncrypted: row.adminSecretEncrypted, secretIv: row.adminSecretIv, secretAuthTag: row.adminSecretAuthTag });
        if (!admin || admin === row.adminSecretEncrypted || row.username === row.adminUsername || row.username === wb.username) throw Error('Missing credential separation');
        process.stdout.write([key, wb.secretIv, admin, decryptDatabaseSecret(wb)].join('\\n'));
      }
    } finally { await db.$disconnect(); }
  `;
  const result = docker(['exec', '-i', VPS, 'bash', '-s', '--', slug, code, afterRemoval ? serverKey : ''], String.raw`
set -euo pipefail
values=$(docker exec -w /opt/aioson/play-online-src/apps/core aioson-core node --input-type=module -e "$2" "$1" "$3")
if [ -z "$3" ]; then
  application=aioson-app-$1
  app_password=$(docker exec "$application" node -p 'decodeURIComponent(new URL(process.env.DATABASE_URL).password)')
  [ -n "$app_password" ]
  key=$(sed -n '1p' <<<"$values")
  version=$(sed -n '2p' <<<"$values")
  secrets=$(tail -n +3 <<<"$values")
  if ps -eo args= | grep -F -f <(printf '%s\n' "$secrets" "$app_password") >/dev/null; then exit 1; fi
  for service in aioson-core aioson-panel aioson-play-api aioson-proxy "$application" "$application-db"; do
    if journalctl --no-pager --quiet -o cat "CONTAINER_NAME=$service" | grep -F -f <(printf '%s\n' "$secrets" "$app_password") >/dev/null; then exit 1; fi
  done
  printf '%s\n%s' "$key" "$version"
fi
`);
  return requireOutput(result, 'Credential separation, removal or journal privacy check failed').split('\n');
}

async function ownerSplit() {
  for (const channel of ['play', 'catalog']) {
    for (const engine of ['postgresql', 'mysql']) {
      const slug = `vad-${channel}-${engine}-${randomUUID().slice(0, 6)}`;
      await installOwnerFixture(slug, engine, channel);
      const databaseKey = `app:${slug}`;
      requireCheck(`${slug} opens with a separate Workbench user`, workbench('inspect', { databaseKey }, 'GET').kind === 'tables');
      const view = coreRequest('apps.env.get', { slug }, 'GET');
      requireCheck('The environment editor omits the managed database URL', view.present && !view.fields.some(({ key }) => key === 'DATABASE_URL'));
      const values = Object.fromEntries(view.fields.map(({ key, value }) => [key, value]));
      const reveal = () => coreRequest('appContainerDatabases.revealAppCredential', { databaseKey });
      const beforeSave = reveal();
      coreRequest('apps.env.set', { slug, actorUserId: 'session:vad-bench', restart: false, values: { ...values, VAD_EDITOR_TEST: 'saved' } });
      const afterSave = reveal();
      requireCheck('Saving other app variables preserves its database credential', !!beforeSave.password && beforeSave.password === afterSave.password);
      const [serverKey, previous] = ownerStore(slug, false);
      const rotation = coreRequest('appContainerDatabases.rotateWorkbenchPassword', { databaseKey });
      const [, current] = ownerStore(slug, false);
      requireCheck('AC-vad-07 rotation changes the credential ID', current !== previous && rotation.credential_id === current);
      const query = workbench('execute', { databaseKey, tabId: 'rotation-check', sql: "SELECT text FROM notes WHERE text = 'fixture-seed'" });
      requireCheck('The rotated Workbench login reads the seeded app data', query.kind === 'rows' && query.rows[0]?.[0] === 'fixture-seed');
      checkAppWrite(slug, engine);
      requireCheck('The fixture removal and backup succeed', removeFixture(slug).ok);
      ownerStore(slug, true, serverKey);
      console.log(`PASS  ${slug} removed with its stored Workbench credential`);
    }
  }
  return true;
}

function verifyDownload(link, validation, container = '', expectedText = '') {
  if (!link || !/^[a-f0-9]{64}$/.test(link.token)) throw new Error('The copy has no download grant');
  const result = docker(['exec', '-i', VPS, 'bash', '-s', '--', validation, container, expectedText], String.raw`
set -euo pipefail
file=$(mktemp)
trap 'rm -f "$file"' EXIT
secret=$(grep '^INTERNAL_API_SECRET=' /opt/aioson/play-online/.env | cut -d= -f2- | tr -d '"')
printf 'header = "x-internal-auth: %s"\nurl = "http://127.0.0.1:5181/copies/%s"\n' "$secret" '${link.token}' | curl -fsS -K - -o "$file"
test -s "$file"
case "$1" in
 pg)
  docker exec -i "$2" pg_restore --list <"$file" | grep 'TABLE' >/dev/null
  if [ -n "$3" ]; then
    docker exec -i "$2" pg_restore --data-only --file=- <"$file" | grep -F -- "$3" >/dev/null
  fi
  ;;
 gzip)
  gunzip -t "$file"
  if [ -n "$3" ]; then gunzip -c "$file" | grep -F -- "$3" >/dev/null; fi
  ;;
 sql) grep -E '(CREATE TABLE|INSERT INTO)' "$file" >/dev/null ;;
 rdb) head -c 5 "$file" | grep -q REDIS ;;
 tar) python3 - "$file" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1]) as archive:
    if not any(item.isfile() and archive.extractfile(item).read(16) == b'SQLite format 3\0' for item in archive):
        sys.exit('The archive contains no SQLite database')
PY
 ;;
 *) exit 1 ;;
esac
`);
  requireOutput(result, 'Downloaded copy failed its format check');
}

function measureDumpClient(db) {
  // wait4 reports peak RSS of the real client, including the local socket and
  // image libraries. Credentials stay in the child environment inside the VPS.
  const probe = String.raw`
import json, os, subprocess, sys
name, engine = sys.argv[1:]
meta = json.loads(subprocess.check_output(['docker', 'inspect', name]))[0]
env = dict(s.split('=', 1) for s in meta['Config']['Env'] if '=' in s)
command = ('cd / && exec pg_dump -Fc --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"'
           if engine == 'postgresql' else
           'cd / && export MYSQL_PWD="$MYSQL_PASSWORD" && exec mysqldump --single-transaction --quick --routines --triggers --no-tablespaces --hex-blob -u "$MYSQL_USER" "$MYSQL_DATABASE"')
peaks = []
for sample in range(3):
    child = os.fork()
    if child == 0:
        os.dup2(os.open('/dev/null', os.O_WRONLY), 1)
        os.execve('/usr/bin/nsenter', ['nsenter', '--target', str(meta['State']['Pid']), '--mount', '--net', '--root', '--wd=/', '--no-fork', '--', '/bin/sh', '-c', command], env)
    _, status, usage = os.wait4(child, 0)
    if status: sys.exit(1)
    peaks.append(usage.ru_maxrss)
print(max(peaks))
`;
  const peak = Number(requireOutput(docker(['exec', '-i', VPS, 'python3', '-', db.name, db.engine], probe), 'Could not measure dump client memory'));
  requireCheck(`OQ6 ${db.engine} dump client peak ${peak} KiB`, Number.isFinite(peak) && peak > 0);
}

function copies() {
  const fixtures = findDatabases(['loja-pg', 'db-probe']);
  requireCheck('Both engine fixtures are running', new Set(fixtures.map(db => db.engine)).size === 2);
  for (const db of fixtures) {
    measureDumpClient(db);
    const databaseKey = `app:${db.slug}`;
    const copy = coreRequest('appContainerDatabases.createCopy', { databaseKey });
    requireCheck(`AC-vad-14 ${db.engine} copy succeeds`, copy.ok);
    const rows = coreRequest('appContainerDatabases.listCopies', { databaseKey }, 'GET');
    requireCheck('Copy records its date, reason and size', rows.some(row => row.id === copy.id && row.bytes > 0 && row.reason === 'manual' && Date.parse(row.createdAt)));
    verifyDownload(coreRequest('appContainerDatabases.copyLink', { databaseKey, id: copy.id }), db.engine === 'mysql' ? 'gzip' : 'pg', db.name);
    console.log(`PASS  ${db.slug} downloaded and validated`);
  }
  const input = { databaseKey: 'app:loja-pg' };
  const before = coreRequest('appContainerDatabases.listCopies', input, 'GET');
  const store = "import { OperationStore } from './dist/operations/operation-store.js'; const ops=new OperationStore(process.env.AIOSON_PLAY_STATE_DIR+'/operations');";
  const operation = (script, ...args) => requireOutput(onVps('docker', 'exec', '-w', '/opt/aioson/play-online-src/apps/core', 'aioson-core', 'node', '--input-type=module', '-e', store + script, ...args), 'Could not exercise the real VPS operation lock');
  const holder = operation("const op=await ops.begin({kind:'image_cleanup',steps:[]}); process.stdout.write(op.id);");
  try {
    const busy = coreRequest('appContainerDatabases.createCopy', input);
    requireCheck('AC-vad-16 refusal identifies the image cleanup holder', busy.reason === 'operation_busy' && busy.operation === 'image_cleanup');
  } finally { operation('await ops.succeed(process.argv[1]);', holder); }

  // Only the core sees this tiny disposable filesystem at its dump destination.
  // The host and its existing backups retain their original disk and contents.
  const root = '/opt/aioson/play-online/dumps';
  const pid = inspect('aioson-core', '{{.State.Pid}}');
  const mount = (...args) => onVps('nsenter', '--target', pid, '--mount', '--root', '--wd=/', '--', ...args);
  requireOutput(mount('mount', '-t', 'tmpfs', '-o', 'size=512k,mode=0700', 'vad-test-disk', root), 'Could not mount the isolated test disk');
  try {
    const low = coreRequest('appContainerDatabases.createCopy', input);
    requireCheck('AC-vad-16 low disk reports required and available bytes', low.reason === 'disk_low' && low.needed > low.available && low.available <= 524288);
    requireCheck('Disk refusal left no partial file', requireOutput(onVps('docker', 'exec', 'aioson-core', 'ls', '-A', root), 'Could not inspect the test disk') === '');
  } finally { requireOutput(mount('umount', root), 'Could not release the isolated test disk'); }
  const after = coreRequest('appContainerDatabases.listCopies', input, 'GET');
  requireCheck('Refusals preserve existing copies', JSON.stringify(before) === JSON.stringify(after));
  return true;
}

async function removed() {
  for (const [channel, engine] of [['play', 'sqlite'], ['catalog', 'mysql']]) {
    const slug = `vad-removed-${channel}-${randomUUID().slice(0, 6)}`;
    await installOwnerFixture(slug, engine, channel);
    const result = removeFixture(slug);
    requireCheck(`${channel} fixture removed after backup`, result.ok);
    const view = coreRequest('appContainerDatabases.listRemoved', null, 'GET');
    const row = view.entries.find(entry => entry.slug === slug);
    requireCheck('Removal records the app and the copy date and size', row?.bytes > 0 && !!Date.parse(row.createdAt));
    const expected = engine === 'sqlite' ? ['sqlite.tar', 'redis.rdb'] : ['database.sql'];
    requireCheck('Each backed-up data source has its own file', expected.every(name => row.files.some(file => file.name === name)));
    for (const file of row.files) {
      const link = coreRequest('appContainerDatabases.removedLink', { id: row.id, name: file.name });
      verifyDownload(link, file.name.endsWith('.sql') ? 'sql' : file.name.endsWith('.tar') ? 'tar' : 'rdb');
    }
  }
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const id = `vad-walkthrough-${stamp}`;
  const seed = docker(['exec', '-i', VPS, 'bash', '-s', '--', id], String.raw`
set -eu
folder="/var/lib/aioson-play-online/backups/$1"
mkdir -m 700 -- "$folder"
printf 'CREATE TABLE notes (id INTEGER);\n' > "$folder/legacy.sql"
touch -d '8 days ago' "$folder/legacy.sql"
`);
  requireOutput(seed, 'Could not seed the historical backup');
  const entry = coreRequest('appContainerDatabases.listRemoved', null, 'GET').entries.find(row => row.id === id);
  requireCheck('AC-vad-17 historical backup survives eight days', entry?.slug === 'vad-walkthrough' && Date.parse(entry.createdAt) < Date.now() - 7 * 86400000);
  verifyDownload(coreRequest('appContainerDatabases.removedLink', { id, name: 'legacy.sql' }), 'sql');
  return true;
}

// Use the installed API and SSH key exactly as the desktop does. Pass credentials
// on stdin so neither Docker's command line nor test output contains them.
function tunnelApi(credential, path, method = 'GET', body, file) {
  const args = ['exec', '-i', DESKTOP, 'curl', '--silent', '--show-error', '--max-time', '30',
    '--config', '-', '--request', method, '--write-out', '\n%{http_code}', '-D', '-', 'http://127.0.0.1:15434/api/play-desktop/v1' + path];
  if (body !== undefined) args.push('-H', 'content-type: application/json', '--data-binary', JSON.stringify(body));
  if (file) args.push('-o', file);
  const raw = requireOutput(docker(args, `header = "Authorization: Bearer ${credential}"\n`), 'Tunnel API did not answer');
  const split = raw.indexOf('\r\n\r\n');
  if (split < 0) throw new Error('Malformed tunnel response');
  const tail = raw.slice(split + 4);
  const line = tail.lastIndexOf('\n');
  return {
    status: Number(tail.slice(line + 1)), body: file ? null : JSON.parse(tail.slice(0, line)),
    noStore: /^cache-control: no-store$/im.test(raw.slice(0, split).replaceAll('\r', ''))
  };
}

function queryForward(control, access, sql) {
  if (!isIPv4(access.host) || access.port !== DATABASE_PORTS[access.engine]) throw new Error('Invalid database destination');
  const forward = `127.0.0.1:15435:${access.host}:${access.port}`;
  const change = action => docker(['exec', DESKTOP, 'ssh', '-S', control, '-O', action, '-L', forward, 'root@vps-bench']);
  requireOutput(change('forward'), 'Could not open the database forward');
  const pg = access.engine === 'postgresql';
  try {
    const query = pg
      ? 'IFS= read -r PGPASSWORD; export PGPASSWORD; exec psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 15435 -U "$1" -d "$2" -c "$3"'
      : 'IFS= read -r MYSQL_PWD; export MYSQL_PWD; exec mysql -NB --protocol=tcp -h 127.0.0.1 -P 15435 -u "$1" "$2" -e "$3"';
    return requireOutput(docker(['run', '--rm', '-i', '--network', 'container:' + DESKTOP, '--entrypoint', 'sh', pg ? 'postgres:16-alpine' : 'mysql:8.4',
      '-c', query, 'query', access.user, access.database, sql], access.password + '\n'), 'SQL client could not query through the forwarded port');
  } finally { requireOutput(change('cancel'), 'Could not close the database forward'); }
}

async function readyGrant(request, key) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = request('/databases/' + key + '/access', 'POST');
    if (result.status === 200 && result.noStore) return result.body;
    if (!['database_unreachable', 'database_stopped'].includes(result.body?.code)) break;
    await delay(1000);
  }
  throw new Error('The tunnel could not issue a live, non-cacheable access grant');
}

async function moveFixtureDatabase(db, request) {
  // Temporarily occupy the released dynamic address on this disposable app's
  // bridge. A plain restart often reuses the same address and misses stale IPs.
  const network = 'aioson-app-' + db.slug;
  const holder = 'vad-ip-' + randomUUID().slice(0, 8);
  const key = encodeURIComponent('app:' + db.slug);
  const image = inspect(db.name, '{{.Config.Image}}');
  requireOutput(onVps('docker', 'stop', db.name), 'Could not stop test database');
  try {
    const refused = request('/databases/' + key + '/access', 'POST');
    requireCheck('AC-vad-28 stopped database refuses access', refused.body?.code === 'database_stopped');
    requireOutput(onVps('docker', 'run', '--name', holder, '-d', '--network', network, '--entrypoint', 'sleep', image, '180'), 'Could not reserve the former test address');
    requireOutput(onVps('docker', 'start', db.name), 'Could not restart test database');
    const fresh = await readyGrant(request, key);
    const actual = findDatabases([db.slug])[0];
    requireCheck('AC-vad-27 a restarted database returns its new private address', fresh.host !== db.address && fresh.host === actual?.address);
    return fresh;
  } finally {
    onVps('docker', 'rm', '-f', holder);
    requireOutput(onVps('docker', 'start', db.name), 'Could not resume the fixture database');
  }
}

async function completedCopy(request, operationId) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const op = request('/operations/' + operationId).body;
    if (op.state === 'succeeded') return op.result.copy_id;
    if (op.state === 'failed') throw new Error('The backup operation failed: ' + op.result.code);
    await delay(500);
  }
  throw new Error('The backup operation did not finish');
}

function checkTunnelAudit(slug, passwords, marker) {
  const audit = `
    import { PrismaClient } from '@prisma/client';
    const db = new PrismaClient();
    try {
      const owner = await db.installation.findFirstOrThrow({ select: { ownerUserId: true } });
      const events = await db.installAuditLog.findMany({ where: {
        appSlug: process.argv[1], result: 'success', action: { in: ['db_access_grant', 'db_copy_download'] },
      } });
      const grants = events.filter(e => e.action === 'db_access_grant');
      const downloads = events.filter(e => e.action === 'db_copy_download');
      const invalid = events.some(e => {
        const expected = e.action === 'db_access_grant' ? 'database,source' : 'file,source';
        return e.actorUserId !== owner.ownerUserId || !e.timestamp || e.metadata.source !== 'tunnel'
          || Object.keys(e.metadata).sort().join(',') !== expected;
      });
      if (grants.length !== 3 || downloads.length !== 2 || invalid) process.exitCode = 1;
    } finally { await db.$disconnect(); }`;
  requireCheck('AC-vad-29 each successful access and download has a secret-free, owner-attributed tunnel audit event',
    onVps('docker', 'exec', '-w', '/opt/aioson/play-online-src/apps/core', 'aioson-core', 'node', '--input-type=module', '-e', audit, slug).status === 0);
  const journal = docker(['exec', '-i', VPS, 'bash', '-c',
    'set -eu; f=$(mktemp); trap \'rm -f "$f"\' EXIT; chmod 600 "$f"; cat >"$f"; for unit in aioson-core aioson-proxy aioson-play-api; do if journalctl --quiet --no-pager -o cat "CONTAINER_NAME=$unit" | grep -F -f "$f" >/dev/null; then exit 1; fi; done'],
    [...passwords, marker].join('\n') + '\n');
  requireCheck('AC-vad-29 core, proxy and Play API journals contain no returned password or copied row', journal.status === 0);
}

async function tunnel() {
  const slug = 'vad-tunnel-' + randomUUID().slice(0, 6);
  const marker = 'vad-private-row-' + randomUUID();
  const dir = mkdtempSync(join(tmpdir(), 'vad-tunnel-'));
  let installed = false;
  try {
    await installOwnerFixture(slug, 'postgresql', 'play');
    installed = true;
    await withPlayTunnel(async (credential, control) => {
      const request = (...args) => tunnelApi(credential, ...args);
      const entries = request('/data').body;
      const key = encodeURIComponent('app:' + slug);
      const db = findDatabases([slug])[0];
      const pg = await readyGrant(request, key);
      const mysql = await readyGrant(request, 'app%3Adb-probe');
      requireCheck('AC-vad-26 both running app databases expose their version, size and stable keys', [slug, 'db-probe'].every(id =>
        entries.some(it => it.key === 'app:' + id && it.can_open && it.state === 'running' && it.engine_version && Number.isInteger(it.size_bytes))));
      requireCheck('AC-vad-27 psql uses the database and Workbench user from the tunnel', queryForward(control, pg, 'select current_database(),current_user') === pg.database + '|' + pg.user);
      requireCheck('AC-vad-27 mysql uses the database and Workbench user from the tunnel', queryForward(control, mysql, 'select database(),current_user()').startsWith(mysql.database + '\t' + mysql.user + '@'));
      const fresh = await moveFixtureDatabase(db, request);
      queryForward(control, fresh, `insert into notes(text) values ('${marker}')`);
      coreRequest('appContainerDatabases.rotateWorkbenchPassword', { databaseKey: 'app:' + slug });
      const rotated = request('/databases/' + key + '/access', 'POST', { known_credential_id: pg.credential_id });
      requireCheck('AC-vad-28 old credential generation receives a secret-free refusal', rotated.status === 409 && rotated.body.code === 'credential_rotated' && !rotated.body.password);
      const next = await readyGrant(request, key);
      requireCheck('A fresh grant connects after rotation', next.credential_id !== pg.credential_id && queryForward(control, next, 'select 1') === '1');
      const start = request('/databases/' + key + '/backups', 'POST');
      requireCheck('AC-vad-28 backup accepted as an operation', start.status === 202 && !!start.body.operation_id);
      const copy = await completedCopy(request, start.body.operation_id);
      const rows = request('/databases/' + key + '/backups').body;
      requireCheck('The operation result is listed with its size, date and reason', !!copy && rows.some(row => row.id === copy && row.size_bytes > 0 && Date.parse(row.created_at) && row.reason === 'manual'));
      const remoteFile = '/tmp/' + slug + '.copy';
      try {
        const downloaded = request('/backups/' + copy + '/file', 'GET', undefined, remoteFile);
        requireCheck('The live backup streams with no-store', downloaded.status === 200 && downloaded.noStore);
        const file = join(dir, 'copy.dump');
        requireOutput(docker(['cp', DESKTOP + ':' + remoteFile, file]), 'Could not read the downloaded test archive');
        const unpack = docker(['exec', '-i', VPS, 'docker', 'exec', '-i', db.name, 'pg_restore', '--data-only', '--file=-'], readFileSync(file));
        requireCheck('Downloaded PostgreSQL archive contains the unique test row', unpack.status === 0 && unpack.stdout.includes(marker));
        const removed = removeFixture(slug);
        requireCheck('Disposable app removed after making its final backup', removed.ok);
        installed = false;
        const old = request('/removed-backups').body.find(row => row.app_id === slug);
        requireCheck('Removed app files remain individually addressable', old?.files.some(file => file.name === 'database.sql'));
        const retained = request('/removed-backups/' + encodeURIComponent(old.id) + '/files/database.sql', 'GET', undefined, remoteFile);
        requireCheck('Removed backup streams through the same tunnel', retained.status === 200 && retained.noStore && docker(['exec', DESKTOP, 'grep', '-qF', marker, remoteFile]).status === 0);
        requireCheck('Removed app refuses stale access', request('/databases/' + key + '/access', 'POST').body.code === 'app_not_found');
      } finally { docker(['exec', DESKTOP, 'rm', '-f', remoteFile]); }

      checkTunnelAudit(slug, [pg.password, next.password, mysql.password], marker);
    });
    return true;
  } finally {
    if (installed) removeFixture(slug);
    rmSync(dir, { force: true, recursive: true });
  }
}

// A busy Docker can outlast the core's read and the page then offers
// "Tentar de novo" (AC-vad-25); read again as the owner would.
function servicesView() {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = coreRequest('dockerServices.view', null, 'GET');
    if (result.kind === 'docker') return result.snapshot;
    if (result.kind !== 'unavailable' || attempt === 3) break;
    console.log(`NOTE  the Docker services view was unavailable on read ${attempt}; reading again`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5_000);
  }
  throw new Error('The installed Docker services view did not answer');
}

function restoreSessions(action, id, slug = '') {
  const script = `
    import { PrismaClient } from '@prisma/client';
    const db = new PrismaClient();
    const [action, id, slug] = process.argv.slice(1);
    try {
      if (action === 'seed') {
        const owner = await db.installation.findFirstOrThrow({ select: { ownerUserId: true } });
        for (const [sessionId, ownerUserId] of [[id, owner.ownerUserId], [id + '-secondary', 'vad-restore-secondary']]) {
          await db.ownerSession.create({ data: { sessionId, ownerUserId, bearerEncrypted: 'bench-placeholder',
            bearerIv: 'bench-placeholder', bearerAuthTag: 'bench-placeholder', expiresAt: new Date(Date.now() + 1800000) } });
        }
      } else if (action === 'check') {
        const events = await db.installAuditLog.findMany({ where: { appSlug: slug, action: 'db_restore' } });
        const allowed = events.find(event => event.actorUserId === 'session:' + id && event.result === 'success');
        const refused = events.find(event => event.actorUserId === 'session:' + id + '-secondary' && event.result === 'fail');
        if (!allowed?.timestamp || !refused?.timestamp || allowed.metadata.source !== 'panel'
          || Object.keys(allowed.metadata).sort().join(',') !== 'before,database,selected,source') process.exitCode = 1;
      } else {
        await db.ownerSession.deleteMany({ where: { sessionId: { in: [id, id + '-secondary'] } } });
      }
    } finally { await db.$disconnect(); }
  `;
  return onVps('docker', 'exec', '-w', '/opt/aioson/play-online-src/apps/core', 'aioson-core',
    'node', '--input-type=module', '-e', script, action, id, slug);
}

function liveAppRoles(slug) {
  return requireOutput(onVps('docker', 'ps', '--filter', 'label=aioson.app=' + slug, '--format', '{{.Label "aioson.role"}}'),
    'Could not inspect running app containers').split(/\s+/);
}

function restoreAppProbe(slug, phase, expected = 'seed') {
  const script = `
    import { PrismaClient } from '@prisma/client';
    const db = new PrismaClient();
    const [phase, expected] = process.argv.slice(1);
    const url = 'http://127.0.0.1:' + process.env.PORT + '/api/notes';
    try {
      if (phase === 'seed' || phase === 'change') {
        const posted = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: phase }) });
        if (posted.status !== 201) throw Error('The fixture did not accept the note');
        if (phase === 'seed' && process.env.DATABASE_URL.startsWith('postgresql:')) {
          await db.$executeRawUnsafe('CREATE TABLE restore_payload AS SELECT i, md5(i::text) AS payload FROM generate_series(1,600000) AS i');
          await db.$executeRawUnsafe('CREATE INDEX restore_payload_text ON restore_payload(payload)');
        }
        if (phase === 'change') await db.$executeRawUnsafe('CREATE TABLE added_after_copy (id INT)');
      } else {
        const { notes } = await (await fetch(url)).json();
        if (!notes.some(note => note.text === expected) || notes.some(note => note.text === 'change')) throw Error('Wrong notes in the app');
        const table = await db.$queryRawUnsafe("SELECT table_name FROM information_schema.tables WHERE table_name = 'added_after_copy'");
        if (table.length) throw Error('The table created after the copy survived');
      }
    } finally { await db.$disconnect(); }
  `;
  return onVps('docker', 'exec', `aioson-app-${slug}`, 'node', '--input-type=module', '-e', script, phase, expected);
}

async function editRestoreFixture(db, text) {
  const databaseKey = 'app:' + db.slug;
  const before = await settledSnapshot();
  requireCheck('AC-vad-06 the restore fixture opens in Workbench', workbench('inspect', { databaseKey }, 'GET').kind === 'tables');
  const result = workbench('execute', { databaseKey, tabId: 'vad-cycle', sql: "SELECT id FROM notes WHERE text = 'seed'" });
  const id = Number(result.rows?.[0]?.[0]);
  requireCheck('AC-vad-08 Workbench reads the note created through the app', Number.isSafeInteger(id) && id > 0);
  const table = db.engine === 'postgresql' ? { schema: 'public', name: 'notes' } : { name: 'notes' };
  applyWorkbenchEdit(databaseKey, db.slug.replaceAll('-', '_'), table, { pk: String(id), column: 'text', original: 'seed', value: text });
  requireOutput(restoreAppProbe(db.slug, 'verify', text), 'The app did not serve the Workbench edit');

  await withPlayTunnel(async (credential, control) => {
    const access = await readyGrant((...args) => tunnelApi(credential, ...args), encodeURIComponent(databaseKey));
    requireCheck('AC-vad-27 the Play tunnel reads the same edited note', queryForward(control, access, `SELECT text FROM notes WHERE id = ${id}`) === text);
  });
  requireCheck('AC-vad-04 Workbench and Play access leave the database port unpublished',
    requireOutput(onVps('docker', 'port', db.name), 'Could not inspect database port bindings') === '');
  requireCheck('AC-vad-05 Workbench and Play access leave the same containers, processes and listeners', await unchangedSince(before));
  return databaseKey;
}

async function waitForRestore(status, slug) {
  let observedStopped = false;
  let steps = '';
  const deadline = performance.now() + 5 * 60_000;
  while (performance.now() < deadline) {
    const operation = status();
    if (operation.state !== 'running') return { operation, observedStopped };
    steps = operation.steps.map(step => `${step.id}=${step.state}`).join(', ');
    if (!observedStopped && operation.steps.some(step => step.id === 'restore' && step.state === 'running')) {
      const roles = liveAppRoles(slug);
      if (status().steps.some(step => step.id === 'restore' && step.state === 'running')) {
        requireCheck('AC-vad-19 app and worker are both down while the database loads',
          !roles.includes('app') && !roles.includes('worker') && roles.includes('database'));
        observedStopped = true;
      }
    }
    await delay(40);
  }
  throw new Error(`The restore operation did not reach a terminal state in 5 minutes (${steps})`);
}

async function restoreWithDamagedCopy(backup, slug, input, expected) {
  const { databaseKey } = input;
  const copy = backup('createCopy', { databaseKey });
  const file = backup('listCopies', { databaseKey }, 'GET').find(row => row.id === copy.id);
  requireCheck('AC-vad-21 the disposable copy exists before fault injection', file?.file.endsWith('.dump') && file.bytes > 1000);
  const path = '/opt/aioson/play-online/dumps/' + file.file;
  requireOutput(onVps('truncate', '-s', String(Math.floor(file.bytes / 2)), path), 'Could not truncate the disposable bench copy');
  const started = backup('restore', { ...input, id: copy.id });
  requireCheck('AC-vad-21 the damaged copy reaches the real restore operation', started.ok);
  const { operation } = await waitForRestore(() => backup('restoreStatus', { databaseKey, operationId: started.operationId }, 'GET'), slug);
  const entries = backup('listCopies', { databaseKey }, 'GET');
  requireCheck('AC-vad-21 a failed load names the damaged and recovered copies',
    operation.state === 'failed' && operation.result?.outcome === 'rolled_back' && operation.result.selected === file.file
    && entries.some(row => row.reason === 'before_restore' && row.file === operation.result.before));
  requireCheck('AC-vad-21 rollback brings back the previous data, the app and its worker',
    restoreAppProbe(slug, 'verify', expected).status === 0 && ['app', 'worker'].every(role => liveAppRoles(slug).includes(role)));
}

async function restore() {
  const session = 'vad-restore-' + randomUUID().slice(0, 8);
  const backup = (procedure, input, method = 'POST', actor = session) => coreRequest(`appContainerDatabases.${procedure}`, input, method, actor);
  try {
    requireOutput(restoreSessions('seed', session), 'Could not create the two disposable core sessions');
    for (const engine of ['postgresql', 'mysql']) {
      const slug = 'vad-restore-' + randomUUID().slice(0, 6);
      let installed = false;
      try {
        await installOwnerFixture(slug, engine, 'play', true);
        installed = true;
        const db = findDatabases([slug])[0];
        requireCheck(`AC-vad-19 ${engine} restore fixture has a running database`, db?.engine === engine);
        const beforeRoles = liveAppRoles(slug);
        requireCheck(`AC-vad-19 ${engine} app and worker are live before restore`, ['app', 'worker'].every(role => beforeRoles.includes(role)));
        requireOutput(restoreAppProbe(slug, 'seed'), 'Could not write the pre-copy data through the app');
        const edited = 'edited-by-workbench-' + randomUUID();
        const databaseKey = await editRestoreFixture(db, edited);
        const copy = backup('createCopy', { databaseKey });
        requireCheck(`AC-vad-19 ${engine} backup was made by Play`, copy.ok);
        const link = backup('copyLink', { databaseKey, id: copy.id });
        verifyDownload(link, engine === 'postgresql' ? 'pg' : 'gzip', db.name, edited);
        console.log(`PASS  AC-vad-15 ${engine} downloads the selected copy with the edited note`);
        requireOutput(restoreAppProbe(slug, 'change'), 'Could not write the post-copy data through the app');
        const input = { databaseKey, id: copy.id, typedName: slug.replaceAll('-', '_') };
        let refused = false;
        try {
          backup('restore', input, 'POST', session + '-secondary');
        } catch (error) {
          refused = error.message.endsWith('FORBIDDEN');
        }
        requireCheck('AC-vad-20 a direct coadministrator restore is denied', refused);
        const started = backup('restore', input);
        requireCheck(`AC-vad-19 ${engine} starts a pollable restore`, started.ok && typeof started.operationId === 'string');
        const statusInput = { databaseKey, operationId: started.operationId };
        const { operation, observedStopped } = await waitForRestore(() => backup('restoreStatus', statusInput, 'GET'), slug);
        requireCheck(`AC-vad-19 ${engine} completes all four steps (outcome: ${operation?.result?.outcome ?? operation?.state})`,
          operation?.state === 'succeeded' && operation.steps.map(step => step.state).join(',') === 'done,done,done,done');
        if (engine === 'postgresql') requireCheck('AC-vad-19 Docker stop was observed during the PostgreSQL load', observedStopped);
        requireCheck(`AC-vad-19 ${engine} app and worker are live after restore`, ['app', 'worker'].every(role => liveAppRoles(slug).includes(role)));
        requireCheck(`AC-vad-19 ${engine} app serves the Workbench edit from the restored copy and the later table is gone`,
          restoreAppProbe(slug, 'verify', edited).status === 0);
        const entries = backup('listCopies', { databaseKey }, 'GET');
        requireCheck(`AC-vad-19 ${engine} keeps the named before-restore copy`,
          entries.some(row => row.reason === 'before_restore' && row.file === operation.result.before));
        requireCheck(`AC-vad-33 ${engine} audits the owner and refused session without credentials`, restoreSessions('check', session, slug).status === 0);
        requireCheck(`AC-vad-19 ${engine} opens through the Workbench after restore`,
          workbench('inspect', { databaseKey }, 'GET').kind === 'tables');
        if (engine === 'postgresql') await restoreWithDamagedCopy(backup, slug, input, edited);
        ownerStore(slug, false);
        console.log(`PASS  AC-vad-29 ${engine} cycle leaves no database password in process arguments or journals`);
      } finally {
        if (installed) removeFixture(slug);
      }
    }
    return true;
  } finally {
    restoreSessions('clear', session);
  }
}

async function services() {
  const work = mkdtempSync(join(tmpdir(), 'vad-services-'));
  const slug = 'vad-services-' + randomUUID().slice(0, 8);
  const address = slug + '.test';
  const files = packages({ out: resolve('dist/bench-packages') })['npm-pg'];
  files['manifest.json'] = JSON.stringify({
    ...JSON.parse(files['manifest.json']),
    slug, name: slug, manifest_schema_version: '2.1',
    workers: [{ name: 'consumer', command: 'node worker.js', memory: '64M' }],
  });
  files['worker.js'] = 'setInterval(() => {}, 1000);\n';
  files['.env.example'] = 'REDIS_URL=redis://localhost:6379\n';
  const artifact = join(work, 'worker.zip');
  zipOf(artifact, files);
  let installed = false;
  try {
    const initial = servicesView();
    if (initial.auth.host) throw new Error('Use a clean bench without an Auth address for this scenario');
    const refused = coreRequest('dockerServices.startAuth');
    requireCheck('AC-vad-24 starting Auth without an address is refused before a container is created',
      refused.ok === false && refused.reason === 'host_missing' && onVps('docker', 'inspect', 'aioson-auth').status !== 0);
    await publishThroughTunnel({ file: artifact, name: slug, key: 'draft:' + randomUUID() });
    installed = true;
    const view = servicesView();
    const dockerRows = requireOutput(onVps('docker', 'ps', '--all', '--format',
      '{{.Names}}|{{.Label "aioson.app"}}|{{.Label "org.aioson.platform"}}'), 'Could not list the bench containers');
    const ownedNames = dockerRows.split(/\r?\n/).flatMap((line) => {
      const [name, app, platform] = line.split('|');
      return app || platform ? [name] : [];
    }).sort();
    const actualNames = [...view.platform, ...view.apps.flatMap((app) => app.rows)]
      .flatMap(({ name }) => name ? [name] : []).sort();
    requireCheck('AC-vad-22 every labeled container from docker ps --all appears exactly once', JSON.stringify(actualNames) === JSON.stringify(ownedNames));
    requireCheck('AC-vad-22 the platform includes its seven expected roles', ['proxy', 'panel', 'core', 'playApi', 'auth', 'portal', 'database']
      .every((role) => view.platform.some((row) => row.role === role)));
    const fixture = view.apps.find((app) => app.slug === slug);
    requireCheck('AC-vad-22 the app, worker, database and Redis report live memory', ['app', 'worker', 'database', 'redis']
      .every((role) => fixture?.rows.some((row) => row.role === role && row.state === 'running' && row.memoryBytes > 0)));
    requireCheck('AC-vad-23 the database exposes its existing Workbench key and an app without Redis has an unused slot',
      fixture?.workbenchKey === 'app:' + slug && view.apps.some((app) => app.rows.some((row) => row.role === 'redis' && row.state === 'missing')));
    requireCheck('AC-vad-22 host RAM and used swap come from procfs', checkHostMemory(view.memory));
    checkAuthResume(address);
    return true;
  } finally {
    if (installed) removeFixture(slug);
    rmSync(work, { force: true, recursive: true });
  }
}

function checkHostMemory(memory) {
  const proc = requireOutput(onVps('cat', '/proc/meminfo'), 'Could not check host memory');
  const mb = (field) => Number(new RegExp('^' + field + ':\\s+(\\d+)', 'm').exec(proc)?.[1]) / 1024;
  const swap = mb('SwapTotal') - mb('SwapFree');
  return memory.totalMb === Math.round(mb('MemTotal')) && memory.usedMb > 0 && memory.usedMb <= memory.totalMb
    && memory.swapUsedMb !== null && Math.abs(memory.swapUsedMb - swap) <= 32;
}

function checkAuthResume(address) {
  try {
    const placed = coreRequest('platformAddresses.set', { kind: 'auth', host: address }, 'POST', 'vad-bench', AUTH_START_SECONDS);
    requireCheck('AC-vad-24 the configured address starts the real Auth', placed.ok && placed.running);
    const id = inspect('aioson-auth', '{{.Id}}');
    requireOutput(onVps('docker', 'stop', 'aioson-auth'), 'Could not stop the bench Auth');
    const stopped = servicesView();
    requireCheck('AC-vad-24 the saved Auth address stays visible while the container is stopped',
      stopped.auth.host === address && stopped.platform.some((row) => row.role === 'auth' && row.state === 'stopped'));
    const started = coreRequest('dockerServices.startAuth', undefined, 'POST', 'vad-bench', AUTH_START_SECONDS);
    const resumed = servicesView();
    requireCheck('AC-vad-24 Start resumes the same Auth container and /ready responds',
      started.ok && resumed.platform.some((row) => row.role === 'auth' && row.state === 'running') && id === inspect('aioson-auth', '{{.Id}}')
      && onVps('curl', '-fsS', '--max-time', '5', 'http://127.0.0.1:3001/ready').status === 0);
  } finally {
    if (servicesView().auth.host === address) coreRequest('platformAddresses.clear', { kind: 'auth' });
  }
}

try {
  const { values } = parseArgs({ options: {
    scenario: { type: 'string' },
    app: { type: 'string', multiple: true, default: [] },
  } });
  const scenarios = { reach, bancada: workbenchSmoke, 'owner-split': ownerSplit, copies, removed, tunnel, services, restore, smoke };
  if (!Object.hasOwn(scenarios, values.scenario)) throw new Error('Usage: --scenario=reach|bancada|owner-split|copies|removed|tunnel|services|restore|smoke [--app=<slug>]');
  process.exitCode = await scenarios[values.scenario](values.app) ? 0 : 1;
} catch (error) {
  console.error(`VPS database bench: ${error.message}`);
  process.exitCode = 2;
}
