'use server';

import { execFile } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { prisma } from './db.js';
import { getGitHubAccessToken } from './github-client.js';

const execFileAsync = promisify(execFile);

const PORT_RANGE_START = 3300;
const PORT_RANGE_END = 3499;

export async function installFromGitHub(data: {
  repoUrl: string;
  branch: string;
  slug: string;
}): Promise<{ ok: boolean; errorMessage?: string }> {
  try {
    const token = await getGitHubAccessToken();
    if (!token) {
      return { ok: false, errorMessage: 'GitHub não conectado. Conecte sua conta primeiro.' };
    }

    const installRoot = process.env.AIOSON_PLAY_ONLINE_ROOT ?? 'C:/dev/aioson-play-online/.local-runtime';
    const installDir = join(installRoot, 'apps', data.slug);

    const cloneUrl = injectToken(data.repoUrl, token);

    await execFileAsync('git', [
      'clone', '--branch', data.branch, '--single-branch', '--depth', '1',
      cloneUrl, installDir,
    ], { timeout: 120_000 }).catch((err) => {
      throw new Error(`git clone failed: ${err.stderr || err.message}`);
    });

    const { stdout: hashOut } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: installDir });
    const commitHash = hashOut.trim().slice(0, 40);

    const port = await allocatePort();

    // Create dedicated database for this app
    const appDbUrl = await createAppDatabase(data.slug);

    // Create AppBinding in aioson-auth if configured
    const authUrl = process.env.AIOSON_AUTH_URL;
    let bindingId: string | null = null;
    if (authUrl) {
      try {
        bindingId = await createAuthBinding(authUrl, data.slug);
      } catch {
        // Auth service unavailable — continue without binding
      }
    }

    // Build .env for the app
    const envVars: Record<string, string> = {
      PORT: String(port),
    };
    if (appDbUrl) {
      envVars['DATABASE_URL'] = appDbUrl;
    }
    if (authUrl) {
      envVars['VITE_AIOSON_AUTH_URL'] = authUrl;
      if (bindingId) envVars['VITE_AIOSON_AUTH_BINDING_ID'] = bindingId;
    }

    await mkdir(installDir, { recursive: true });
    const envContent = Object.entries(envVars)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') + '\n';
    await writeFile(join(installDir, '.env'), envContent, { mode: 0o600 });

    const dbName = appDbUrl ? `app_${sanitizeDbName(data.slug)}` : null;

    const app = await prisma.app.create({
      data: {
        slug: data.slug,
        version: commitHash.slice(0, 7),
        manifestSchemaVersion: '2.0',
        installDir,
        manifestSnapshot: { slug: data.slug, git: true, database: dbName },
        status: 'stopped',
        installSource: 'github',
        gitRepoUrl: data.repoUrl,
        gitBranch: data.branch,
        gitLastCommit: commitHash,
      },
    });

    await prisma.appPort.create({
      data: { appId: app.id, processName: 'default', port, kind: 'marketplace' },
    });

    await prisma.appRuntime.create({
      data: { appId: app.id, crashState: 'ok', restartCount60s: 0 },
    });

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, errorMessage: msg };
  }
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
      await prisma.$executeRawUnsafe(
        `GRANT ALL PRIVILEGES ON \`${dbName}\`.* TO '${parsed.user}'@'%'`
      );
    } else if (parsed.provider === 'postgresql') {
      try {
        await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}" OWNER "${parsed.user}"`);
      } catch {
        // Database might already exist
      }
    }

    return `${parsed.provider}://${parsed.user}:${parsed.password}@${parsed.host}:${parsed.port}/${dbName}`;
  } catch (err) {
    console.error(`[install] failed to create database ${dbName}:`, err);
    return null;
  }
}

interface ParsedDbUrl {
  provider: 'mysql' | 'postgresql';
  user: string;
  password: string;
  host: string;
  port: string;
  database: string;
}

function parseDbUrl(url: string): ParsedDbUrl | null {
  const match = url.match(/^(mysql|postgresql|postgres):\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)$/);
  if (!match) return null;
  return {
    provider: (match[1] === 'postgres' ? 'postgresql' : match[1]) as 'mysql' | 'postgresql',
    user: match[2]!,
    password: match[3]!,
    host: match[4]!,
    port: match[5]!,
    database: match[6]!,
  };
}

async function allocatePort(): Promise<number> {
  const usedPorts = await prisma.appPort.findMany({
    select: { port: true },
    where: { port: { gte: PORT_RANGE_START, lte: PORT_RANGE_END } },
  });
  const usedSet = new Set(usedPorts.map((p) => p.port));
  for (let p = PORT_RANGE_START; p <= PORT_RANGE_END; p++) {
    if (!usedSet.has(p)) return p;
  }
  throw new Error('No ports available in range 3300-3499');
}

async function createAuthBinding(authUrl: string, appSlug: string): Promise<string> {
  const res = await fetch(`${authUrl}/api/auth/admin/bindings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_slug: appSlug, app_name: appSlug, accepted_roles: ['admin', 'user'] }),
  });
  if (!res.ok) throw new Error(`auth binding creation failed: ${res.status}`);
  const resData = (await res.json()) as { binding_id: string };
  return resData.binding_id;
}

function injectToken(repoUrl: string, token: string): string {
  if (repoUrl.startsWith('https://')) {
    return repoUrl.replace('https://', `https://x-access-token:${token}@`);
  }
  return repoUrl;
}
