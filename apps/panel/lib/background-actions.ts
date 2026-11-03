'use server';

import { redirect } from 'next/navigation';
import { prisma } from './db.js';
import { mutationCall, queryCall, type InternalApiResult } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// play-vivo Phase 1 (CAP-pv-heartbeat, CAP-pv-system-tasks) — as actions da
// tela Marca-passo contra o router `background` do core (IF-pv-02 a IF-pv-04).
// Toda action confere a sessão de owner antes de tocar a API interna: o layout
// já protege a rota, mas uma Server Action pode ser chamada de uma página em
// cache. Sem sessão, redireciona para /login e o core não é chamado.

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

async function requireOwner(): Promise<string> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return actor;
}

export type HeartbeatState = 'beating' | 'late' | 'stopped';
export type HeartbeatMode = 'vps' | 'hosted';
export type BeatSource = 'system' | 'operator' | 'manual';

export interface MissedBeat {
  from: string;
  to: string;
  count: number;
  reason: string;
}

/** IF-pv-03 — `background.heartbeatStatus`. */
export interface HeartbeatStatus {
  state: HeartbeatState;
  mode: HeartbeatMode;
  lastBeatAt: string | null;
  lastBeatSource: BeatSource | null;
  minutesSinceBeat: number | null;
  waitingCount: number;
  missedBeats: MissedBeat[];
  lastRecovery?: { recovered: number; skipped: number; at: string };
  repairCommand?: string;
}

/** IF-pv-02 — `background.beat`. */
export interface BeatResult {
  beatId: string;
  at: string;
  coreMs: number;
  due: number;
  recovered: number;
  skipped: number;
}

/** O resultado de "Testar batida agora": a batida do core e a ida e volta. */
export interface TestBeatResult extends BeatResult {
  roundTripMs: number;
}

export interface StaffNote {
  runId: string;
  status: string;
}

/** IF-pv-03 — `background.staff`. */
export interface StaffWindow {
  minutes: Array<{ minute: string; beat: boolean; notes: StaffNote[] }>;
}

/** IF-pv-04 — `background.systemTasks.list`. */
export interface SystemTask {
  key: string;
  cron: string;
  timezone: string;
  state: string;
  nextRunAt: string | null;
  lastRun: { id: string; status: string; at: string } | null;
}

export async function getHeartbeatStatusAction(): Promise<InternalApiResult<HeartbeatStatus>> {
  await requireOwner();
  return queryCall<HeartbeatStatus>('background.heartbeatStatus', undefined);
}

/**
 * "Testar batida agora" (AC-pv-05): uma batida `manual`, que o core registra
 * sem mudar o estado do marca-passo. Volta a hora e o tempo de resposta.
 */
export async function testHeartbeatAction(): Promise<InternalApiResult<TestBeatResult>> {
  await requireOwner();
  const started = Date.now();
  const result = await mutationCall<BeatResult>('background.beat', { source: 'manual' });
  if (!result.ok) return result;
  return { ok: true, data: { ...result.data, roundTripMs: Date.now() - started } };
}

export async function getStaffAction(
  appSlug?: string,
): Promise<InternalApiResult<StaffWindow>> {
  await requireOwner();
  return queryCall<StaffWindow>('background.staff', appSlug ? { minutes: 60, appSlug } : { minutes: 60 });
}

export async function listSystemTasksAction(): Promise<InternalApiResult<SystemTask[]>> {
  await requireOwner();
  return queryCall<SystemTask[]>('background.systemTasks.list', undefined);
}

export async function pauseSystemTaskAction(key: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('background.systemTasks.pause', { key, actorUserId });
}

export async function resumeSystemTaskAction(key: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('background.systemTasks.resume', { key, actorUserId });
}

export async function runSystemTaskNowAction(key: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('background.systemTasks.runNow', { key, actorUserId });
}

// play-vivo Phase 2 (CAP-pv-runs-screen) — the Runs screen against the
// `backgroundRuns` router of the core (IF-pv-05, IF-pv-06). Ids travel as
// strings: the core keeps them as BigInt and the panel only echoes them back.

export type RunStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'retrying'
  | 'failed'
  | 'timed_out'
  | 'skipped'
  | 'missed'
  | 'cancelled';
export type RunOrigin = 'system' | 'app';
export type RunTrigger = 'schedule' | 'recovery' | 'manual' | 'retry';

/** The filters of the list (IF-pv-05); `q` matches schedule, route, error and output. */
export interface RunFilters {
  status?: RunStatus;
  origin?: RunOrigin;
  appSlug?: string;
  q?: string;
}

/** One row of `backgroundRuns.list`. */
export interface RunListItem {
  id: string;
  origin: RunOrigin;
  name: string;
  appSlug: string | null;
  status: RunStatus;
  trigger: RunTrigger;
  scheduledFor: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  attempt: number;
  maxAttempts: number;
}

export interface RunPage {
  items: RunListItem[];
  total: number;
  nextCursor: string | null;
}

export interface RunPolicies {
  missed: 'catch_up_once' | 'skip' | 'run_all';
  overlap: 'skip' | 'queue';
}

/** `backgroundRuns.get` — the run with its output and policies. */
export interface RunDetail extends RunListItem {
  /** The route of an app schedule, or the system task key. */
  target: string | null;
  /** The schedule's display timezone (RULE-pv-03). */
  timezone: string;
  timeoutSeconds?: number;
  failureReason?: string | null;
  httpStatus?: number | null;
  output: string | null;
  /** The output hit the per-run limit and only its tail was kept. */
  outputTruncated: boolean;
  policies: RunPolicies | null;
}

export type AttentionKind = 'run_failed' | 'worker_crash_loop' | 'domain_http_only';

export interface AttentionItem {
  kind: AttentionKind;
  target: string;
  actions: string[];
  runId?: string;
  appSlug?: string;
}

/** `backgroundRuns.summary` (IF-pv-06): what needs the owner, plus the three blocks. */
export interface RunsSummary {
  attention: AttentionItem[];
  heartbeat: Record<string, unknown>;
  schedules: Record<string, unknown>;
  queues: Record<string, unknown>;
}

export interface RunListRequest {
  filters?: RunFilters;
  cursor?: string | null;
}

/** Drops empty filters so the core sees only what the owner chose. */
function cleanFilters(filters: RunFilters = {}): RunFilters {
  const clean: RunFilters = {};
  if (filters.status) clean.status = filters.status;
  if (filters.origin) clean.origin = filters.origin;
  if (filters.appSlug) clean.appSlug = filters.appSlug;
  const q = filters.q?.trim();
  if (q) clean.q = q;
  return clean;
}

export async function listRunsAction(request: RunListRequest = {}): Promise<InternalApiResult<RunPage>> {
  await requireOwner();
  return queryCall<RunPage>('backgroundRuns.list', {
    ...cleanFilters(request.filters),
    ...(request.cursor ? { cursor: request.cursor } : {}),
    limit: 20,
  });
}

export async function countNewerRunsAction(
  afterId: string,
  filters?: RunFilters,
): Promise<InternalApiResult<{ count: number }>> {
  await requireOwner();
  return queryCall<{ count: number }>('backgroundRuns.countNewer', { afterId, ...cleanFilters(filters) });
}

export async function getRunAction(id: string): Promise<InternalApiResult<RunDetail>> {
  await requireOwner();
  return queryCall<RunDetail>('backgroundRuns.get', { id });
}

export async function retryRunAction(id: string): Promise<InternalApiResult<{ ok: true; runId: string }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true; runId: string }>('backgroundRuns.retry', { id, actorUserId });
}

export async function cancelRunAction(id: string): Promise<InternalApiResult<{ ok: true; runId: string }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true; runId: string }>('backgroundRuns.cancel', { id, actorUserId });
}

export async function getSummaryAction(): Promise<InternalApiResult<RunsSummary>> {
  await requireOwner();
  return queryCall<RunsSummary>('backgroundRuns.summary', undefined);
}

// play-vivo Phase 3 (CAP-pv-app-schedules) — the Schedules tab of an app
// against the `appSchedules` router of the core (IF-pv-11). A declared
// schedule is addressed by the app slug and its manifest name; the panel has
// no create and no delete (RULE-pv-04, RULE-pv-05).

export type ScheduleState = 'active' | 'paused';
export type MissedPolicy = RunPolicies['missed'];
export type OverlapPolicy = RunPolicies['overlap'];

/** One row of `appSchedules.list`. */
export interface AppSchedule {
  id: string;
  name: string;
  /** The declared route, e.g. "/api/cron/tick". */
  route: string;
  cron: string;
  /** The core's reading of the expression; the panel falls back to its own. */
  text?: string | null;
  timezone: string;
  nextRunAt: string | null;
  lastRun: { id: string; status: string; at: string } | null;
  state: ScheduleState;
  pausedReason: string | null;
  /** The current policies, when the core sends them; the drawer starts from them. */
  missed?: MissedPolicy;
  overlap?: OverlapPolicy;
}

export interface ScheduleAdjustment {
  timezone: string;
  missed: MissedPolicy;
  overlap: OverlapPolicy;
}

export async function listAppSchedulesAction(slug: string): Promise<InternalApiResult<AppSchedule[]>> {
  await requireOwner();
  return queryCall<AppSchedule[]>('appSchedules.list', { slug });
}

export async function runAppScheduleNowAction(
  slug: string,
  name: string,
): Promise<InternalApiResult<{ ok: true; runId?: string }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true; runId?: string }>('appSchedules.runNow', { slug, name, actorUserId });
}

export async function pauseAppScheduleAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appSchedules.pause', { slug, name, actorUserId });
}

export async function resumeAppScheduleAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appSchedules.resume', { slug, name, actorUserId });
}

/** Only the timezone and the two policies travel: the expression is read-only. */
export async function adjustAppScheduleAction(
  slug: string,
  name: string,
  adjustment: ScheduleAdjustment,
): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appSchedules.adjust', {
    slug,
    name,
    timezone: adjustment.timezone,
    missed: adjustment.missed,
    overlap: adjustment.overlap,
    actorUserId,
  });
}

// play-vivo Phase 4 (CAP-pv-app-workers) — the Workers tab and the worker
// item of "Needs you" against the `appWorkers` router of the core (IF-pv-12).
// A declared worker is a portless process supervised by PM2; the owner only
// restarts, stops, starts, keeps stopped and reads its logs.

/** `crash_loop`: the Play stopped it after 5 restarts in 60 s (RULE-pv-07). */
export type WorkerState = 'running' | 'stopped' | 'crash_loop';

/** One row of `appWorkers.list`. */
export interface AppWorker {
  name: string;
  command: string;
  memoryBytes: number | null;
  restarts: number;
  state: WorkerState | (string & {});
}

/** The most lines the core returns for one worker. */
const WORKER_LOG_LINES_MAX = 500;

export async function listAppWorkersAction(slug: string): Promise<InternalApiResult<AppWorker[]>> {
  await requireOwner();
  return queryCall<AppWorker[]>('appWorkers.list', { slug });
}

export async function restartAppWorkerAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appWorkers.restart', { slug, name, actorUserId });
}

export async function stopAppWorkerAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appWorkers.stop', { slug, name, actorUserId });
}

export async function startAppWorkerAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appWorkers.start', { slug, name, actorUserId });
}

export async function keepAppWorkerStoppedAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appWorkers.keepStopped', { slug, name, actorUserId });
}

/** The last lines of one worker; the shape is normalized panel-side. */
export async function getAppWorkerLogsAction(
  slug: string,
  name: string,
  lines = 200,
): Promise<InternalApiResult<unknown>> {
  await requireOwner();
  const bounded = Math.max(1, Math.min(WORKER_LOG_LINES_MAX, Math.trunc(lines)));
  return queryCall<unknown>('appWorkers.logs', { slug, name, lines: bounded });
}

// play-vivo Phase 5 (CAP-pv-app-queues) — the Queues tab against the
// `appQueues` router of the core (IF-pv-12). The app publishes; the Play
// delivers to the declared consumer. The owner pauses and resumes the
// consumption, sends the dead items back, discards one and purges the waiting.

/** `worker_down`: the consuming worker is stopped or in crash loop. */
export type QueueState = 'active' | 'paused' | 'worker_down';

/** One definitive failure: past its 3 retries, out of the delivery. */
export interface QueueDeadItem {
  id: string;
  at: string;
  payloadPreview: string;
  error: string;
}

/** One row of `appQueues.list`; `consumer` is `route:<path>` or `worker:<name>`. */
export interface AppQueue {
  name: string;
  consumer: string;
  waiting: number;
  state: QueueState | (string & {});
  dead: QueueDeadItem[];
}

export async function listAppQueuesAction(slug: string): Promise<InternalApiResult<AppQueue[]>> {
  await requireOwner();
  return queryCall<AppQueue[]>('appQueues.list', { slug });
}

export async function pauseAppQueueAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appQueues.pause', { slug, name, actorUserId });
}

export async function resumeAppQueueAction(slug: string, name: string): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appQueues.resume', { slug, name, actorUserId });
}

export async function reprocessAppQueueDeadAction(slug: string, name: string): Promise<InternalApiResult<unknown>> {
  const actorUserId = await requireOwner();
  return mutationCall<unknown>('appQueues.reprocessDead', { slug, name, actorUserId });
}

/** Removes one dead item; the core matches `itemId` inside that queue only. */
export async function discardAppQueueItemAction(
  slug: string,
  name: string,
  itemId: string,
): Promise<InternalApiResult<{ ok: true }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ ok: true }>('appQueues.discard', { slug, name, itemId, actorUserId });
}

/** Deletes the waiting items; the core answers how many left (audited). */
export async function purgeAppQueueAction(slug: string, name: string): Promise<InternalApiResult<{ deleted: number }>> {
  const actorUserId = await requireOwner();
  return mutationCall<{ deleted: number }>('appQueues.purge', { slug, name, actorUserId });
}
