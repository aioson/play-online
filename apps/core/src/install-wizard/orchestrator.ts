import type { LogEmitterLike } from './log-emitter.js';
import type { SessionStoreLike } from './session-store.js';

export type PipelineStep =
  | 'download'
  | 'checksum'
  | 'extract'
  | 'npm'
  | 'build'
  | 'migrate'
  | 'env_write'
  | 'pm2_start'
  | 'proxy_bind'
  | 'health_check';

export interface PipelineStepHandler {
  name: PipelineStep;
  execute(): Promise<void>;
  undo?(): Promise<void>;
  skip?(): boolean;
}

export interface WizardOrchestratorDeps {
  sessionStore: SessionStoreLike;
  logEmitter: LogEmitterLike;
}

export interface OrchestrateInput {
  sessionId: string;
  steps: PipelineStepHandler[];
  isCancelled: () => boolean;
}

export interface OrchestrateSuccess {
  ok: true;
  completedSteps: PipelineStep[];
}

export interface OrchestrateFailure {
  ok: false;
  failedStep: PipelineStep;
  errorMessage: string;
  completedSteps: PipelineStep[];
  rolledBack: boolean;
}

export interface OrchestrateCancelled {
  ok: false;
  cancelled: true;
  cancelledAtStep: PipelineStep;
  completedSteps: PipelineStep[];
  rolledBack: boolean;
}

export type OrchestrateResult = OrchestrateSuccess | OrchestrateFailure | OrchestrateCancelled;

export async function orchestrate(
  deps: WizardOrchestratorDeps,
  input: OrchestrateInput,
): Promise<OrchestrateResult> {
  const { sessionStore, logEmitter } = deps;
  const { sessionId, steps, isCancelled } = input;

  const completedSteps: PipelineStep[] = [];
  const undoStack: Array<{ name: PipelineStep; undo: () => Promise<void> }> = [];

  for (const step of steps) {
    if (isCancelled()) {
      const rolledBack = await rollback(undoStack, logEmitter, sessionId);
      await sessionStore.complete(sessionId, 'cancelled');
      return {
        ok: false,
        cancelled: true,
        cancelledAtStep: step.name,
        completedSteps,
        rolledBack,
      };
    }

    if (step.skip?.()) {
      await logEmitter.emit(sessionId, step.name, 'done', `Skipped (not applicable)`);
      continue;
    }

    await logEmitter.emit(sessionId, step.name, 'progress', `Starting ${step.name}...`);

    try {
      await step.execute();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await logEmitter.emit(sessionId, step.name, 'error', errorMessage);
      await sessionStore.complete(sessionId, 'error', {
        errorMessage,
        errorStep: step.name,
      });
      return {
        ok: false,
        failedStep: step.name,
        errorMessage,
        completedSteps,
        rolledBack: false,
      };
    }

    completedSteps.push(step.name);
    if (step.undo) {
      undoStack.push({ name: step.name, undo: step.undo });
    }
    await logEmitter.emit(sessionId, step.name, 'done', `${step.name} completed`);
  }

  await sessionStore.complete(sessionId, 'done');
  return { ok: true, completedSteps };
}

export async function rollbackSession(
  deps: WizardOrchestratorDeps,
  sessionId: string,
  undoHandlers: Array<{ name: PipelineStep; undo: () => Promise<void> }>,
): Promise<boolean> {
  const rolledBack = await rollback(undoHandlers, deps.logEmitter, sessionId);
  await deps.sessionStore.complete(sessionId, 'cancelled');
  return rolledBack;
}

async function rollback(
  undoStack: Array<{ name: PipelineStep; undo: () => Promise<void> }>,
  logEmitter: LogEmitterLike,
  sessionId: string,
): Promise<boolean> {
  if (undoStack.length === 0) return true;

  let allOk = true;
  for (let i = undoStack.length - 1; i >= 0; i--) {
    const handler = undoStack[i]!;
    try {
      await logEmitter.emit(sessionId, handler.name, 'progress', `Rolling back ${handler.name}...`);
      await handler.undo();
      await logEmitter.emit(sessionId, handler.name, 'done', `${handler.name} rolled back`);
    } catch (err) {
      allOk = false;
      const msg = err instanceof Error ? err.message : String(err);
      await logEmitter.emit(sessionId, handler.name, 'warning', `Rollback failed: ${msg}`);
    }
  }
  return allOk;
}
