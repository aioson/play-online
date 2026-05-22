// Best-effort undo stack used by LifecycleInstall. Each registered handler
// runs in reverse order on rollback(). Handler errors are captured but never
// abort the rollback — per BR-RC-14 ("transacional best-effort").

export interface RollbackHandler {
  name: string;
  run: () => Promise<void>;
}

export interface RollbackError {
  name: string;
  error: unknown;
}

export interface RollbackResult {
  ran: string[];
  errors: RollbackError[];
}

export class RollbackStack {
  private readonly handlers: RollbackHandler[] = [];
  private rolled = false;

  push(name: string, run: () => Promise<void>): void {
    if (this.rolled) {
      throw new Error('RollbackStack already executed — cannot push more handlers');
    }
    this.handlers.push({ name, run });
  }

  /** Drop a previously pushed handler — useful when a step completes and its undo is no longer relevant. */
  drop(name: string): void {
    const idx = this.handlers.findIndex((h) => h.name === name);
    if (idx >= 0) this.handlers.splice(idx, 1);
  }

  /** Discard all handlers without running them — happy-path commit. */
  commit(): void {
    this.handlers.length = 0;
    this.rolled = true;
  }

  async rollback(): Promise<RollbackResult> {
    if (this.rolled) {
      return { ran: [], errors: [] };
    }
    this.rolled = true;
    const ran: string[] = [];
    const errors: RollbackError[] = [];
    for (let i = this.handlers.length - 1; i >= 0; i--) {
      const handler = this.handlers[i]!;
      try {
        await handler.run();
      } catch (err) {
        errors.push({ name: handler.name, error: err });
      }
      ran.push(handler.name);
    }
    this.handlers.length = 0;
    return { ran, errors };
  }

  get size(): number {
    return this.handlers.length;
  }
}
