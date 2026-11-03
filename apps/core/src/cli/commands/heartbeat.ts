import { Flags } from '@oclif/core';
import { PrismaClient } from '@prisma/client';

import { SHARED_SECRET_HEADER } from '../../api/middleware/shared-secret.js';
import { BaseCommand } from '../base.js';
import type { CliConfig } from '../config.js';

// play-vivo (CAP-pv-heartbeat, IF-pv-01) — one beat of the marca-passo.
//
// Called every minute by `aioson-play-online-heartbeat.service` (systemd timer)
// or, hosted, by the operator's scheduler with `--source operator`. It posts to
// `background.beat` on the loopback core with the shared secret in the
// `x-internal-auth` header — never on the command line, where `ps` would show
// it. When the core does not answer, the beat is recorded straight in the
// database as `ok=false` / `core_unreachable` (so the Marca-passo screen can
// say why the minute is missing) and the command exits 1.

export const HEARTBEAT_SOURCES = ['system', 'operator'] as const;
export type HeartbeatCliSource = (typeof HEARTBEAT_SOURCES)[number];

/** `TRPC_MOUNT_PATH` of `api/server.ts`, kept literal so a beat does not load the whole router. */
const TRPC_MOUNT_PATH = '/trpc';

/** Below the unit's `TimeoutStartSec=50s`, so a slow core is reported, not killed. */
export const HEARTBEAT_REQUEST_TIMEOUT_MS = 40_000;

export interface UnreachableBeat {
  source: HeartbeatCliSource;
  receivedAt: Date;
  reason: 'core_unreachable';
}

export interface SendHeartbeatOptions {
  config: Pick<CliConfig, 'internalApiPort' | 'internalApiSecret' | 'databaseUrl'>;
  source: HeartbeatCliSource;
  fetchImpl?: typeof fetch;
  /** Writes the failed beat; default uses a one-off PrismaClient. */
  recordUnreachable?: (beat: UnreachableBeat) => Promise<void>;
  now?: () => Date;
  timeoutMs?: number;
  /** Test override; production always uses 127.0.0.1. */
  host?: string;
}

export type SendHeartbeatResult =
  | { ok: true; at: string; coreMs: number; due: number; recovered: number; skipped: number }
  | { ok: false; reason: 'core_unreachable' | 'core_error'; message: string; recorded: boolean };

interface BeatResponse {
  at: string;
  coreMs: number;
  due: number;
  recovered: number;
  skipped: number;
}

async function recordUnreachableWithPrisma(databaseUrl: string, beat: UnreachableBeat): Promise<void> {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    await prisma.heartbeatBeat.create({
      data: { source: beat.source, ok: false, reason: beat.reason, receivedAt: beat.receivedAt },
    });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function sendHeartbeat(opts: SendHeartbeatOptions): Promise<SendHeartbeatResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? (() => new Date());
  const url = `http://${opts.host ?? '127.0.0.1'}:${opts.config.internalApiPort}${TRPC_MOUNT_PATH}/background.beat`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [SHARED_SECRET_HEADER]: opts.config.internalApiSecret },
      body: JSON.stringify({ source: opts.source }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? HEARTBEAT_REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const record =
      opts.recordUnreachable ?? ((beat: UnreachableBeat) => recordUnreachableWithPrisma(opts.config.databaseUrl, beat));
    let recorded = true;
    try {
      await record({ source: opts.source, receivedAt: now(), reason: 'core_unreachable' });
    } catch {
      recorded = false;
    }
    return { ok: false, reason: 'core_unreachable', message, recorded };
  }

  const body = (await response.json().catch(() => null)) as
    | { result?: { data?: BeatResponse }; error?: { message?: string } }
    | null;
  const data = body?.result?.data;
  if (!response.ok || !data) {
    const message = body?.error?.message ?? `HTTP ${response.status}`;
    return { ok: false, reason: 'core_error', message, recorded: false };
  }
  return {
    ok: true,
    at: data.at,
    coreMs: data.coreMs,
    due: data.due,
    recovered: data.recovered,
    skipped: data.skipped,
  };
}

export default class Heartbeat extends BaseCommand {
  static override description = 'One beat of the marca-passo: ticks the background engine on the local core.';

  static override examples = [
    'play-online heartbeat',
    'play-online heartbeat --source operator --json',
  ];

  static override flags = {
    ...BaseCommand.baseFlags,
    source: Flags.string({
      description: 'who is beating: the systemd timer (system) or the hosting operator (operator)',
      options: [...HEARTBEAT_SOURCES],
      default: 'system',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(Heartbeat);
    const config = await this.loadCliConfig(flags);
    const result = await sendHeartbeat({ config, source: flags.source as HeartbeatCliSource });

    if (result.ok) {
      this.output(flags.json, result, [
        `♥ batida às ${result.at} (core ${result.coreMs} ms): ${result.due} vencidas, ${result.recovered} recuperadas, ${result.skipped} puladas`,
      ]);
      return;
    }
    this.output(flags.json, result, [
      result.reason === 'core_unreachable'
        ? `✖ o core não respondeu (${result.message})${result.recorded ? '; batida perdida registrada' : ''}`
        : `✖ o core recusou a batida: ${result.message}`,
    ]);
    this.exit(1);
  }
}
