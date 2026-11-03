// Background declarations in the app manifest (play-vivo, CAP-pv-manifest-declarations).
//
// A "2.1" manifest may declare `schedules`, `workers` and `queues` (D-eco-4).
// All three are optional: an app without them works as today (RULE-pv-09).
// Every refusal names the field (`schedules[1].route: ...`) so the install or
// update stops with a message the app developer can act on (AC-pv-25).
//
// The `runtime.worker` string of "2.0" manifests keeps being recognized: it
// becomes the worker named `worker` (AC-pv-24).

import { z } from 'zod';
import { safeParseSchedule } from '../background/cron.js';

/** The manifest version that introduced the declaration fields. */
export const DECLARATIONS_SCHEMA_VERSION = '2.1';

export const DECLARATION_FIELDS = ['schedules', 'workers', 'queues'] as const;
export type DeclarationField = (typeof DECLARATION_FIELDS)[number];

export const DECLARATION_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const MAX_ROUTE_LENGTH = 512;
export const MAX_WORKER_COMMAND_LENGTH = 256;
export const DEFAULT_SCHEDULE_TIMEOUT_SECONDS = 60;
export const MAX_SCHEDULE_TIMEOUT_SECONDS = 900;
export const DEFAULT_WORKER_MEMORY_MB = 256;
export const MAX_WORKER_MEMORY_MB = 512;
/** Name given to the worker read from `runtime.worker` (2.0 manifests). */
export const RUNTIME_WORKER_NAME = 'worker';

export const SCHEDULE_METHODS = ['POST', 'GET'] as const;
export const MISSED_POLICIES = ['catch_up_once', 'skip', 'run_all'] as const;
export const OVERLAP_POLICIES = ['skip', 'queue'] as const;

const SHELL_METACHARACTERS_RE = /[;&|`$<>(){}[\]\\'"*?!~#\r\n\t]/;

const nameSchema = z
  .string()
  .regex(DECLARATION_NAME_RE, 'must be lowercase letters, digits and hyphens (up to 63)');

/** A path on the app's own port: one leading slash, no host, no whitespace (RULE-pv-02). */
const routeSchema = z
  .string()
  .max(MAX_ROUTE_LENGTH, `must have at most ${MAX_ROUTE_LENGTH} characters`)
  .refine((route) => route.startsWith('/'), 'must start with "/"')
  .refine((route) => !route.startsWith('//'), 'must be a path on the app, not "//host"')
  .refine((route) => !/[\s\\]/.test(route), 'must not contain whitespace or backslashes');

export const scheduleDeclarationSchema = z
  .object({
    name: nameSchema,
    route: routeSchema,
    cron: z.string().optional(),
    every: z.string().optional(),
    timezone: z.string().optional(),
    method: z.enum(SCHEDULE_METHODS).default('POST'),
    timeout: z
      .number()
      .int('must be a whole number of seconds')
      .min(1, 'must be at least 1 second')
      .max(MAX_SCHEDULE_TIMEOUT_SECONDS, `must be at most ${MAX_SCHEDULE_TIMEOUT_SECONDS} seconds`)
      .default(DEFAULT_SCHEDULE_TIMEOUT_SECONDS),
    missed: z.enum(MISSED_POLICIES).default('catch_up_once'),
    overlap: z.enum(OVERLAP_POLICIES).default('skip'),
  })
  .strict()
  .transform((schedule, ctx) => {
    const parsed = safeParseSchedule(schedule);
    if (!parsed.ok) {
      const field = parsed.error.code === 'schedule_missing' ? 'cron' : parsed.error.field;
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: parsed.error.message });
      return z.NEVER;
    }
    return {
      name: schedule.name,
      route: schedule.route,
      method: schedule.method,
      /** Normalized 5-field expression (an `every` already rewritten). */
      cron: parsed.schedule.cron,
      every: schedule.every?.trim() || null,
      timezone: parsed.schedule.timezone,
      timeout: schedule.timeout,
      missed: schedule.missed,
      overlap: schedule.overlap,
    };
  });

const memorySchema = z
  .string()
  .regex(/^\d{1,4}M$/, 'must be megabytes like "256M"')
  .refine((memory) => {
    const mb = Number.parseInt(memory, 10);
    return mb >= 1 && mb <= MAX_WORKER_MEMORY_MB;
  }, `must be between 1M and ${MAX_WORKER_MEMORY_MB}M`);

export const workerDeclarationSchema = z
  .object({
    name: nameSchema,
    command: z
      .string()
      .trim()
      .min(1, 'must not be empty')
      .max(MAX_WORKER_COMMAND_LENGTH, `must have at most ${MAX_WORKER_COMMAND_LENGTH} characters`)
      .refine((command) => !SHELL_METACHARACTERS_RE.test(command), 'must not contain shell metacharacters'),
    memory: memorySchema.default(`${DEFAULT_WORKER_MEMORY_MB}M`),
  })
  .strict()
  .transform((worker) => ({
    name: worker.name,
    command: worker.command,
    memory: worker.memory,
    source: 'workers' as 'workers' | 'runtime.worker',
  }));

const CONSUMER_RE = /^(route|worker):(.+)$/;

export const queueDeclarationSchema = z
  .object({
    name: nameSchema,
    consumer: z.string(),
  })
  .strict()
  .transform((queue, ctx) => {
    const match = CONSUMER_RE.exec(queue.consumer);
    if (!match) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['consumer'],
        message: 'must be "route:/path" or "worker:<name>"',
      });
      return z.NEVER;
    }
    const target = match[2] as string;
    const checked = match[1] === 'route' ? routeSchema.safeParse(target) : nameSchema.safeParse(target);
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['consumer'], message: issue.message });
      }
      return z.NEVER;
    }
    const consumer: QueueConsumer =
      match[1] === 'route' ? { kind: 'route', route: target } : { kind: 'worker', worker: target };
    return { name: queue.name, consumer };
  });

export type QueueConsumer = { kind: 'route'; route: string } | { kind: 'worker'; worker: string };
export type ScheduleDeclaration = z.output<typeof scheduleDeclarationSchema>;
export type WorkerDeclaration = z.output<typeof workerDeclarationSchema>;
export type QueueDeclaration = z.output<typeof queueDeclarationSchema>;

export interface BackgroundDeclarations {
  schedules: ScheduleDeclaration[];
  workers: WorkerDeclaration[];
  queues: QueueDeclaration[];
}

export const backgroundDeclarationsSchema = z.object({
  schedules: z.array(scheduleDeclarationSchema).optional(),
  workers: z.array(workerDeclarationSchema).optional(),
  queues: z.array(queueDeclarationSchema).optional(),
});

export function emptyDeclarations(): BackgroundDeclarations {
  return { schedules: [], workers: [], queues: [] };
}

export type DeclarationsResult =
  | { ok: true; declarations: BackgroundDeclarations }
  | { ok: false; errors: string[] };

/** `['schedules', 1, 'route']` → `schedules[1].route`. */
export function formatDeclarationPath(path: ReadonlyArray<string | number>): string {
  return path.reduce<string>((out, segment) => {
    if (typeof segment === 'number') return `${out}[${segment}]`;
    return out === '' ? segment : `${out}.${segment}`;
  }, '');
}

function declaredFields(raw: Record<string, unknown>): DeclarationField[] {
  return DECLARATION_FIELDS.filter((field) => raw[field] !== undefined);
}

/** The declaration fields exist only from "2.1" on; an older manifest that carries them is refused. */
export function versionGateErrors(raw: Record<string, unknown>, version: string): string[] {
  if (version === DECLARATIONS_SCHEMA_VERSION) return [];
  return declaredFields(raw).map(
    (field) =>
      `${field}: requires manifest_schema_version "${DECLARATIONS_SCHEMA_VERSION}" (manifest declares "${version}")`,
  );
}

/** `runtime.worker` (2.0) as the worker named `worker`; `runtime` stays untyped (a string on desktop). */
export function runtimeWorkerDeclaration(raw: Record<string, unknown>): WorkerDeclaration | null {
  const runtime = raw.runtime;
  if (typeof runtime !== 'object' || runtime === null) return null;
  const command = (runtime as Record<string, unknown>).worker;
  if (typeof command !== 'string' || command.trim() === '') return null;
  return {
    name: RUNTIME_WORKER_NAME,
    command: command.trim(),
    memory: `${DEFAULT_WORKER_MEMORY_MB}M`,
    source: 'runtime.worker',
  };
}

function duplicateNameErrors(field: DeclarationField, items: ReadonlyArray<{ name: string }>): string[] {
  const seen = new Set<string>();
  const errors: string[] = [];
  items.forEach((item, index) => {
    if (seen.has(item.name)) {
      errors.push(`${field}[${index}].name: duplicate name "${item.name}"`);
    }
    seen.add(item.name);
  });
  return errors;
}

/** Unique names per kind and queue consumers that point at a declared worker. */
export function declarationCrossFieldErrors(declarations: BackgroundDeclarations): string[] {
  const errors = [
    ...duplicateNameErrors('schedules', declarations.schedules),
    ...duplicateNameErrors('workers', declarations.workers),
    ...duplicateNameErrors('queues', declarations.queues),
  ];
  const workers = new Set(declarations.workers.map((worker) => worker.name));
  declarations.queues.forEach((queue, index) => {
    if (queue.consumer.kind === 'worker' && !workers.has(queue.consumer.worker)) {
      errors.push(
        `queues[${index}].consumer: worker "${queue.consumer.worker}" is not declared in workers`,
      );
    }
  });
  return errors;
}

/**
 * Builds the declarations from already schema-validated fields. The declared
 * `workers` list is authoritative; without it, `runtime.worker` is mapped.
 */
export function assembleDeclarations(
  raw: Record<string, unknown>,
  parsed: Partial<BackgroundDeclarations>,
): BackgroundDeclarations {
  const runtimeWorker = parsed.workers === undefined ? runtimeWorkerDeclaration(raw) : null;
  return {
    schedules: parsed.schedules ?? [],
    workers: parsed.workers ?? (runtimeWorker ? [runtimeWorker] : []),
    queues: parsed.queues ?? [],
  };
}

/**
 * Validates the declarations of a manifest of the given schema version.
 * Messages name the field: `schedules[0].cron: ...`.
 */
export function parseBackgroundDeclarations(
  raw: Record<string, unknown>,
  version: string,
): DeclarationsResult {
  const gate = versionGateErrors(raw, version);
  if (gate.length > 0) return { ok: false, errors: gate };

  const result = backgroundDeclarationsSchema.safeParse({
    schedules: raw.schedules,
    workers: raw.workers,
    queues: raw.queues,
  });
  if (!result.success) {
    return {
      ok: false,
      errors: result.error.issues.map((issue) => `${formatDeclarationPath(issue.path)}: ${issue.message}`),
    };
  }

  const declarations = assembleDeclarations(raw, result.data);
  const crossErrors = declarationCrossFieldErrors(declarations);
  if (crossErrors.length > 0) return { ok: false, errors: crossErrors };
  return { ok: true, declarations };
}
