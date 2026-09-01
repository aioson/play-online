'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldCheck, ShieldOff } from 'lucide-react';

import { Button } from '../ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card.js';
import {
  confirmTotpAction,
  disableTotpAction,
  enrollTotpAction,
} from '../../lib/totp-actions.js';

// Refoundation Phase 3 (AC-refound-05) — card Segurança das Configurações.
// Enrolar (QR) → confirmar o primeiro código → guardar os códigos de
// recuperação (exibidos uma única vez). Desligar é destrutivo para a proteção
// da conta, então confirma via modal do design system (RULE-refound-06).

type Stage = 'idle' | 'enrolling' | 'showing-codes' | 'disabling';

export interface TwoFactorCardProps {
  enabled: boolean;
  enabledAt: string | null;
}

/** Estado do enrolamento: gerar QR, confirmar o primeiro código, desligar. */
function useTwoFactorEnrollment() {
  const t = useTranslations('settings.security');
  const [stage, setStage] = useState<Stage>('idle');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return {
    stage,
    setStage,
    qrDataUrl,
    secret,
    code,
    setCode,
    recoveryCodes,
    error,
    setError,
    isPending,
    startEnroll: () => {
      setError(null);
      startTransition(async () => {
        const result = await enrollTotpAction();
        if (!result.ok) {
          setError(result.errorMessage ?? t('errors.enrollFailed'));
          return;
        }
        setQrDataUrl(result.qrDataUrl ?? null);
        setSecret(result.secret ?? null);
        setStage('enrolling');
      });
    },
    confirmEnroll: () => {
      setError(null);
      startTransition(async () => {
        const result = await confirmTotpAction(code);
        if (!result.ok) {
          setError(result.errorMessage ?? t('errors.confirmFailed'));
          return;
        }
        setRecoveryCodes(result.recoveryCodes ?? []);
        setCode('');
        setQrDataUrl(null);
        setSecret(null);
        setStage('showing-codes');
      });
    },
    confirmDisable: () => {
      setError(null);
      startTransition(async () => {
        const result = await disableTotpAction(code);
        if (!result.ok) {
          setError(result.errorMessage ?? t('errors.disableFailed'));
          return;
        }
        setCode('');
        setStage('idle');
      });
    },
  };
}

export function TwoFactorCard({ enabled, enabledAt }: TwoFactorCardProps) {
  const t = useTranslations('settings.security');
  const {
    stage,
    setStage,
    qrDataUrl,
    secret,
    code,
    setCode,
    recoveryCodes,
    error,
    setError,
    isPending,
    startEnroll,
    confirmEnroll,
    confirmDisable,
  } = useTwoFactorEnrollment();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {enabled ? (
            <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
          ) : (
            <ShieldOff className="h-4 w-4 text-muted" aria-hidden="true" />
          )}
          {t('title')}
        </CardTitle>
        <CardDescription>
          {enabled && enabledAt ? t('enabledSince', { date: enabledAt }) : t('description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        {stage === 'idle' && (
          <IdleStage
            enabled={enabled}
            isPending={isPending}
            onEnroll={startEnroll}
            onStartDisable={() => setStage('disabling')}
          />
        )}

        {stage === 'enrolling' && (
          <EnrollStage
            qrDataUrl={qrDataUrl}
            secret={secret}
            code={code}
            isPending={isPending}
            onCodeChange={setCode}
            onCancel={() => setStage('idle')}
            onConfirm={confirmEnroll}
          />
        )}

        {stage === 'showing-codes' && (
          <RecoveryCodesStage codes={recoveryCodes} onDone={() => setStage('idle')} />
        )}

        {stage === 'disabling' && (
          <DisableStage
            code={code}
            isPending={isPending}
            onCodeChange={setCode}
            onCancel={() => {
              setStage('idle');
              setCode('');
              setError(null);
            }}
            onConfirm={confirmDisable}
          />
        )}

      </CardContent>
    </Card>
  );
}

function IdleStage({
  enabled,
  isPending,
  onEnroll,
  onStartDisable,
}: {
  enabled: boolean;
  isPending: boolean;
  onEnroll: () => void;
  onStartDisable: () => void;
}) {
  const t = useTranslations('settings.security');
  if (enabled) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">{t('enabled.body')}</p>
        <Button size="sm" variant="danger" onClick={onStartDisable} disabled={isPending}>
          {t('enabled.disableCta')}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('idle.body')}</p>
      <Button size="sm" onClick={onEnroll} disabled={isPending}>
        {isPending ? t('idle.starting') : t('idle.cta')}
      </Button>
    </div>
  );
}

function EnrollStage({
  qrDataUrl,
  secret,
  code,
  isPending,
  onCodeChange,
  onCancel,
  onConfirm,
}: {
  qrDataUrl: string | null;
  secret: string | null;
  code: string;
  isPending: boolean;
  onCodeChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('settings.security');
  return (
    <div className="space-y-3">
      <p className="text-sm">{t('enroll.scan')}</p>
      {qrDataUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- data URL gerada no servidor
        <img
          src={qrDataUrl}
          alt={t('enroll.qrAlt')}
          width={220}
          height={220}
          className="rounded border border-border bg-white p-2"
        />
      )}
      {secret && (
        <p className="text-xs text-muted">
          {t('enroll.manualEntry')}{' '}
          <code className="rounded bg-muted/10 px-1 py-0.5 font-mono">{secret}</code>
        </p>
      )}
      <CodeField
        label={t('enroll.codeLabel')}
        value={code}
        onChange={onCodeChange}
        hint={t('enroll.codeHint')}
      />
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
          {t('cancel')}
        </Button>
        <Button size="sm" onClick={onConfirm} disabled={isPending || code.trim() === ''}>
          {isPending ? t('enroll.confirming') : t('enroll.confirmCta')}
        </Button>
      </div>
    </div>
  );
}

function RecoveryCodesStage({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('settings.security');
  return (
    <div className="space-y-3">
      <p className="rounded-sm border border-success/30 bg-success/5 p-3 text-sm">
        {t('codes.enabled')}
      </p>
      <p className="text-sm font-medium">{t('codes.title')}</p>
      <p className="text-sm text-muted">{t('codes.body')}</p>
      <ul className="grid grid-cols-2 gap-2 rounded border border-border bg-bg p-3 font-mono text-sm">
        {codes.map((recoveryCode) => (
          <li key={recoveryCode}>{recoveryCode}</li>
        ))}
      </ul>
      <Button size="sm" variant="outline" onClick={onDone}>
        {t('codes.savedCta')}
      </Button>
    </div>
  );
}

function DisableStage({
  code,
  isPending,
  onCodeChange,
  onCancel,
  onConfirm,
}: {
  code: string;
  isPending: boolean;
  onCodeChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('settings.security');
  return (
    <div className="rounded border border-danger/40 bg-danger/5 p-4" role="dialog" aria-modal="false">
      <h3 className="text-sm font-semibold">{t('disable.title')}</h3>
      <p className="mt-1 text-sm text-muted">{t('disable.consequence')}</p>
      <div className="mt-3">
        <CodeField
          label={t('disable.codeLabel')}
          value={code}
          onChange={onCodeChange}
          hint={t('disable.codeHint')}
        />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
          {t('cancel')}
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={onConfirm}
          disabled={isPending || code.trim() === ''}
        >
          {isPending ? t('disable.disabling') : t('disable.confirmCta')}
        </Button>
      </div>
    </div>
  );
}

function CodeField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={14}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full max-w-xs rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={label}
      />
      <span className="mt-1 block text-xs text-muted">{hint}</span>
    </label>
  );
}
