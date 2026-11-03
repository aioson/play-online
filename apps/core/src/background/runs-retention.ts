// Retention of the background history (play-vivo, CAP-pv-system-tasks,
// RULE-pv-06, AC-pv-18).
//
// The `runs_retention` system task calls `run(now)` once a day: executions
// older than 90 days and heartbeat beats older than 7 days are deleted in
// batches (select ids, delete by id) so one pass never holds a long lock on a
// big table. Newer rows stay.

import type { PrismaClient } from '@prisma/client';

const DAY_MS = 24 * 60 * 60_000;

export const RUNS_RETENTION_DAYS = 90;
export const BEATS_RETENTION_DAYS = 7;
export const RETENTION_BATCH_SIZE = 500;

interface IdRow {
  id: bigint;
}

interface DeletableModel {
  findMany(args: {
    where: Record<string, unknown>;
    select: { id: true };
    orderBy: { id: 'asc' };
    take: number;
  }): PromiseLike<IdRow[]>;
  deleteMany(args: { where: { id: { in: bigint[] } } }): PromiseLike<{ count: number }>;
}

export type RunsRetentionPrisma = {
  backgroundRun: DeletableModel;
  heartbeatBeat: DeletableModel;
};

export interface RunsRetentionOptions {
  prisma: RunsRetentionPrisma | PrismaClient;
  runsDays?: number;
  beatsDays?: number;
  batchSize?: number;
}

export interface RunsRetentionResult {
  runsCutoff: Date;
  beatsCutoff: Date;
  runsDeleted: number;
  beatsDeleted: number;
}

export class RunsRetention {
  private readonly prisma: RunsRetentionPrisma;
  private readonly runsDays: number;
  private readonly beatsDays: number;
  private readonly batchSize: number;

  constructor(opts: RunsRetentionOptions) {
    this.prisma = opts.prisma as unknown as RunsRetentionPrisma;
    this.runsDays = opts.runsDays ?? RUNS_RETENTION_DAYS;
    this.beatsDays = opts.beatsDays ?? BEATS_RETENTION_DAYS;
    this.batchSize = opts.batchSize ?? RETENTION_BATCH_SIZE;
  }

  async run(now: Date = new Date(), signal?: AbortSignal): Promise<RunsRetentionResult> {
    const runsCutoff = new Date(now.getTime() - this.runsDays * DAY_MS);
    const beatsCutoff = new Date(now.getTime() - this.beatsDays * DAY_MS);
    const runsDeleted = await this.deleteInBatches(
      this.prisma.backgroundRun,
      { createdAt: { lt: runsCutoff } },
      signal,
    );
    const beatsDeleted = await this.deleteInBatches(
      this.prisma.heartbeatBeat,
      { receivedAt: { lt: beatsCutoff } },
      signal,
    );
    return { runsCutoff, beatsCutoff, runsDeleted, beatsDeleted };
  }

  private async deleteInBatches(
    model: DeletableModel,
    where: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<number> {
    let deleted = 0;
    for (;;) {
      if (signal?.aborted) break;
      const rows = await model.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: this.batchSize });
      if (rows.length === 0) break;
      const result = await model.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
      deleted += result.count;
      if (rows.length < this.batchSize) break;
    }
    return deleted;
  }
}
