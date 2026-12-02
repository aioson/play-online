import { z } from 'zod';

// play-desktop-vps-bridge (CAP-pdvb-contract-sync, RULE-pdvb-20, AC-pdvb-41) —
// the contract the Play desktop and the Play Online share for a VPS of the
// person: `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md`.
//
// Every file and every API answer of the contract carries `schema`. A reader
// meets a `schema` it does not know and stops: guessing the shape of a newer
// format is how one side silently reads the other wrong. A format change bumps
// the version on both sides, never only here.

export const PLAY_CONTRACT_SCHEMA = 1 as const;

const schemaVersion = z.literal(PLAY_CONTRACT_SCHEMA);

const isoUtc = z.string().datetime({ offset: false });

const megabytes = z.number().int();

/** §6 plus the new codes of the PRD's "Mudanças no contrato" item 5. */
export const PLAY_ERROR_CODES = [
  'memory_low',
  'disk_low',
  'os_unsupported',
  'arch_unsupported',
  'network_unreachable',
  'apt_locked',
  'apt_failed',
  'docker_failed',
  'image_pull_failed',
  'provision_token_invalid',
  'provision_token_expired',
  'installer_checksum_mismatch',
  'firewall_failed',
  'health_failed',
  'installed_for_another_account',
  'credential_invalid',
  'database_not_found',
  'database_stopped',
  'database_unreachable',
  'credential_rotated',
  'backup_not_found',
  'app_not_found',
  'operation_busy',
  'update_failed_rolled_back',
  'package_invalid',
  'app_failed_to_start',
  'certificate_missing',
  'seed_not_first_publication',
  'dns_wrong_ip',
  'host_invalid',
  'host_in_use',
  'app_name_conflict',
  'resources_low',
  'needs_unsupported',
  'project_key_invalid',
  'unknown',
] as const;
export type PlayErrorCode = (typeof PLAY_ERROR_CODES)[number];
export const playErrorCodeSchema = z.enum(PLAY_ERROR_CODES);

/** §3 item 5: the six named steps, in order, with the names the Play shows. */
export const INSTALL_STEPS = [
  { id: 'prepare', name: 'Preparando o sistema' },
  { id: 'docker', name: 'Instalando o Docker' },
  { id: 'download', name: 'Baixando o Play Online' },
  { id: 'protect', name: 'Protegendo o servidor' },
  { id: 'account', name: 'Ligando à sua conta' },
  { id: 'verify', name: 'Conferindo' },
] as const;
export const INSTALL_STEP_IDS = INSTALL_STEPS.map((step) => step.id) as [
  'prepare',
  'docker',
  'download',
  'protect',
  'account',
  'verify',
];
export type InstallStepId = (typeof INSTALL_STEP_IDS)[number];

// ---------------------------------------------------------------------------
// §1 — release manifest
// ---------------------------------------------------------------------------

const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/, 'sha256 must be 64 lowercase hex characters');

export const releaseManifestSchema = z.object({
  schema: schemaVersion,
  version: z.string().min(1),
  released_at: isoUtc,
  installer: z.object({ url: z.string().url(), sha256: sha256Hex }),
  systems: z
    .array(z.object({ id: z.string().min(1), version_id: z.string().min(1), name: z.string().min(1) }))
    .min(1),
  architectures: z.array(z.string().min(1)).min(1),
  min_memory_mb: megabytes.positive(),
  min_disk_free_mb: megabytes.positive(),
  base_packages: z.record(z.string(), z.array(z.string())),
  hosting_agents: z.array(z.string()),
  allowed_services: z.array(z.string()),
  allowed_listen_ports: z.array(z.number().int().min(1).max(65535)),
  allowed_users: z.array(z.string()),
  allowed_cron_files: z.array(z.string()),
  forbidden: z.record(z.string(), z.array(z.string())),
});
export type ReleaseManifest = z.infer<typeof releaseManifestSchema>;

// ---------------------------------------------------------------------------
// §2 — installation mark (/etc/aioson-play-online/install.json)
// ---------------------------------------------------------------------------

export const installMarkSchema = z
  .object({
    schema: schemaVersion,
    installation_id: z.string().uuid(),
    owner_user_id: z.string().min(1),
    version: z.string().min(1),
    installed_at: isoUtc,
    installed_by: z.enum(['play-desktop', 'manual']),
  })
  .strict();
export type InstallMark = z.infer<typeof installMarkSchema>;

// ---------------------------------------------------------------------------
// §3 item 5 — install status (/var/lib/aioson-play-install/status.json)
// ---------------------------------------------------------------------------

export const installStepStateSchema = z.enum(['pending', 'running', 'done', 'failed']);

export const installStatusSchema = z
  .object({
    schema: schemaVersion,
    run_id: z.string().uuid(),
    state: z.enum(['running', 'succeeded', 'failed']),
    version: z.string().min(1),
    started_at: isoUtc,
    updated_at: isoUtc,
    steps: z
      .array(
        z.object({
          id: z.enum(INSTALL_STEP_IDS),
          name: z.string().min(1),
          state: installStepStateSchema,
          reason_code: playErrorCodeSchema.nullable(),
        }),
      )
      .length(INSTALL_STEPS.length),
  })
  .superRefine((status, ctx) => {
    status.steps.forEach((step, index) => {
      if (step.id !== INSTALL_STEP_IDS[index]) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['steps', index, 'id'], message: `step ${index} must be ${INSTALL_STEP_IDS[index]}` });
      }
      if ((step.state === 'failed') !== (step.reason_code !== null)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['steps', index, 'reason_code'], message: 'a failed step and only a failed step carries reason_code' });
      }
    });
    const failed = status.steps.some((step) => step.state === 'failed');
    if (failed !== (status.state === 'failed')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['state'], message: 'the install is failed exactly when one step failed' });
    }
    if (status.state === 'succeeded' && status.steps.some((step) => step.state !== 'done')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['state'], message: 'a succeeded install has every step done' });
    }
  });
export type InstallStatus = z.infer<typeof installStatusSchema>;

// ---------------------------------------------------------------------------
// §4 — API through the tunnel
// ---------------------------------------------------------------------------

/** Every error answer: `{schema, code, detail}`; `detail` is technical and secret-free. */
export const playApiErrorSchema = z.object({
  schema: schemaVersion,
  code: playErrorCodeSchema,
  detail: z.string(),
});
export type PlayApiError = z.infer<typeof playApiErrorSchema>;

export const playDatabaseKeySchema = z.string().regex(/^app:[a-z][a-z0-9-]{0,63}$/);
export const playDatabaseAccessInputSchema = z.object({ known_credential_id: z.string().min(1).max(128).optional() }).strict();

export const playDataItemSchema = z.object({
  kind: z.enum(['postgresql', 'mysql', 'redis', 'sqlite', 'folder']),
  name: z.string(), app_id: z.string().nullable(), key: playDatabaseKeySchema.optional(),
  engine_version: z.string().optional(), size_bytes: z.number().int().nonnegative().nullable().optional(),
  state: z.enum(['running', 'stopped']).optional(), can_open: z.boolean().optional(),
});

export const playDatabaseAccessSchema = z.object({
  schema: schemaVersion, host: z.string().ip({ version: 'v4' }), port: z.number().int().positive().max(65535),
  database: z.string().min(1), user: z.string().min(1), password: z.string().min(1),
  engine: z.enum(['postgresql', 'mysql']), engine_version: z.string().min(1), credential_id: z.string().min(1),
});
export type PlayDatabaseAccess = z.infer<typeof playDatabaseAccessSchema>;
export const playBackupSchema = z.object({ id: z.string(), created_at: isoUtc, reason: z.string(), size_bytes: z.number().int().nonnegative() });
export const playRemovedBackupSchema = z.object({
  id: z.string(), app_id: z.string(), name: z.string(), created_at: isoUtc, size_bytes: z.number().int().nonnegative(),
  files: z.array(z.object({ name: z.string(), size_bytes: z.number().int().nonnegative() })),
});

export const playStatusResponseSchema = z.object({
  schema: schemaVersion,
  version: z.string().min(1),
  update: z.object({ version: z.string().min(1) }).nullable(),
  owner_user_id: z.string().min(1).nullable(),
  disk: z.object({ used_mb: megabytes.nonnegative(), total_mb: megabytes.nonnegative(), change_7d_mb: megabytes }),
  memory: z.object({ used_mb: megabytes.nonnegative(), total_mb: megabytes.nonnegative(), avg_7d_mb: megabytes.nonnegative() }),
  apps_running: z.number().int().nonnegative(),
  apps_total: z.number().int().nonnegative(),
});
export type PlayStatusResponse = z.infer<typeof playStatusResponseSchema>;

// ---------------------------------------------------------------------------
// Reading a contract document
// ---------------------------------------------------------------------------

export type ContractReadResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'schema_unsupported'; schema: unknown }
  | { ok: false; reason: 'invalid'; issues: string[] };

/**
 * Reads one contract document. The `schema` field is checked before anything
 * else, so a newer format reads as "unsupported version" rather than as a
 * pile of field errors that would invite a partial read.
 */
export function readContractDocument<T>(
  schema: z.ZodType<T>,
  input: unknown,
): ContractReadResult<T> {
  const version = input && typeof input === 'object' ? (input as { schema?: unknown }).schema : undefined;
  if (version !== PLAY_CONTRACT_SCHEMA) return { ok: false, reason: 'schema_unsupported', schema: version };
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid', issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) };
  }
  return { ok: true, value: parsed.data };
}
