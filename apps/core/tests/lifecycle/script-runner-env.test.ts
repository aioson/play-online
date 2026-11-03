import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExecFileScriptRunner, inheritedEnv } from '../../src/lifecycle/runners/script-runner.js';

// banco-do-app (RULE-bda-01, AC-bda-08) — every command the core runs for an
// app used to inherit the core's own environment, so `prisma migrate deploy`
// without a DATABASE_URL of its own migrated the Play's database. A real child
// process prints what it received.

const PLAY_DATABASE_URL = 'mysql://aioson:play-secret@127.0.0.1:3306/aioson_play_online';
const PLAY_ADMIN_URL = 'mysql://root:root-secret@play-db:3306/';

const PRINT_ENV = [
  '-e',
  'process.stdout.write(JSON.stringify({ database: process.env.DATABASE_URL ?? null, admin: process.env.PLAY_DB_ADMIN_URL ?? null, marker: process.env.RUNNER_MARKER ?? null }))',
];

async function childEnv(env?: Record<string, string>) {
  const result = await new ExecFileScriptRunner().run({
    cwd: process.cwd(),
    command: process.execPath,
    args: PRINT_ENV,
    ...(env ? { env } : {}),
  });
  expect(result.exitCode).toBe(0);
  return JSON.parse(result.stdout) as { database: string | null; admin: string | null; marker: string | null };
}

describe('ExecFileScriptRunner — the Play keeps its database to itself', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', PLAY_DATABASE_URL);
    vi.stubEnv('PLAY_DB_ADMIN_URL', PLAY_ADMIN_URL);
    vi.stubEnv('RUNNER_MARKER', 'inherited');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('AC-bda-08: a child the caller gives no DATABASE_URL gets none — not the Play one', async () => {
    const received = await childEnv();

    expect(received.database).toBeNull();
    expect(received.admin).toBeNull();
    // Everything else is still inherited: PATH, HOME and the rest npm needs.
    expect(received.marker).toBe('inherited');
  });

  it("AC-bda-08: the app's own DATABASE_URL, handed in by the caller, is what the child sees", async () => {
    const received = await childEnv({ DATABASE_URL: 'mysql://app:app-secret@127.0.0.1:3306/aioson_app_demo' });

    expect(received.database).toBe('mysql://app:app-secret@127.0.0.1:3306/aioson_app_demo');
    expect(received.admin).toBeNull();
  });

  it('inheritedEnv drops only the Play-only keys and leaves process.env untouched', () => {
    const env = inheritedEnv();

    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.PLAY_DB_ADMIN_URL).toBeUndefined();
    expect(env.RUNNER_MARKER).toBe('inherited');
    expect(process.env.DATABASE_URL).toBe(PLAY_DATABASE_URL);
  });
});
