'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '../ui/button.js';
import type { AuthActionState } from '../../lib/auth-actions.js';

// Phase 3 (panel-ui-core, slice 30) — shared form shell pra FirstRun + Login.
// Server Action é injetada via `action` prop. useActionState capta erros
// retornados; sucesso normalmente redirect (action joga via next/navigation,
// nunca chega a state ok=true em prática).
export interface AuthFormProps {
  action: (
    state: AuthActionState,
    formData: FormData,
  ) => Promise<AuthActionState>;
  submitLabel: string;
  /** Hidden field rendered when set — used by /login pra preservar ?next path. */
  nextPath?: string | undefined;
}

export function AuthForm({ action, submitLabel, nextPath }: AuthFormProps) {
  const [state, formAction, isPending] = useActionState<AuthActionState, FormData>(
    action,
    null,
  );
  const t = useTranslations('common');

  return (
    <form action={formAction} className="space-y-4">
      {nextPath !== undefined && (
        <input type="hidden" name="next" value={nextPath} />
      )}
      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Password</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
        />
      </label>
      {state && !state.ok && 'errorMessage' in state && (
        <p className="text-sm text-danger" role="alert">
          {state.errorMessage}
        </p>
      )}
      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? t('loading') : submitLabel}
      </Button>
    </form>
  );
}
