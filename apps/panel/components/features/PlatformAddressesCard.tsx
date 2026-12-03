'use client';

import { useId, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Globe, KeyRound, Trash2 } from 'lucide-react';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import { validateSiteHost, type SiteHostInvalidReason } from '../../lib/host-format.js';
import {
  clearPlatformAddressAction,
  setPlatformAddressAction,
  type PlatformAddressErrorCode,
  type PlatformAddressKind,
  type PlatformAddressView,
  type PlatformAddressesState,
} from '../../lib/platform-address-actions.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37, RULE-pdvb-15, F8) —
// the addresses of the platform. Nothing of the platform takes a domain before
// the person asks: the Auth is born when its address is chosen here and keeps
// answering with the panel closed; the portal only exists with an address.
// Removing one confirms through the design-system modal
// (`status-change-confirmation`); the field says what is wrong beside it
// (`form-fields-masks-and-validation`).

/** The i18n keys of `settings.platformAddresses` this card reads (the test checks both locales). */
export const PLATFORM_ADDRESSES_CARD_KEYS = [
  'title',
  'description',
  'auth.label',
  'auth.explain',
  'auth.placeholder',
  'auth.starting',
  'portal.label',
  'portal.explain',
  'portal.placeholder',
  'portal.starting',
  'formatHint',
  'none',
  'state.running',
  'state.stopped',
  'state.tls',
  'state.tlsPending',
  'save',
  'change',
  'remove',
  'removing',
  'removeTitle',
  'removeConsequence.auth',
  'removeConsequence.portal',
  'invalid.empty',
  'invalid.format',
  'invalid.localhost',
  'invalid.ip',
  'errors.host_invalid',
  'errors.host_in_use',
  'errors.image_missing',
  'errors.start_failed',
  'errors.unavailable',
  'errors.unknown',
] as const;

export interface PlatformAddressesCardProps {
  state: PlatformAddressesState;
}

export function PlatformAddressesCard({ state }: PlatformAddressesCardProps) {
  const t = useTranslations('settings.platformAddresses');
  if (!state.available) return null;

  return (
    <Card id="platform-addresses">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Globe className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <PlatformAddressRow kind="auth" view={state.auth} />
        <PlatformAddressRow kind="portal" view={state.portal} />
      </CardContent>
    </Card>
  );
}

type FieldError =
  | { source: 'format'; reason: SiteHostInvalidReason }
  | { source: 'core'; code: PlatformAddressErrorCode; host: string };

function PlatformAddressRow({ kind, view }: { kind: PlatformAddressKind; view: PlatformAddressView }) {
  const t = useTranslations('settings.platformAddresses');
  const tCommon = useTranslations('common');
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const titleId = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<FieldError | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removeFailed, setRemoveFailed] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [removing, startRemove] = useTransition();

  const checkFormat = (): string | null => {
    const result = validateSiteHost(value);
    if (!result.ok) {
      setError({ source: 'format', reason: result.reason });
      return null;
    }
    setError(null);
    return result.host;
  };

  const save = () => {
    const host = checkFormat();
    if (!host) return;
    startSave(async () => {
      const result = await setPlatformAddressAction(kind, host);
      if (!result.ok) {
        setError({ source: 'core', code: result.code, host });
        return;
      }
      setValue('');
    });
  };

  const remove = () => {
    if (removing) return;
    setRemoveFailed(null);
    startRemove(async () => {
      const result = await clearPlatformAddressAction(kind);
      if (result.ok) setConfirmOpen(false);
      else setRemoveFailed(t(`errors.${result.code}`, { host: view.host ?? '' }));
    });
  };

  const errorText = error
    ? error.source === 'format'
      ? t(`invalid.${error.reason}`)
      : t(`errors.${error.code}`, { host: error.host })
    : null;

  return (
    <section className="space-y-2" aria-labelledby={`${inputId}-label`}>
      <div className="flex items-start gap-2">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <div className="space-y-0.5">
          <h3 id={`${inputId}-label`} className="text-sm font-semibold">{t(`${kind}.label`)}</h3>
          <p className="text-xs text-muted">{t(`${kind}.explain`)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-6 text-sm" data-platform-address={kind}>
        {view.host ? (
          <>
            <span className="font-mono">{view.host}</span>
            <span className={view.running ? 'text-success' : 'text-warning'}>
              · {view.running ? t('state.running') : t('state.stopped')}
            </span>
            <span className="text-muted">· {view.tls ? t('state.tls') : t('state.tlsPending')}</span>
            <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(true)} disabled={saving || removing}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('remove')}
            </Button>
          </>
        ) : (
          <span className="text-muted">{t('none')}</span>
        )}
      </div>

      <form
        className="space-y-1 pl-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label htmlFor={inputId} className="sr-only">{t(`${kind}.label`)}</label>
        <div className="flex flex-wrap gap-2">
          <input
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={253}
            value={value}
            disabled={saving}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
            onBlur={() => {
              if (value.trim() !== '') checkFormat();
            }}
            placeholder={t(`${kind}.placeholder`)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${hintId} ${errorId}` : hintId}
            className="block min-w-[16rem] flex-1 rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-[invalid=true]:border-danger"
          />
          <Button type="submit" size="sm" disabled={saving || value.trim() === ''}>
            {view.host ? t('change') : t('save')}
          </Button>
        </div>
        <p id={hintId} className="text-xs text-muted">{t('formatHint', { example: t(`${kind}.placeholder`) })}</p>
        {errorText && (
          <p id={errorId} className="text-xs text-danger" role="alert">{errorText}</p>
        )}
        {saving && (
          <p className="text-xs text-muted" role="status" aria-live="polite">{t(`${kind}.starting`)}</p>
        )}
      </form>

      {view.host && (
        <Dialog open={confirmOpen} onClose={() => { if (!removing) setConfirmOpen(false); }} labelledBy={titleId}>
          <DialogTitle id={titleId}>{t('removeTitle', { host: view.host })}</DialogTitle>
          <DialogDescription>{t(`removeConsequence.${kind}`)}</DialogDescription>
          {removeFailed && <p className="mt-3 text-sm text-danger" role="alert">{removeFailed}</p>}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)} disabled={removing}>
              {tCommon('cancel')}
            </Button>
            <Button variant="danger" size="sm" onClick={remove} disabled={removing}>
              {removing ? t('removing') : t('remove')}
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </section>
  );
}
