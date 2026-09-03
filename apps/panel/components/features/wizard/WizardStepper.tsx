'use client';

import { useTranslations } from 'next-intl';

const STEPS = ['url', 'envs', 'auth', 'review'] as const;

export type WizardStepId = (typeof STEPS)[number];

interface Props {
  current: WizardStepId;
  skipAuth?: boolean;
}

export function WizardStepper({ current, skipAuth }: Props) {
  const t = useTranslations('wizard.steps');
  const visibleSteps = skipAuth ? STEPS.filter((s) => s !== 'auth') : [...STEPS];
  const currentIdx = visibleSteps.indexOf(current);

  return (
    <nav aria-label="Install progress" className="flex items-center gap-2">
      {visibleSteps.map((step, i) => {
        const state = i < currentIdx ? 'past' : i === currentIdx ? 'current' : 'future';
        return (
          <div key={step} className="flex items-center gap-2">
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
