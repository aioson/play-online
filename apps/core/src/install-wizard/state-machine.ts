export type WizardStep =
  | 'url'
  | 'envs'
  | 'auth'
  | 'review'
  | 'installing'
  | 'done'
  | 'cancelled'
  | 'error';

export type WizardAction =
  | 'advance'
  | 'skip_auth'
  | 'cancel'
  | 'start_install'
  | 'complete'
  | 'fail'
  | 'retry';

const TRANSITIONS: Record<WizardStep, Partial<Record<WizardAction, WizardStep>>> = {
  url: { advance: 'envs', cancel: 'cancelled' },
  envs: { advance: 'auth', skip_auth: 'review', cancel: 'cancelled' },
  auth: { advance: 'review', cancel: 'cancelled' },
  review: { start_install: 'installing', cancel: 'cancelled' },
  installing: { complete: 'done', fail: 'error', cancel: 'cancelled' },
  error: { retry: 'installing', cancel: 'cancelled' },
  done: {},
  cancelled: {},
};

const TERMINAL: ReadonlySet<WizardStep> = new Set(['done', 'cancelled']);

export function canTransition(current: WizardStep, action: WizardAction): WizardStep | null {
  const next = TRANSITIONS[current]?.[action];
  return next ?? null;
}

export function isTerminal(step: WizardStep): boolean {
  return TERMINAL.has(step);
}

export function allowedActions(step: WizardStep): WizardAction[] {
  const map = TRANSITIONS[step];
  return Object.keys(map) as WizardAction[];
}
