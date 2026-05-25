import type { PrismaClient } from '@prisma/client';

export type LogStatus = 'progress' | 'done' | 'error' | 'warning';

export interface LogEvent {
  sessionId: string;
  seq: number;
  step: string;
  status: LogStatus;
  message: string;
  emittedAt: Date;
}

export interface LogEmitterLike {
  emit(sessionId: string, step: string, status: LogStatus, message: string): Promise<LogEvent>;
  readFrom(sessionId: string, afterSeq: number): Promise<LogEvent[]>;
}

export class PrismaLogEmitter implements LogEmitterLike {
  private seqCounters = new Map<string, number>();

  constructor(private readonly prisma: PrismaClient) {}

  async emit(
    sessionId: string,
    step: string,
    status: LogStatus,
    message: string,
  ): Promise<LogEvent> {
    const seq = this.nextSeq(sessionId);
    const now = new Date();

    await this.prisma.installSessionLog.create({
      data: { sessionId, seq, step, status, message, emittedAt: now },
    });

    return { sessionId, seq, step, status, message, emittedAt: now };
  }

  async readFrom(sessionId: string, afterSeq: number): Promise<LogEvent[]> {
    const rows = await this.prisma.installSessionLog.findMany({
      where: { sessionId, seq: { gt: afterSeq } },
      orderBy: { seq: 'asc' },
    });
    return rows.map((r) => ({
      sessionId: r.sessionId,
      seq: r.seq,
      step: r.step,
      status: r.status as LogStatus,
      message: r.message,
      emittedAt: r.emittedAt,
    }));
  }

  private nextSeq(sessionId: string): number {
    const current = this.seqCounters.get(sessionId) ?? 0;
    const next = current + 1;
    this.seqCounters.set(sessionId, next);
    return next;
  }
}
