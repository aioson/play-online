import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { EnvWriter, EnvWriteInput } from '../ports.js';

// .env serializer with shell-safe quoting. We control both sides of the wire
// (PM2 reads via dotenv-style), but we still quote anything that would be
// ambiguous to a shell parser — values containing whitespace, '=', '"', or
// embedded newlines get wrapped in double quotes with the necessary escapes.

export class FsEnvWriter implements EnvWriter {
  async write(input: EnvWriteInput): Promise<void> {
    mkdirSync(dirname(input.path), { recursive: true });
    const body = serialize(input.values);
    const temporary = `${input.path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, body, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      renameSync(temporary, input.path);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
}

export function serialize(values: Record<string, string>): string {
  const lines: string[] = [];
  for (const key of Object.keys(values).sort()) {
    if (!isValidKey(key)) {
      throw new Error(`Invalid .env key: ${JSON.stringify(key)}`);
    }
    lines.push(`${key}=${quote(values[key]!)}`);
  }
  return lines.join('\n') + '\n';
}

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isValidKey(key: string): boolean {
  return KEY_RE.test(key);
}

function quote(value: string): string {
  if (value === '') return '""';
  // Quote when value has whitespace, =, #, quotes, or newlines.
  if (/[\s="'#\\$`]/.test(value)) {
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    return `"${escaped}"`;
  }
  return value;
}
