import { readFile } from 'node:fs/promises';
import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Install extends BaseCommand {
  static override description = 'Install an app from a local tarball or marketplace slug (slice 11: HTTPS marketplace)';

  static override examples = [
    '<%= config.bin %> install ./fixtures/demo-1.0.0.tgz --manifest ./fixtures/manifest.json --actor usr_1',
  ];

  static override args = {
    source: Args.string({
      description: 'path to a local tarball (HTTPS marketplace lands in slice 11)',
      required: true,
    }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    manifest: Flags.string({
      description: 'path to the app manifest.json (Phase 5 will read it from the tarball automatically)',
      required: true,
    }),
    actor: Flags.string({
      description: 'actor user id (recorded in install_audit_log)',
      required: true,
    }),
    env: Flags.string({
      description: 'env file to load app .env values from (KEY=value lines)',
      required: false,
    }),
    'ready-timeout': Flags.integer({
      description: 'ms to wait for the app to bind its port (default 30000)',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Install);
    const handle = await this.getServices(flags);

    const manifestRaw = await readFile(flags.manifest, 'utf8');
    const env = flags.env ? await loadEnvFile(flags.env) : {};

    const result = await handle.services.install.install({
      manifest: manifestRaw,
      source: args.source,
      actorUserId: flags.actor,
      env,
      installRoot: handle.services.installRoot,
      readyTimeoutMs: flags['ready-timeout'],
    });

    if (!result.ok) {
      this.output(flags.json, result, [
        `✖ install failed at step ${result.failedStep}: ${result.errorMessage}`,
        `  rolled back: ${result.rolledBack.join(' → ') || '(nothing)'}`,
      ]);
      this.exit(1);
    }

    this.output(flags.json, result, [
      `✔ installed ${result.slug}`,
      `  app id     ${result.appId.toString()}`,
      `  port       ${result.port}`,
      `  install    ${result.installDir}`,
      `  pm2 name   ${result.pm2ProcessName}`,
    ]);
  }
}

async function loadEnvFile(path: string): Promise<Record<string, string>> {
  const raw = await readFile(path, 'utf8');
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}
