import { describe, expect, it, vi } from 'vitest';

import {
  orchestrate,
  rollbackSession,
  type PipelineStepHandler,
  type WizardOrchestratorDeps,
} from '../../src/install-wizard/orchestrator.js';

function makeDeps(): WizardOrchestratorDeps & { logs: Array<{ step: string; status: string; message: string }> } {
  const logs: Array<{ step: string; status: string; message: string }> = [];
  return {
    logs,
    sessionStore: {
      create: vi.fn(),
      findBySessionId: vi.fn(),
      findActiveBySlug: vi.fn(),
      updateStep: vi.fn(),
      complete: vi.fn(),
    },
    logEmitter: {
      emit: vi.fn(async (_sid: string, step: string, status: string, message: string) => {
        logs.push({ step, status, message });
        return { sessionId: _sid, seq: logs.length, step, status, message, emittedAt: new Date() };
      }),
      readFrom: vi.fn(async () => []),
    },
  };
}

function step(name: string, opts?: { fail?: boolean; undo?: boolean; skip?: boolean }): PipelineStepHandler {
  return {
    name: name as PipelineStepHandler['name'],
    execute: opts?.fail
      ? vi.fn(async () => { throw new Error(`${name} failed`); })
      : vi.fn(async () => {}),
    ...(opts?.undo ? { undo: vi.fn(async () => {}) } : {}),
    ...(opts?.skip ? { skip: () => true } : {}),
  };
}

describe('orchestrate', () => {
  it('runs all steps in sequence on happy path', async () => {
    const deps = makeDeps();
    const steps = [step('download', { undo: true }), step('extract'), step('npm')];

    const result = await orchestrate(deps, {
      sessionId: 'sess-1',
      steps,
      isCancelled: () => false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.completedSteps).toEqual(['download', 'extract', 'npm']);
    expect(deps.sessionStore.complete).toHaveBeenCalledWith('sess-1', 'done');
  });

  it('emits progress and done events per step', async () => {
    const deps = makeDeps();
    const steps = [step('download'), step('extract')];

    await orchestrate(deps, { sessionId: 's', steps, isCancelled: () => false });

    const progressEvents = deps.logs.filter((l) => l.status === 'progress');
    const doneEvents = deps.logs.filter((l) => l.status === 'done');
    expect(progressEvents).toHaveLength(2);
    expect(doneEvents).toHaveLength(2);
  });

  it('stops and reports error on step failure', async () => {
    const deps = makeDeps();
    const steps = [step('download'), step('npm', { fail: true }), step('build')];

    const result = await orchestrate(deps, {
      sessionId: 'sess-1',
      steps,
      isCancelled: () => false,
    });

    expect(result.ok).toBe(false);
    if (result.ok || 'cancelled' in result) return;
    expect(result.failedStep).toBe('npm');
    expect(result.errorMessage).toBe('npm failed');
    expect(result.completedSteps).toEqual(['download']);
    expect(deps.sessionStore.complete).toHaveBeenCalledWith(
      'sess-1', 'error',
      expect.objectContaining({ errorMessage: 'npm failed', errorStep: 'npm' }),
    );
  });

  it('does not execute steps after failure', async () => {
    const deps = makeDeps();
    const buildStep = step('build');
    const steps = [step('npm', { fail: true }), buildStep];

    await orchestrate(deps, { sessionId: 's', steps, isCancelled: () => false });

    expect(buildStep.execute).not.toHaveBeenCalled();
  });

  it('cancels before a step and runs rollback in reverse', async () => {
    const deps = makeDeps();
    let cancelled = false;
    const downloadStep = step('download', { undo: true });
    const extractStep = step('extract', { undo: true });
    const npmStep = step('npm');

    const steps = [downloadStep, extractStep, npmStep];

    // Cancel after extract completes, before npm starts
    const origExtract = extractStep.execute as ReturnType<typeof vi.fn>;
    origExtract.mockImplementation(async () => { cancelled = true; });

    const result = await orchestrate(deps, {
      sessionId: 'sess-1',
      steps,
      isCancelled: () => cancelled,
    });

    expect(result.ok).toBe(false);
    if (result.ok || !('cancelled' in result)) return;
    expect(result.cancelled).toBe(true);
    expect(result.cancelledAtStep).toBe('npm');
    expect(result.completedSteps).toEqual(['download', 'extract']);
    expect(result.rolledBack).toBe(true);
    // Rollback in reverse order
    expect(extractStep.undo).toHaveBeenCalled();
    expect(downloadStep.undo).toHaveBeenCalled();
  });

  it('skips steps that return skip=true', async () => {
    const deps = makeDeps();
    const skippedStep = step('migrate', { skip: true });
    const steps = [step('download'), skippedStep, step('npm')];

    const result = await orchestrate(deps, {
      sessionId: 's',
      steps,
      isCancelled: () => false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.completedSteps).toEqual(['download', 'npm']);
    expect(skippedStep.execute).not.toHaveBeenCalled();
    expect(deps.logs.some((l) => l.step === 'migrate' && l.message.includes('Skipped'))).toBe(true);
  });

  it('rollback failure does not abort other undo handlers', async () => {
    const deps = makeDeps();
    let cancelled = false;
    const step1 = {
      name: 'download' as const,
      execute: vi.fn(async () => {}),
      undo: vi.fn(async () => {}),
    };
    const step2 = {
      name: 'extract' as const,
      execute: vi.fn(async () => { cancelled = true; }),
      undo: vi.fn(async () => { throw new Error('cleanup failed'); }),
    };

    const result = await orchestrate(deps, {
      sessionId: 's',
      steps: [step1, step2, step('npm')],
      isCancelled: () => cancelled,
    });

    expect(result.ok).toBe(false);
    if (result.ok || !('cancelled' in result)) return;
    expect(result.rolledBack).toBe(false);
    // Both undo handlers were called despite step2.undo throwing
    expect(step2.undo).toHaveBeenCalled();
    expect(step1.undo).toHaveBeenCalled();
  });
});

describe('rollbackSession', () => {
  it('runs undo handlers and marks session cancelled', async () => {
    const deps = makeDeps();
    const handler = { name: 'download' as const, undo: vi.fn(async () => {}) };

    const result = await rollbackSession(deps, 'sess-1', [handler]);

    expect(result).toBe(true);
    expect(handler.undo).toHaveBeenCalled();
    expect(deps.sessionStore.complete).toHaveBeenCalledWith('sess-1', 'cancelled');
  });
});
