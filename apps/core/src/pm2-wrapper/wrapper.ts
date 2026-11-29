import {
  buildEcosystem,
  ecosystemPath,
  readEcosystem,
  rewriteEcosystemEnv,
  rewriteEcosystemWorkers,
  workerNameFromProcess,
  workerProcessName,
  writeEcosystem,
  type EcosystemAppInput,
  type EcosystemWorkerInput,
  isPm2GroupSelector,
} from './ecosystem-builder.js';
import { CrashPolicy, type RestartOutcome } from './crash-policy.js';
import type { Pm2ClientLike, Pm2Process, Pm2ProcessEventListener } from './client.js';
import { waitUntilReady } from './tcp-ready.js';

// AC-RC-04: start() must report success only if the app accepts a TCP
// connection on the allocated port within `readyTimeoutMs` (default 30s).
// Persistence of `last_started_at` / `status` rows is the lifecycle slice's
// job; this wrapper only reports the outcome.
//
// AC-RC-05 (crash-loop): consumers wire PM2 events to recordRestart() and
// must call stop() when crashLoop fires. We expose policy checks but do not
// subscribe to PM2 events here — the lifecycle orchestrator (slice 6) owns
// that wiring.

export interface StartInput {
  slug: string;
  /** Pool-allocated TCP port the app should listen on. */
  port: number;
  ecosystem: Omit<EcosystemAppInput, 'slug' | 'env'> & {
    env: Record<string, string>;
  };
  /** Root for ecosystem/<slug>.config.js + logs/<slug>/. */
  rootDir: string;
  readyTimeoutMs?: number;
  /** Every worker the manifest declares (CAP-pv-app-workers) — all go into the ecosystem. */
  workers?: EcosystemWorkerInput[];
  /**
   * Names of the declared workers that come up with the app. Default: all of
   * them. A worker the owner keeps stopped or in crash-loop stays out.
   */
  runWorkers?: string[];
}

/** A worker process of an app as PM2 sees it. */
export interface WorkerProcess {
  name: string;
  process: Pm2Process;
}

export interface StartResult {
  pm2ProcessName: string;
  ecosystemPath: string;
  ready: boolean;
}

export interface Pm2AppWrapperOptions {
  client: Pm2ClientLike;
  crashPolicy?: CrashPolicy;
}

/** A slug PM2 would read as every process must never reach it, on any path. */
function assertSingleProcess(slug: string): void {
  if (isPm2GroupSelector(slug)) {
    throw new Error(`refusing '${slug}': PM2 reads this name as every process of the daemon`);
  }
}

export class Pm2AppWrapper {
  private readonly client: Pm2ClientLike;
  private readonly crashPolicy: CrashPolicy;

  constructor(opts: Pm2AppWrapperOptions) {
    this.client = opts.client;
    this.crashPolicy = opts.crashPolicy ?? new CrashPolicy();
  }

  async start(input: StartInput): Promise<StartResult> {
    assertSingleProcess(input.slug);
    if (this.crashPolicy.isInCrashLoop(input.slug)) {
      throw new Error(`Cannot start '${input.slug}' — currently in crash_loop. Reset first.`);
    }

    const ecosystem = buildEcosystem(
      {
        slug: input.slug,
        cwd: input.ecosystem.cwd,
        script: input.ecosystem.script,
        args: input.ecosystem.args,
        env: { ...input.ecosystem.env, PORT: String(input.port) },
        maxMemory: input.ecosystem.maxMemory,
        instances: 1,
        workers: input.workers,
      },
      input.rootDir,
    );
    const ecosystemPath = writeEcosystem(input.rootDir, input.slug, ecosystem);

    // AC-pv-37: os workers sobem junto, mas a prontidão é só a porta do
    // principal — worker não abre porta.
    const workers = input.workers ?? [];
    if (workers.length === 0) {
      await this.client.startEcosystem({ config: ecosystemPath });
    } else {
      const declared = new Set(workers.map((worker) => worker.name));
      const run = (input.runWorkers ?? [...declared]).filter((name) => declared.has(name));
      await this.client.startEcosystem({
        config: ecosystemPath,
        only: [input.slug, ...run.map((name) => workerProcessName(input.slug, name))],
      });
    }
    const ready = await waitUntilReady(input.port, {
      timeoutMs: input.readyTimeoutMs ?? 30_000,
    });
    await this.persist();

    return { pm2ProcessName: input.slug, ecosystemPath, ready };
  }

  /**
   * Entrega um ambiente novo a um app que já está rodando.
   *
   * `pm2 restart` reusa o ambiente do *start*, montado no ecosystem da
   * instalação — é por isso que editar o `.env` pelo painel gravava o arquivo,
   * reiniciava, e o processo seguia com os valores antigos enquanto a tela
   * dizia que salvou. Reescrever o ecosystem e subir de novo é o mesmo caminho
   * que a troca de versão já usa em `lifecycle/update.ts`.
   *
   * `ready` só é reportado quando o chamador informa a porta; sem ela o
   * resultado diz apenas que o PM2 aceitou o novo ecosystem.
   */
  async applyEnv(input: {
    slug: string;
    rootDir: string;
    env: Record<string, string>;
    port?: number;
    readyTimeoutMs?: number;
  }): Promise<{ ok: boolean; ready?: boolean; errorMessage?: string }> {
    assertSingleProcess(input.slug);
    const ecosystemPath = rewriteEcosystemEnv(input.rootDir, input.slug, input.env);
    if (!ecosystemPath) {
      return {
        ok: false,
        errorMessage: `no ecosystem file for '${input.slug}' — reinstall the app to regenerate it`,
      };
    }

    // stop + start, e não restart: só o start relê o arquivo de ecosystem.
    // Os workers que estavam no ar voltam com o ambiente novo; os parados
    // (pelo dono ou por crash-loop) seguem parados.
    const online = (await this.workerProcesses(input.slug))
      .filter((worker) => worker.process.status === 'online')
      .map((worker) => worker.name);
    await this.client.stop(input.slug);
    for (const name of online) {
      await this.client.stop(workerProcessName(input.slug, name)).catch(() => undefined);
    }
    const hasWorkers = (readEcosystem(input.rootDir, input.slug)?.apps.length ?? 1) > 1;
    if (hasWorkers) {
      await this.client.startEcosystem({
        config: ecosystemPath,
        only: [input.slug, ...online.map((name) => workerProcessName(input.slug, name))],
      });
    } else {
      await this.client.startEcosystem({ config: ecosystemPath });
    }
    await this.persist();

    if (input.port === undefined) return { ok: true };
    const ready = await waitUntilReady(input.port, {
      timeoutMs: input.readyTimeoutMs ?? 30_000,
    });
    return { ok: true, ready };
  }

  /** Para o app e todos os seus workers (AC-pv-37: parar o app para o worker). */
  async stop(slug: string): Promise<void> {
    assertSingleProcess(slug);
    try {
      await this.client.stop(slug);
    } finally {
      // A parada do app pode falhar se o processo principal já desapareceu; os
      // workers ainda precisam receber a parada pedida nessa situação.
      for (const worker of await this.workerProcesses(slug)) {
        await this.client.stop(workerProcessName(slug, worker.name)).catch(() => undefined);
      }
      await this.persist();
    }
  }

  async restart(slug: string): Promise<void> {
    assertSingleProcess(slug);
    await this.client.restart(slug);
    await this.persist();
  }

  /** Remove from PM2 entirely — the app and its workers. Used by the uninstall lifecycle. */
  async remove(slug: string): Promise<void> {
    assertSingleProcess(slug);
    const workers = await this.workerProcesses(slug);
    await this.client.delete(slug);
    for (const worker of workers) {
      await this.client.delete(workerProcessName(slug, worker.name)).catch(() => undefined);
    }
    await this.persist();
  }

  /** The worker processes PM2 knows for `slug`, with status, restarts and memory. */
  async workerProcesses(slug: string): Promise<WorkerProcess[]> {
    const list = await this.client.list().catch(() => [] as Pm2Process[]);
    const out: WorkerProcess[] = [];
    for (const process of list) {
      const name = workerNameFromProcess(slug, process.name);
      if (name) out.push({ name, process });
    }
    return out;
  }

  /**
   * Põe no ecosystem os workers declarados agora e sobe os de `run` — sobe ou
   * reinicia, o PM2 decide pelo estado do processo. Processos de workers que
   * deixaram de ser declarados saem do PM2. Devolve os nomes pedidos ao PM2;
   * lança quando o app não tem ecosystem.
   */
  async startWorkers(input: {
    rootDir: string;
    slug: string;
    workers: EcosystemWorkerInput[];
    run: string[];
  }): Promise<string[]> {
    const path = rewriteEcosystemWorkers(input.rootDir, input.slug, input.workers);
    if (!path) {
      throw new Error(`no ecosystem file for '${input.slug}' — reinstall the app to regenerate it`);
    }
    const declared = new Set(input.workers.map((worker) => worker.name));
    for (const worker of await this.workerProcesses(input.slug)) {
      if (!declared.has(worker.name)) {
        await this.client.delete(workerProcessName(input.slug, worker.name)).catch(() => undefined);
      }
    }
    const run = input.run.filter((name) => declared.has(name));
    if (run.length > 0) {
      await this.client.startEcosystem({
        config: path,
        only: run.map((name) => workerProcessName(input.slug, name)),
      });
    }
    await this.persist();
    return run;
  }

  /** Sobe (ou reinicia) um worker que já está no ecosystem do app. */
  async startWorker(rootDir: string, slug: string, name: string): Promise<void> {
    await this.client.startEcosystem({
      config: ecosystemPath(rootDir, slug),
      only: [workerProcessName(slug, name)],
    });
    await this.persist();
  }

  async stopWorker(slug: string, name: string): Promise<void> {
    await this.client.stop(workerProcessName(slug, name));
    await this.persist();
  }

  /**
   * Eventos do barramento do PM2 (saídas, reinícios, paradas). O supervisor de
   * workers assina aqui para alimentar a política de crash-loop.
   */
  onProcessEvent(listener: Pm2ProcessEventListener): Promise<() => void> {
    if (!this.client.onProcessEvent) {
      return Promise.reject(new Error('pm2 client does not expose process events'));
    }
    return this.client.onProcessEvent(listener);
  }

  /**
   * Grava o dump que o `pm2 resurrect` do boot lê (AC-RC-15). Toda mudança na
   * lista de processos precisa passar por aqui — sem isso o dump não existe e
   * um reboot não devolve app nenhum.
   *
   * Falha aqui não derruba a operação que acabou de dar certo: o app está no
   * ar, e só a sobrevivência ao próximo boot fica em risco. O
   * `resurrect --actor system` reconcilia o estado divergente no boot
   * seguinte, então propagar o erro custaria mais do que resolve.
   */
  private async persist(): Promise<void> {
    try {
      await this.client.dump();
    } catch {
      /* dump é best-effort — ver comentário acima */
    }
  }

  describe(slug: string): Promise<Pm2Process | null> {
    return this.client.describe(slug);
  }

  /**
   * Notify the wrapper that PM2 just restarted the app. Returns the policy
   * outcome so the caller can persist the audit log and, on `crashLoop`,
   * issue stop() to halt further attempts (BR-RC-05 step 3).
   */
  recordRestart(slug: string): RestartOutcome {
    return this.crashPolicy.recordRestart(slug);
  }

  resetCrashState(slug: string): void {
    this.crashPolicy.reset(slug);
  }
}
