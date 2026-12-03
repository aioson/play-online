'use client';

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';

// bancos-gerenciados (CAP-bgr-modo-protegido, AC-bgr-08, AC-bgr-36,
// RULE-bgr-04) — the gate: a design-system modal with a gold border (gold is
// for a human decision). It asks for the name typed back when the decision
// names a target, and for the person of this session again — the 2FA code
// when 2FA is on, the account password otherwise. A wrong name or secret
// shows its error beside its field and nothing opens. Reused by the server
// view (no name) and by the change of a server's administrator password.

export type ReauthError =
  | { kind: 'typed_name' }
  | { kind: 'invalid' }
  | { kind: 'limited'; until: string }
  | { kind: 'aioson_com_unavailable' }
  | { kind: 'failed'; message?: string };

export interface ReauthDialogProps {
  open: boolean;
  title: string;
  text?: string;
  children?: ReactNode;
  danger?: boolean;
  /** The name the person types back; omitted when the decision names no target. */
  confirmName?: string;
  sixDigitCode?: boolean;
  submitLabel: string;
  mode: 'totp' | 'password';
  busy: boolean;
  error: ReauthError | null;
  onClose: () => void;
  onSubmit: (input: { typedName: string; secret: string }) => void;
}

/** "HH:MM" of the end of the pause, in the reader's locale. */
export function pauseEnds(until: string, locale: string): string {
  const date = new Date(until);
  return Number.isNaN(date.getTime()) ? until : date.toLocaleTimeString(locale === 'en' ? 'en-US' : 'pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function ReauthDialog({ open, title, text, children, danger, confirmName, sixDigitCode, submitLabel, mode, busy, error, onClose, onSubmit }: ReauthDialogProps) {
  const t = useTranslations('workbench.reauth');
  const locale = useLocale();
  const ids = { title: useId(), name: useId(), nameError: useId(), secret: useId(), secretError: useId() };
  const [typedName, setTypedName] = useState('');
  const [secret, setSecret] = useState('');
  const [reveal, setReveal] = useState(false);
  const [local, setLocal] = useState<{ name?: string; secret?: string }>({});

  useEffect(() => {
    if (!open) return;
    setTypedName('');
    setSecret('');
    setReveal(false);
    setLocal({});
  }, [open]);

  const nameError = local.name ?? (error?.kind === 'typed_name' && confirmName ? t('nameMismatch', { name: confirmName }) : undefined);
  const secretError = local.secret ?? secretErrorText(error, mode, t, locale);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: { name?: string; secret?: string } = {};
    if (confirmName !== undefined && typedName.trim() !== confirmName) next.name = t('nameMismatch', { name: confirmName });
    if (sixDigitCode && mode === 'totp' && !/^\d{6}$/.test(secret)) next.secret = t('codeInvalid');
    if (!secret.trim()) next.secret = mode === 'totp' ? t('codeRequired') : t('passwordRequired');
    setLocal(next);
    if (next.name || next.secret) return;
    onSubmit({ typedName: typedName.trim(), secret });
  };

  return (
    <Dialog open={open} onClose={busy ? () => undefined : onClose} labelledBy={ids.title} className={danger ? 'border-danger/45' : 'border-primary/45'}>
      <form onSubmit={submit} noValidate data-reauth-dialog={mode}>
        <DialogTitle id={ids.title}>{title}</DialogTitle>
        {text && <DialogDescription>{text}</DialogDescription>}
        {children}

        {confirmName !== undefined ? (
          <div className="mt-4 flex flex-col gap-2">
            <label htmlFor={ids.name} className="text-[13px] font-semibold text-secondary">
              {t('nameLabel')}
            </label>
            <input
              id={ids.name}
              value={typedName}
              onChange={(event) => {
                setTypedName(event.target.value);
                setLocal((current) => ({ ...current, name: undefined }));
              }}
              placeholder={confirmName}
              maxLength={128}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? ids.nameError : undefined}
              className={fieldClass(Boolean(nameError), true)}
              data-reauth-field="name"
            />
            {nameError ? (
              <p id={ids.nameError} className="text-xs text-danger" data-reauth-error="name">
                {nameError}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-2">
          <label htmlFor={ids.secret} className="text-[13px] font-semibold text-secondary">
            {mode === 'totp' ? t('codeLabel') : t('passwordLabel')}
          </label>
          <div className="flex gap-2">
            <input
              id={ids.secret}
              value={sixDigitCode && mode === 'totp' ? secret.replace(/^(\d{3})(\d)/, '$1 $2') : secret}
              onChange={(event) => {
                setSecret(sixDigitCode && mode === 'totp' ? event.target.value.replace(/\D/g, '').slice(0, 6) : event.target.value);
                setLocal((current) => ({ ...current, secret: undefined }));
              }}
              type={mode === 'totp' || reveal ? 'text' : 'password'}
              inputMode={mode === 'totp' ? 'numeric' : undefined}
              maxLength={mode === 'totp' ? 14 : 256}
              autoComplete={mode === 'totp' ? 'one-time-code' : 'current-password'}
              aria-invalid={secretError ? true : undefined}
              aria-describedby={secretError ? ids.secretError : undefined}
              className={fieldClass(Boolean(secretError), mode === 'totp')}
              data-reauth-field="secret"
            />
            {mode === 'password' ? (
              <button
                type="button"
                onClick={() => setReveal((current) => !current)}
                aria-label={reveal ? t('hidePassword') : t('showPassword')}
                className="inline-grid min-h-10 min-w-10 place-items-center rounded-sm text-secondary hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:min-h-11 max-[899px]:min-w-11"
              >
                {reveal ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            ) : null}
          </div>
          {secretError ? (
            <p id={ids.secretError} className="text-xs text-danger" data-reauth-error={error?.kind ?? 'secret'} role="alert">
              {secretError}
            </p>
          ) : (
            <p className="text-xs text-muted">{mode === 'totp' ? t(sixDigitCode ? 'sixDigitHelp' : 'codeHelp') : t('passwordHelp')}</p>
          )}
        </div>

        <DialogFooter className="flex-wrap">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button type="submit" variant={danger ? 'danger' : 'default'} disabled={busy} className="max-[899px]:min-h-11" data-reauth-submit>
            {busy ? t('checking') : submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function secretErrorText(
  error: ReauthError | null,
  mode: 'totp' | 'password',
  t: (key: string, values?: Record<string, string | number>) => string,
  locale: string,
): string | undefined {
  if (!error) return undefined;
  if (error.kind === 'invalid') return mode === 'totp' ? t('codeInvalid') : t('passwordInvalid');
  if (error.kind === 'limited') return t('limited', { time: pauseEnds(error.until, locale) });
  if (error.kind === 'aioson_com_unavailable') return t('unavailable');
  if (error.kind === 'failed') return error.message ? t('failedWith', { message: error.message }) : t('failed');
  return undefined;
}

function fieldClass(invalid: boolean, mono: boolean): string {
  return cn(
    'min-h-10 w-full rounded-sm border bg-subtle px-3 text-sm text-fg max-[899px]:min-h-11',
    mono && 'font-mono text-[13px]',
    invalid ? 'border-danger bg-danger/[0.08]' : 'border-border-strong hover:border-border-hover',
  );
}
