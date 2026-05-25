import { describe, expect, it, vi } from 'vitest';

import { PrismaLogEmitter } from '../../src/install-wizard/log-emitter.js';

function makeFakePrisma() {
  const rows: Array<Record<string, unknown>> = [];
  return {
    installSessionLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        rows.push({ id: BigInt(rows.length + 1), ...data });
        return rows.at(-1);
      }),
      findMany: vi.fn(async ({ where, orderBy }: { where: Record<string, unknown>; orderBy: Record<string, string> }) => {
        const afterSeq = (where.seq as { gt: number }).gt;
        return rows
          .filter((r) => r.sessionId === where.sessionId && (r.seq as number) > afterSeq)
          .sort((a, b) => (a.seq as number) - (b.seq as number));
      }),
    },
    _rows: rows,
  };
}

describe('PrismaLogEmitter', () => {
  it('emits events with monotonically increasing seq', async () => {
    const prisma = makeFakePrisma();
    const emitter = new PrismaLogEmitter(prisma as never);

    const e1 = await emitter.emit('sess-1', 'download', 'progress', 'Downloading...');
    const e2 = await emitter.emit('sess-1', 'download', 'done', 'Downloaded.');
    const e3 = await emitter.emit('sess-1', 'extract', 'progress', 'Extracting...');

    expect(e1.seq).toBe(1);
    expect(e2.seq).toBe(2);
    expect(e3.seq).toBe(3);
    expect(prisma.installSessionLog.create).toHaveBeenCalledTimes(3);
  });

  it('maintains separate seq counters per session', async () => {
    const prisma = makeFakePrisma();
    const emitter = new PrismaLogEmitter(prisma as never);

    const a1 = await emitter.emit('sess-a', 'download', 'done', 'ok');
    const b1 = await emitter.emit('sess-b', 'download', 'done', 'ok');
    const a2 = await emitter.emit('sess-a', 'extract', 'done', 'ok');

    expect(a1.seq).toBe(1);
    expect(b1.seq).toBe(1);
    expect(a2.seq).toBe(2);
  });

  it('readFrom returns events after the given seq', async () => {
    const prisma = makeFakePrisma();
    const emitter = new PrismaLogEmitter(prisma as never);

    await emitter.emit('sess-1', 'download', 'done', 'Downloaded.');
    await emitter.emit('sess-1', 'extract', 'done', 'Extracted.');
    await emitter.emit('sess-1', 'npm', 'progress', 'Installing deps...');

    const events = await emitter.readFrom('sess-1', 1);
    expect(events).toHaveLength(2);
    expect(events[0]!.seq).toBe(2);
    expect(events[0]!.step).toBe('extract');
    expect(events[1]!.seq).toBe(3);
  });

  it('readFrom returns empty array when no events after seq', async () => {
    const prisma = makeFakePrisma();
    const emitter = new PrismaLogEmitter(prisma as never);

    await emitter.emit('sess-1', 'download', 'done', 'ok');

    const events = await emitter.readFrom('sess-1', 1);
    expect(events).toHaveLength(0);
  });

  it('event includes all fields', async () => {
    const prisma = makeFakePrisma();
    const emitter = new PrismaLogEmitter(prisma as never);

    const event = await emitter.emit('sess-1', 'npm', 'error', 'npm ERR! code ENOENT');

    expect(event).toMatchObject({
      sessionId: 'sess-1',
      seq: 1,
      step: 'npm',
      status: 'error',
      message: 'npm ERR! code ENOENT',
    });
    expect(event.emittedAt).toBeInstanceOf(Date);
  });
});
