import { z } from 'zod';
import { validateManifest, type ValidationResult } from '@aioson-play-online/shared';

// Minimal manifest parser for install and update: slug, version,
// schema-version, and an open shape for the rest of the JSON (kept verbatim in
// apps.manifest_snapshot).
//
// play-vivo (CAP-pv-manifest-declarations): the background declarations
// (`schedules`, `workers`, `queues`) are validated by the shared validator. A
// "2.1" manifest, or any manifest that carries a declaration field, must pass
// it, and the refusal names the field (AC-pv-25); since install and update
// parse before touching the running process, a refused update keeps the
// previous version running. Other manifests install as before (RULE-pv-09)
// and only borrow the shared result for the `runtime.worker` of 2.0 (AC-pv-24).

const SLUG_RE = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

/** Mirrors DECLARATION_FIELDS of the shared manifest module. */
const DECLARATION_FIELDS = ['schedules', 'workers', 'queues'] as const;

export const ManifestSchema = z
  .object({
    slug: z
      .string()
      .min(2, 'slug too short')
      .max(64, 'slug too long')
      .regex(SLUG_RE, 'slug must be kebab-case lowercase'),
    version: z.string().min(1, 'version required'),
    manifest_schema_version: z.string().optional(),
  })
  .passthrough();

export type ParsedManifest = z.infer<typeof ManifestSchema>;

export type ManifestDeclarations = Extract<ValidationResult, { ok: true }>['declarations'];

export interface ManifestParseResult {
  parsed: ParsedManifest;
  /** Raw JSON object, preserved verbatim for apps.manifest_snapshot. */
  snapshot: Record<string, unknown>;
  schemaVersion: string;
  /** Validated schedules, workers and queues; empty when the manifest declares none. */
  declarations: ManifestDeclarations;
}

export class ManifestError extends Error {
  override readonly cause?: unknown;
  /** Field-naming messages of the refusal (`schedules[0].route: ...`), when known. */
  readonly issues: string[];
  constructor(message: string, cause?: unknown, issues: string[] = []) {
    super(message);
    this.name = 'ManifestError';
    this.cause = cause;
    this.issues = issues;
  }
}

function emptyDeclarations(): ManifestDeclarations {
  return { schedules: [], workers: [], queues: [] };
}

export function parseManifest(input: string | Record<string, unknown>): ManifestParseResult {
  let raw: Record<string, unknown>;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (err) {
      throw new ManifestError('Invalid manifest JSON', err);
    }
  } else {
    raw = input;
  }

  const result = ManifestSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
    throw new ManifestError(`Manifest validation failed: ${issues.join('; ')}`, undefined, issues);
  }

  const schemaVersion = result.data.manifest_schema_version ?? '1.0';
  const shared = validateManifest(raw);
  const mustValidate =
    schemaVersion === '2.1' || DECLARATION_FIELDS.some((field) => raw[field] !== undefined);
  if (mustValidate && !shared.ok) {
    throw new ManifestError(
      `Manifest validation failed: ${shared.errors.join('; ')}`,
      undefined,
      shared.errors,
    );
  }

  return {
    parsed: result.data,
    snapshot: raw,
    schemaVersion,
    declarations: shared.ok ? shared.declarations : emptyDeclarations(),
  };
}
