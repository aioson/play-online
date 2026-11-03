'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Download, Eye, EyeOff, Layers } from 'lucide-react';

import { dbServerJobAction } from '../../../lib/db-server-actions.js';
import { installWizardServerAction, type WizardRedisPlan, type WizardRedisPlanKind, type WizardRedisServerKey } from '../../../lib/wizard-actions.js';
import { Button } from '../../ui/button.js';
import { ServerInstallProgress } from '../services/ServerInstallProgress.js';
import { installStateOf, type ServerInstallState } from './install-state.js';
import { StepBanner } from './StepBanner.js';

// bancos-gerenciados (CAP-bgr-redis-app, AC-bgr-30, AC-bgr-45, BR-bgr-08,
// BR-bgr-22) — the Redis block of the "Banco de dados" step. A build whose
// `.env.example` declares REDIS_URL or PROJECT_*_REDIS_URL gets its own user
// on the cache and queue servers, limited to `{slug}:*`, and the four
// variables of the desktop. A missing server installs here, one after the
// other, with "Continuar" off until both are up; a queue at 85% of its cap or
// more warns. Where the Play cannot install servers (the release image, a VPS
// from before the helper) the block asks for an external Redis URL — masked,
// never autocompleted, its shape checked next to the field.

export const APP_REDIS_VARIABLES = ['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX'] as const;

const REDIS_URL_KEY = /^(REDIS_URL|PROJECT_[A-Z0-9_]*REDIS_URL)$/;
const EXTERNAL_URL = /^rediss?:\/\/([^:@\s/]+):([^@\s/]+)@([^:/?#\s]+)(?::(\d{1,5}))?\/?(\d{0,2})$/;
const MAX_REDIS_URL = 512;
/** BR-bgr-08: the step warns from this queue usage on. */
export const QUEUE_WARNING_PERCENT = 85;

/** A variable the Play writes for an app with Redis — the Envs form never shows it (the core's `isRedisVariable`). */
export function isRedisVariable(key: string): boolean {
  return REDIS_URL_KEY.test(key) || key === 'PROJECT_REDIS_KEY_PREFIX';
}

/** AC-bgr-45: `redis://usuário:senha@host:porta` — the same shape the core checks again. */
export function redisUrlProblem(value: string): 'empty' | 'format' | null {
  const trimmed = value.trim();
  if (!trimmed) return 'empty';
  const match = EXTERNAL_URL.exec(trimmed);
  if (!match) return 'format';
  const port = match[4] ? Number(match[4]) : 6379;
  return port >= 1 && port <= 65_535 ? null : 'format';
}

/** The host of a well-formed URL — what the Review names, never the URL. */
export function redisHostOf(value: string): string | null {
  return redisUrlProblem(value) === null ? (EXTERNAL_URL.exec(value.trim())?.[3] ?? null) : null;
}

/** "Continuar" for the Redis part: managed at once; an install once both servers are up; external with a well-formed URL. */
export function redisCanContinue(plan: WizardRedisPlanKind | null, url: string): boolean {
  if (plan === null || plan === 'managed') return true;
  if (plan === 'install') return false;
  return redisUrlProblem(url) === null;
}

export interface RedisStepState {
  plan: WizardRedisPlanKind | null;
  missing: WizardRedisServerKey[];
  installing: WizardRedisServerKey | null;
  install: ServerInstallState;
  busy: boolean;
  error: string | null;
  url: string;
  setUrl: (value: string) => void;
  startInstall: () => void;
  canContinue: boolean;
}

/**
 * The block's state: the install of the missing servers, one at a time (the
 * helper runs one operation per server, and both share the package), each job
 * read every 1.5 s (RULE-bgr-23); then the plan is the managed one. After a
 * reload it starts from the install already running (QA-BGR-F2).
 */
export function useRedisStep(sessionId: string, redis: WizardRedisPlan | null | undefined, refused: string): RedisStepState {
  const resumed = redis?.plan === 'install' ? (redis.installJob ?? null) : null;
  const [plan, setPlan] = useState<WizardRedisPlanKind | null>(redis?.plan ?? null);
  const [missing, setMissing] = useState<WizardRedisServerKey[]>(redis?.missing ?? []);
  const [installing, setInstalling] = useState<WizardRedisServerKey | null>(resumed ? (resumed.serverKey as WizardRedisServerKey) : null);
  const [install, setInstall] = useState<ServerInstallState>(resumed ? installStateOf(resumed) : { kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState('');

  const runningJob = install.kind === 'running' ? install.job.id : null;
  useEffect(() => {
    if (!runningJob) return;
    const timer = setInterval(async () => {
      const answer = await dbServerJobAction(runningJob);
      if (answer.ok) setInstall(installStateOf(answer.job));
    }, 1_500);
    return () => clearInterval(timer);
  }, [runningJob]);

  const startInstall = async (key: WizardRedisServerKey) => {
    setBusy(true);
    setError(null);
    setInstalling(key);
    const answer = await installWizardServerAction(sessionId, key);
    setBusy(false);
    if (answer.ok) setInstall(installStateOf(answer.job));
    else setError(refused);
  };

  // One server up: the next one, or the plan is the managed one.
  useEffect(() => {
    if (install.kind !== 'done' || !installing) return;
    const rest = missing.filter((key) => key !== installing);
    setMissing(rest);
    if (rest[0]) void startInstall(rest[0]);
    else {
      setInstalling(null);
      setPlan('managed');
    }
  }, [install.kind]); // eslint-disable-line react-hooks/exhaustive-deps -- once per finished job

  return {
    plan,
    missing,
    installing,
    install,
    busy,
    error,
    url,
    setUrl,
    startInstall: () => {
      const next = installing ?? missing[0];
      if (next) void startInstall(next);
    },
    canContinue: redisCanContinue(plan, url),
  };
}

export interface RedisBlockProps {
  plan: WizardRedisPlanKind;
  username: string;
  prefix: string;
  missing?: WizardRedisServerKey[];
  reason?: 'image' | 'helper_missing';
  queueUsage?: number;
  /** The server being installed now. */
  installing?: WizardRedisServerKey | null;
  install?: ServerInstallState;
  busy?: boolean;
  error?: string | null;
  url?: string;
  onUrlChange?: (value: string) => void;
  onInstall?: () => void;
  isPending?: boolean;
}

export function RedisBlock({
  plan,
  username,
  prefix,
  missing = [],
  reason,
  queueUsage,
  installing = null,
  install = { kind: 'idle' },
  busy = false,
  error = null,
  url = '',
  onUrlChange,
  onInstall,
  isPending = false,
}: RedisBlockProps) {
  const t = useTranslations('wizard.redis');
  const serverLabel = (key: WizardRedisServerKey) => t(`servers.${key}`);
  const missingNames = missing.map(serverLabel).join(t('and'));

  return (
    <div className="space-y-3 border-t border-border pt-4" data-redis-block data-redis-plan={plan} data-redis-install={install.kind}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Layers className="h-4 w-4 text-primary-ink" aria-hidden="true" />
          {t('title')}
        </h3>
        <span className="rounded-full border border-product/40 px-2 py-0.5 text-xs text-product">{t('declared')}</span>
      </div>

      {plan === 'managed' && (
        <>
          <p className="text-sm" data-redis-summary="managed">
            {t.rich('managedBody', {
              user: username,
              prefix,
              code: (chunks) => <code className="whitespace-nowrap font-mono text-[13px]">{chunks}</code>,
            })}
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label={t('variablesLabel')} data-redis-variables>
            {APP_REDIS_VARIABLES.map((name) => (
              <li key={name}>
                <code className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-xs">{name}</code>
              </li>
            ))}
          </ul>
          {queueUsage !== undefined && queueUsage >= QUEUE_WARNING_PERCENT && (
            <StepBanner tone="aviso" state="warning" title={t('queueWarningTitle', { percent: queueUsage })} body={t('queueWarningBody')}>
              <Link href="/services" className="text-sm font-medium text-primary-ink underline-offset-2 hover:underline" data-redis-action="see-services">
                {t('seeServices')}
              </Link>
            </StepBanner>
          )}
        </>
      )}

      {plan === 'install' && (
        <div className="space-y-3" data-redis-summary="install">
          {install.kind === 'idle' && (
            <>
              <StepBanner tone="aviso" title={t('missingTitle', { servers: missingNames })} body={t('missingBody', { user: username, prefix })} />
              <Button size="sm" onClick={onInstall} disabled={busy || isPending} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="install-server">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('installCta')}
              </Button>
            </>
          )}
          {install.kind === 'running' && installing && (
            <StepBanner tone="produto" state="loading" title={t('runningTitle', { server: serverLabel(installing) })} body={t('runningBody')} />
          )}
          {install.kind === 'failed' && installing && (
            <StepBanner tone="perigo" state="error" title={t('failedTitle', { server: serverLabel(installing) })} body={t('failedBody')} />
          )}
          {install.kind !== 'idle' && installing && (
            <div className="rounded-md border border-border">
              <ServerInstallProgress job={install.job} engine={serverLabel(installing)} version={null} busy={busy} onRetry={() => onInstall?.()} />
            </div>
          )}
        </div>
      )}

      {plan === 'external' && (
        <div className="space-y-3" data-redis-summary="external" data-redis-reason={reason ?? 'image'}>
          <StepBanner tone="aviso" title={t(`reason.${reason ?? 'image'}`)} body={t('externalBody', { prefix })} />
          <RedisUrlField value={url} onChange={onUrlChange ?? (() => undefined)} disabled={isPending} />
        </div>
      )}

      {error && (
        <p className="text-sm text-danger" role="alert" data-redis-error>
          {error}
        </p>
      )}
    </div>
  );
}

/** AC-bgr-45 — the external URL: masked with a reveal, never autocompleted, its shape checked on leaving the field. */
export function RedisUrlField({ value, onChange, disabled = false }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const t = useTranslations('wizard.redis');
  const tWizard = useTranslations('wizard');
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const [revealed, setRevealed] = useState(false);
  const [checked, setChecked] = useState(false);
  const problem = checked ? redisUrlProblem(value) : null;
  const shown = problem === 'format' ? problem : null;

  return (
    <div className="space-y-1.5" data-redis-url-field data-state={shown ? 'invalid' : 'idle'}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          {t('urlLabel')}
        </label>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="text-muted hover:text-fg"
          aria-label={revealed ? tWizard('envs.hide') : tWizard('envs.reveal')}
          aria-controls={inputId}
        >
          {revealed ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      <input
        id={inputId}
        type={revealed ? 'text' : 'password'}
        inputMode="url"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAX_REDIS_URL}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setChecked(value.trim().length > 0)}
        placeholder="redis://usuario:senha@host:6379"
        aria-invalid={shown !== null}
        aria-describedby={shown ? `${helpId} ${errorId}` : helpId}
        className={`block w-full rounded border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${shown ? 'border-danger' : 'border-border'}`}
      />
      <p id={helpId} className="text-xs text-muted">
        {t('urlHelp')}
      </p>
      {shown && (
        <p id={errorId} className="text-sm text-danger" data-redis-url-error>
          {t('urlInvalid')}
        </p>
      )}
    </div>
  );
}
