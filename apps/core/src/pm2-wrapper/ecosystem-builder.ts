import { mkdirSync, readFileSync, writeFileSync, openSync, closeSync, fsyncSync, renameSync, unlinkSync, lstatSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

// AC-RC-06: default --max-memory-restart 512M; per-app override via env
// AIOSON_PM2_MAX_MEMORY (read from the app's .env at install time and merged
// into `input.env` by the lifecycle slice).
//
// AC-RC-07: out_file / error_file under /opt/aioson/play-online/logs/<slug>/.
// pm2-logrotate (configured globally once at install) handles rotation.

const DEFAULT_MAX_MEMORY = '512M';

export interface EcosystemAppInput {
  slug: string;
  /** Absolute path to the app's install dir. */
  cwd: string;
  /** Script PM2 should launch (e.g., 'npm', 'node', './dist/server.js'). */
  script: string;
  /** Args passed to the script. */
  args?: string[];
  /** Process env merged onto the PM2 process environment. */
  env: Record<string, string>;
  /** Override for max_memory_restart; raw PM2 format (e.g., '1024M'). */
  maxMemory?: string;
  /** Number of instances. v1 = always 1 (no clustering). */
  instances?: 1;
  /**
   * play-vivo (CAP-pv-app-workers) — the workers the manifest declares. Each
   * one becomes its own PM2 process next to the app, without `PORT`.
   */
  workers?: EcosystemWorkerInput[];
}

/** A declared worker as the ecosystem needs it (`background_workers` row). */
export interface EcosystemWorkerInput {
  name: string;
  /** `node worker.mjs` — the manifest schema forbids quotes and shell metacharacters. */
  command: string;
  /** PM2 `max_memory_restart` (e.g. `256M`). */
  memory: string;
}

export interface EcosystemApp {
  name: string;
  cwd: string;
  script: string;
  args?: string[];
  env: Record<string, string>;
  instances: 1;
  autorestart: true;
  max_memory_restart: string;
  out_file: string;
  error_file: string;
  merge_logs: true;
  /** Suppress PM2's default per-line timestamp prefix — apps own their log format. */
  time: false;
}

/** The app's process first, then one process per declared worker. */
export interface EcosystemFile {
  apps: [EcosystemApp, ...EcosystemApp[]];
}

/** Separator between the app slug and the worker name in a PM2 process name. */
const WORKER_PROCESS_INFIX = '.worker.';

/** PM2 process name of a worker: `<slug>.worker.<name>`. */
export function workerProcessName(slug: string, name: string): string {
  return `${slug}${WORKER_PROCESS_INFIX}${name}`;
}

/** The worker name inside a PM2 process name of `slug`, or `null` for other processes. */
export function workerNameFromProcess(slug: string, processName: string): string | null {
  const prefix = `${slug}${WORKER_PROCESS_INFIX}`;
  return processName.startsWith(prefix) && processName.length > prefix.length
    ? processName.slice(prefix.length)
    : null;
}

/** `logs/<slug>/workers/<name>/` — the worker's own stdout and stderr. */
export function workerLogDir(rootDir: string, slug: string, name: string): string {
  return join(rootDir, 'logs', slug, 'workers', name);
}

/**
 * banco-do-app (RULE-bda-01) — variables of the Play's own environment that no
 * app process may inherit: the Play's database URL and the administrator URL
 * the release image may receive. The same list keeps them out of the commands
 * the core runs for an app (`ExecFileScriptRunner`).
 *
 * SF-canal-repositorio-02 — the core loads the root `.env`, so its secrets were
 * inherited the same way: the internal API secret authenticates as the panel.
 * A test crosses this list with what the installers write, so a new secret fails
 * there instead of reaching every app.
 */
export const PLAY_ONLY_ENV_KEYS = [
  'DATABASE_URL',
  'PLAY_DB_ADMIN_URL',
  'INTERNAL_API_SECRET',
  'GITHUB_CLIENT_SECRET',
  'DELIVERY_WEBHOOK_SECRET',
  'PLAY_TENANT_SERVICE_TOKEN',
  'PLAY_PROBE_TOKEN',
  'PLAY_PROVISION_TOKEN',
  'HOSTING_API_KEY',
] as const;

/**
 * Names an app cannot have, whatever the channel. `pm2 stop all` and `pm2 stop
 * default` act on every process of the daemon: the first by name, the second as
 * the namespace all of them are in. The others are the Play's own processes in the
 * release image, which shares one daemon with the apps.
 */
const PM2_GROUP_SELECTORS = new Set(['all', 'default']);
const RESERVED_APP_SLUGS = new Set([...PM2_GROUP_SELECTORS, 'core-api', 'panel', 'portal', 'caddy']);

export function isReservedAppSlug(slug: string): boolean {
  return RESERVED_APP_SLUGS.has(slug);
}

export function isPm2GroupSelector(name: string): boolean {
  return PM2_GROUP_SELECTORS.has(name);
}

/**
 * The app's env with every Play-only key shadowed.
 *
 * PM2 builds a process environment from the environment of whoever calls
 * `pm2.start` — the core — with the ecosystem's `env` on top. An app that has
 * no `DATABASE_URL` of its own would otherwise run with the Play's. PM2's
 * `filter_env` is not an option: with an array it copies the caller's whole
 * environment unfiltered of PM2's own keys, and in the release image the core
 * runs under PM2, so the app would take the core's `name`, `pm_id` and
 * `pm_exec_path` (pm2 5.4.3 `lib/Common.js` `prepareAppConf`, `lib/God.js`
 * `executeApp`). An explicit empty value wins over the inherited one instead.
 */
export function shadowPlayOnlyEnv(env: Record<string, string>): Record<string, string> {
  const out = { ...env };
  for (const key of PLAY_ONLY_ENV_KEYS) {
    if (out[key] === undefined) out[key] = '';
  }
  out.PLAY_DB_ADMIN_URL = '';
  return out;
}

export function buildEcosystem(input: EcosystemAppInput, rootDir: string): EcosystemFile {
  const logDir = join(rootDir, 'logs', input.slug);
  const app: EcosystemApp = {
    name: input.slug,
    cwd: input.cwd,
    script: input.script,
    env: shadowPlayOnlyEnv(input.env),
    instances: 1,
    autorestart: true,
    max_memory_restart: pickMaxMemory(input),
    out_file: join(logDir, 'stdout.log'),
    error_file: join(logDir, 'stderr.log'),
    merge_logs: true,
    time: false,
  };
  if (input.args && input.args.length > 0) {
    app.args = input.args;
  }
  const workers = (input.workers ?? []).map((worker) =>
    buildWorkerApp(input.slug, input.cwd, worker, input.env, rootDir),
  );
  return { apps: [app, ...workers] };
}

/**
 * The PM2 process of one worker (AC-pv-37): same directory and environment as
 * the app, minus `PORT` — a worker opens no port and nobody waits for one —,
 * its own memory ceiling and its own log files.
 */
function buildWorkerApp(
  slug: string,
  cwd: string,
  worker: EcosystemWorkerInput,
  env: Record<string, string>,
  rootDir: string,
): EcosystemApp {
  const [script, ...args] = splitCommand(worker.command);
  const logDir = workerLogDir(rootDir, slug, worker.name);
  const app: EcosystemApp = {
    name: workerProcessName(slug, worker.name),
    cwd,
    script: script ?? worker.command,
    env: workerEnv(env),
    instances: 1,
    autorestart: true,
    max_memory_restart: worker.memory,
    out_file: join(logDir, 'stdout.log'),
    error_file: join(logDir, 'stderr.log'),
    merge_logs: true,
    time: false,
  };
  if (args.length > 0) app.args = args;
  return app;
}

function workerEnv(env: Record<string, string>): Record<string, string> {
  const out = { ...env };
  for (const key of PLATFORM_OWNED_ENV_KEYS) delete out[key];
  return shadowPlayOnlyEnv(out);
}

function splitCommand(command: string): string[] {
  return command.trim().split(/\s+/).filter((part) => part.length > 0);
}

/**
 * Troca o conjunto de workers de um ecosystem já gerado pelos declarados agora,
 * mantendo o processo principal como a instalação o deixou. O ambiente dos
 * workers vem do principal, sem `PORT`. Devolve o caminho, ou `null` quando
 * não há ecosystem para o app.
 */
export function rewriteEcosystemWorkers(
  rootDir: string,
  slug: string,
  workers: EcosystemWorkerInput[],
): string | null {
  const current = readEcosystem(rootDir, slug);
  const main = current?.apps?.[0];
  if (!current || !main) return null;
  const next: EcosystemFile = {
    apps: [main, ...workers.map((worker) => buildWorkerApp(slug, main.cwd, worker, main.env ?? {}, rootDir))],
  };
  writeEcosystem(rootDir, slug, next);
  return ecosystemPath(rootDir, slug);
}

/**
 * Chaves do ambiente que a plataforma decide, não o operador.
 *
 * `PORT` vem do PortAllocator na instalação e não aparece no formulário de
 * envs do painel. Reescrever o ecosystem a partir só do que o operador digitou
 * apagaria a porta alocada e o app subiria na porta errada — ou em nenhuma.
 */
const PLATFORM_OWNED_ENV_KEYS = ['PORT'] as const;

/**
 * Troca **apenas** o `env` do ecosystem já gerado para um app instalado.
 *
 * Existe porque `pm2 restart` reusa o ambiente do start: editar o `.env` pelo
 * painel escrevia o arquivo e reiniciava, mas o processo seguia com os valores
 * antigos. Reescrever aqui preserva o que a instalação decidiu — script, args,
 * limite de memória, caminhos de log — e troca só o que mudou.
 *
 * Devolve o caminho do arquivo, ou `null` quando não há ecosystem para este
 * app (instalação anterior à convenção, ou app removido pela metade).
 */
export function rewriteEcosystemEnv(
  rootDir: string,
  slug: string,
  env: Record<string, string>,
): string | null {
  const current = readEcosystem(rootDir, slug);
  if (!current?.apps?.[0]) return null;

  // Todos os processos do app — o principal e os workers — recebem o ambiente
  // novo; cada um mantém o que a plataforma decidiu para ele (só o principal
  // tem `PORT`).
  for (const [index, app] of current.apps.entries()) {
    const merged: Record<string, string> = { ...env };
    for (const key of PLATFORM_OWNED_ENV_KEYS) {
      const owned = app.env?.[key];
      if (owned !== undefined) merged[key] = owned;
      else if (index > 0) delete merged[key];
    }
    app.env = shadowPlayOnlyEnv(merged);
  }

  writeEcosystem(rootDir, slug, current);
  return ecosystemPath(rootDir, slug);
}

export function ecosystemPath(rootDir: string, slug: string): string {
  return join(rootDir, 'ecosystem', `${slug}.config.js`);
}

/** The generated ecosystem of `slug`, or `null` when there is none or it does not parse. */
export function readEcosystem(rootDir: string, slug: string): EcosystemFile | null {
  try {
    const file = ecosystemPath(rootDir, slug);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) return null;
    const raw = readFileSync(file, 'utf8');
    const start = raw.indexOf('module.exports =');
    if (start === -1) return null;
    const json = raw.slice(start + 'module.exports ='.length).trim().replace(/;\s*$/, '');
    return JSON.parse(json) as EcosystemFile;
  } catch {
    return null;
  }
}

export function writeEcosystem(rootDir: string, slug: string, ecosystem: EcosystemFile): string {
  const path = ecosystemPath(rootDir, slug);
  mkdirSync(dirname(path), { recursive: true });
  mkdirSync(join(rootDir, 'logs', slug), { recursive: true });
  for (const app of ecosystem.apps.slice(1)) mkdirSync(dirname(app.out_file), { recursive: true });
  const body = `// AIOSON Play Online — PM2 ecosystem for app '${slug}'.\n// Generated by ecosystem-builder; do not edit by hand.\nmodule.exports = ${JSON.stringify(ecosystem, null, 2)};\n`;
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, body, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    const file = openSync(temporary, 'r+');
    try { fsyncSync(file); } finally { closeSync(file); }
    renameSync(temporary, path);
    if (process.platform === 'linux') {
      const directory = openSync(dirname(path), 'r');
      try { fsyncSync(directory); } finally { closeSync(directory); }
    }
  } finally {
    try { unlinkSync(temporary); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  return path;
}

function pickMaxMemory(input: EcosystemAppInput): string {
  if (input.maxMemory) return input.maxMemory;
  const fromEnv = input.env.AIOSON_PM2_MAX_MEMORY;
  if (fromEnv && fromEnv.trim().length > 0) return fromEnv.trim();
  return DEFAULT_MAX_MEMORY;
}
