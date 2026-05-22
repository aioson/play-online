import { readFile } from 'node:fs/promises';
import { Args, Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

export default class Update extends BaseCommand {
  static override description = 'Update an installed app to a new version (backup-rollback on failure)';

  static override args = {
    slug: Args.string({ description: 'app slug', required: true }),
    source: Args.string({ description: 'path to new tarball', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    manifest: Flags.string({ description: 'path to the new manifest.json', required: true }),
    actor: Flags.string({ description: 'actor user id', required: true }),
    env: Flags.string({ description: 'env file to load .env values from', required: false }),
    'ready-timeout': Flags.integer({ description: 'ms to wait for the new version to bind', required: false }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Update);
    const handle = await this.getServices(flags);

    const manifestRaw = await readFile(flags.manifest, 'utf8');
    const env = flags.env ? await loadEnvFile(flags.env) : {};

    const result = await handle.services.update.update({
      slug: args.slug,
      manifest: manifestRaw,
      source: args.source,
      actorUserId: flags.actor,
      env,
      installRoot: handle.services.installRoot,
      readyTimeoutMs: flags['ready-timeout'],
    });

    if (!result.ok) {
      this.output(flags.json, result, [
        `✖ update failed at step ${result.failedStep}: ${result.errorMessage}`,
        result.restored ? '  ↩ backup restored — old version running again' : '  ⚠ backup NOT restored — manual recovery required',
      ]);
      this.exit(1);
    }

    this.output(flags.json, result, [`✔ updated ${result.slug}: ${result.fromVersion} → ${result.toVersion}`]);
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
