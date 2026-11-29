import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ExecFileScriptRunner } from '../../src/lifecycle/runners/script-runner.js';
import {
  PLAY_ONLY_ENV_KEYS,
  buildEcosystem,
  readEcosystem,
  rewriteEcosystemEnv,
  rewriteEcosystemWorkers,
  shadowPlayOnlyEnv,
  workerNameFromProcess,
  workerProcessName,
  writeEcosystem,
} from '../../src/pm2-wrapper/ecosystem-builder.js';

const baseInput = {
  slug: 'demo',
  cwd: '/opt/aioson/play-online/apps/demo',
  script: 'npm',
  args: ['run', 'start'],
  env: { NODE_ENV: 'production', PORT: '3300' },
};

describe('buildEcosystem', () => {
  it('defaults max_memory_restart to 512M (BR-RC-06)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].max_memory_restart).toBe('512M');
  });

  it('honors AIOSON_PM2_MAX_MEMORY override from env', () => {
    const eco = buildEcosystem(
      { ...baseInput, env: { ...baseInput.env, AIOSON_PM2_MAX_MEMORY: '1024M' } },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].max_memory_restart).toBe('1024M');
  });

  it('explicit maxMemory wins over env override', () => {
    const eco = buildEcosystem(
      {
        ...baseInput,
        env: { ...baseInput.env, AIOSON_PM2_MAX_MEMORY: '1024M' },
        maxMemory: '256M',
      },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].max_memory_restart).toBe('256M');
  });

  it('routes logs under <root>/logs/<slug>/ (AC-RC-07)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].out_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/stdout.log',
    );
    expect(eco.apps[0].error_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/stderr.log',
    );
  });

  it('uses single instance + autorestart (v1 no clustering)', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].instances).toBe(1);
    expect(eco.apps[0].autorestart).toBe(true);
  });

  it('omits args when not provided', () => {
    const eco = buildEcosystem(
      { slug: 'a', cwd: '/x', script: './server.js', env: {} },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].args).toBeUndefined();
  });
});

describe('writeEcosystem', () => {
  it('writes ecosystem/<slug>.config.js and creates logs/<slug>/', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-'));
    const eco = buildEcosystem(baseInput, root);
    const path = writeEcosystem(root, 'demo', eco);

    expect(path.replace(/\\/g, '/').endsWith('ecosystem/demo.config.js')).toBe(true);
    const body = readFileSync(path, 'utf8');
    expect(body).toContain("'demo'");
    expect(body).toContain('module.exports =');
    expect(body).toContain('512M');
  });
});

describe('rewriteEcosystemEnv (P1 — o env editado precisa chegar ao processo)', () => {
  function installed() {
    const root = mkdtempSync(join(tmpdir(), 'eco-rw-'));
    writeEcosystem(root, 'demo', buildEcosystem(baseInput, root));
    return root;
  }

  it('troca o env preservando o que a instalação decidiu', () => {
    const root = installed();
    const path = rewriteEcosystemEnv(root, 'demo', { NODE_ENV: 'production', FOO: 'bar' });

    expect(path).not.toBeNull();
    const eco = JSON.parse(
      readFileSync(path!, 'utf8').split('module.exports =')[1]!.trim().replace(/;$/, ''),
    ) as { apps: Array<Record<string, unknown>> };

    expect(eco.apps[0]!.env).toMatchObject({ NODE_ENV: 'production', FOO: 'bar' });
    // script, args, memória e logs vieram da instalação e não são do formulário
    expect(eco.apps[0]!.script).toBe('npm');
    expect(eco.apps[0]!.args).toEqual(['run', 'start']);
    expect(eco.apps[0]!.max_memory_restart).toBe('512M');
  });

  it('preserva PORT mesmo quando o formulário não a envia', () => {
    // A porta vem do PortAllocator, não do operador. Reescrever a partir só do
    // que ele digitou apagaria a porta alocada e o app subiria no lugar errado.
    const root = installed();
    const path = rewriteEcosystemEnv(root, 'demo', { FOO: 'bar' });
    const eco = JSON.parse(
      readFileSync(path!, 'utf8').split('module.exports =')[1]!.trim().replace(/;$/, ''),
    ) as { apps: Array<{ env: Record<string, string> }> };

    expect(eco.apps[0]!.env.PORT).toBe('3300');
    expect(eco.apps[0]!.env.FOO).toBe('bar');
    expect(eco.apps[0]!.env.NODE_ENV).toBeUndefined();
  });

  it('devolve null quando não há ecosystem para o app', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-none-'));
    expect(rewriteEcosystemEnv(root, 'inexistente', { FOO: 'bar' })).toBeNull();
  });
});

// banco-do-app (RULE-bda-01, AC-bda-08) — PM2 builds the app's environment
// from the core's with the ecosystem `env` on top, so an app without a
// DATABASE_URL of its own ran with the Play's. The generated env shadows both
// Play-only keys, at install and after every env edit.
describe('Play-only keys never reach the app process', () => {
  function envOf(path: string): Record<string, string> {
    const eco = JSON.parse(
      readFileSync(path, 'utf8').split('module.exports =')[1]!.trim().replace(/;$/, ''),
    ) as { apps: Array<{ env: Record<string, string>; filter_env?: unknown }> };
    expect(eco.apps[0]!.filter_env).toBeUndefined();
    return eco.apps[0]!.env;
  }

  it('AC-bda-08: an app without a database gets empty values, which win over the inherited ones', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    expect(eco.apps[0].env).toMatchObject({ DATABASE_URL: '', PLAY_DB_ADMIN_URL: '' });
    expect(PLAY_ONLY_ENV_KEYS).toEqual(expect.arrayContaining(['DATABASE_URL', 'PLAY_DB_ADMIN_URL']));
  });

  it("AC-bda-08: an app's own DATABASE_URL is kept; the administrator URL never is", () => {
    const eco = buildEcosystem(
      {
        ...baseInput,
        env: { ...baseInput.env, DATABASE_URL: 'mysql://app:pw@127.0.0.1:3306/aioson_app_demo', PLAY_DB_ADMIN_URL: 'mysql://root:x@db/' },
      },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].env.DATABASE_URL).toBe('mysql://app:pw@127.0.0.1:3306/aioson_app_demo');
    expect(eco.apps[0].env.PLAY_DB_ADMIN_URL).toBe('');
  });

  it('AC-bda-08: the shadow survives a rewrite of the env by the editor', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-shadow-'));
    writeEcosystem(root, 'demo', buildEcosystem(baseInput, root));

    const withoutDatabase = envOf(rewriteEcosystemEnv(root, 'demo', { FOO: 'bar' })!);
    expect(withoutDatabase).toMatchObject({ FOO: 'bar', DATABASE_URL: '', PLAY_DB_ADMIN_URL: '' });

    const withDatabase = envOf(
      rewriteEcosystemEnv(root, 'demo', { FOO: 'bar', DATABASE_URL: 'mysql://app:pw@h:3306/d' })!,
    );
    expect(withDatabase.DATABASE_URL).toBe('mysql://app:pw@h:3306/d');
    expect(withDatabase.PLAY_DB_ADMIN_URL).toBe('');
  });

  it('shadowPlayOnlyEnv does not touch the caller object', () => {
    const env = { FOO: 'bar' };
    shadowPlayOnlyEnv(env);
    expect(env).toEqual({ FOO: 'bar' });
  });
});

// SF-canal-repositorio-02 — every Play secret stays out of an app's processes,
// on both paths: the PM2 ecosystem and the commands the core runs for an app.
describe('the Play secrets never reach an app', () => {
  const PLAY_SECRETS = [
    'INTERNAL_API_SECRET',
    'GITHUB_CLIENT_SECRET',
    'DELIVERY_WEBHOOK_SECRET',
    'PLAY_TENANT_SERVICE_TOKEN',
    'PLAY_PROBE_TOKEN',
    'PLAY_PROVISION_TOKEN',
    'HOSTING_API_KEY',
  ] as const;

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lists every secret as Play-only', () => {
    expect(PLAY_ONLY_ENV_KEYS).toEqual(expect.arrayContaining([...PLAY_SECRETS]));
  });

  // The next secret an installer starts writing must fail here, instead of
  // reaching every app until someone runs a probe (QA F2b).
  it('covers every secret-shaped key the installers write to the root .env', () => {
    const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
    const installSh = readFileSync(join(repoRoot, 'scripts/install.sh'), 'utf8');
    const entrypoint = readFileSync(join(repoRoot, 'docker/release/entrypoint.sh'), 'utf8');
    const written = new Set<string>();
    for (const source of [installSh, entrypoint]) {
      for (const match of source.matchAll(/upsert_env_var(?:_if_set)?\s+([A-Z][A-Z0-9_]+)/g)) written.add(match[1]!);
    }
    const heredoc = /cat > "\$ROOT\/\.env" <<EOF\n([\s\S]*?)\nEOF/.exec(installSh)?.[1] ?? '';
    for (const match of heredoc.matchAll(/^([A-Z][A-Z0-9_]+)=/gm)) written.add(match[1]!);

    // The extraction itself is what could rot: both sources must still be read.
    expect(written).toContain('INTERNAL_API_SECRET');
    expect(written).toContain('PLAY_PROBE_TOKEN');
    expect(written).toContain('PLAY_RELEASE_VERSION');

    const secretShaped = [...written].filter((key) => /SECRET|TOKEN|PASSWORD|CREDENTIAL|_KEY$|^DATABASE_URL$/.test(key));
    expect(secretShaped.length).toBeGreaterThan(0);
    expect(PLAY_ONLY_ENV_KEYS).toEqual(expect.arrayContaining(secretShaped));
  });

  it('shadows them with empty values in the ecosystem, which win over what PM2 inherits', () => {
    const eco = buildEcosystem(baseInput, '/opt/aioson/play-online');
    for (const key of PLAY_SECRETS) expect(eco.apps[0].env[key]).toBe('');
  });

  it("keeps a value that is the app's own", () => {
    const eco = buildEcosystem(
      { ...baseInput, env: { ...baseInput.env, GITHUB_CLIENT_SECRET: 'of-the-app' } },
      '/opt/aioson/play-online',
    );
    expect(eco.apps[0].env.GITHUB_CLIENT_SECRET).toBe('of-the-app');
  });

  it('a real child process run for an app sees none of them', async () => {
    for (const key of PLAY_SECRETS) vi.stubEnv(key, `marker-${key}`);
    vi.stubEnv('RUNNER_MARKER', 'inherited');

    const result = await new ExecFileScriptRunner().run({
      cwd: process.cwd(),
      command: process.execPath,
      args: [
        '-e',
        `process.stdout.write(JSON.stringify(Object.fromEntries(${JSON.stringify([...PLAY_SECRETS, 'RUNNER_MARKER'])}.map((k) => [k, process.env[k] ?? null]))))`,
      ],
    });

    expect(result.exitCode).toBe(0);
    const received = JSON.parse(result.stdout) as Record<string, string | null>;
    for (const key of PLAY_SECRETS) expect(received[key]).toBeNull();
    expect(received.RUNNER_MARKER).toBe('inherited');
  });
});

describe('workers declarados (CAP-pv-app-workers, AC-pv-37)', () => {
  const withWorkers = {
    ...baseInput,
    env: { ...baseInput.env, DATABASE_URL: 'file:./app.db' },
    workers: [
      { name: 'probe-worker', command: 'node worker.mjs --queue jobs', memory: '128M' },
      { name: 'mailer', command: 'node mailer.mjs', memory: '256M' },
    ],
  };

  it('AC-pv-37: o principal vem primeiro e cada worker é um processo próprio, sem PORT', () => {
    const eco = buildEcosystem(withWorkers, '/opt/aioson/play-online');
    expect(eco.apps.map((app) => app.name)).toEqual([
      'demo',
      'demo.worker.probe-worker',
      'demo.worker.mailer',
    ]);
    expect(eco.apps[0].env.PORT).toBe('3300');
    const worker = eco.apps[1]!;
    expect(worker.env).not.toHaveProperty('PORT');
    expect(worker.env.NODE_ENV).toBe('production');
    expect(worker.env.DATABASE_URL).toBe('file:./app.db');
    expect(worker.env.PLAY_DB_ADMIN_URL).toBe('');
    expect(worker.cwd).toBe(baseInput.cwd);
    expect(worker.script).toBe('node');
    expect(worker.args).toEqual(['worker.mjs', '--queue', 'jobs']);
    expect(worker.autorestart).toBe(true);
  });

  it('AC-pv-37: memória da declaração e logs próprios do worker', () => {
    const eco = buildEcosystem(withWorkers, '/opt/aioson/play-online');
    const worker = eco.apps[1]!;
    expect(worker.max_memory_restart).toBe('128M');
    expect(worker.out_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/workers/probe-worker/stdout.log',
    );
    expect(worker.error_file.replace(/\\/g, '/')).toBe(
      '/opt/aioson/play-online/logs/demo/workers/probe-worker/stderr.log',
    );
    expect(eco.apps[0].max_memory_restart).toBe('512M');
  });

  it('sem workers o ecosystem tem só o principal', () => {
    expect(buildEcosystem(baseInput, '/opt/aioson/play-online').apps).toHaveLength(1);
  });

  it('nome do processo do worker vai e volta', () => {
    expect(workerProcessName('demo', 'probe-worker')).toBe('demo.worker.probe-worker');
    expect(workerNameFromProcess('demo', 'demo.worker.probe-worker')).toBe('probe-worker');
    expect(workerNameFromProcess('demo', 'demo')).toBeNull();
    expect(workerNameFromProcess('demo', 'demo-2.worker.x')).toBeNull();
  });

  it('writeEcosystem cria o diretório de logs de cada worker', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-workers-'));
    writeEcosystem(root, 'demo', buildEcosystem(withWorkers, root));
    expect(existsSync(join(root, 'logs', 'demo', 'workers', 'probe-worker'))).toBe(true);
    expect(existsSync(join(root, 'logs', 'demo', 'workers', 'mailer'))).toBe(true);
  });

  it('AC-pv-37: a reescrita do env chega a todos os processos e nenhum worker ganha PORT', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-workers-'));
    writeEcosystem(root, 'demo', buildEcosystem(withWorkers, root));
    rewriteEcosystemEnv(root, 'demo', { NODE_ENV: 'production', FEATURE: 'on', PORT: '9999' });
    const eco = readEcosystem(root, 'demo')!;
    expect(eco.apps).toHaveLength(3);
    expect(eco.apps[0].env.PORT).toBe('3300');
    for (const worker of eco.apps.slice(1)) {
      expect(worker.env.FEATURE).toBe('on');
      expect(worker.env).not.toHaveProperty('PORT');
      expect(worker.env.DATABASE_URL).toBe('');
    }
    expect(eco.apps[1]!.max_memory_restart).toBe('128M');
  });

  it('rewriteEcosystemWorkers troca os workers e mantém o principal', () => {
    const root = mkdtempSync(join(tmpdir(), 'eco-workers-'));
    writeEcosystem(root, 'demo', buildEcosystem(baseInput, root));
    rewriteEcosystemWorkers(root, 'demo', [{ name: 'late', command: 'node late.mjs', memory: '64M' }]);
    const eco = readEcosystem(root, 'demo')!;
    expect(eco.apps.map((app) => app.name)).toEqual(['demo', 'demo.worker.late']);
    expect(eco.apps[0].args).toEqual(['run', 'start']);
    expect(eco.apps[1]!.env).not.toHaveProperty('PORT');
    expect(eco.apps[1]!.env.NODE_ENV).toBe('production');
    expect(rewriteEcosystemWorkers(root, 'ghost', [])).toBeNull();
  });
});
