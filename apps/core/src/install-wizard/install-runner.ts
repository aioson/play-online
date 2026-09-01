import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as tar from 'tar';

import { canInstallOnVps } from '@aioson-play-online/shared';

import type { InstallInput, InstallResult } from '../lifecycle/install.js';
import { downloadTarball, type MarketplaceClientOptions } from './marketplace-client.js';
import { parseEnvExample, type EnvExampleResult } from './env-example-parser.js';
import type { LogEmitterLike } from './log-emitter.js';
import type { InstallSessionRow, SessionStoreLike } from './session-store.js';

// Refoundation Phase 1 (play-online-refoundation, AC-refound-02) — o elo que
// faltava entre o wizard e o pipeline: nada executava o install quando a
// sessão chegava em `installing` (o Downloader de produção só aceita path
// local; `downloadTarball` HTTPS estava órfão). Este módulo:
//   1. prepara a sessão (download HTTPS + checksum, parse do .env.example e
//      manifest de dentro do tarball) — `prepareWizardSession`;
//   2. executa o install real quando `start_install`/`retry` transiciona a
//      sessão para `installing` — `runWizardInstall` — emitindo eventos no
//      wizardLogEmitter (SSE) e completando a sessão (done/error).
// LifecycleInstall permanece intocado (RULE-refound-02): recebe o tarball já
// baixado como source local e roda os 13 steps + rollback QA-approved.

const MANIFEST_FILENAME = 'manifest.json';
const ENV_EXAMPLE_FILENAME = '.env.example';

export interface WizardRunnerDeps {
  sessionStore: SessionStoreLike;
  logEmitter: LogEmitterLike;
  install: { install(input: InstallInput): Promise<InstallResult> };
  installRoot: string;
  /** Marketplace base URL — default AIOSON_COM_URL ?? https://aioson.com. */
  marketplaceBaseUrl?: string;
  /** Injectable fetch for tests (forwarded to downloadTarball). */
  fetch?: MarketplaceClientOptions['fetch'];
}

// ─── Form-data at-rest crypto (mirror of database-services/secret-crypto) ────

export interface EncryptedWizardFormData {
  formDataEncrypted: string;
  formDataIv: string;
  formDataAuthTag: string;
}

function deriveWizardKey(rootSecret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(rootSecret),
      Buffer.from('wizard_form_v1'),
      Buffer.from('aioson-play-online/install-wizard/v1'),
      32,
    ),
  );
}

export function encryptWizardFormData(
  env: Record<string, string>,
  rootSecret = process.env.INTERNAL_API_SECRET,
): EncryptedWizardFormData {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to encrypt wizard form data');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveWizardKey(rootSecret), iv);
  const plaintext = JSON.stringify(env);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    formDataEncrypted: encrypted.toString('base64url'),
    formDataIv: iv.toString('base64url'),
    formDataAuthTag: cipher.getAuthTag().toString('base64url'),
  };
}

export function decryptWizardFormData(
  data: EncryptedWizardFormData,
  rootSecret = process.env.INTERNAL_API_SECRET,
): Record<string, string> {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to decrypt wizard form data');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveWizardKey(rootSecret),
    Buffer.from(data.formDataIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(data.formDataAuthTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(data.formDataEncrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plaintext) as Record<string, string>;
}

// ─── Tarball metadata reading ────────────────────────────────────────────────

/**
 * Lê arquivos específicos de dentro do tarball sem extrair para disco.
 * Aceita o layout npm-pack (`package/manifest.json`) e o layout plano
 * (`manifest.json`) — mesmo critério do TarExtractor (single top-level dir).
 */
export async function readTarballEntries(
  tarballPath: string,
  wanted: string[],
): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const wantedSet = new Set(wanted);

  await tar.list({
    file: tarballPath,
    onReadEntry: (entry) => {
      const path = entry.path.replace(/^\.\//, '');
      const slash = path.indexOf('/');
      const basename = slash === -1 ? path : path.slice(path.indexOf('/') + 1);
      const match = wantedSet.has(path) ? path : wantedSet.has(basename) ? basename : null;
      if (!match || match in found) {
        entry.resume();
        return;
      }
      const chunks: Buffer[] = [];
      entry.on('data', (c: Buffer) => chunks.push(c));
      entry.on('end', () => {
        found[match] = Buffer.concat(chunks).toString('utf8');
      });
    },
  });

  return found;
}

// ─── Prepare (download + parse) ──────────────────────────────────────────────

export interface PrepareSuccess {
  ok: true;
  tarballPath: string;
  checksum: string;
  manifest: Record<string, unknown>;
  envExample: EnvExampleResult;
}

export interface PrepareFailure {
  ok: false;
  reason: 'session_not_found' | 'download_failed' | 'manifest_missing' | 'manifest_rejected';
  errorMessage: string;
}

export type PrepareResult = PrepareSuccess | PrepareFailure;

function marketplaceBaseUrl(deps: WizardRunnerDeps): string {
  return deps.marketplaceBaseUrl ?? process.env.AIOSON_COM_URL ?? 'https://aioson.com';
}

async function fileExists(path: string): Promise<boolean> {
  try {
    const st = await stat(path);
    return st.isFile();
  } catch {
    return false;
  }
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

async function ensureTarball(
  deps: WizardRunnerDeps,
  session: InstallSessionRow,
): Promise<{ ok: true; tarballPath: string; checksum: string | null; cached: boolean } | { ok: false; errorMessage: string }> {
  if (session.tarballPath && (await fileExists(session.tarballPath))) {
    // O tarball em cache é re-verificado contra o checksum registrado no
    // download: reusar o arquivo sem conferir abriria uma janela entre o
    // `prepare` e o install em que o build instalado não é o build assinado.
    if (session.tarballChecksum) {
      const actual = await hashFile(session.tarballPath).catch(() => null);
      if (actual !== session.tarballChecksum) {
        return {
          ok: false,
          errorMessage: `checksum_mismatch: cached tarball expected ${session.tarballChecksum}, got ${actual ?? 'unreadable'}`,
        };
      }
    }
    return { ok: true, tarballPath: session.tarballPath, checksum: session.tarballChecksum, cached: true };
  }

  const targetDir = join(deps.installRoot, 'tarballs');
  const result = await downloadTarball(session.appSlug, session.manifestVersion, targetDir, {
    baseURL: marketplaceBaseUrl(deps),
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  });
  if (!result.ok) {
    return { ok: false, errorMessage: `${result.reason}: ${result.errorMessage}` };
  }
  return { ok: true, tarballPath: result.tarballPath, checksum: result.checksum, cached: false };
}

/**
 * Baixa o tarball do marketplace (ou reusa o já baixado), lê manifest +
 * .env.example de dentro dele, valida elegibilidade VPS (AC-ME-02) e persiste
 * `tarballPath`/`tarballChecksum` na sessão. Chamado pelo painel ao entrar no
 * step `envs`.
 */
export async function prepareWizardSession(
  deps: WizardRunnerDeps,
  sessionId: string,
): Promise<PrepareResult> {
  const session = await deps.sessionStore.findBySessionId(sessionId);
  if (!session) {
    return { ok: false, reason: 'session_not_found', errorMessage: 'install session not found' };
  }

  const tarball = await ensureTarball(deps, session);
  if (!tarball.ok) {
    return { ok: false, reason: 'download_failed', errorMessage: tarball.errorMessage };
  }

  const entries = await readTarballEntries(tarball.tarballPath, [
    MANIFEST_FILENAME,
    ENV_EXAMPLE_FILENAME,
  ]).catch(() => ({}) as Record<string, string>);

  const manifestRaw = entries[MANIFEST_FILENAME];
  if (!manifestRaw) {
    return {
      ok: false,
      reason: 'manifest_missing',
      errorMessage: `tarball does not contain ${MANIFEST_FILENAME}`,
    };
  }

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'manifest_missing', errorMessage: 'manifest.json is not valid JSON' };
  }

  if (manifest.slug !== session.appSlug) {
    return {
      ok: false,
      reason: 'manifest_rejected',
      errorMessage: `manifest slug '${String(manifest.slug)}' does not match session app '${session.appSlug}'`,
    };
  }

  const vps = canInstallOnVps(manifest);
  if (!vps.allowed) {
    return {
      ok: false,
      reason: 'manifest_rejected',
      errorMessage: vps.reason ?? 'app is not installable on VPS',
    };
  }

  const envExample = entries[ENV_EXAMPLE_FILENAME]
    ? parseEnvExample(entries[ENV_EXAMPLE_FILENAME])
    : { fields: [], sections: [] };

  await deps.sessionStore.updateStep(sessionId, session.step, {
    tarballPath: tarball.tarballPath,
    tarballChecksum: tarball.checksum,
  });

  return { ok: true, tarballPath: tarball.tarballPath, checksum: tarball.checksum ?? '', manifest, envExample };
}

// ─── Runner (installing → done | error) ──────────────────────────────────────

/**
 * Executa o install real de uma sessão em `installing`: garante o tarball
 * (HTTPS + checksum), lê o manifest, decripta os envs coletados e delega ao
 * LifecycleInstall (13 steps + rollback). Emite eventos SSE e completa a
 * sessão. Nunca lança — toda falha vira sessão `error` + evento `error`.
 */
export async function runWizardInstall(deps: WizardRunnerDeps, sessionId: string): Promise<void> {
  const emit = (step: string, status: 'progress' | 'done' | 'error' | 'warning', message: string) =>
    deps.logEmitter.emit(sessionId, step, status, message).catch(() => undefined);

  const failSession = async (errorStep: string, errorMessage: string) => {
    await emit(errorStep, 'error', errorMessage);
    await deps.sessionStore
      .complete(sessionId, 'error', { errorMessage, errorStep })
      .catch(() => undefined);
  };

  try {
    const session = await deps.sessionStore.findBySessionId(sessionId);
    if (!session) return;
    if (session.step !== 'installing') return;

    await emit('download', 'progress', `Baixando ${session.appSlug}@${session.manifestVersion} do marketplace...`);
    const tarball = await ensureTarball(deps, session);
    if (!tarball.ok) {
      await failSession('download', tarball.errorMessage);
      return;
    }
    await emit('download', 'done', tarball.cached ? 'Tarball já baixado (cache da sessão)' : 'Download concluído');
    await emit('checksum', 'done', tarball.checksum ? `SHA-256 ${tarball.checksum.slice(0, 12)}… verificado` : 'Checksum não informado pelo marketplace');

    const entries = await readTarballEntries(tarball.tarballPath, [MANIFEST_FILENAME]).catch(
      () => ({}) as Record<string, string>,
    );
    const manifestRaw = entries[MANIFEST_FILENAME];
    if (!manifestRaw) {
      await failSession('validate_manifest', `tarball does not contain ${MANIFEST_FILENAME}`);
      return;
    }

    let env: Record<string, string> = {};
    if (session.formDataEncrypted && session.formDataIv && session.formDataAuthTag) {
      try {
        env = decryptWizardFormData({
          formDataEncrypted: session.formDataEncrypted,
          formDataIv: session.formDataIv,
          formDataAuthTag: session.formDataAuthTag,
        });
      } catch {
        await failSession('write_env', 'stored wizard form data could not be decrypted');
        return;
      }
    }

    await emit('install', 'progress', 'Executando pipeline de instalação (extract → npm → build → migrate → pm2 → proxy)...');

    const result = await deps.install.install({
      manifest: manifestRaw,
      source: tarball.tarballPath,
      actorUserId: session.ownerUserId,
      env,
      installRoot: deps.installRoot,
      ...(session.hostname ? { hostname: session.hostname } : {}),
    });

    if (!result.ok) {
      const rolledBack = result.rolledBack.length > 0 ? ` (rollback: ${result.rolledBack.join(' → ')})` : '';
      await failSession(result.failedStep, `${result.errorMessage}${rolledBack}`);
      return;
    }

    await emit('install', 'done', `App instalado — porta ${result.port}, processo ${result.pm2ProcessName}`);
    await deps.sessionStore.complete(sessionId, 'done', { appId: result.appId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await failSession('install', message);
  }
}
