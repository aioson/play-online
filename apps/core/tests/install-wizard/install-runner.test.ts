import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tar from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstallInput, InstallResult } from '../../src/lifecycle/install.js';
import {
  decryptWizardFormData,
  encryptWizardFormData,
  prepareWizardSession,
  readTarballEntries,
  runWizardInstall,
  type WizardRunnerDeps,
} from '../../src/install-wizard/install-runner.js';
import type { LogEmitterLike, LogEvent, LogStatus } from '../../src/install-wizard/log-emitter.js';
import type {
  InstallSessionRow,
  SessionStoreLike,
  UpdateFields,
} from '../../src/install-wizard/session-store.js';
import type { WizardStep } from '../../src/install-wizard/state-machine.js';

// AC-refound-02 / AC-refound-08 — o wizard do canal Catálogo instala o build
// publicado (checksum SHA-256 verificado), rejeita manifest não elegível a
// VPS, entrega ao LifecycleInstall as envs coletadas + o contrato do app
// (manifest verbatim do tarball) e transforma falha do pipeline em sessão
// `error` sem estado parcial.
//
// play-online-cloud (AC-cloud-01, AC-cloud-04) — o `prepare` baixa sob a
// identidade do dono, a recusa do aioson.com chega tipada à sessão, o Bearer
// não é persistido, e o `free`/`paid` da linha do Catálogo atravessa a sessão
// até o `install()`.

const ROOT_SECRET = 'test-internal-api-secret';
const OWNER_BEARER = 'owner-bearer-do-dono';

/**
 * A linha da sessão mais o preço do Catálogo. O campo é opcional em toda a
 * cadeia, então o teste o declara aqui em vez de fingir que já é obrigatório.
 */
type SeedRow = Partial<InstallSessionRow & { catalogPricing: 'free' | 'paid' }> & {
  sessionId: string;
};

class FakeSessionStore implements SessionStoreLike {
  public rows = new Map<string, InstallSessionRow>();
  public completions: Array<{ sessionId: string; step: string; extra?: Partial<UpdateFields> }> = [];

  seed(row: SeedRow): InstallSessionRow {
    const full: InstallSessionRow = {
      id: 1n,
      appSlug: 'demo-app',
      manifestVersion: '1.2.0',
      step: 'installing',
      hostname: null,
      dnsStatus: null,
      formDataEncrypted: null,
      formDataIv: null,
      formDataAuthTag: null,
      requiresAuthEmbedded: false,
      resourceEstimate: null,
      ownerUserId: 'usr_owner',
      tarballPath: null,
      tarballChecksum: null,
      errorMessage: null,
      errorStep: null,
      appId: null,
      startedAt: new Date(),
      completedAt: null,
      updatedAt: new Date(),
      ...row,
    };
    this.rows.set(full.sessionId, full);
    return full;
  }

  async create(): Promise<InstallSessionRow> {
    throw new Error('not used');
  }

  async findBySessionId(sessionId: string): Promise<InstallSessionRow | null> {
    return this.rows.get(sessionId) ?? null;
  }

  async findActiveBySlug(): Promise<InstallSessionRow | null> {
    return null;
  }

  async updateStep(sessionId: string, step: WizardStep, extra?: Partial<UpdateFields>): Promise<void> {
    const row = this.rows.get(sessionId);
    if (!row) return;
    this.rows.set(sessionId, { ...row, step, ...(extra as Partial<InstallSessionRow>) });
  }

  async complete(
    sessionId: string,
    step: 'done' | 'cancelled' | 'error',
    extra?: Partial<UpdateFields>,
  ): Promise<void> {
    this.completions.push({ sessionId, step, ...(extra ? { extra } : {}) });
    const row = this.rows.get(sessionId);
    if (row) this.rows.set(sessionId, { ...row, step, ...(extra as Partial<InstallSessionRow>) });
  }
}

class FakeLogEmitter implements LogEmitterLike {
  public events: Array<{ step: string; status: LogStatus; message: string }> = [];
  private seq = 0;

  async emit(sessionId: string, step: string, status: LogStatus, message: string): Promise<LogEvent> {
    this.events.push({ step, status, message });
    return { sessionId, seq: ++this.seq, step, status, message, emittedAt: new Date() };
  }

  async readFrom(): Promise<LogEvent[]> {
    return [];
  }
}

async function buildTarball(
  dir: string,
  files: Record<string, string>,
  { nested = true }: { nested?: boolean } = {},
): Promise<Buffer> {
  const stageRoot = join(dir, 'stage');
  const contentDir = nested ? join(stageRoot, 'package') : stageRoot;
  await mkdir(contentDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(contentDir, name), content, 'utf8');
  }
  const tarballPath = join(dir, 'built.tgz');
  await tar.create(
    { file: tarballPath, cwd: stageRoot, gzip: true },
    nested ? ['package'] : Object.keys(files),
  );
  const { readFile } = await import('node:fs/promises');
  return readFile(tarballPath);
}

function manifestFor(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    slug: 'demo-app',
    name: 'Demo App',
    version: '1.2.0',
    manifest_schema_version: '2.0',
    targets: ['vps'],
    ...overrides,
  });
}

/** O aioson.com recusando: 401 de identidade ou 403 de direito (IF-cloud-03). */
function fetchDenying(status: number, body: Record<string, unknown>) {
  return vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  }));
}

function fetchServing(payload: Buffer, checksum?: string) {
  return vi.fn(async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(payload));
        controller.close();
      },
    });
    return new Response(body, {
      status: 200,
      headers: {
        'x-checksum-sha256': checksum ?? createHash('sha256').update(payload).digest('hex'),
        'content-length': String(payload.length),
      },
    });
  });
}

describe('wizard install runner', () => {
  let tempDir: string;
  let store: FakeSessionStore;
  let emitter: FakeLogEmitter;
  let installCalls: InstallInput[];
  let installResult: InstallResult;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'wizard-runner-'));
    store = new FakeSessionStore();
    emitter = new FakeLogEmitter();
    installCalls = [];
    installResult = {
      ok: true,
      appId: 42n,
      slug: 'demo-app',
      port: 3301,
      installDir: join(tempDir, 'apps', 'demo-app'),
      pm2ProcessName: 'aioson-demo-app',
    };
    vi.stubEnv('INTERNAL_API_SECRET', ROOT_SECRET);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(tempDir, { recursive: true, force: true });
  });

  /**
   * O build que o `prepare` já baixou e verificou sob a identidade do dono.
   *
   * É o estado real de uma sessão que chega em `installing`: o runner roda
   * fire-and-forget, sem Bearer, e por isso nunca baixa — ele confere o que a
   * sessão já tem (RULE-cloud-01).
   */
  async function cachedBuild(
    payload: Buffer,
    filename = 'demo-app-1.2.0.tgz',
  ): Promise<{ tarballPath: string; tarballChecksum: string }> {
    const dir = join(tempDir, 'tarballs');
    await mkdir(dir, { recursive: true });
    const tarballPath = join(dir, filename);
    await writeFile(tarballPath, payload);
    return { tarballPath, tarballChecksum: createHash('sha256').update(payload).digest('hex') };
  }

  function deps(fetchImpl: WizardRunnerDeps['fetch']): WizardRunnerDeps {
    return {
      sessionStore: store,
      logEmitter: emitter,
      install: {
        async install(input: InstallInput): Promise<InstallResult> {
          installCalls.push(input);
          return installResult;
        },
      },
      installRoot: tempDir,
      marketplaceBaseUrl: 'https://marketplace.test',
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    };
  }

  it('encrypts wizard form data at rest and round-trips it', () => {
    const encrypted = encryptWizardFormData({ API_KEY: 'sk-live-123' }, ROOT_SECRET);

    expect(encrypted.formDataEncrypted).not.toContain('sk-live-123');
    expect(decryptWizardFormData(encrypted, ROOT_SECRET)).toEqual({ API_KEY: 'sk-live-123' });
  });

  it('reads manifest and .env.example from an npm-pack layout tarball', async () => {
    const payload = await buildTarball(tempDir, {
      'manifest.json': manifestFor(),
      '.env.example': '# === Core ===\n# required app key\nAPP_KEY=changeme\n',
    });
    const tarballPath = join(tempDir, 'read-entries.tgz');
    await writeFile(tarballPath, payload);

    const entries = await readTarballEntries(tarballPath, ['manifest.json', '.env.example']);

    expect(JSON.parse(entries['manifest.json']!).slug).toBe('demo-app');
    expect(entries['.env.example']).toContain('APP_KEY=changeme');
  });

  it('AC-refound-02: prepare downloads the published build and exposes the env form + vps_partial warning', async () => {
    const payload = await buildTarball(tempDir, {
      'manifest.json': manifestFor({
        vps_partial: true,
        vps_partial_notes: 'Sem envio de e-mail no VPS.',
      }),
      '.env.example': '# === Core ===\n# required chave da app\nAPP_KEY=changeme\n',
    });
    store.seed({ sessionId: 'sess-1', step: 'envs' });

    const result = await prepareWizardSession(deps(fetchServing(payload)), 'sess-1', OWNER_BEARER);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.checksum).toBe(createHash('sha256').update(payload).digest('hex'));
    expect(result.manifest.vps_partial).toBe(true);
    expect(result.manifest.vps_partial_notes).toBe('Sem envio de e-mail no VPS.');
    expect(result.envExample.fields.map((f) => f.key)).toEqual(['APP_KEY']);
    expect(result.envExample.fields[0]!.isRequired).toBe(true);
    // Session keeps the verified tarball so the install step never re-downloads.
    expect(store.rows.get('sess-1')!.tarballPath).toBe(result.tarballPath);
    expect(store.rows.get('sess-1')!.tarballChecksum).toBe(result.checksum);
  });

  it('AC-refound-02: checksum mismatch aborts prepare without persisting a tarball', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    store.seed({ sessionId: 'sess-2', step: 'envs' });

    const result = await prepareWizardSession(
      deps(fetchServing(payload, 'a'.repeat(64))),
      'sess-2',
      OWNER_BEARER,
    );

    expect(result).toMatchObject({ ok: false, reason: 'checksum_mismatch' });
    expect(store.rows.get('sess-2')!.tarballPath).toBeNull();
  });

  it('AC-refound-08: a desktop-only manifest is rejected before anything is installed', async () => {
    const payload = await buildTarball(tempDir, {
      'manifest.json': manifestFor({ targets: ['desktop'] }),
    });
    store.seed({ sessionId: 'sess-3', step: 'envs' });

    const result = await prepareWizardSession(deps(fetchServing(payload)), 'sess-3', OWNER_BEARER);

    expect(result).toMatchObject({ ok: false, reason: 'manifest_rejected' });
    expect(installCalls).toEqual([]);
  });

  it('AC-refound-08: the install receives the tarball manifest verbatim plus the collected envs', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    const encrypted = encryptWizardFormData({ APP_KEY: 'from-wizard' }, ROOT_SECRET);
    store.seed({
      sessionId: 'sess-4',
      step: 'installing',
      hostname: 'demo.example.com',
      ...(await cachedBuild(payload)),
      ...encrypted,
    });

    await runWizardInstall(deps(fetchServing(payload)), 'sess-4');

    expect(installCalls).toHaveLength(1);
    expect(installCalls[0]).toMatchObject({
      source: expect.stringContaining('demo-app-1.2.0.tgz'),
      actorUserId: 'usr_owner',
      env: { APP_KEY: 'from-wizard' },
      installRoot: tempDir,
      hostname: 'demo.example.com',
    });
    expect(JSON.parse(installCalls[0]!.manifest as string).slug).toBe('demo-app');
    expect(store.completions).toEqual([
      { sessionId: 'sess-4', step: 'done', extra: { appId: 42n } },
    ]);
  });

  it('AC-refound-02: a failed pipeline completes the session as error and surfaces the rollback', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    installResult = {
      ok: false,
      failedStep: 'npm_ci',
      errorMessage: 'npm ci failed (exit=1)',
      rolledBack: ['rm_install_dir', 'delete_app_row'],
    };
    store.seed({ sessionId: 'sess-5', step: 'installing', ...(await cachedBuild(payload)) });

    await runWizardInstall(deps(fetchServing(payload)), 'sess-5');

    expect(store.completions).toEqual([
      {
        sessionId: 'sess-5',
        step: 'error',
        extra: {
          errorStep: 'npm_ci',
          errorMessage: 'npm ci failed (exit=1) (rollback: rm_install_dir → delete_app_row)',
        },
      },
    ]);
    expect(emitter.events.some((e) => e.status === 'error' && e.step === 'npm_ci')).toBe(true);
  });

  it('AC-refound-02: a tampered cached tarball is rejected instead of installed', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    const cachedPath = join(tempDir, 'cached.tgz');
    await writeFile(cachedPath, payload);
    store.seed({
      sessionId: 'sess-7',
      step: 'installing',
      tarballPath: cachedPath,
      tarballChecksum: createHash('sha256').update(payload).digest('hex'),
    });

    // Someone swaps the verified build for another one between prepare and install.
    await writeFile(cachedPath, Buffer.concat([payload, Buffer.from('tampered')]));

    await runWizardInstall(deps(fetchServing(payload)), 'sess-7');

    expect(installCalls).toEqual([]);
    expect(store.completions).toHaveLength(1);
    expect(store.completions[0]).toMatchObject({ sessionId: 'sess-7', step: 'error' });
    expect(store.completions[0]!.extra?.errorMessage).toContain('checksum_mismatch');
  });

  it('does not run the pipeline for a session that is not in the installing step', async () => {
    const fetchImpl = fetchServing(Buffer.from('unused'));
    store.seed({ sessionId: 'sess-6', step: 'review' });

    await runWizardInstall(deps(fetchImpl), 'sess-6');

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(installCalls).toEqual([]);
    expect(store.completions).toEqual([]);
  });

  it('AC-cloud-01: prepare downloads under the owner identity and never persists it', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    const fetchImpl = fetchServing(payload);
    store.seed({ sessionId: 'sess-cloud-1', step: 'envs' });

    const result = await prepareWizardSession(deps(fetchImpl), 'sess-cloud-1', OWNER_BEARER);

    expect(result.ok).toBe(true);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${OWNER_BEARER}`);
    // A sessão guarda o build verificado — nunca a credencial que o obteve.
    const persisted = JSON.stringify(store.rows.get('sess-cloud-1'), (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(persisted).not.toContain(OWNER_BEARER);
    expect(persisted).toContain('demo-app-1.2.0.tgz');
  });

  it('AC-cloud-02: refused identity, missing subscription and an unreachable aioson.com are three distinct outcomes', async () => {
    store.seed({ sessionId: 'sess-cloud-401', step: 'envs' });
    store.seed({ sessionId: 'sess-cloud-403', step: 'envs' });
    store.seed({ sessionId: 'sess-cloud-net', step: 'envs' });

    const refusedIdentity = await prepareWizardSession(
      deps(fetchDenying(401, { ok: false, error: 'authentication_required' })),
      'sess-cloud-401',
      OWNER_BEARER,
    );
    const noSubscription = await prepareWizardSession(
      deps(fetchDenying(403, { ok: false, code: 'app_subscription_required' })),
      'sess-cloud-403',
      OWNER_BEARER,
    );
    const unreachable = await prepareWizardSession(
      deps(vi.fn(async () => { throw new Error('ECONNREFUSED'); })),
      'sess-cloud-net',
      OWNER_BEARER,
    );

    expect(refusedIdentity).toMatchObject({ ok: false, reason: 'unauthenticated' });
    expect(noSubscription).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_required',
    });
    expect(unreachable).toMatchObject({ ok: false, reason: 'unavailable' });
    // Recusado é recusado: nada foi baixado nem gravado em sessão nenhuma.
    for (const sessionId of ['sess-cloud-401', 'sess-cloud-403', 'sess-cloud-net']) {
      expect(store.rows.get(sessionId)!.tarballPath).toBeNull();
    }
    expect(installCalls).toEqual([]);
  });

  it('AC-cloud-02: an expired subscription is not the same outcome as never having subscribed', async () => {
    store.seed({ sessionId: 'sess-cloud-expired', step: 'envs' });

    const result = await prepareWizardSession(
      deps(fetchDenying(403, { ok: false, code: 'app_subscription_expired' })),
      'sess-cloud-expired',
      OWNER_BEARER,
    );

    expect(result).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_expired',
    });
  });

  it('AC-cloud-04: the FREE/PAID marking of the catalog row reaches the install', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    store.seed({
      sessionId: 'sess-cloud-free',
      step: 'installing',
      catalogPricing: 'free',
      ...(await cachedBuild(payload)),
    });

    await runWizardInstall(deps(fetchServing(payload)), 'sess-cloud-free');

    expect(installCalls).toHaveLength(1);
    expect(installCalls[0]!.catalogPricing).toBe('free');
  });

  it('AC-cloud-04: a session with no catalog pricing installs exactly as before', async () => {
    const payload = await buildTarball(tempDir, { 'manifest.json': manifestFor() });
    store.seed({
      sessionId: 'sess-cloud-nopricing',
      step: 'installing',
      ...(await cachedBuild(payload)),
    });

    await runWizardInstall(deps(fetchServing(payload)), 'sess-cloud-nopricing');

    expect(installCalls).toHaveLength(1);
    // Ausente continua ausente — nunca `free` por omissão.
    expect(installCalls[0]!.catalogPricing).toBeUndefined();
  });

  it('RULE-cloud-01: the install step never downloads anonymously when the session has no verified build', async () => {
    const fetchImpl = fetchServing(Buffer.from('should-not-be-fetched'));
    // A sessão chegou em `installing` sem o tarball que o `prepare` baixa sob a
    // identidade do dono (`tarballPath` nulo). Baixar aqui seria baixar sem
    // identidade — o runner roda fire-and-forget e não tem Bearer nenhum.
    store.seed({ sessionId: 'sess-cloud-nobuild', step: 'installing' });

    await runWizardInstall(deps(fetchImpl), 'sess-cloud-nobuild');

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(installCalls).toEqual([]);
    expect(store.completions).toHaveLength(1);
    expect(store.completions[0]).toMatchObject({ sessionId: 'sess-cloud-nobuild', step: 'error' });
    expect(store.completions[0]!.extra?.errorMessage).toContain('unauthenticated');
  });
});
