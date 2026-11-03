'use client';

import { useTranslations } from 'next-intl';

const STEPS = ['url', 'envs', 'database', 'auth', 'review'] as const;

export type WizardStepId = (typeof STEPS)[number];

interface Props {
  current: WizardStepId;
  skipAuth?: boolean;
  /**
   * banco-do-app (AC-bda-01, AC-bda-02): "Banco de dados" appears between Envs
   * and Auth only for a build that needs a database.
   */
  hasDatabaseStep?: boolean;
}

/** The steps the owner walks through, in order, for this app. */
export function visibleWizardSteps(skipAuth: boolean, hasDatabaseStep: boolean): WizardStepId[] {
  return STEPS.filter((s) => (s !== 'auth' || !skipAuth) && (s !== 'database' || hasDatabaseStep));
}

export function WizardStepper({ current, skipAuth, hasDatabaseStep }: Props) {
  const t = useTranslations('wizard.steps');
  const visibleSteps = visibleWizardSteps(Boolean(skipAuth), Boolean(hasDatabaseStep));
  const currentIdx = visibleSteps.indexOf(current);

  return (
    <nav aria-label="Install progress" className="flex flex-wrap items-center gap-2">
      {visibleSteps.map((step, i) => {
        const state = i < currentIdx ? 'past' : i === currentIdx ? 'current' : 'future';
        return (
          <div key={step} className="flex items-center gap-2" data-step={step} data-state={state}>
            {i > 0 && (
              <div
                className={`h-px w-8 ${state === 'future' ? 'bg-border' : 'bg-primary'}`}
              />
            )}
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-block h-3 w-3 rounded-full border-2 ${
                  state === 'current'
                    ? 'border-primary-ink bg-primary'
                    : state === 'past'
                      ? 'border-primary-ink bg-primary'
                      : 'border-border bg-transparent'
                }`}
              />
              <span
                aria-current={state === 'current' ? 'step' : undefined}
                className={`text-xs font-medium ${
                  state === 'current' ? 'text-fg' : 'text-muted'
                }`}
              >
                {t(step)}
              </span>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
