'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

interface Props {
  errorStep: string;
  errorMessage: string;
  retryCount: number;
  maxRetries: number;
  sshHost?: string;
  onRetry: () => void;
  onRollback: () => void;
}

export function ErrorRecoveryCard({
  errorStep,
  errorMessage,
  retryCount,
  maxRetries,
  sshHost,
  onRetry,
  onRollback,
}: Props) {
  const t = useTranslations('wizard.recovery');
  const [copied, setCopied] = useState(false);
  const retriesExhausted = retryCount >= maxRetries;
  const sshCommand = sshHost ? `ssh aioson@${sshHost}` : null;

  const handleCopy = async () => {
    if (!sshCommand) return;
    await navigator.clipboard.writeText(sshCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4 rounded border border-danger/40 bg-danger/5 p-5">
      <div className="space-y-1">
        <p className="text-sm font-medium text-fg">
          {t('title', { step: errorStep })}
        </p>
        <p className="font-mono text-xs text-danger break-all">{errorMessage}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={onRetry}
          disabled={retriesExhausted}
          className="flex flex-col items-start gap-1 rounded border border-primary/40 p-3 text-left text-sm hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50"
          title={retriesExhausted ? t('retriesExhausted') : undefined}
        >
          <span className="font-medium">↻ {t('retry')}</span>
          <span className="text-xs text-muted">{t('retryDesc')}</span>
        </button>

        <button
          type="button"
          onClick={onRollback}
          className="flex flex-col items-start gap-1 rounded border border-danger/40 p-3 text-left text-sm hover:bg-danger/5"
        >
          <span className="font-medium">✕ {t('rollback')}</span>
          <span className="text-xs text-muted">{t('rollbackDesc')}</span>
        </button>

        {sshCommand && (
          <button
            type="button"
            onClick={handleCopy}
            className="flex flex-col items-start gap-1 rounded border border-border p-3 text-left text-sm hover:bg-card-hover"
          >
            <span className="font-medium">&gt;_ {t('ssh')}</span>
            <code className="text-xs text-muted">{sshCommand}</code>
            <span className="text-xs text-primary-ink">
              {copied ? t('copied') : t('clickToCopy')}
            </span>
          </button>
        )}
      </div>

      <p className="text-xs text-muted">
        {t('retryCounter', { current: retryCount, max: maxRetries })}
        {retriesExhausted && ` ${t('retryForced')}`}
      </p>
    </div>
  );
}
