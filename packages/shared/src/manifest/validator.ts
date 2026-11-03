import { z } from 'zod';
import {
  DECLARATION_FIELDS,
  assembleDeclarations,
  declarationCrossFieldErrors,
  formatDeclarationPath,
  versionGateErrors,
  type BackgroundDeclarations,
} from './background-declarations.js';
import { manifestV1Schema, manifestV2Schema, manifestV21Schema } from './schema-v2.js';
import type { ManifestSchemaVersion } from './types.js';

export interface ValidationSuccess {
  ok: true;
  version: ManifestSchemaVersion;
  data: Record<string, unknown>;
  /** Schedules, workers and queues (2.1), or the `runtime.worker` of a 2.0 manifest; empty otherwise. */
  declarations: BackgroundDeclarations;
}

export interface ValidationFailure {
  ok: false;
  errors: string[];
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

const SUPPORTED_VERSIONS = new Set<string>(['1.0', '2.0', '2.1']);

export function detectSchemaVersion(raw: unknown): ManifestSchemaVersion {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'manifest_schema_version' in raw &&
    typeof (raw as Record<string, unknown>).manifest_schema_version === 'string'
  ) {
    return (raw as Record<string, unknown>).manifest_schema_version as ManifestSchemaVersion;
  }
  return '1.0';
}

export function validateManifest(raw: unknown): ValidationResult {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ok: false, errors: ['invalid JSON'] };
    }
  }

  const version = detectSchemaVersion(raw);

  if (!SUPPORTED_VERSIONS.has(version)) {
    return {
      ok: false,
      errors: [
        `manifest version "${version}" not supported by this Play Online version — update Play Online or downgrade the manifest`,
      ],
    };
  }

  const record = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const gateErrors = versionGateErrors(record, version);
  if (gateErrors.length > 0) {
    return { ok: false, errors: gateErrors };
  }

  if (version === '1.0') {
    const result = manifestV1Schema.safeParse(raw);
    if (!result.success) {
      return { ok: false, errors: result.error.issues.map(formatIssue) };
    }
    return {
      ok: true,
      version: '1.0',
      data: result.data as Record<string, unknown>,
      declarations: assembleDeclarations(record, {}),
    };
  }

  const result = (version === '2.1' ? manifestV21Schema : manifestV2Schema).safeParse(raw);
  if (!result.success) {
    return { ok: false, errors: result.error.issues.map(formatIssue) };
  }

  const data = result.data;
  // The version gate already refused declaration fields outside 2.1.
  const declarations = assembleDeclarations(
    record,
    version === '2.1' ? (data as Partial<BackgroundDeclarations>) : {},
  );
  const crossFieldErrors = [
    ...validateCrossFieldRules(data),
    ...declarationCrossFieldErrors(declarations),
  ];
  if (crossFieldErrors.length > 0) {
    return { ok: false, errors: crossFieldErrors };
  }

  return {
    ok: true,
    version: version as '2.0' | '2.1',
    data: data as Record<string, unknown>,
    declarations,
  };
}

export function canInstallOnVps(raw: unknown): { allowed: boolean; reason?: string } {
  const result = validateManifest(raw);
  if (!result.ok) {
    return { allowed: false, reason: result.errors[0] };
  }

  if (result.version === '1.0') {
    return {
      allowed: false,
      reason:
        'Este app foi publicado para desktop apenas. Peça ao dev pra atualizar o manifest pra v2.0 com targets: ["vps"].',
    };
  }

  const data = result.data as { targets?: string[] };
  if (!data.targets || !data.targets.includes('vps')) {
    return {
      allowed: false,
      reason:
        'manifest targets não inclui "vps". Adicione "vps" ao array targets no manifest.json.',
    };
  }

  return { allowed: true };
}

function validateCrossFieldRules(
  data: Pick<
    z.infer<typeof manifestV2Schema>,
    'targets' | 'requires_services' | 'requires_auth_embedded' | 'vps_partial' | 'vps_partial_notes'
  >,
): string[] {
  const errors: string[] = [];

  if (
    data.targets.includes('vps') &&
    data.requires_services.length > 0 &&
    !data.requires_auth_embedded
  ) {
    errors.push(
      'App targets: vps que requer services não suportados no v1; habilite requires_auth_embedded ou remova requires_services.',
    );
  }

  if (data.requires_auth_embedded && !data.targets.includes('vps')) {
    errors.push(
      'requires_auth_embedded: true exige targets incluir "vps" (auth embedded é VPS-only no v1).',
    );
  }

  if (data.vps_partial && (!data.vps_partial_notes || data.vps_partial_notes.trim() === '')) {
    errors.push(
      'vps_partial: true exige vps_partial_notes não-vazio (explique o que está reduzido).',
    );
  }

  return errors;
}

const DECLARATION_FIELD_SET = new Set<string | number>(DECLARATION_FIELDS);

function formatIssue(issue: z.ZodIssue): string {
  if (DECLARATION_FIELD_SET.has(issue.path[0] as string)) {
    return `${formatDeclarationPath(issue.path)}: ${issue.message}`;
  }
  const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  return `${path}${issue.message}`;
}
