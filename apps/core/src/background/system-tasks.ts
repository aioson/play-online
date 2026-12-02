// Play system tasks run by the background engine (play-vivo,
// CAP-pv-system-tasks, AC-pv-15, AC-pv-16, AC-pv-18).
//
// The four loops the core used to start in memory (certificate retries, the
// expiry watcher, audit retention, AI credential revocation) plus the new
// runs retention become `system` schedules: each one is a row of
// `background_schedules` (`system:<name>`, UTC expression) and every execution
// is a `background_runs` row with its history.
//
// - `ensureSystemSchedules` creates the rows at boot and keeps their
//   definition current without touching `paused` (the owner's pause survives a
//   restart or an update). Without Caddy the certificate tasks are not created.
// - `createSystemTaskExecutor` is the engine executor for origin `system`; it
//   calls the existing services unchanged.
// - `withSystemTaskProbes` gates the tasks that only have work sometimes:
//   `cert_retry` and `ai_revocation` produce a run only when a `CertJob` or a
//   pending revocation is due. Their own rows keep the schedule they always
//   had (`next_retry_at`, `next_attempt_at`), so nothing restarts the count
//   after the update (AC-pv-15, AC-pv-16).

import type { PrismaClient } from '@prisma/client';

import type { RevocationPassReport, PendingAiRevocationStore } from '../ai-platform/revocation.js';
import type { RetentionResult } from '../audit/retention.js';
import type { CertJobMaintenanceLike } from '../cert-jobs/prisma-adapter.js';
import type { TickOutcome } from '../cert-jobs/scheduler.js';
import type { DockerPruneResult } from '../docker/image-prune.js';
import type { RunExecutionContext, RunExecutionResult, RunExecutor } from './engine.js';
import type { PlannedRun } from './schedule-plan.js';
import type { BackgroundRunStore, ScheduleRecord } from './run-store.js';
import type { RunsRetentionResult } from './runs-retention.js';
import type { MissedPolicy, OverlapPolicy } from './types.js';

export const SYSTEM_TASK_NAMES = ['cert_retry', 'cert_watch', 'audit_retention', 'ai_revocation', 'runs_retention', 'dumps_retention', 'image_cleanup'] as const;
export type SystemTaskName = (typeof SYSTEM_TASK_NAMES)[number];

export const SYSTEM_TASK_TIMEZONE = 'UTC';
/** A `CertJob` left `running` longer than this was cut by a restart. */
export const CERT_JOB_STALE_MS = 15 * 60_000;
/** Certificate attempts per `cert_retry` execution. */
export const CERT_RETRY_MAX_PER_RUN = 20;

export interface SystemTaskDefinition {
  name: SystemTaskName;
  /** pt-BR name shown on the panel. */
  label: string;
  cron: string;
  timeoutSeconds: number;
  missedPolicy: MissedPolicy;
  overlapPolicy: OverlapPolicy;
  /** Needs Caddy (certificate tasks). */
  certificates: boolean;
  /** Produces a run only when its probe finds due work. */
  gated: boolean;
}

/** The schedules of today's loops (AC-pv-16): watcher every 6 h, audit retention 03:00 UTC, revocation every 10 min. */
export const SYSTEM_TASKS: readonly SystemTaskDefinition[] = [
  {
    name: 'cert_retry',
    label: 'Retentativa de certificado',
    cron: '* * * * *',
    timeoutSeconds: 900,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: true,
    gated: true,
  },
  {
    name: 'cert_watch',
    label: 'Vigia de vencimento',
    cron: '0 */6 * * *',
    timeoutSeconds: 300,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: true,
    gated: false,
  },
  {
    name: 'audit_retention',
    label: 'Retenção da auditoria',
    cron: '0 3 * * *',
    timeoutSeconds: 300,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: false,
    gated: false,
  },
  {
    name: 'ai_revocation',
    label: 'Revogação de credencial de IA',
    cron: '*/10 * * * *',
    timeoutSeconds: 300,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: false,
    gated: true,
  },
  {
    name: 'runs_retention',
    label: 'Retenção das execuções',
    cron: '30 3 * * *',
    timeoutSeconds: 600,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: false,
    gated: false,
  },
  // bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08): the dumps live 7 days.
  {
    name: 'dumps_retention',
    label: 'Retenção dos dumps',
    cron: '0 4 * * *',
    timeoutSeconds: 300,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: false,
    gated: false,
  },
  {
    name: 'image_cleanup',
    label: 'Limpeza de imagens Docker',
    cron: '30 4 * * *',
    timeoutSeconds: 300,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    certificates: false,
    gated: false,
  },
];

export function systemScheduleKey(name: SystemTaskName): string {
  return `system:${name}`;
}

export function isSystemTaskName(name: string): name is SystemTaskName {
  return (SYSTEM_TASK_NAMES as readonly string[]).includes(name);
}

export function systemTaskDefinition(name: string): SystemTaskDefinition | null {
  return SYSTEM_TASKS.find((task) => task.name === name) ?? null;
}

/** The tasks this installation runs: certificate tasks only with Caddy. */
export function systemTasksFor(opts: { certificates: boolean; docker?: boolean }): SystemTaskDefinition[] {
  return SYSTEM_TASKS.filter((task) =>
    (opts.certificates || !task.certificates) && (task.name !== 'image_cleanup' || opts.docker),
  );
}

// ---- Boot: ensure the rows ----------------------------------------------------------

interface ScheduleUpsertModel {
  upsert(args: {
    where: { scheduleKey: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): PromiseLike<unknown>;
}

export type SystemSchedulePrisma = { backgroundSchedule: ScheduleUpsertModel };

/**
 * Creates the missing system schedules and refreshes the definition of the
 * existing ones. `paused` is only set on creation, so a pause by the owner
 * stays. Returns the names ensured, in order.
 */
export async function ensureSystemSchedules(
  prisma: SystemSchedulePrisma | PrismaClient,
  opts: { certificates: boolean; docker?: boolean },
): Promise<SystemTaskName[]> {
  const model = (prisma as unknown as SystemSchedulePrisma).backgroundSchedule;
  const tasks = systemTasksFor(opts);
  for (const [index, task] of SYSTEM_TASKS.entries()) {
    if (!tasks.includes(task)) continue;
    const definition = {
      origin: 'system',
      name: task.name,
      route: null,
      method: 'POST',
      cron: task.cron,
      every: null,
      timezone: SYSTEM_TASK_TIMEZONE,
      timeoutSeconds: task.timeoutSeconds,
      missedPolicy: task.missedPolicy,
      overlapPolicy: task.overlapPolicy,
      declaredOrder: index,
    };
    await model.upsert({
      where: { scheduleKey: systemScheduleKey(task.name) },
      create: { scheduleKey: systemScheduleKey(task.name), appId: null, paused: false, ...definition },
      update: definition,
    });
  }
  return tasks.map((task) => task.name);
}

// ---- Execution ----------------------------------------------------------------------

export interface SystemTaskDeps {
  /** Absent without Caddy. */
  certificates?: {
    scheduler: { runNow(): Promise<{ outcome: TickOutcome }> };
    jobs: CertJobMaintenanceLike;
    watcher: { runNow(): Promise<{ certsSeen: number; rowsUpdated: number }> };
  } | null;
  auditRetention: { run(now: Date): Promise<RetentionResult> };
  aiRevocation: {
    worker: { runNow(): Promise<RevocationPassReport> };
    store: Pick<PendingAiRevocationStore, 'listDue'>;
  };
  runsRetention: { run(now: Date, signal?: AbortSignal): Promise<RunsRetentionResult> };
  /** bancos-gerenciados (RULE-bgr-08): deletes the dumps older than 7 days. */
  dumpsRetention: { prune(): Promise<{ removed: number }> };
  imageCleanup?: () => Promise<DockerPruneResult | null>;
  now?: () => Date;
}

type TaskRunner = (ctx: RunExecutionContext, now: Date) => Promise<RunExecutionResult>;

function requireCertificates(deps: SystemTaskDeps): NonNullable<SystemTaskDeps['certificates']> {
  if (!deps.certificates) throw new Error('Caddy não está configurado: não há certificados para tratar.');
  return deps.certificates;
}

async function runCertRetry(deps: SystemTaskDeps, ctx: RunExecutionContext, now: Date): Promise<RunExecutionResult> {
  const certs = requireCertificates(deps);
  const released = await certs.jobs.releaseStale(new Date(now.getTime() - CERT_JOB_STALE_MS));
  const counts: Record<Exclude<TickOutcome, 'idle'>, number> = { issued: 0, retry: 0, abandoned: 0 };
  let attempts = 0;
  // Each `runNow()` claims the oldest job whose recorded `next_retry_at` has
  // come and applies the existing retry policy; idle means nothing is due.
  while (attempts < CERT_RETRY_MAX_PER_RUN && !ctx.signal.aborted) {
    const { outcome } = await certs.scheduler.runNow();
    if (outcome === 'idle') break;
    counts[outcome] += 1;
    attempts += 1;
  }
  const lines = [
    `Tentativas de certificado: ${attempts} (emitidos ${counts.issued}, nova tentativa agendada ${counts.retry}, abandonados ${counts.abandoned}).`,
  ];
  if (released > 0) lines.unshift(`Liberados ${released} pedidos presos em execução há mais de 15 min.`);
  if (attempts === CERT_RETRY_MAX_PER_RUN) lines.push(`Limite de ${CERT_RETRY_MAX_PER_RUN} por execução; o restante segue na próxima.`);
  return { ok: true, output: lines.join('\n') };
}

function taskRunners(deps: SystemTaskDeps): Record<SystemTaskName, TaskRunner> {
  return {
    cert_retry: (ctx, now) => runCertRetry(deps, ctx, now),
    cert_watch: async () => {
      const info = await requireCertificates(deps).watcher.runNow();
      return { ok: true, output: `Certificados vistos: ${info.certsSeen}; vencimentos atualizados: ${info.rowsUpdated}.` };
    },
    audit_retention: async (_ctx, now) => {
      const result = await deps.auditRetention.run(now);
      return {
        ok: true,
        output: `Auditoria: ${result.deleted} registros anteriores a ${result.cutoff.toISOString()} apagados.`,
      };
    },
    ai_revocation: async () => {
      const report = await deps.aiRevocation.worker.runNow();
      return {
        ok: true,
        output: `Revogações: ${report.confirmed} confirmadas, ${report.retried} remarcadas, ${report.abandoned} abandonadas após 24 h.`,
      };
    },
    runs_retention: async (ctx, now) => {
      const result = await deps.runsRetention.run(now, ctx.signal);
      return {
        ok: true,
        output: `Execuções apagadas (mais de 90 dias): ${result.runsDeleted}; batidas apagadas (mais de 7 dias): ${result.beatsDeleted}.`,
      };
    },
    dumps_retention: async () => {
      const result = await deps.dumpsRetention.prune();
      return { ok: true, output: `Dumps apagados (mais de 7 dias): ${result.removed}.` };
    },
    image_cleanup: async () => {
      const result = await deps.imageCleanup?.();
      return {
        ok: true,
        output: result
          ? `Imagens removidas: ${result.removedImages}. Espaço liberado: aproximadamente ${result.freedBytes} bytes.`
          : 'Limpeza adiada porque o motor Docker está indisponível ou ocupado.',
      };
    },
  };
}

/** The engine executor for origin `system`. */
export function createSystemTaskExecutor(deps: SystemTaskDeps): RunExecutor {
  const runners = taskRunners(deps);
  const now = deps.now ?? (() => new Date());
  return async (ctx) => {
    const name = ctx.schedule?.name ?? ctx.run.name;
    if (!isSystemTaskName(name)) {
      return { ok: false, output: `Tarefa do sistema desconhecida: "${name}".`, failureReason: 'error' };
    }
    return runners[name](ctx, now());
  };
}

// ---- Work probes ----------------------------------------------------------------------

export type SystemTaskProbes = Partial<Record<SystemTaskName, () => Promise<boolean>>>;

/** `cert_retry`: frees stuck jobs, then looks for a due one; `ai_revocation`: a due revocation. */
export function systemTaskProbes(deps: SystemTaskDeps): SystemTaskProbes {
  const now = deps.now ?? (() => new Date());
  const probes: SystemTaskProbes = {
    ai_revocation: async () => (await deps.aiRevocation.store.listDue(now(), 1)).length > 0,
  };
  const certs = deps.certificates;
  if (certs) {
    probes.cert_retry = async () => {
      const at = now();
      await certs.jobs.releaseStale(new Date(at.getTime() - CERT_JOB_STALE_MS));
      return (await certs.jobs.countDuePending(at)) > 0;
    };
  }
  return probes;
}

/**
 * Wraps the run store so a gated system task only materializes when its
 * probe finds work: one queued run per tick, and no `missed` / `skipped` rows
 * (its minutes carry no meaning; the work keeps its own due time). Manual
 * runs ("Rodar agora") do not pass here and always run.
 */
export function withSystemTaskProbes(store: BackgroundRunStore, probes: SystemTaskProbes): BackgroundRunStore {
  const materialize: BackgroundRunStore['materialize'] = async (runs, schedules) => {
    const verdicts = new Map<string, boolean>();
    const kept: PlannedRun[] = [];
    const lastGated = new Map<string, PlannedRun>();
    for (const run of runs) {
      const probe = gatedProbe(schedules.get(run.scheduleId), probes);
      if (!probe) {
        kept.push(run);
        continue;
      }
      if (run.status !== 'queued') continue;
      let verdict = verdicts.get(run.scheduleId);
      if (verdict === undefined) {
        // A probe that cannot read lets the run happen: its failure is recorded.
        verdict = await probe().catch(() => true);
        verdicts.set(run.scheduleId, verdict);
      }
      if (verdict) lastGated.set(run.scheduleId, run);
    }
    kept.push(...lastGated.values());
    return kept.length === 0 ? 0 : store.materialize(kept, schedules);
  };

  return {
    listSchedules: () => store.listSchedules(),
    findSchedule: (id) => store.findSchedule(id),
    activeScheduleIds: () => store.activeScheduleIds(),
    materialize,
    saveCursors: (cursors) => store.saveCursors(cursors),
    createRun: (input) => store.createRun(input),
    releaseDueRetries: (now) => store.releaseDueRetries(now),
    listByStatus: (statuses) => store.listByStatus(statuses),
    findRun: (id) => store.findRun(id),
    claimQueued: (id, now) => store.claimQueued(id, now),
    finish: (id, status, outcome) => store.finish(id, status, outcome),
    scheduleRetry: (id, outcome, next) => store.scheduleRetry(id, outcome, next),
    cancelPending: (id, now) => store.cancelPending(id, now),
  };
}

function gatedProbe(schedule: ScheduleRecord | undefined, probes: SystemTaskProbes): (() => Promise<boolean>) | null {
  if (!schedule || schedule.origin !== 'system' || !isSystemTaskName(schedule.name)) return null;
  if (!systemTaskDefinition(schedule.name)?.gated) return null;
  // Without its probe (no Caddy for `cert_retry`) a gated task has no work.
  return probes[schedule.name] ?? (async () => false);
}
