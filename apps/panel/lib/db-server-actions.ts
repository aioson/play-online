'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate } from './reauth.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, IF-bgr-09,
// AC-bgr-20 to AC-bgr-25, AC-bgr-42) — the Server Actions of Serviços'
// database servers. Every one needs an active panel session; "Trocar senha de
// admin" checks the 2FA code or the password first (RULE-bgr-04). A refusal
// comes back as the core's token: `apps_linked:<slug>,…`, `install_form:<form>`,
// `maxmemory_range:<min>:<max>`, `panel_server`, `not_applicable`, …

async function requireOwner(): Promise<void> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
}

export type InstallFormView = 'vps' | 'image' | 'legacy_vps';
export type ServerKeyView = 'panel' | 'postgresql' | 'mysql' | 'redis-cache' | 'redis-queue';
export type HelperKeyView = Exclude<ServerKeyView, 'panel'>;
export type ServerStateView = 'panel' | 'not_installed' | 'installing' | 'running' | 'stopped' | 'removed' | 'not_applicable';
export type ServerActionKeyView = 'install' | 'restart' | 'uninstall' | 'logs' | 'detail' | 'change_password' | 'set_maxmemory';
export type JobStepView = 'requested' | 'apt_wait' | 'package' | 'starting' | 'securing' | 'done' | 'failed' | 'proof';

export interface JobViewModel {
  id: string;
  serverKey: HelperKeyView;
  operation: 'install' | 'restart' | 'remove' | 'purge';
  state: 'requested' | 'apt_wait' | 'running' | 'succeeded' | 'failed' | 'interrupted';
  step: JobStepView | null;
  steps: Array<{ step: JobStepView; at: string; detail: string }>;
  error: { class: string; message: string } | null;
  createdAt: string;
  finishedAt: string | null;
  /** The version the server reported when an install succeeded (AC-bgr-21). */
  version?: string;
}

export interface ServerRowViewModel {
  key: ServerKeyView;
  engine: 'mariadb' | 'mysql' | 'postgresql' | 'redis';
  packageEngine: 'mysql' | 'mariadb' | null;
  state: ServerStateView;
  version: string | null;
  usage: { databases?: number; dataBytes?: number; memoryUsedBytes?: number; maxmemoryBytes?: number; diskPercent?: number } | null;
  reason: 'panel_server' | 'panel_mariadb' | 'is_panel' | 'image' | 'legacy_vps' | 'data_kept' | null;
  apps: string[];
  job: JobViewModel | null;
  actions: ServerActionKeyView[];
}

export interface ServerSignalView {
  kind: 'server_down' | 'redis_near_cap' | 'disk_full';
  target: ServerKeyView;
  apps?: string[];
  percent?: number;
  actions: Array<'restart' | 'logs' | 'queue_keys' | 'detail'>;
}

export interface ServerDetailView {
  row: ServerRowViewModel;
  packageName: string | null;
  listen: string | null;
  dataDir: string | null;
  unit: string | null;
  credentialEncrypted: boolean;
  maxmemoryMb: number | null;
  installedAt: string | null;
  removedAt: string | null;
}

export type Refusal = { ok: false; code: string; token: string };
export type Answer<T> = ({ ok: true } & T) | Refusal;

function refusal(result: { ok: false; errorMessage: string; code?: string }): Refusal {
  return { ok: false, code: result.code ?? 'INTERNAL_SERVER_ERROR', token: result.code ? result.errorMessage : 'failed' };
}

function done(): void {
  revalidatePath('/services');
}

export async function listDbServersAction(): Promise<Answer<{ installForm: InstallFormView; servers: ServerRowViewModel[] }>> {
  await requireOwner();
  const result = await queryCall<{ installForm: InstallFormView; servers: ServerRowViewModel[] }>('dbServers.list', undefined);
  return result.ok ? { ok: true, ...result.data } : refusal(result);
}

export async function dbServerAttentionAction(): Promise<Answer<{ signals: ServerSignalView[] }>> {
  await requireOwner();
  const result = await queryCall<{ signals: ServerSignalView[] }>('dbServers.attention', undefined);
  return result.ok ? { ok: true, signals: result.data.signals } : refusal(result);
}

export async function dbServerDetailAction(serverKey: ServerKeyView): Promise<Answer<{ detail: ServerDetailView }>> {
  await requireOwner();
  const result = await queryCall<ServerDetailView>('dbServers.detail', { serverKey });
  return result.ok ? { ok: true, detail: result.data } : refusal(result);
}

export async function dbServerLogsAction(serverKey: ServerKeyView): Promise<Answer<{ text: string }>> {
  await requireOwner();
  const result = await queryCall<{ text: string }>('dbServers.logs', { serverKey });
  return result.ok ? { ok: true, text: result.data.text } : refusal(result);
}

/** AC-bgr-21: the install starts as a job the page follows; a second request follows the same one. */
export async function installDbServerAction(serverKey: HelperKeyView): Promise<Answer<{ job: JobViewModel }>> {
  await requireOwner();
  const result = await mutationCall<JobViewModel>('dbServers.install', { serverKey });
  if (result.ok) done();
  return result.ok ? { ok: true, job: result.data } : refusal(result);
}

export async function dbServerJobAction(id: string): Promise<Answer<{ job: JobViewModel }>> {
  await requireOwner();
  const result = await queryCall<JobViewModel>('dbServers.job', { id });
  return result.ok ? { ok: true, job: result.data } : refusal(result);
}

export async function restartDbServerAction(serverKey: HelperKeyView): Promise<Answer<{ job: JobViewModel }>> {
  await requireOwner();
  const result = await mutationCall<JobViewModel>('dbServers.restart', { serverKey });
  if (result.ok) done();
  return result.ok ? { ok: true, job: result.data } : refusal(result);
}

export type UninstallServerAnswer = { ok: true; job: JobViewModel } | { ok: false; reason: 'dump_failed'; cause: string; message: string } | Refusal;

/** RULE-bgr-10: keeps the data unless the owner chose to delete it, typed the name, and the dump came first. */
export async function uninstallDbServerAction(input: { serverKey: HelperKeyView; purgeData: boolean; typedName?: string }): Promise<UninstallServerAnswer> {
  await requireOwner();
  const result = await mutationCall<{ ok: true; job: JobViewModel } | { ok: false; reason: 'dump_failed'; cause: string; message: string }>('dbServers.uninstall', input);
  if (result.ok) done();
  return result.ok ? result.data : refusal(result);
}

export type ChangePasswordState =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'aioson_com_unavailable' | 'failed'; message?: string }
  | { ok: false; reason: 'limited'; until: string };

/** AC-bgr-22: the reauthentication first; the apps do not change. */
export async function changeDbServerAdminPasswordAction(input: { serverKey: HelperKeyView; secret: string }): Promise<ChangePasswordState> {
  await requireOwner();
  const owner = await resolveOwnerBearer();
  if (!owner.ok) redirect('/login');
  const reauth = await reauthenticate({ ownerUserId: owner.ownerUserId, bearer: owner.bearer, secret: input.secret });
  if (!reauth.ok) return reauth.reason === 'limited' ? { ok: false, reason: 'limited', until: reauth.until } : { ok: false, reason: reauth.reason };
  const result = await mutationCall<{ ok: true }>('dbServers.changeAdminPassword', { serverKey: input.serverKey });
  return result.ok ? { ok: true } : { ok: false, reason: 'failed', message: result.errorMessage };
}

export async function setDbServerMaxmemoryAction(input: { serverKey: HelperKeyView; maxmemoryMb: number }): Promise<Answer<{ maxmemoryMb: number }>> {
  await requireOwner();
  const result = await mutationCall<{ maxmemoryMb: number }>('dbServers.setMaxmemory', input);
  if (result.ok) done();
  return result.ok ? { ok: true, maxmemoryMb: result.data.maxmemoryMb } : refusal(result);
}
