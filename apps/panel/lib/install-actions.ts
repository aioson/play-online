'use server';

import { exec, execFile, spawn } from 'node:child_process';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  authServicePublicUrl,
  createBinding,
  isValidPublicOrigin,
  type AuthServiceClientFailure,
} from './auth-service-client.js';
import { prisma } from './db.js';
import { getGitHubAccessToken } from './github-client.js';
import { mutationCall, queryCall } from './internal-api.js';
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

    // Step 4 — create auth binding (AC-ase-10, AC-ase-11, AC-ase-13).
    // RULE-ase-06: todo app instalado recebe vínculo, exceto quando o
    // manifest do repositório clonado declara `requires_auth_embedded` — esse
    // mantém o contrato embedded da Phase 6. A falha do vínculo nunca é
    // engolida: o install termina aqui com a causa tipada e "tente de novo".
    steps.push('auth_binding');
    const manifestFacts = await readManifestAuthFacts(installDir);
    const requiresAuthEmbedded = manifestFacts.requiresAuthEmbedded;
    const authUrl = authServicePublicUrl();
    let bindingId: string | null = null;
    let bindingStatus: AuthBindingStatus = 'embedded';
    if (!requiresAuthEmbedded) {
      // Instalação pelo Repositório ainda não tem domínio público: o vínculo
      // nasce sem origem e fica `origin_pending` até o bind de domínio
      // (CAP-ase-origin-sync) registrar a origem no Auth.
      const binding = await createBinding({
        appSlug: safeSlug,
        appName: manifestFacts.name ?? safeSlug,
        acceptedRoles: ['admin', 'operator'],
        allowedOrigins: [],
      });
      if (!binding.ok) {
        throw new Error(
          `vínculo com o Auth falhou (${binding.reason}): ${AUTH_BINDING_FAILURE_HINTS[binding.reason]}`,
        );
      }
      bindingId = binding.bindingId;
      bindingStatus = 'origin_pending';
    }

    // Step 5 — write .env BEFORE npm install (some packages read env at install)
    steps.push('write_env');
    const envVars: Record<string, string> = { PORT: String(port) };
    if (appDbUrl) envVars['DATABASE_URL'] = appDbUrl;
    if (bindingId && authUrl) {
      // AC-ase-10: os dois valores chegam não vazios ao .env do app.
      envVars['VITE_AIOSON_AUTH_URL'] = authUrl;
      envVars['VITE_AIOSON_AUTH_BINDING_ID'] = bindingId;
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

    // Persistência do vínculo no registro do app, via core (que audita): é
    // daqui que o card do detalhe lê "ativo / origem pendente / embedded"
    // (AC-ase-10, AC-ase-13). Falha de persistência também não é engolida.
    steps.push('persist_auth_binding');
    const persisted = await mutationCall('apps.setAuthBinding', {
      slug: safeSlug,
      bindingId,
      status: bindingStatus,
    });
    if (!persisted.ok) {
      throw new Error(`persistência do vínculo com o Auth falhou: ${persisted.errorMessage}`);
    }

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
        authBinding: bindingStatus,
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

// ─── auth binding (CAP-ase-app-binding) ───────────────────────────────────────

export type AuthBindingStatus = 'active' | 'failed' | 'origin_pending' | 'embedded';

/**
 * AC-ase-11 — a causa tipada do cliente vira texto com "tente de novo".
 * Nenhum ramo carrega o Bearer nem detalhe interno do Auth (RULE-ase-02).
 */
const AUTH_BINDING_FAILURE_HINTS: Record<AuthServiceClientFailure, string> = {
  no_session: 'sem sessão do dono nesta instalação — entre de novo e tente de novo.',
  expired: 'a sessão do dono expirou — entre de novo e tente de novo.',
  misconfigured: 'o serviço de Auth não está configurado nesta instalação — verifique em Serviços.',
  unavailable: 'o Auth não respondeu — verifique o serviço em Serviços e tente de novo.',
  rejected: 'o Auth recusou a credencial do dono ou a origem — tente de novo.',
};

/**
 * RULE-ase-06 — o `manifest.json` do repositório clonado decide o contrato:
 * `requires_auth_embedded` mantém o modo embedded e não recebe vínculo
 * (AC-ase-13). Sem manifest (repo livre), o app entra no contrato do serviço.
 */
interface ManifestAuthFacts {
  requiresAuthEmbedded: boolean;
  /** The display name the manager shows for the binding; absent when the manifest has none. */
  name: string | null;
}

async function readManifestAuthFacts(installDir: string): Promise<ManifestAuthFacts> {
  try {
    const raw = await readFile(join(installDir, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as Record<string, unknown>;
    const name = typeof manifest['name'] === 'string' && manifest['name'].trim() ? manifest['name'].trim() : null;
    return { requiresAuthEmbedded: manifest['requires_auth_embedded'] === true, name };
  } catch {
    return { requiresAuthEmbedded: false, name: null };
  }
}

export interface RecreateAuthBindingResult {
  ok: boolean;
  status?: AuthBindingStatus;
  reason?: AuthServiceClientFailure;
  errorMessage?: string;
}

/**
 * "Recriar vínculo" do card do detalhe (AC-ase-10, AC-ase-11). IF-ase-04 é
 * idempotente por slug: reencontra o vínculo no Auth com as origens públicas
 * atuais do app e persiste id + status via `apps.setAuthBinding`. A falha
 * volta como causa tipada; vira `failed` no registro quando a causa é do Auth
 * — não quando é a sessão do operador, que se resolve reautenticando.
 */
export async function recreateAuthBinding(slug: string): Promise<RecreateAuthBindingResult> {
  const actorUserId = await getOwnerUserId();
  if (!actorUserId) redirect('/login');

  let safeSlug: string;
  try {
    safeSlug = normalizeSlug(slug);
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) };
  }

  const domains = await queryCall<Array<{ hostname: string; scheme: string }>>(
    'proxy.status',
    { slug: safeSlug, includeRemoved: false },
  );
  const origins = domains.ok
    ? domains.data
        .map((d) => `${d.scheme}://${d.hostname}`.toLowerCase())
        .filter(isValidPublicOrigin)
    : [];

  // The display name: the snapshot the install kept, or the manifest on disk.
  const installed = await prisma.app.findUnique({
    where: { slug: safeSlug },
    select: { installDir: true, manifestSnapshot: true },
  });
  const snapshotName = (installed?.manifestSnapshot as { name?: unknown } | null)?.name;
  const appName = typeof snapshotName === 'string' && snapshotName.trim()
    ? snapshotName.trim()
    : installed?.installDir
      ? (await readManifestAuthFacts(installed.installDir)).name ?? safeSlug
      : safeSlug;

  const binding = await createBinding({
    appSlug: safeSlug,
    appName,
    acceptedRoles: ['admin', 'operator'],
    allowedOrigins: origins,
  });

  if (!binding.ok) {
    if (binding.reason !== 'no_session' && binding.reason !== 'expired') {
      await mutationCall('apps.setAuthBinding', { slug: safeSlug, status: 'failed' });
    }
    return { ok: false, reason: binding.reason };
  }

  const status: AuthBindingStatus = origins.length > 0 ? 'active' : 'origin_pending';
  const persisted = await mutationCall('apps.setAuthBinding', {
    slug: safeSlug,
    bindingId: binding.bindingId,
    status,
  });
  if (!persisted.ok) {
    return { ok: false, errorMessage: persisted.errorMessage };
  }

  revalidatePath(`/apps/${safeSlug}`);
  return { ok: true, status };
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
