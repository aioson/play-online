import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Flags } from '@oclif/core';

import { BaseCommand } from '../base.js';

// Generates a fresh 32-byte base64url INTERNAL_API_SECRET, persists it to
// /opt/aioson/play-online/.env, and prints the new value once (operator
// captures it; panel re-login is required after rotation per architecture).

export default class RotateSecret extends BaseCommand {
  static override description = 'Rotate INTERNAL_API_SECRET — invalidates current panel sessions';

  static override flags = {
    ...BaseCommand.baseFlags,
    yes: Flags.boolean({ description: 'skip confirmation prompt', default: false, char: 'y' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(RotateSecret);
    const root = flags.root ?? process.env.AIOSON_PLAY_ONLINE_ROOT ?? '/opt/aioson/play-online';
    const envPath = flags['env-file'] ?? join(root, '.env');

    if (!existsSync(envPath)) {
      this.error(`.env not found at ${envPath} — run install.sh first`);
      return;
    }

    if (!flags.yes) {
      this.log(`This will invalidate every active panel session at ${root}.`);
      this.log('Re-run with --yes (or -y) to confirm.');
      this.exit(2);
    }

    const newSecret = randomBytes(32).toString('base64url');
    rewriteEnvKey(envPath, 'INTERNAL_API_SECRET', newSecret);

    if (flags.json) {
      this.log(JSON.stringify({ ok: true, secret: newSecret }, null, 2));
    } else {
      this.log('✔ secret rotated');
      this.log(`  ${envPath}`);
      this.log('');
      this.log('  new INTERNAL_API_SECRET (capture now — it will not be shown again):');
      this.log(`    ${newSecret}`);
    }
  }
}

function rewriteEnvKey(path: string, key: string, value: string): void {
  const lines = readFileSync(path, 'utf8').split('\n');
  let replaced = false;
  const next = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) return line;
    const k = trimmed.slice(0, eq).trim();
    if (k !== key) return line;
    replaced = true;
    return `${key}=${value}`;
  });
  if (!replaced) {
    if (next[next.length - 1] !== '') next.push('');
    next.push(`${key}=${value}`);
    next.push('');
  }
  writeFileSync(path, next.join('\n'), { encoding: 'utf8', mode: 0o600 });
}
