import { buildEcosystem, writeEcosystem, type EcosystemAppInput } from './ecosystem-builder.js';
import { CrashPolicy, type RestartOutcome } from './crash-policy.js';
import type { Pm2ClientLike, Pm2Process } from './client.js';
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

export class Pm2AppWrapper {
  private readonly client: Pm2ClientLike;
  private readonly crashPolicy: CrashPolicy;

  constructor(opts: Pm2AppWrapperOptions) {
    this.client = opts.client;
    this.crashPolicy = opts.crashPolicy ?? new CrashPolicy();
  }

  async start(input: StartInput): Promise<StartResult> {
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
      },
      input.rootDir,
    );
    const ecosystemPath = writeEcosystem(input.rootDir, input.slug, ecosystem);

    await this.client.startEcosystem({ config: ecosystemPath });
    const ready = await waitUntilReady(input.port, {
      timeoutMs: input.readyTimeoutMs ?? 30_000,
    });

    return { pm2ProcessName: input.slug, ecosystemPath, ready };
  }

  async stop(slug: string): Promise<void> {
    await this.client.stop(slug);
  }

  async restart(slug: string): Promise<void> {
    await this.client.restart(slug);
  }

  /** Remove from PM2 entirely — used by the uninstall lifecycle. */
  async remove(slug: string): Promise<void> {
    await this.client.delete(slug);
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
