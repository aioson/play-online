import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, symlink, link, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { serialize } from '../../src/lifecycle/runners/env-writer.js';
const require = createRequire(import.meta.url);
const { inspectDataTree, parseEnv } = require('../../../../scripts/app-runtime/upgrade.cjs');
const directories: string[] = [];

it('AC-CRP-12 AC-CRP-16: admission preserves quoted business values without shell expansion or secret rotation', () => {
  const values = { DATABASE_URL: 'mysql://owner:encoded%24secret@db/play', TOKEN: 'literal\\node\\new', SECRET: 'quotes" and \\ with $dollar and `backtick`', NOTES: 'first\nsecond\tthird', TAG: '#literal' };
  expect(parseEnv(serialize(values))).toEqual(values);
  expect(parseEnv('export CUSTOM = "literal\\\\name" # operator comment\nPLAIN=value # comment\n')).toEqual({ CUSTOM: 'literal\\name', PLAIN: 'value' });
});
afterEach(async () => {
  for (const directory of directories.splice(0)) {
    expect(resolve(dirname(directory))).toBe(resolve(tmpdir()));
    expect(basename(directory)).toMatch(/^crp-migration-/);
    await rm(directory, { recursive: true, force: true });
  }
});

it.each([
  { url: 'mysql://owner:fixture-only-secret@database:3306/play', command: '/usr/bin/mariadb', passwordKey: 'MYSQL_PWD', provider: false },
  { url: 'mysql://owner:fixture-only-secret@database:3307/play', command: '/usr/bin/mariadb', passwordKey: 'MYSQL_PWD', provider: false },
  { url: 'postgresql://owner:fixture-only-secret@database:5432/play', command: '/usr/bin/psql', passwordKey: 'PGPASSWORD', provider: true },
])('AC-CRP-15: snapshot client selects $command and protects the credential for $url', async ({ url, command, passwordKey, provider }) => {
  const root = await fixture();
  await writeFile(join(root, '.env'), 'DATABASE_URL=' + url + '\n');
  const modulePath = require.resolve('../../../../scripts/app-runtime/upgrade.cjs');
  const script = `const cp=require('node:child_process');let call;
cp.execFileSync=(command,args,options)=>{call={command,args,keys:Object.keys(options.env),password:options.env[${JSON.stringify(passwordKey)}]==='fixture-only-secret'};return '7'};
const client=require(${JSON.stringify(modulePath)}).databaseClient(${JSON.stringify(root)});client.query('SELECT 7');console.log(JSON.stringify({postgres:client.postgres,...call}));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
  expect(result.command).toBe(command);
  expect(result.postgres).toBe(provider);
  expect(result.keys.sort()).toEqual(['LANG', 'PATH', passwordKey].sort());
  expect(result.password).toBe(true);
  expect(result.args).not.toContain('fixture-only-secret');
  expect(result.args).toContain('SELECT 7');
  expect(result.args).toContain('database');
});

it('AC-CRP-11 AC-CRP-17: hidden PostgreSQL sessions are an explicit refusal rather than an idle snapshot', async () => {
  const root = await fixture();
  await writeFile(join(root, '.env'), 'DATABASE_URL=postgresql://owner:fixture-only-secret@database:5432/play\n');
  const modulePath = require.resolve('../../../../scripts/app-runtime/upgrade.cjs');
  const script = `const cp=require('node:child_process');const queries=[];
cp.execFileSync=(_command,args)=>{const sql=args.at(-1);queries.push(sql);if(sql.includes('state IS NULL'))return '1';if(sql.includes('COUNT(*)'))return '0';return ''};
let reason;try{require(${JSON.stringify(modulePath)}).readDatabaseSnapshot(${JSON.stringify(root)})}catch(error){reason=error.code}console.log(JSON.stringify({reason,activeQuery:queries.some(q=>q.includes("state IS DISTINCT FROM 'idle'"))}));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
  expect(result.reason).toBe('database_activity_visibility_required');
  expect(result.activeQuery).toBe(false);
});

it.each([[false, false], [true, true]])('AC-CRP-12 AC-CRP-17: MySQL event_scheduler daemon is not an operation in progress (running query: %s)', async (runningQuery, expectedBusy) => {
  // MySQL 8.4 keeps `event_scheduler` (COMMAND=Daemon) in PROCESSLIST forever
  // (event_scheduler=ON by default); counting it left every MySQL install in
  // pending_busy. The mock evaluates the activity query's filters over that
  // processlist, plus a real running query when the case asks for one.
  const root = await fixture();
  await writeFile(join(root, '.env'), 'DATABASE_URL=mysql://owner:fixture-only-secret@database:3306/play\n');
  const modulePath = require.resolve('../../../../scripts/app-runtime/upgrade.cjs');
  const rows = [{ command: 'Daemon', user: 'event_scheduler' }, ...(runningQuery ? [{ command: 'Query', user: 'app' }] : [])];
  const script = `const cp=require('node:child_process');const rows=${JSON.stringify(rows)};
cp.execFileSync=(_command,args)=>{const sql=args.at(-1);
if(sql.includes('PROCESSLIST')){const visible=rows.filter(r=>r.command!=='Sleep'&&r.user!=='system user'&&!(sql.includes("COMMAND NOT IN ('Sleep', 'Daemon')")&&r.command==='Daemon'));return String(visible.length)}
if(sql.includes('COUNT(*)'))return '0';return ''};
const snapshot=require(${JSON.stringify(modulePath)}).readDatabaseSnapshot(${JSON.stringify(root)});console.log(JSON.stringify({busy:snapshot.busy,reasons:snapshot.reasons}));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
  expect(result.busy).toBe(expectedBusy);
  expect(result.reasons).toEqual(expectedBusy ? ['database_operation_in_progress'] : []);
});

it.each(['missing', 'wrong_id', 'wrong_slug', 'wrong_path', 'known'])('AC-CRP-06: prepare validates the persisted identity before allocating privileged resources (%s)', async (kind) => {
  const root = await fixture();
  await writeFile(join(root, '.env'), 'DATABASE_URL=mysql://owner:fixture-only-secret@database/play\n');
  const row = kind === 'missing' ? null : { appId: kind === 'wrong_id' ? '2' : '1', slug: kind === 'wrong_slug' ? 'beta' : 'alpha', installDir: join(root, 'apps', kind === 'wrong_path' ? 'beta' : 'alpha') };
  const brokerPath = require.resolve('../../../../scripts/app-runtime/broker.cjs');
  const script = `const cp=require('node:child_process');cp.execFileSync=()=>${JSON.stringify(row ? JSON.stringify(row) : '')};
const {Broker}=require(${JSON.stringify(brokerPath)});let allocated=0;
const store={root:${JSON.stringify(root)},registry:()=>({apps:{}}),prepare:()=>{allocated++;return {appId:'1',slug:'alpha'}}};
const broker=new Broker(store,{});broker.leases.set('alpha',{token:'lease',purpose:'mutation',jobs:0});
broker.handle({version:1,id:'prepare',action:'prepare',appId:'1',slug:'alpha',lease:'lease',data:{}},()=>{}).then(()=>console.log(JSON.stringify({allocated}))).catch(error=>console.log(JSON.stringify({allocated,reason:error.code})));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
  expect(result.allocated).toBe(kind === 'known' ? 1 : 0);
  expect(result.reason).toBe(kind === 'known' ? undefined : 'unknown_app');
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'crp-migration-'));
  directories.push(root);
  await mkdir(join(root, 'app'));
  await writeFile(join(root, 'platform-secret'), 'sentinel');
  await writeFile(join(root, 'app', 'data.txt'), 'keep this data');
  return root;
}
describe('migration data boundaries (AC-CRP-02, AC-CRP-06, AC-CRP-12, AC-CRP-13)', () => {
  it('AC-CRP-12 AC-CRP-13: refuses an external symlink without opening or changing its target', async () => {
    const root = await fixture();
    await symlink(join(root, 'platform-secret'), join(root, 'app', 'trap'));
    expect(() => inspectDataTree(join(root, 'app'))).toThrow('external_symlink');
  });
  it('refuses a hardlink to a private file before data is delivered to a new identity', async () => {
    const root = await fixture();
    await link(join(root, 'platform-secret'), join(root, 'app', 'trap'));
    expect(() => inspectDataTree(join(root, 'app'))).toThrow('hardlink_refused');
  });
  it('AC-CRP-12: counts normal data while preserving an internal relative symlink', async () => {
    const root = await fixture();
    await symlink('data.txt', join(root, 'app', 'current'));
    expect(inspectDataTree(join(root, 'app'))).toMatchObject({ bytes: 14, entries: 3 });
  });
});
