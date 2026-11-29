// Integration test for LifecycleInstall: runs the full 12-step orchestrator
// with every external port mocked. Exercises the happy path + every
// rollbackable failure step (download / extract / npm / migrate / pm2_start)
// and verifies the audit logger sees the right outcome and rollback handlers
// run in reverse order.

import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleInstall, type InstallDeps } from '../../src/lifecycle/install.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  PortAllocatorLike,
  ScriptRunner,
} from '../../src/lifecycle/ports.js';

// ---- fakes -----------------------------------------------------------------

interface FakeAppRow {
  id: bigint;
  slug: string;
  status: string;
  lastStartedAt: Date | null;
}
interface FakeRuntimeRow {
  appId: bigint;
  pm2ProcessId: string | null;
  lastSeen: Date | null;
  crashState: string;
}

class FakePrisma {
  private nextAppId = 1n;
  readonly apps = new Map<bigint, FakeAppRow>();
  readonly runtimes = new Map<bigint, FakeRuntimeRow>();

  app = {
    create: vi.fn(async ({ data }: { data: { slug: string } }) => {
      const id = this.nextAppId++;
      this.apps.set(id, { id, slug: data.slug, status: 'installing', lastStartedAt: null });
      return { id };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<FakeAppRow> }) => {
      const row = this.apps.get(where.id);
      if (!row) throw new Error(`app ${where.id} not found`);
      Object.assign(row, data);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.apps.delete(where.id);
      this.runtimes.delete(where.id); // simulate CASCADE
    }),
  };

  appRuntime = {
    create: vi.fn(async ({ data }: { data: FakeRuntimeRow }) => {
      this.runtimes.set(data.appId, { ...data });
      return data;
    }),
    update: vi.fn(async ({ where, data }: { where: { appId: bigint }; data: Partial<FakeRuntimeRow> }) => {
      const row = this.runtimes.get(where.appId);
      if (!row) throw new Error(`runtime for app ${where.appId} not found`);
      Object.assign(row, data);
      return row;
    }),
  };

  $transaction = vi.fn(async (ops: unknown[]) => Promise.all(ops));
}

class CapturingAuditAdapter implements AuditAdapter {
  readonly events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function makePm2Client(extra: Partial<Pm2ClientLike> = {}): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
}

interface DepsOverrides {
  downloader?: Downloader;
  extractor?: Extractor;
  scripts?: ScriptRunner;
  envWriter?: EnvWriter;
  pm2Client?: Pm2ClientLike;
  portAllocator?: PortAllocatorLike;
  prisma?: FakePrisma;
  auditAdapter?: CapturingAuditAdapter;
}

function makeDeps(overrides: DepsOverrides = {}) {
  const prisma = overrides.prisma ?? new FakePrisma();
  const auditAdapter = overrides.auditAdapter ?? new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const portAllocator: PortAllocatorLike =
    overrides.portAllocator ?? {
      allocate: vi.fn().mockResolvedValue({ port: 3300, appPortId: 1n }),
    };
  const pm2Client = overrides.pm2Client ?? makePm2Client();
  const pm2 = new Pm2AppWrapper({ client: pm2Client });
  const downloader: Downloader =
    overrides.downloader ?? {
      download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 100 }),
    };
  const extractor: Extractor =
    overrides.extractor ?? { extract: vi.fn().mockResolvedValue(undefined) };
  const scripts: ScriptRunner =
    overrides.scripts ?? {
      run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
      hasPackageJson: vi.fn().mockResolvedValue(false),
      hasNpmScript: vi.fn().mockResolvedValue(false),
      hasPrismaSchema: vi.fn().mockResolvedValue(false),
    };
  const envWriter: EnvWriter =
    overrides.envWriter ?? { write: vi.fn().mockResolvedValue(undefined) };

  const deps: InstallDeps = {
    prisma: prisma as unknown as InstallDeps['prisma'],
    portAllocator,
    pm2,
    audit,
    downloader,
    extractor,
    scripts,
    envWriter,
  };
  return { deps, prisma, audit, auditAdapter, pm2Client, downloader, extractor, scripts, envWriter, portAllocator };
}

// ---- HTTP listener helpers (clean up after each test) ---------------------

const SERVERS: http.Server[] = [];

afterEach(async () => {
  await Promise.all(
    SERVERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});

function startHealthyServer(): Promise<{ port: number }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ port });
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

// ---- tests ----------------------------------------------------------------

const validManifest = { slug: 'demo', version: '1.0.0' };

const baseInput = {
  manifest: validManifest,
  source: 'demo@1.0.0',
  actorUserId: 'usr_1',
  env: { NODE_ENV: 'production' },
  installRoot: '/opt/aioson/play-online',
  readyTimeoutMs: 2_000,
};

describe('LifecycleInstall — happy path', () => {
  it('AC-CRP-07: persists rows, allocates port, starts pm2, marks running, and audits success', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const { deps, prisma, auditAdapter, downloader, extractor, scripts, envWriter, pm2Client } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({ ...baseInput, installRoot });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.slug).toBe('demo');
    expect(result.port).toBe(port);
    expect(prisma.apps.get(result.appId)?.status).toBe('running');
    expect(prisma.runtimes.get(result.appId)?.pm2ProcessId).toBe('demo');

    // Side effects fired in expected sequence
    expect(downloader.download).toHaveBeenCalledOnce();
    expect(extractor.extract).toHaveBeenCalledOnce();
    expect(envWriter.write).toHaveBeenCalledOnce();
    expect(pm2Client.startEcosystem).toHaveBeenCalledOnce();
    // skipped because mocked hasNpmScript / hasPrismaSchema returned false
    expect(scripts.run).not.toHaveBeenCalled();

    await deps.audit.flush();
    expect(auditAdapter.events).toHaveLength(1);
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'install',
      result: 'success',
      appSlug: 'demo',
      metadata: { port, healthcheck_healthy: true, healthcheck_status: 200 },
    });
  });

  // play-online-cloud (AC-cloud-10, RULE-cloud-03, RULE-cloud-11): a instância
  // hospedada roda a mesma release e o mesmo pipeline de instalação da VPS. O
  // modo hospedagem só configura o produto por variáveis de ambiente
  // (IF-cloud-07); nada aqui lê PLAY_CHANNELS, PLAY_EDGE_TARGET ou quota, e um
  // app instalado num tenant passa pelos mesmos 13 passos — download com a
  // identidade do dono, extração, .env, PM2 e healthcheck — até `running`.
  it('AC-cloud-10 o tenant hospedado instala pelo mesmo pipeline (PM2 + healthcheck) que a VPS, sem nenhum passo condicionado ao ambiente', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));
    const hostedEnv = {
      ...process.env,
      PLAY_CHANNELS: 'catalog',
      PLAY_EDGE_TARGET: 'edge.play.example.test',
      PLAY_FREE_APP_QUOTA: '3',
    };
    const previousEnv = process.env;
    process.env = hostedEnv;
    try {
      const { deps, prisma, pm2Client, envWriter } = makeDeps({
        portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
      });

      const result = await new LifecycleInstall(deps).install({
        ...baseInput,
        installRoot,
        catalogPricing: 'free',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(prisma.apps.get(result.appId)?.status).toBe('running');
      expect(pm2Client.startEcosystem).toHaveBeenCalledOnce();
      expect(envWriter.write).toHaveBeenCalledOnce();
    } finally {
      process.env = previousEnv;
    }
  });
});

describe('LifecycleInstall — endereço do aioson-auth no .env do app', () => {
  it('entrega AIOSON_AUTH_URL como VITE_AIOSON_AUTH_URL', async () => {
    // Um build publicado no Catálogo é congelado antes do VPS existir, então o
    // app só descobre o auth desta instalação pelo .env que a instalação
    // escreve. O canal Repositório já entrega essa variável.
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));
    vi.stubEnv('AIOSON_AUTH_URL', 'https://auth.exemplo.test');

    const { deps, envWriter } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { FOO: 'bar' },
    });

    expect(result.ok).toBe(true);
    expect(envWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          FOO: 'bar',
          VITE_AIOSON_AUTH_URL: 'https://auth.exemplo.test',
        }),
      }),
    );
    vi.unstubAllEnvs();
  });

  it('preserva o valor que veio do wizard', async () => {
    // O operador que digitou um endereço apontou para outro lugar de propósito.
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));
    vi.stubEnv('AIOSON_AUTH_URL', 'https://auth.exemplo.test');

    const { deps, envWriter } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { VITE_AIOSON_AUTH_URL: 'https://auth.proprio.test' },
    });

    expect(envWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          VITE_AIOSON_AUTH_URL: 'https://auth.proprio.test',
        }),
      }),
    );
    vi.unstubAllEnvs();
  });
});

describe('LifecycleInstall — app embedded continua como na Phase 6 (AC-ase-27)', () => {
  // RULE-ase-06: todo app instalado passa a receber vínculo com o serviço de
  // Auth, EXCETO o que declara `requires_auth_embedded`. Para esse, o passo 7.5
  // desta instalação continua sendo o contrato inteiro — SDK embutido, segredo
  // próprio e binding local igual ao slug. Nada aqui fala com o Auth: o vínculo
  // com o serviço é criado pelo painel (`install-actions.ts`,
  // `wizard-actions.ts`), que pula esse passo quando o manifest declara
  // embedded.
  const embeddedManifest = { slug: 'demo', version: '1.0.0', requires_auth_embedded: true };

  function makeScriptsWithPackageJson(): ScriptRunner {
    return {
      run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
      hasPackageJson: vi.fn().mockResolvedValue(true),
      hasNpmScript: vi.fn().mockResolvedValue(false),
      hasPrismaSchema: vi.fn().mockResolvedValue(false),
    };
  }

  function envWritten(envWriter: EnvWriter): Record<string, string> {
    const write = envWriter.write as unknown as { mock: { calls: [{ values: Record<string, string> }][] } };
    return write.mock.calls[0]![0].values;
  }

  it('AC-ase-27 mantém VITE_AIOSON_AUTH_EMBEDDED=true, segredo próprio e binding local igual ao slug', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));
    // O VPS desta feature anuncia o serviço de Auth para todo app instalado; o
    // app embedded convive com essa variável sem mudar de modo, porque
    // `VITE_AIOSON_AUTH_EMBEDDED` é lido antes da URL na resolução de modo do
    // SDK (`sdk/src/core/mode.ts`).
    vi.stubEnv('AIOSON_AUTH_URL', 'https://auth.exemplo.test');

    const scripts = makeScriptsWithPackageJson();
    const { deps, envWriter } = makeDeps({
      scripts,
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      manifest: embeddedManifest,
      installRoot,
      env: { NODE_ENV: 'production' },
    });

    expect(result.ok).toBe(true);

    const values = envWritten(envWriter);
    expect(values['VITE_AIOSON_AUTH_EMBEDDED']).toBe('true');
    expect(values['VITE_AIOSON_AUTH_BINDING_ID']).toBe('demo');
    expect(values['JWT_SECRET']).toMatch(/^[0-9a-f]{64}$/);

    // O SDK embutido entra na instalação, como na Phase 6.
    expect(scripts.run).toHaveBeenCalledWith(
      expect.objectContaining({ command: 'npm', args: ['install', '@aioson/auth-sdk', 'bcryptjs'] }),
    );
    vi.unstubAllEnvs();
  });

  it('AC-ase-27 não recebe vínculo do serviço: nada é gravado em auth_binding_* pela instalação', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const { deps, prisma } = makeDeps({
      scripts: makeScriptsWithPackageJson(),
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      manifest: embeddedManifest,
      installRoot,
      // O passo 7.5 escreve dentro de `input.env`, então cada caso traz o seu
      // próprio objeto: reaproveitar o de `baseInput` vazaria o segredo do app
      // embedded para as instalações seguintes.
      env: { NODE_ENV: 'production' },
    });

    expect(result.ok).toBe(true);
    // RULE-ase-06: o app embedded não recebe vínculo nenhum. A linha nasce
    // com o estado `embedded` (é o que o detalhe do app mostra, AC-ase-13) e
    // nunca com um id de vínculo ou com `active`.
    const written = [
      ...prisma.app.create.mock.calls.map(([args]) => args.data as Record<string, unknown>),
      ...prisma.app.update.mock.calls.map(([args]) => args.data as Record<string, unknown>),
    ];
    for (const data of written) {
      expect(data.authBindingId ?? null).toBeNull();
      expect(['embedded', undefined]).toContain(data.authBindingStatus);
    }
    const created = prisma.app.create.mock.calls[0]?.[0].data as Record<string, unknown>;
    expect(created.authBindingStatus).toBe('embedded');
  });

  it('app sem requires_auth_embedded não ganha o contrato embedded', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const scripts = makeScriptsWithPackageJson();
    const { deps, envWriter } = makeDeps({
      scripts,
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { NODE_ENV: 'production' },
    });

    const values = envWritten(envWriter);
    expect(values['VITE_AIOSON_AUTH_EMBEDDED']).toBeUndefined();
    expect(values['JWT_SECRET']).toBeUndefined();
    expect(scripts.run).not.toHaveBeenCalledWith(
      expect.objectContaining({ args: ['install', '@aioson/auth-sdk', 'bcryptjs'] }),
    );
  });
});

describe('LifecycleInstall — marcação FREE/PAID do Catálogo (AC-cloud-04)', () => {
  // A marcação que o Catálogo mostrou no card viaja pela sessão do wizard até a
  // linha do app. Aqui ela só é registrada: o direito a um app PAID é resposta
  // do aioson.com, perguntada antes do download (RULE-cloud-01), então nenhum
  // dos 13 passos decide nada com este valor.

  function createdData(prisma: FakePrisma): Record<string, unknown> {
    return prisma.app.create.mock.calls[0]?.[0].data as unknown as Record<string, unknown>;
  }

  it('AC-cloud-04 grava `free` na linha do app e a instalação chega a running sem nenhuma assinatura', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const { deps, prisma } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { NODE_ENV: 'production' },
      catalogPricing: 'free',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // O app FREE percorre o pipeline inteiro: nada aqui pede assinatura.
    expect(prisma.apps.get(result.appId)?.status).toBe('running');
    expect(createdData(prisma).catalogPricing).toBe('free');
  });

  it('AC-cloud-04 grava `paid` na linha do app pelo mesmo caminho', async () => {
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const { deps, prisma } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { NODE_ENV: 'production' },
      catalogPricing: 'paid',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Chegar até aqui não é direito de uso: quem instala um app PAID já passou
    // pela recusa do aioson.com no download (AC-cloud-01).
    expect(prisma.apps.get(result.appId)?.status).toBe('running');
    expect(createdData(prisma).catalogPricing).toBe('paid');
  });

  it('sem a marcação a instalação é a de hoje: a coluna não é escrita e a linha não vira `free`', async () => {
    // Instalação pelo canal Repositório, por tarball local ou pelo CLI não tem
    // listagem do Catálogo atrás. Ausente precisa continuar ausente — uma linha
    // sem a coluna significa "não havia Catálogo", nunca "é gratuito".
    const { port } = await startHealthyServer();
    const installRoot = mkdtempSync(join(tmpdir(), 'root-'));

    const { deps, prisma, envWriter, pm2Client } = makeDeps({
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      env: { NODE_ENV: 'production' },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(createdData(prisma)).not.toHaveProperty('catalogPricing');
    expect(prisma.apps.get(result.appId)?.status).toBe('running');
    expect(envWriter.write).toHaveBeenCalledOnce();
    expect(pm2Client.startEcosystem).toHaveBeenCalledOnce();
  });
});

describe('LifecycleInstall — rollback paths', () => {
  let installRoot: string;
  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'root-'));
  });

  it('returns ok=false with no DB writes when manifest is invalid (fails before step 2)', async () => {
    const { deps, prisma, auditAdapter } = makeDeps();
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      manifest: { slug: 'X', version: '1.0.0' }, // uppercase rejected
      installRoot,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('validate_manifest');
    expect(prisma.apps.size).toBe(0);
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ result: 'fail', action: 'install' });
  });

  // `pm2 stop all` and `pm2 stop default` act on every process of the daemon, and the
  // release image shares that daemon with the Play's own processes.
  it.each(['all', 'default', 'panel', 'portal', 'caddy', 'core-api'])('refuses the reserved name %s before anything exists', async (slug) => {
    const { deps, prisma } = makeDeps();
    const result = await new LifecycleInstall(deps).install({ ...baseInput, manifest: { slug, version: '1.0.0' }, installRoot });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('validate_manifest');
    expect(prisma.apps.size).toBe(0);
  });

  it('rolls back the apps row when download fails', async () => {
    const { deps, prisma, auditAdapter } = makeDeps({
      downloader: { download: vi.fn().mockRejectedValue(new Error('404')) },
    });
    const result = await new LifecycleInstall(deps).install({ ...baseInput, installRoot });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('download');
    expect(result.rolledBack).toEqual(['delete_app_row']);
    expect(prisma.apps.size).toBe(0);
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      result: 'partial',
      metadata: expect.objectContaining({ failed_step: 'download' }),
    });
  });

  it('rolls back tarball + apps row when extract fails', async () => {
    const { deps } = makeDeps({
      extractor: { extract: vi.fn().mockRejectedValue(new Error('corrupt')) },
    });
    const result = await new LifecycleInstall(deps).install({ ...baseInput, installRoot });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('extract');
    expect(result.rolledBack).toEqual(['delete_tarball', 'delete_app_row']);
  });

  it('AC-CRP-07 AC-CRP-13: retires a runtime allocated by a failed extraction before deleting its row', async () => {
    const { deps, prisma } = makeDeps({ extractor: { extract: vi.fn().mockRejectedValue(new Error('corrupt archive')) } });
    const request = vi.fn(async () => { expect(prisma.apps.size).toBe(1); return true; });
    const result = await new LifecycleInstall({ ...deps, runtime: { request } as never }).install({ ...baseInput, installRoot });
    expect(result.ok).toBe(false);
    expect(request).toHaveBeenCalledWith('purge', {}, { appId: '1', slug: 'demo' }, { timeoutMs: 60000 });
    expect(prisma.apps.size).toBe(0);
    expect(result.ok || result.rolledBack).toContain('rm_install_dir');
  });

  it('AC-CRP-13: failed runtime cleanup retains the installation record for recovery', async () => {
    const { deps, prisma, auditAdapter } = makeDeps({ extractor: { extract: vi.fn().mockRejectedValue(new Error('corrupt archive')) } });
    const request = vi.fn().mockRejectedValue(Object.assign(new Error('app_processes_remaining'), { code: 'app_processes_remaining' }));
    const result = await new LifecycleInstall({ ...deps, runtime: { request } as never }).install({ ...baseInput, installRoot });
    expect(result.ok).toBe(false);
    expect(prisma.apps.get(1n)?.status).toBe('error');
    expect(prisma.app.delete).not.toHaveBeenCalled();
    await deps.audit.flush();
    expect(auditAdapter.events[0].metadata).toMatchObject({ runtime_cleanup_pending: true });
  });

  it('rolls back install_dir + tarball + apps when npm ci fails', async () => {
    const failingScripts: ScriptRunner = {
      run: vi.fn().mockResolvedValue({ exitCode: 1, stdout: '', stderr: 'npm: missing deps', durationMs: 5 }),
      hasPackageJson: vi.fn().mockResolvedValue(true),
      hasNpmScript: vi.fn().mockResolvedValue(false),
      hasPrismaSchema: vi.fn().mockResolvedValue(false),
    };
    const { deps } = makeDeps({ scripts: failingScripts });
    const result = await new LifecycleInstall(deps).install({ ...baseInput, installRoot });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('npm_ci');
    expect(result.rolledBack).toEqual(['rm_install_dir', 'delete_tarball', 'delete_app_row']);
  });

  it('rolls back pm2 + install_dir when ready probe times out', async () => {
    // pm2 startEcosystem returns ok, but nobody binds → waitUntilReady times out
    const pm2Client = makePm2Client();
    const { deps, prisma } = makeDeps({
      pm2Client,
      portAllocator: { allocate: vi.fn().mockResolvedValue({ port: 56789, appPortId: 1n }) },
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      readyTimeoutMs: 250,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('pm2_start');
    expect(result.rolledBack).toEqual(['pm2_remove', 'rm_install_dir', 'delete_tarball', 'delete_app_row']);
    expect(pm2Client.delete).toHaveBeenCalledWith('demo');
    expect(prisma.apps.size).toBe(0);
  });
});
