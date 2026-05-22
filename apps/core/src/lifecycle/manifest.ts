import { z } from 'zod';

// Phase-1 minimal manifest parser. Just enough to populate the apps row
// during install: slug, version, schema-version, and an open shape for the
// rest of the JSON (kept verbatim in apps.manifest_snapshot).
//
// Phase 5 (manifest-evolution) ships the full v2 validator with cross-field
// rules — at that point this module forwards to the shared validator under
// packages/shared/manifest/.

const SLUG_RE = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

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

export interface ManifestParseResult {
  parsed: ParsedManifest;
  /** Raw JSON object, preserved verbatim for apps.manifest_snapshot. */
  snapshot: Record<string, unknown>;
  schemaVersion: string;
}

export class ManifestError extends Error {
  override readonly cause?: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'ManifestError';
    this.cause = cause;
  }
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
    throw new ManifestError(`Manifest validation failed: ${issues.join('; ')}`);
  }

  return {
    parsed: result.data,
    snapshot: raw,
    schemaVersion: result.data.manifest_schema_version ?? '1.0',
  };
}
