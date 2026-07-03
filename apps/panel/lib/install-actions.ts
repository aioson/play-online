'use server';

import { exec, execFile, spawn } from 'node:child_process';
import { redirect } from 'next/navigation';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { prisma } from './db.js';
import { getGitHubAccessToken } from './github-client.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

const PORT_RANGE_START = 3300;
const PORT_RANGE_END = 3499;
const APP_SLUG_PATTERN = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export async function installFromGitHub(data: {
  repoUrl: string;
  branch: string;
  slug: string;
}): Promise<{ ok: boolean; errorMessage?: string; step?: string }> {
  const actorUserId = await getOwnerUserId();
  if (!actorUserId) {
    redirect('/login');
  }

  const steps: string[] = [];
  let installDir = '';
  let tokenForSanitization: string | null = null;
  let appId: bigint | null = null;
  let safeSlug = data.slug;

  try {
    const token = await getGitHubAccessToken();
    tokenForSanitization = token;
    if (!token) {
      return { ok: false, errorMessage: 'GitHub não conectado. Conecte sua conta primeiro.' };
    }

    const installRoot = process.env.AIOSON_PLAY_ONLINE_ROOT ?? 'C:/dev/aioson-play-online/.local-runtime';
    safeSlug = normalizeSlug(data.slug);
    const appsRoot = resolve(installRoot, 'apps');
    installDir = resolve(appsRoot, safeSlug);

    const slugRel = relative(appsRoot, installDir);
    if (!slugRel || slugRel.startsWith('..') || isAbsolute(slugRel)) {
      return { ok: false, errorMessage: 'Slug inválido.' };
    }

    // Step 1 — git clone
    steps.push('git_clone');
    const cloneUrl = injectToken(data.repoUrl, token);
    await execFileAsync(
      'git',
      ['clone', '--branch', data.branch, '--single-branch', '--depth', '1', cloneUrl, installDir],
      { timeout: 120_000 },
    ).catch((err) => {
      throw new Error(`git clone failed: ${sanitizeCommandError(extractErrorMessage(err), token)}`);
    });

    const { stdout: hashOut } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: installDir });
    const commitHash = hashOut.trim().slice(0, 40);

    // Step 2 — allocate port
    steps.push('allocate_port');
    const port = await allocatePort();

    // Step 3 — create database
    steps.push('create_database');
    const appDbUrl = await createAppDatabase(safeSlug);

    // Step 4 — create auth binding
    steps.push('auth_binding');
    const authUrl = process.env.AIOSON_AUTH_URL;
    let bindingId: string | null = null;
    if (authUrl) {
      try { bindingId = await createAuthBinding(authUrl, safeSlug); } catch { /* continue */ }
    }

    // Step 5 — write .env BEFORE npm install (some packages read env at install)
    steps.push('write_env');
    const envVars: Record<string, string> = { PORT: String(port) };
    if (appDbUrl) envVars['DATABASE_URL'] = appDbUrl;
    if (authUrl) {
      envVars['VITE_AIOSON_AUTH_URL'] = authUrl;
      if (bindingId) envVars['VITE_AIOSON_AUTH_BINDING_ID'] = bindingId;
    }
    await mkdir(installDir, { recursive: true });
    const envContent = Object.entries(envVars).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
    await writeFile(join(installDir, '.env'), envContent, { mode: 0o600 });

    // Step 6 — npm install
    steps.push('npm_install');
    if (await fileExists(join(installDir, 'package.json'))) {
      await runCommand('npm install', installDir, envVars);
    }

    // Step 7 — prisma generate + migrate + db push
    steps.push('prisma_migrate');
    if (await fileExists(join(installDir, 'prisma', 'schema.prisma'))) {
      await runCommand('npx prisma generate', installDir, envVars);
      // migrate deploy applies existing migrations; db push ensures all
      // schema tables exist even when the app has no migrations folder
      await runCommand('npx prisma migrate deploy', installDir, envVars).catch(() => {});
      await runCommand('npx prisma db push --skip-generate', installDir, envVars).catch(() => {});
    }

    // Step 8 — npm run build (skip if no build script)
    steps.push('npm_build');
    if (await hasScript(installDir, 'build')) {
      await runCommand('npm run build', installDir, envVars);
    }

    // Step 9 — create DB records
    steps.push('create_records');
    const app = await prisma.app.create({
      data: {
        slug: safeSlug,
        version: commitHash.slice(0, 7),
        manifestSchemaVersion: '2.0',
        installDir,
        manifestSnapshot: { slug: safeSlug, git: true, database: appDbUrl ? `app_${sanitizeDbName(safeSlug)}` : null },
        status: 'stopped',
        installSource: 'github',
        gitRepoUrl: data.repoUrl,
        gitBranch: data.branch,
        gitLastCommit: commitHash,
      },
    });
    appId = app.id;
    await prisma.appPort.create({
      data: { appId: app.id, processName: 'default', port, kind: 'marketplace' },
    });
    await prisma.appRuntime.create({
      data: { appId: app.id, crashState: 'ok', restartCount60s: 0 },
    });

    // Step 10 — start the app process
    steps.push('start_app');
    const startScript = (await hasScript(installDir, 'start')) ? 'npm start' : 'npm run dev';
    startAppProcess(safeSlug, installDir, port, envVars, startScript);

    // Wait a bit for the process to bind the port
    await sleep(3000);
    const healthy = await checkPort(port);

    await prisma.app.update({
      where: { id: app.id },
      data: {
        status: healthy ? 'running' : 'stopped',
        lastStartedAt: healthy ? new Date() : undefined,
      },
    });

    if (healthy) {
      await prisma.appRuntime.update({
        where: { appId: app.id },
        data: { pm2ProcessId: `pid-${safeSlug}`, lastSeen: new Date() },
      });
    }

    await logInstallAudit({
      actorUserId,
      appId,
      appSlug: safeSlug,
      result: 'success',
      metadata: {
        source: 'github',
        repoUrl: data.repoUrl,
        branch: data.branch,
        commit: commitHash,
        healthy,
      },
    });

    return { ok: true };
  } catch (err) {
    const msg = sanitizeCommandError(
      err instanceof Error ? err.message : String(err),
      tokenForSanitization,
    );
    const lastStep = steps[steps.length - 1] ?? 'unknown';
    await logInstallAudit({
      actorUserId,
      appId,
      appSlug: safeSlug,
      result: steps.length > 0 ? 'partial' : 'fail',
      errorMessage: `[${lastStep}] ${msg}`,
      metadata: {
        source: 'github',
        failedStep: lastStep,
      },
    });
    return { ok: false, errorMessage: `[${lastStep}] ${msg}`, step: lastStep };
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

async function logInstallAudit(input: {
  actorUserId: string;
  appId: bigint | null;
  appSlug: string;
  result: 'success' | 'partial' | 'fail';
  errorMessage?: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.installAuditLog.create({
      data: {
        ...(input.appId !== null ? { appId: input.appId } : {}),
        appSlug: input.appSlug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: input.result,
        ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage } : {}),
        metadata: input.metadata as object,
      },
    });
  } catch {
    // Install audit logging is best-effort.
  }
}

async function runCommand(cmd: string, cwd: string, env: Record<string, string>): Promise<string> {
  const mergedEnv = { ...process.env, ...env };
  const { stdout, stderr } = await execAsync(cmd, {
    cwd,
    env: mergedEnv,
    timeout: 300_000, // 5 min max
    maxBuffer: 10 * 1024 * 1024,
  });
  if (stderr && stderr.includes('ERR!')) {
    console.error(`[install] ${cmd} stderr:`, stderr.slice(0, 500));
  }
  return stdout;
}

function startAppProcess(
  slug: string,
  cwd: string,
  port: number,
  env: Record<string, string>,
  startCmd: string,
): void {
  const [cmd, ...args] = startCmd.split(' ');
  const child = spawn(cmd!, args, {
    cwd,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: 'ignore',
    detached: true,
    shell: true,
  });
  child.unref();
  console.log(`[install] started ${slug} (pid=${child.pid}) on port ${port} via "${startCmd}"`);
}

async function checkPort(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(3000) });
      return true;
    } catch {
      return false;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fileExists(path: string): Promise<boolean> {
  try { await access(path); return true; } catch { return false; }
}

async function hasScript(cwd: string, name: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8'));
    return !!pkg.scripts?.[name];
  } catch { return false; }
}

function sanitizeDbName(slug: string): string {
  return slug.replace(/[^a-z0-9_]/g, '_').slice(0, 48);
}

async function createAppDatabase(slug: string): Promise<string | null> {
  const playDbUrl = process.env.DATABASE_URL;
  if (!playDbUrl) return null;
  const parsed = parseDbUrl(playDbUrl);
  if (!parsed) return null;
  const dbName = `app_${sanitizeDbName(slug)}`;
  try {
    if (parsed.provider === 'mysql') {
      await prisma.$executeRawUnsafe(
        `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } else {
      try { await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}" OWNER "${parsed.user}"`); } catch { /* exists */ }
    }
    return `${parsed.provider}://${parsed.user}:${parsed.password}@${parsed.host}:${parsed.port}/${dbName}`;
  } catch (err) {
    console.error(`[install] CREATE DATABASE ${dbName} failed:`, err);
    return null;
  }
}

interface ParsedDbUrl { provider: 'mysql' | 'postgresql'; user: string; password: string; host: string; port: string; database: string; }
function parseDbUrl(url: string): ParsedDbUrl | null {
  const m = url.match(/^(mysql|postgresql|postgres):\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)$/);
  if (!m) return null;
  return { provider: (m[1] === 'postgres' ? 'postgresql' : m[1]) as 'mysql' | 'postgresql', user: m[2]!, password: m[3]!, host: m[4]!, port: m[5]!, database: m[6]! };
}

async function allocatePort(): Promise<number> {
  const used = await prisma.appPort.findMany({ select: { port: true }, where: { port: { gte: PORT_RANGE_START, lte: PORT_RANGE_END } } });
  const set = new Set(used.map((p) => p.port));
  for (let p = PORT_RANGE_START; p <= PORT_RANGE_END; p++) { if (!set.has(p)) return p; }
  throw new Error('No ports available in range 3300-3499');
}

async function createAuthBinding(authUrl: string, appSlug: string): Promise<string> {
  const res = await fetch(`${authUrl}/api/auth/admin/bindings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_slug: appSlug, app_name: appSlug, accepted_roles: ['admin', 'user'] }),
  });
  if (!res.ok) throw new Error(`auth binding failed: ${res.status}`);
  return ((await res.json()) as { binding_id: string }).binding_id;
}

function injectToken(repoUrl: string, token: string): string {
  return repoUrl.startsWith('https://') ? repoUrl.replace('https://', `https://x-access-token:${token}@`) : repoUrl;
}

function normalizeSlug(slug: string): string {
  const normalized = slug.trim();
  if (!APP_SLUG_PATTERN.test(normalized)) {
    throw new Error('Slug inválido. Use letras minúsculas, números e hífens (2-64 caracteres).');
  }
  return normalized;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    if (typeof stderr === 'string') {
      return stderr;
    }
    return error.message;
  }
  return String(error);
}

function sanitizeCommandError(message: string, token: string | null): string {
  if (!token) return message;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return message
    .replaceAll(new RegExp(escaped, 'g'), '[REDACTED_TOKEN]')
    .replaceAll(/https:\/\/x-access-token:[^@]+@/g, 'https://x-access-token:[REDACTED]@');
}
