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

    // Allocate a port from the marketplace range (3300-3499)
    const port = await allocatePort();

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
    const playDomain = process.env.PLAY_ONLINE_DOMAIN;
    const envVars: Record<string, string> = {
      PORT: String(port),
    };
    if (authUrl) {
      envVars['VITE_AIOSON_AUTH_URL'] = authUrl;
      if (bindingId) envVars['VITE_AIOSON_AUTH_BINDING_ID'] = bindingId;
    }

    await mkdir(installDir, { recursive: true });
    const envContent = Object.entries(envVars)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') + '\n';
    await writeFile(join(installDir, '.env'), envContent, { mode: 0o600 });

    // Create app row
    const app = await prisma.app.create({
      data: {
        slug: data.slug,
        version: commitHash.slice(0, 7),
        manifestSchemaVersion: '2.0',
        installDir,
        manifestSnapshot: { slug: data.slug, git: true },
        status: 'stopped',
        installSource: 'github',
        gitRepoUrl: data.repoUrl,
        gitBranch: data.branch,
        gitLastCommit: commitHash,
      },
    });

    // Allocate port row
    await prisma.appPort.create({
      data: {
        appId: app.id,
        processName: 'default',
        port,
        kind: 'marketplace',
      },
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
    body: JSON.stringify({
      app_slug: appSlug,
      app_name: appSlug,
      accepted_roles: ['admin', 'user'],
    }),
  });
  if (!res.ok) throw new Error(`auth binding creation failed: ${res.status}`);
  const data = (await res.json()) as { binding_id: string };
  return data.binding_id;
}

function injectToken(repoUrl: string, token: string): string {
  if (repoUrl.startsWith('https://')) {
    return repoUrl.replace('https://', `https://x-access-token:${token}@`);
  }
  return repoUrl;
}
