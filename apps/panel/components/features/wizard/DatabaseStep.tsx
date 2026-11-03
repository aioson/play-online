'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Database, Download } from 'lucide-react';

import { dbServerJobAction, type JobViewModel } from '../../../lib/db-server-actions.js';
import { chooseWizardDatabaseAction, installWizardServerAction, testWizardDatabaseConnection, type WizardRedisPlan } from '../../../lib/wizard-actions.js';
import { Button } from '../../ui/button.js';
import { ServerInstallProgress } from '../services/ServerInstallProgress.js';
import { DatabaseConnectionField, useConnectionTest } from './DatabaseConnectionField.js';
import { installStateOf, type ServerInstallState } from './install-state.js';
import { RedisBlock, isRedisVariable, redisHostOf, useRedisStep } from './RedisBlock.js';
import { StepBanner as Banner } from './StepBanner.js';

export { installStateOf, type ServerInstallState } from './install-state.js';

// banco-do-app (CAP-bda-wizard-step, AC-bda-01, AC-bda-05) — the "Banco de
// dados" step of the Catalog wizard. In the common case there is nothing to
// decide: the step says a new database will be created on the Play's server
// and names the engine. When the Play cannot serve the app, the step says why
// and asks for an external connection instead (RULE-bda-08).
//
// bancos-gerenciados (CAP-bgr-assistente-instala, AC-bgr-26, AC-bgr-27,
// AC-bgr-29) — the server of the app's engine: a new database on the server
// the Play installed, or, when it is missing on a VPS with the helper,
// "Instalar <motor> e continuar" with the install's progress and "Continuar"
// off until it ends. A failed install says why, with "Tentar de novo" and
// "Usar uma conexão externa"; the owner may also prefer an external database
// up front and come back. Leaving the wizard never cancels the install.
//
// CAP-bgr-redis-app (AC-bgr-30, AC-bgr-45): the step also holds the app's
// Redis (`RedisBlock`), so a build with Redis and no database has it too;
// "Continuar" waits for both parts.
//
// QA-BGR-F2 (AC-bgr-21): a reload on the step prepares again, and the core
// hands back the server's install already running — the step follows it from
// where it is instead of offering it anew.

export type DatabaseStepPlan = 'play_server' | 'managed_server' | 'install_server' | 'external';
export type DatabaseStepReason = 'no_privilege' | 'legacy_postgres_role' | 'image' | 'helper_missing' | 'chosen' | 'install_failed';

const ENGINES = new Set(['mariadb', 'mysql', 'postgresql']);

/** The i18n key of an engine; anything unknown reads as "motor não informado". */
export function engineKey(engine: string | null | undefined): 'mariadb' | 'mysql' | 'postgresql' | 'unknown' {
  return engine && ENGINES.has(engine) ? (engine as 'mariadb' | 'mysql' | 'postgresql') : 'unknown';
}

/**
 * The Envs form of a build: with a database planned, `DATABASE_URL` is the
 * Play's to write, so it is neither shown nor sent (AC-bda-01). Without one,
 * the fields are the ones of today (AC-bda-02). With a Redis planned, the
 * four Redis variables (and any PROJECT_*_REDIS_URL) are the Play's too
 * (AC-bgr-30).
 */
export function envFieldsForForm<T extends { key: string }>(fields: T[], plan: string | null | undefined, redisPlan?: string | null): T[] {
  return fields.filter((field) => !(plan && field.key === 'DATABASE_URL') && !(redisPlan && isRedisVariable(field.key)));
}

/** What the owner leaves the step with: nothing (the Play creates it) or the tested connection. */
export type DatabaseStepOutcome = { url: string; host: string } | null;

/** The external Redis the owner leaves the step with (AC-bgr-45), or nothing. */
export type RedisStepOutcome = { url: string; host: string } | null;

/** The plan as the step and the Review read it after the owner's choices. */
export interface DatabaseStepPlanChange {
  plan: DatabaseStepPlan;
  databaseEngine?: string | null;
  databaseName?: string;
  serverKey?: 'postgresql' | 'mysql';
}

/** "Continuar": the Play's server or an installed one at once; an install once it ended well; an external plan once tested; no database, nothing to wait for. */
export function databaseCanContinue(plan: DatabaseStepPlan | null, install: ServerInstallState, tested: boolean): boolean {
  if (plan === null || plan === 'play_server' || plan === 'managed_server') return true;
  if (plan === 'install_server') return install.kind === 'done';
  return tested;
}

/**
 * The wizard's step with its state: on the external plan, the connection field
 * and the server test, and "Continuar" only after a test of what is in the
 * field passed (RULE-bda-05 — the core tests it again anyway); on a server
 * install, the job followed until it ends.
 */
export function WizardDatabaseStep({
  sessionId,
  appEngine,
  installJob,
  redis,
  onNext,
  onPlanChange,
  ...step
}: Omit<DatabaseStepProps, 'onNext' | 'children' | 'canContinue' | 'databaseReady' | 'install' | 'busy' | 'onInstall' | 'onChooseExternal' | 'onBackToPlay' | 'actionError' | 'redisBlock' | 'redisWaiting'> & {
  sessionId: string;
  appEngine: string | null;
  /** The server's install already running, from the prepare of this mount. */
  installJob?: JobViewModel | null;
  /** bancos-gerenciados (IF-bgr-10): the app's Redis, when the build declares it. */
  redis?: WizardRedisPlan | null;
  onNext: (outcome: DatabaseStepOutcome, redis: RedisStepOutcome) => void;
  onPlanChange?: (change: DatabaseStepPlanChange) => void;
}) {
  const t = useTranslations('wizard');
  const connection = useConnectionTest((url) => testWizardDatabaseConnection(sessionId, url));
  const tested = connection.state.kind === 'ok' ? connection.state : null;
  const redisStep = useRedisStep(sessionId, redis, t('redis.refused'));
  const [plan, setPlan] = useState<DatabaseStepPlan | null>(step.plan);
  const [reason, setReason] = useState<DatabaseStepReason | undefined>(step.reason);
  const [details, setDetails] = useState({ databaseEngine: step.databaseEngine ?? null, databaseName: step.databaseName });
  const [install, setInstall] = useState<ServerInstallState>(installJob ? installStateOf(installJob) : { kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // RULE-bgr-23: the install runs on the server; the step reads it every 1.5 s.
  const runningJob = install.kind === 'running' ? install.job.id : null;
  useEffect(() => {
    if (!runningJob) return;
    const timer = setInterval(async () => {
      const answer = await dbServerJobAction(runningJob);
      if (answer.ok) setInstall(installStateOf(answer.job));
    }, 1_500);
    return () => clearInterval(timer);
  }, [runningJob]);

  // Once installed, the Review names the server the Play installed.
  useEffect(() => {
    if (install.kind === 'done') onPlanChange?.({ plan: 'managed_server', databaseEngine: details.databaseEngine, ...(details.databaseName ? { databaseName: details.databaseName } : {}) });
  }, [install.kind]); // eslint-disable-line react-hooks/exhaustive-deps -- report the change once

  const startInstall = async () => {
    setBusy(true);
    setActionError(null);
    const answer = await installWizardServerAction(sessionId);
    setBusy(false);
    if (answer.ok) setInstall(installStateOf(answer.job));
    else setActionError(t('database.install.refused'));
  };

  const choose = async (choice: 'external' | 'server', why?: DatabaseStepReason) => {
    setBusy(true);
    setActionError(null);
    const answer = await chooseWizardDatabaseAction(sessionId, choice);
    setBusy(false);
    if (!answer.ok) return setActionError(t('database.install.refused'));
    setPlan(answer.plan);
    setReason(choice === 'external' ? why : undefined);
    setDetails({ databaseEngine: answer.databaseEngine, databaseName: answer.databaseName });
    setInstall(answer.installJob ? installStateOf(answer.installJob) : { kind: 'idle' });
    onPlanChange?.({ plan: answer.plan, databaseEngine: answer.databaseEngine, ...(answer.databaseName ? { databaseName: answer.databaseName } : {}), ...(answer.serverKey ? { serverKey: answer.serverKey } : {}) });
  };

  return (
    <DatabaseStep
      {...step}
      appEngine={appEngine}
      plan={plan}
      {...(reason ? { reason } : {})}
      databaseEngine={details.databaseEngine}
      {...(details.databaseName ? { databaseName: details.databaseName } : {})}
      install={install}
      busy={busy}
      actionError={actionError}
      onInstall={() => void startInstall()}
      onChooseExternal={(why) => void choose('external', why)}
      onBackToPlay={() => void choose('server')}
      databaseReady={databaseCanContinue(plan, install, tested !== null)}
      canContinue={databaseCanContinue(plan, install, tested !== null) && redisStep.canContinue}
      redisWaiting={redisStep.plan === 'install' ? 'install' : redisStep.plan === 'external' && !redisStep.canContinue ? 'url' : null}
      redisBlock={
        redis && redisStep.plan && redis.username && redis.prefix ? (
          <RedisBlock
            plan={redisStep.plan}
            username={redis.username}
            prefix={redis.prefix}
            missing={redisStep.missing}
            {...(redis.reason ? { reason: redis.reason } : {})}
            {...(redis.queueUsage !== undefined ? { queueUsage: redis.queueUsage } : {})}
            installing={redisStep.installing}
            install={redisStep.install}
            busy={redisStep.busy}
            error={redisStep.error}
            url={redisStep.url}
            onUrlChange={redisStep.setUrl}
            onInstall={redisStep.startInstall}
            isPending={step.isPending}
          />
        ) : null
      }
      onNext={() =>
        onNext(
          plan === 'external' && tested ? { url: connection.value.trim(), host: tested.host } : null,
          redisStep.plan === 'external' ? { url: redisStep.url.trim(), host: redisHostOf(redisStep.url) ?? '' } : null,
        )
      }
    >
      {plan === 'external' && (
        <DatabaseConnectionField
          value={connection.value}
          onChange={connection.setValue}
          state={connection.state}
          onTest={connection.test}
          onInvalid={connection.markInvalid}
          appEngine={appEngine}
          disabled={step.isPending}
        />
      )}
    </DatabaseStep>
  );
}

export interface DatabaseStepProps {
  /** `null`: the build has no database, only Redis (the step holds its block alone). */
  plan: DatabaseStepPlan | null;
  /** The engine of the Play's own database server. */
  serverEngine: string | null;
  /** The engine of the database the app gets (the server the Play installs or installed). */
  databaseEngine?: string | null;
  /** The database the app gets, when the Play creates it. */
  databaseName?: string;
  /** The app's engine, as its build says it (BR-bgr-07: a MySQL app may get the MariaDB the distribution brings). */
  appEngine?: string | null;
  reason?: DatabaseStepReason;
  install?: ServerInstallState;
  busy?: boolean;
  actionError?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onNext: () => void;
  onInstall?: () => void;
  onChooseExternal?: (reason: DatabaseStepReason) => void;
  onBackToPlay?: () => void;
  /** The external connection field (Phase 2), rendered under the reason. */
  children?: React.ReactNode;
  /** Whether "Continuar" may be pressed — the external plan needs a tested connection, an install needs to end. */
  canContinue?: boolean;
  /**
   * Whether the database part alone is ready (its install ended, its
   * connection tested): the footer names what still waits — the database
   * first, then the Redis. Defaults to ready for a plan with nothing to wait
   * for, otherwise to `canContinue`.
   */
  databaseReady?: boolean;
  /** bancos-gerenciados: the Redis block (`RedisBlock`), under the database part. */
  redisBlock?: React.ReactNode;
  /** What the Redis part still waits for, named next to "Continuar". */
  redisWaiting?: 'install' | 'url' | null;
}

export function DatabaseStep({
  plan,
  serverEngine,
  databaseEngine,
  databaseName,
  appEngine,
  reason,
  install = { kind: 'idle' },
  busy = false,
  actionError,
  isPending,
  onCancel,
  onNext,
  onInstall,
  onChooseExternal,
  onBackToPlay,
  children,
  canContinue = plan === null || plan === 'play_server' || plan === 'managed_server',
  redisBlock = null,
  redisWaiting = null,
  databaseReady = plan === null || plan === 'play_server' || plan === 'managed_server' || canContinue,
}: DatabaseStepProps) {
  const t = useTranslations('wizard');
  const tCommon = useTranslations('common');
  const engine = t(`database.engines.${engineKey(serverEngine)}`);
  const target = t(`database.engines.${engineKey(databaseEngine ?? serverEngine)}`);
  const newOnServer = (
    <Banner
      tone="vivo"
      state="success"
      title={t('database.managed.title', { engine: target })}
      body={databaseName ? t('database.managed.body', { database: databaseName }) : t('database.managed.bodyUnnamed')}
    />
  );

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-5" data-step="database" data-database-plan={plan ?? 'none'} data-database-install={install.kind}>
      {plan === null ? (
        <h2 className="text-base font-semibold">{t('database.title')}</h2>
      ) : plan === 'play_server' ? (
        <div>
          <h2 className="text-base font-semibold">{t('database.title')}</h2>
          <p className="mt-2 flex items-start gap-2 text-sm" data-database-summary="play_server">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden="true" />
            <span>{t('database.playServerBody', { engine })}</span>
          </p>
          <p className="mt-2 text-sm text-muted">{t('database.playServerDetail')}</p>
        </div>
      ) : plan === 'managed_server' ? (
        <div className="space-y-3" data-database-summary="managed_server">
          <h2 className="text-base font-semibold">{t('database.title')}</h2>
          {newOnServer}
        </div>
      ) : plan === 'install_server' ? (
        <div className="space-y-3" data-database-summary="install_server">
          <h2 className="text-base font-semibold">{t('database.title')}</h2>
          {install.kind === 'idle' && (
            <>
              <Banner
                tone="aviso"
                title={
                  appEngine === 'mysql' && databaseEngine === 'mariadb'
                    ? t('database.install.missingTitleDistro', { engine: target })
                    : t('database.install.missingTitle', { engine: target })
                }
                body={t('database.install.missingBody')}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={onInstall} disabled={busy || isPending} className="gap-1.5 max-[899px]:min-h-11" data-database-action="install-server">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('database.install.cta', { engine: target })}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onChooseExternal?.('chosen')} disabled={busy || isPending} className="max-[899px]:min-h-11" data-database-action="prefer-external">
                  {t('database.install.preferExternal')}
                </Button>
              </div>
              <p className="text-xs text-muted">{t('database.install.keeps', { engine: target })}</p>
            </>
          )}
          {install.kind === 'running' && (
            <Banner tone="produto" state="loading" title={t('database.install.runningTitle', { engine: target })} body={t('database.install.runningBody')} />
          )}
          {install.kind === 'failed' && (
            <Banner tone="perigo" state="error" title={t('database.install.failedTitle', { engine: target })} body={t('database.install.failedBody')}>
              <Button size="sm" variant="secondary" onClick={() => onChooseExternal?.('install_failed')} disabled={busy || isPending} className="max-[899px]:min-h-11" data-database-action="use-external">
                {t('database.install.useExternal')}
              </Button>
            </Banner>
          )}
          {install.kind === 'done' && newOnServer}
          {install.kind !== 'idle' && (
            <div className="rounded-md border border-border">
              <ServerInstallProgress job={install.job} engine={target} version={null} busy={busy} onRetry={() => onInstall?.()} />
            </div>
          )}
        </div>
      ) : (
        <div>
          <h2 className="text-base font-semibold">{t('database.externalTitle')}</h2>
          <p className="mt-2 text-sm" data-database-reason={reason ?? 'no_privilege'}>
            {t(`database.reason.${reason ?? 'no_privilege'}`, { server: engine, engine: target })}
          </p>
          {(reason === 'chosen' || reason === 'install_failed') && onBackToPlay && (
            <Button size="sm" variant="ghost" onClick={onBackToPlay} disabled={busy || isPending} className="mt-2 max-[899px]:min-h-11" data-database-action="back-to-play">
              {t('database.install.backToPlay')}
            </Button>
          )}
          {children}
        </div>
      )}

      {redisBlock}

      {actionError && (
        <p className="text-sm text-danger" role="alert" data-database-error>
          {actionError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {plan === 'external' && !databaseReady && (
          <p className="mr-auto text-xs text-muted" data-database-needs-test>
            {t('database.external.needsTest')}
          </p>
        )}
        {plan === 'install_server' && !databaseReady && (
          <p className="mr-auto text-xs text-muted" data-database-needs-install>
            {t('database.install.needsInstall', { engine: target })}
          </p>
        )}
        {redisWaiting && databaseReady && (
          <p className="mr-auto text-xs text-muted" data-redis-needs={redisWaiting}>
            {t(redisWaiting === 'install' ? 'redis.needsInstall' : 'redis.needsUrl')}
          </p>
        )}
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
          {tCommon('cancel')}
        </Button>
        <Button size="sm" onClick={onNext} disabled={isPending || !canContinue} data-database-action="next">
          {t('next')}
        </Button>
      </div>
    </section>
  );
}
