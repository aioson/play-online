import { Command, Flags } from '@oclif/core';

import { loadCliConfig, type CliConfig } from './config.js';
import { buildCliServices, type CliServicesHandle } from './services-factory.js';

// Shared base for every `play-online <cmd>`. Lazily builds the services
// bundle on first access so commands that don't need DB/PM2 (e.g.,
// `rotate-secret`) can skip the wiring.
//
// Note: oclif's `Command` already has a `config` field (its own Config
// instance); we name ours `cliConfig` to avoid colliding.

export abstract class BaseCommand extends Command {
  static override readonly baseFlags = {
    root: Flags.string({
      description: 'install root (default: /opt/aioson/play-online or $AIOSON_PLAY_ONLINE_ROOT)',
      required: false,
      env: 'AIOSON_PLAY_ONLINE_ROOT',
    }),
    'env-file': Flags.string({
      description: 'override path to the .env file',
      required: false,
    }),
    json: Flags.boolean({
      description: 'emit JSON output instead of human-readable',
      default: false,
    }),
  };

  private cached: CliServicesHandle | null = null;
  protected cliConfig: CliConfig | null = null;

  protected async loadCliConfig(flags: { root?: string; 'env-file'?: string }): Promise<CliConfig> {
    if (!this.cliConfig) {
      this.cliConfig = loadCliConfig({ root: flags.root, envFile: flags['env-file'] });
    }
    return this.cliConfig;
  }

  protected async getServices(flags: { root?: string; 'env-file'?: string }): Promise<CliServicesHandle> {
    if (!this.cached) {
      const cfg = await this.loadCliConfig(flags);
      this.cached = await buildCliServices(cfg);
    }
    return this.cached;
  }

  override async finally(err: Error | undefined): Promise<void> {
    if (this.cached) {
      await this.cached.shutdown().catch(() => undefined);
      this.cached = null;
    }
    await super.finally(err);
  }

  /** Print as JSON when --json, otherwise as pretty text (caller-provided). */
  protected output(json: boolean, jsonPayload: unknown, prettyLines: string[]): void {
    if (json) {
      this.log(JSON.stringify(jsonPayload, replaceBigInt, 2));
    } else {
      for (const line of prettyLines) this.log(line);
    }
  }
}

function replaceBigInt(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}
