'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '../ui/button.js';
import type { AuthActionState } from '../../lib/auth-actions.js';

// Phase 3 (panel-ui-core, slice 30) — shared form shell pra FirstRun + Login.
// Server Action é injetada via `action` prop. useActionState capta erros
// retornados; sucesso normalmente redirect (action joga via next/navigation,
// nunca chega a state ok=true em prática).
//
// Refoundation Phase 3 (AC-refound-05): quando a action responde
// `totp_required`, o formulário passa a pedir o código do segundo fator. As
// credenciais ficam no DOM (campos controlados pelo browser) e são reenviadas
// junto com o código — a validação é sempre no servidor.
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
  const tAuth = useTranslations('auth.login');

  const reason = state && !state.ok && 'reason' in state ? state.reason : null;
  const needsSecondFactor = reason === 'totp_required' || reason === 'totp_invalid';
  const throttled = reason === 'rate_limited';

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
          className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus transition-colors"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Password</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus transition-colors"
        />
      </label>

      {needsSecondFactor && (
        <label className="block">
          <span className="text-sm font-medium">{tAuth('totpLabel')}</span>
          <input
            type="text"
            name="totpCode"
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={14}
            placeholder={tAuth('totpPlaceholder')}
            className="mt-1 block w-full rounded-sm border border-border bg-subtle px-3 py-2 font-mono text-sm focus:border-primary-ink focus:ring-1 focus:ring-focus transition-colors"
          />
          <span className="mt-1 block text-xs text-muted">{tAuth('totpHint')}</span>
        </label>
      )}

      {state && !state.ok && 'errorMessage' in state && (
        <p
          className={`text-sm ${throttled ? 'text-warning' : 'text-danger'}`}
          role="alert"
        >
          {state.errorMessage}
        </p>
      )}

      <Button type="submit" disabled={isPending || throttled} className="w-full">
        {isPending ? t('loading') : needsSecondFactor ? tAuth('verify') : submitLabel}
      </Button>
    </form>
  );
}
