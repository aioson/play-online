import { describe, expect, it } from 'vitest';

import {
  INSTALL_STEPS,
  PLAY_CONTRACT_SCHEMA,
  installMarkSchema,
  installStatusSchema,
  playApiErrorSchema,
  playStatusResponseSchema,
  readContractDocument,
  releaseManifestSchema,
} from '../../src/play-contract/index.js';

// AC-pdvb-41 (RULE-pdvb-20): the manifest, the mark, the status file and the
// API answers carry `schema`, and a reader refuses a version it does not know.
// The documents below are the examples of the contract (§1, §2, §3, §4).

const manifest = {
  schema: 1,
  version: '1.5.0',
  released_at: '2026-12-01T00:00:00Z',
  installer: {
    url: 'https://github.com/aioson/play-online-releases/releases/download/v1.5.0/install.sh',
    sha256: 'a'.repeat(64),
  },
  systems: [
    { id: 'ubuntu', version_id: '24.04', name: 'Ubuntu 24.04 LTS' },
    { id: 'debian', version_id: '12', name: 'Debian 12' },
  ],
  architectures: ['x86_64'],
  min_memory_mb: 1900,
  min_disk_free_mb: 15000,
  base_packages: { 'ubuntu-24.04': ['adduser', 'apt'] },
  hosting_agents: ['qemu-guest-agent', 'cloud-init'],
  allowed_services: ['ssh', 'sshd', 'cron', 'systemd-*'],
  allowed_listen_ports: [22],
  allowed_users: ['ubuntu', 'debian'],
  allowed_cron_files: ['.placeholder', 'e2scrub_all'],
  forbidden: { web_servers: ['nginx'], process_managers: ['pm2'] },
};

const mark = {
  schema: 1,
  installation_id: '3f1c2b9e-7d4a-4c1e-9b2f-0a1b2c3d4e5f',
  owner_user_id: 'usr_42',
  version: '1.5.0',
  installed_at: '2026-12-01T10:41:02Z',
  installed_by: 'play-desktop',
};

function status(overrides: Record<string, unknown> = {}, stepStates: string[] = ['done', 'running', 'pending', 'pending', 'pending', 'pending']) {
  return {
    schema: 1,
    run_id: '0b8a3c1d-2e4f-4a6b-8c9d-1e2f3a4b5c6d',
    state: 'running',
    version: '1.5.0',
    started_at: '2026-12-01T10:30:00Z',
    updated_at: '2026-12-01T10:31:00Z',
    steps: INSTALL_STEPS.map((step, index) => ({
      id: step.id,
      name: step.name,
      state: stepStates[index],
      reason_code: stepStates[index] === 'failed' ? 'docker_failed' : null,
    })),
    ...overrides,
  };
}

const statusAnswer = {
  schema: 1,
  version: '1.5.0',
  update: null,
  owner_user_id: 'usr_42',
  disk: { used_mb: 4200, total_mb: 40000, change_7d_mb: 0 },
  memory: { used_mb: 900, total_mb: 1963, avg_7d_mb: 900 },
  apps_running: 0,
  apps_total: 0,
};

describe('AC-pdvb-41 the contract documents carry schema', () => {
  it('reads the contract examples of §1, §2, §3 and §4', () => {
    expect(PLAY_CONTRACT_SCHEMA).toBe(1);
    expect(readContractDocument(releaseManifestSchema, manifest)).toMatchObject({ ok: true });
    expect(readContractDocument(installMarkSchema, mark)).toMatchObject({ ok: true });
    expect(readContractDocument(installStatusSchema, status())).toMatchObject({ ok: true });
    expect(readContractDocument(playStatusResponseSchema, statusAnswer)).toMatchObject({ ok: true });
    expect(readContractDocument(playApiErrorSchema, { schema: 1, code: 'credential_invalid', detail: '' })).toMatchObject({ ok: true });
  });

  it.each([
    ['manifest', releaseManifestSchema, manifest],
    ['mark', installMarkSchema, mark],
    ['status file', installStatusSchema, status()],
    ['GET /status', playStatusResponseSchema, statusAnswer],
    ['error answer', playApiErrorSchema, { schema: 1, code: 'unknown', detail: 'x' }],
  ] as const)('refuses a %s with an unknown or missing schema', (_name, schema, document) => {
    expect(readContractDocument(schema, { ...document, schema: 2 })).toEqual({ ok: false, reason: 'schema_unsupported', schema: 2 });
    const { schema: _drop, ...withoutSchema } = document as Record<string, unknown>;
    expect(readContractDocument(schema, withoutSchema)).toEqual({ ok: false, reason: 'schema_unsupported', schema: undefined });
  });

  it('the mark never carries anything beyond the six fields of §2', () => {
    const withSecret = { ...mark, play_api_credential: 'f'.repeat(64) };
    expect(readContractDocument(installMarkSchema, withSecret)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(readContractDocument(installMarkSchema, { ...mark, installed_by: 'manual' })).toMatchObject({ ok: true });
  });

  it('the status file has the six named steps in order, and a failed step is what fails the install', () => {
    expect(INSTALL_STEPS.map((step) => step.id)).toEqual(['prepare', 'docker', 'download', 'protect', 'account', 'verify']);
    expect(INSTALL_STEPS.map((step) => step.name)).toEqual([
      'Preparando o sistema',
      'Instalando o Docker',
      'Baixando o Play Online',
      'Protegendo o servidor',
      'Ligando à sua conta',
      'Conferindo',
    ]);
    const failed = status({ state: 'failed' }, ['done', 'done', 'failed', 'pending', 'pending', 'pending']);
    expect(readContractDocument(installStatusSchema, failed)).toMatchObject({ ok: true });
    const stillRunning = status({}, ['done', 'done', 'failed', 'pending', 'pending', 'pending']);
    expect(readContractDocument(installStatusSchema, stillRunning)).toMatchObject({ ok: false, reason: 'invalid' });
    const earlySuccess = status({ state: 'succeeded' }, ['done', 'done', 'done', 'done', 'done', 'running']);
    expect(readContractDocument(installStatusSchema, earlySuccess)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses an installer checksum that is not 64 lowercase hex characters', () => {
    const upper = { ...manifest, installer: { ...manifest.installer, sha256: 'A'.repeat(64) } };
    expect(readContractDocument(releaseManifestSchema, upper)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses a status answer with fractional megabytes (sizes are whole MB)', () => {
    const fractional = { ...statusAnswer, disk: { ...statusAnswer.disk, used_mb: 4200.5 } };
    expect(readContractDocument(playStatusResponseSchema, fractional)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

it('AC-vad-26 AC-vad-27 AC-vad-28 validates the additive database contract and its error vocabulary', async () => {
  const { playDataItemSchema, playDatabaseAccessSchema, playBackupSchema, playRemovedBackupSchema, playErrorCodeSchema } = await import('../../src/play-contract/schemas.js');
  expect(playDataItemSchema.safeParse({ kind: 'mysql', app_id: 'shop', name: 'shop' }).success).toBe(true);
  expect(playDataItemSchema.safeParse({ kind: 'mysql', app_id: 'shop', name: 'shop', key: 'app:shop', can_open: false, state: 'stopped', size_bytes: null }).success).toBe(true);
  expect(playDatabaseAccessSchema.safeParse({ schema: 1, host: '172.18.0.2', port: 3306, database: 'shop', user: 'wb', password: 'test', engine: 'mysql', engine_version: '8.4', credential_id: 'v1' }).success).toBe(true);
  const copy = { id: '7', created_at: '2026-12-01T10:00:00Z', reason: 'manual', size_bytes: 512 };
  expect(playBackupSchema.parse(copy)).toEqual(copy);
  expect(playRemovedBackupSchema.safeParse({ ...copy, app_id: 'shop', name: 'Shop', files: [{ name: 'database.sql', size_bytes: 512 }] }).success).toBe(true);
  for (const code of ['database_not_found','database_stopped','database_unreachable','credential_rotated','backup_not_found']) expect(playErrorCodeSchema.parse(code)).toBe(code);
});
