'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Eye, EyeOff } from 'lucide-react';

import { Button } from '../../ui/button.js';
import { WizardDatabaseStep, engineKey, envFieldsForForm, type DatabaseStepPlan, type DatabaseStepPlanChange } from './DatabaseStep.js';
import { WizardStepper, type WizardStepId } from './WizardStepper.js';
import { useWizardSession, type PreparedBuild } from './useWizardSession.js';
import type { EntitlementDeniedState, WizardAuthBindingFailure } from '../../../lib/wizard-actions.js';

// Refoundation Phase 1 (AC-refound-02, AC-refound-07) — os steps do wizard do
// Catálogo sobre as actions e o state machine já existentes:
//   url → envs → (auth) → review → installing (SSE em /install/stream)
// O hostname é opcional aqui: a validação de propagação DNS pertence ao guia
// de domínio (Fase 2). Os envs coletados são cifrados core-side antes de
// tocarem o banco.
//
// auth-servico-embarcado Phase 3 (AC-ase-10, AC-ase-11, AC-ase-13) — o step
// de auth virou o "vínculo com o Auth": app sem `requires_auth_embedded`
// passa por ele (cria o vínculo e injeta os VITE_* nos envs); app embedded
// pula o step e mantém o contrato da Phase 6 (RULE-ase-06). A falha do
// vínculo aparece com a causa e um "Tentar de novo" que refaz só o vínculo.
//
// banco-do-app (CAP-bda-wizard-step, AC-bda-01) — um build que precisa de
// banco ganha o step "Banco de dados" entre Envs e Auth; o `DATABASE_URL` sai
// do formulário de Envs porque quem o escreve é o Play, e a Revisão diz de
// onde o banco vem.

type EnvField = PreparedBuild['envFields'][number];

export interface InstallWizardFlowProps {
  sessionId: string;
  appSlug: string;
  version: string;
  initialStep: WizardStepId;
  requiresAuthEmbedded: boolean;
  initialHostname: string | null;
  /** banco-do-app: the plan the session already holds (a reload past Envs). */
  initialDatabasePlan?: string | null;
  initialDatabaseEngine?: string | null;
  /** The host of the external connection the session already tested. */
  initialDatabaseHost?: string | null;
  /** bancos-gerenciados: the Redis plan the session holds, and the external Redis host. */
  initialRedisPlan?: string | null;
  initialRedisHost?: string | null;
}

export function InstallWizardFlow({
  sessionId,
  appSlug,
  version,
  initialStep,
  requiresAuthEmbedded,
  initialHostname,
  initialDatabasePlan = null,
  initialDatabaseEngine = null,
  initialDatabaseHost = null,
  initialRedisPlan = null,
  initialRedisHost = null,
}: InstallWizardFlowProps) {
  const [externalHost, setExternalHost] = useState<string | null>(initialDatabaseHost);
  const [redisHost, setRedisHost] = useState<string | null>(initialRedisHost);
  const {
    step,
    hostname,
    setHostname,
    values,
    setValue,
    prepared,
    preparing,
    error,
    entitlementDenied,
    retryPrepare,
    bindingFailure,
    advance,
    advanceAuth,
    nav,
  } = useWizardSession(sessionId, initialStep, initialHostname);

  // banco-do-app: o plano do prepare deste mount; recarregada a página depois
  // de Envs, o que a sessão guardou. bancos-gerenciados: a etapa de banco pode
  // mudá-lo (instalou o servidor, escolheu a conexão externa) — a Revisão lê a
  // mudança.
  const [planChange, setPlanChange] = useState<DatabaseStepPlanChange | null>(null);
  const databasePlan = planChange?.plan ?? prepared?.database?.plan ?? (isDatabasePlan(initialDatabasePlan) ? initialDatabasePlan : null);
  const databaseServerEngine = prepared?.database?.serverEngine ?? initialDatabaseEngine;
  const databaseEngine = planChange?.databaseEngine ?? prepared?.database?.databaseEngine ?? initialDatabaseEngine;
  const databaseName = planChange?.databaseName ?? prepared?.database?.databaseName;
  // bancos-gerenciados (AC-bgr-30): the app's Redis also opens the step.
  const redisPlan = prepared?.redis?.plan ?? (isRedisPlan(initialRedisPlan) ? initialRedisPlan : null);
  const hasDatabaseStep = Boolean(databasePlan || redisPlan);
  // QA-BGR-F2: reloaded with a server to install, the step waits for the
  // prepare of this mount — it brings the install already running, and until
  // then the session's plan alone would offer "Instalar" again.
  const awaitingInstallState = !prepared && !error && (databasePlan === 'install_server' || redisPlan === 'install');

  // AC-cloud-02: a recusa de direito substitui o step inteiro — nada foi
  // baixado, então não há formulário a mostrar; só a saída do estado.
  if (entitlementDenied) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <WizardHeader
          appSlug={appSlug}
          version={version}
          step={step}
          skipAuth={requiresAuthEmbedded}
          hasDatabaseStep={hasDatabaseStep}
        />
        <EntitlementDeniedNotice
          state={entitlementDenied}
          onRetry={retryPrepare}
          {...nav}
        />
      </div>
    );
  }

  return (
    // Formulário de coluna única. A largura vinha do layout compartilhado, que
    // também cobre a grade do Catálogo e a apertava junto.
    <div className="mx-auto max-w-2xl space-y-6">
      <WizardHeader
        appSlug={appSlug}
        version={version}
        step={step}
        skipAuth={requiresAuthEmbedded}
        hasDatabaseStep={hasDatabaseStep}
      />

      <StepError message={error} />

      {step === 'url' && (
        <UrlStep
          {...nav}
          hostname={hostname}
          onHostnameChange={setHostname}
          onNext={() => advance('advance', hostname ? { hostname } : undefined)}
        />
      )}

      {step === 'envs' && (
        <EnvsStep
          {...nav}
          preparing={preparing}
          prepared={prepared}
          fields={envFieldsForForm(prepared?.envFields ?? [], databasePlan, redisPlan)}
          values={values}
          onValueChange={setValue}
          onNext={() => advance(requiresAuthEmbedded ? 'skip_auth' : 'advance', { env: values })}
        />
      )}

      {step === 'database' &&
        (hasDatabaseStep && !awaitingInstallState ? (
          <WizardDatabaseStep
            {...nav}
            // The Redis block keeps its own state: it starts again once the
            // prepare of this mount brings the Redis plan.
            key={prepared ? 'prepared' : 'session'}
            sessionId={sessionId}
            plan={databasePlan}
            redis={prepared?.redis ?? null}
            serverEngine={databaseServerEngine}
            databaseEngine={databaseEngine}
            {...(databaseName ? { databaseName } : {})}
            appEngine={prepared?.database?.engine ?? initialDatabaseEngine}
            installJob={prepared?.database?.installJob ?? null}
            {...(prepared?.database?.reason ? { reason: prepared.database.reason } : {})}
            onPlanChange={setPlanChange}
            onNext={(external, redis) => {
              if (external) setExternalHost(external.host);
              if (redis) setRedisHost(redis.host);
              const data = { ...(external ? { databaseUrl: external.url } : {}), ...(redis ? { redisUrl: redis.url } : {}) };
              advance(requiresAuthEmbedded ? 'skip_auth' : 'advance', Object.keys(data).length > 0 ? data : undefined);
            }}
          />
        ) : (
          <DatabaseStepPending />
        ))}

      {step === 'auth' && (
        <AuthStep
          {...nav}
          requiresAuthEmbedded={requiresAuthEmbedded}
          bindingFailure={bindingFailure}
          onNext={requiresAuthEmbedded ? () => advance('advance') : advanceAuth}
        />
      )}

      {step === 'review' && (
        <ReviewStep
          {...nav}
          appSlug={appSlug}
          version={version}
          hostname={hostname}
          values={values}
          checksum={prepared?.checksum ?? null}
          database={
            databasePlan === 'play_server'
              ? { plan: databasePlan, engine: databaseServerEngine }
              : databasePlan === 'managed_server' || databasePlan === 'install_server'
                ? { plan: 'managed_server', engine: databaseEngine, database: databaseName ?? null }
                : databasePlan === 'external'
                  ? { plan: databasePlan, host: externalHost }
                  : null
          }
          redis={
            redisPlan === 'external'
              ? { plan: 'external', host: redisHost }
              : redisPlan
                ? { plan: 'managed', prefix: prepared?.redis?.prefix ?? `${appSlug}:` }
                : null
          }
          onStartInstall={() => advance('start_install')}
        />
      )}
    </div>
  );
}

/** A Redis plan the session may hold (bancos-gerenciados). */
function isRedisPlan(plan: string | null | undefined): plan is 'managed' | 'install' | 'external' {
  return plan === 'managed' || plan === 'install' || plan === 'external';
}

/** A plan the session may hold (banco-do-app, bancos-gerenciados). */
function isDatabasePlan(plan: string | null | undefined): plan is DatabaseStepPlan {
  return plan === 'play_server' || plan === 'managed_server' || plan === 'install_server' || plan === 'external';
}

/** O step de banco recarregado espera o prepare dizer o motor e o motivo. */
function DatabaseStepPending() {
  const t = useTranslations('wizard');
  return (
    <p className="text-sm text-muted" role="status">
      {t('envs.preparing')}
    </p>
  );
}

function StepError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="rounded-sm border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
      {message}
    </p>
  );
}

/** As chaves de `wizard.entitlement` por estado tipado (AC-cloud-02). */
const ENTITLEMENT_KEY: Record<EntitlementDeniedState, string> = {
  no_subscription: 'noSubscription',
  identity_rejected: 'identityRejected',
  aioson_unavailable: 'unavailable',
  subscription_expired: 'expired',
};

/**
 * AC-cloud-02 (RULE-cloud-09) — os quatro estados textualmente distintos da
 * recusa de download, cada um com a própria saída: assinar (no_subscription),
 * reautenticar (identity_rejected), tentar de novo (aioson_unavailable) e
 * renovar (subscription_expired). Nada foi baixado em nenhum deles
 * (RULE-cloud-01) — quem recusou foi o aioson.com, nunca o painel.
 */
function EntitlementDeniedNotice({
  state,
  onRetry,
  ...nav
}: StepNavProps & { state: EntitlementDeniedState; onRetry: () => void }) {
  const t = useTranslations('wizard');
  const tCommon = useTranslations('common');
  const key = ENTITLEMENT_KEY[state];
  const externalCtaClass =
    'inline-flex items-center rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition-opacity hover:opacity-90';

  return (
    <section
      className="space-y-4 rounded-md border border-border bg-card p-5"
      data-entitlement={state}
      role="alert"
    >
      <StepSection title={t(`entitlement.${key}.title`)} body={t(`entitlement.${key}.body`)} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={nav.onCancel} disabled={nav.isPending}>
          {tCommon('cancel')}
        </Button>
        {state === 'aioson_unavailable' && (
          <Button size="sm" onClick={onRetry} disabled={nav.isPending}>
            {t(`entitlement.${key}.cta`)}
          </Button>
        )}
        {state === 'identity_rejected' && (
          <a href="/login" className={externalCtaClass}>
            {t(`entitlement.${key}.cta`)}
          </a>
        )}
        {(state === 'no_subscription' || state === 'subscription_expired') && (
          <a
            href="https://aioson.com"
            target="_blank"
            rel="noreferrer"
            className={externalCtaClass}
          >
            {t(`entitlement.${key}.cta`)}
          </a>
        )}
      </div>
    </section>
  );
}

function WizardHeader({
  appSlug,
  version,
  step,
  skipAuth,
  hasDatabaseStep,
}: {
  appSlug: string;
  version: string;
  step: WizardStepId;
  skipAuth: boolean;
  hasDatabaseStep: boolean;
}) {
  const t = useTranslations('wizard');
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold">{t('installTitle', { app: appSlug })}</h1>
        <p className="mt-0.5 font-mono text-xs text-muted">v{version}</p>
      </div>
      <WizardStepper current={step} skipAuth={skipAuth} hasDatabaseStep={hasDatabaseStep} />
    </header>
  );
}

interface StepNavProps {
  isPending: boolean;
  onCancel: () => void;
}

function StepFooter({
  isPending,
  onCancel,
  onNext,
  nextLabel,
  nextDisabled = false,
}: StepNavProps & { onNext: () => void; nextLabel: string; nextDisabled?: boolean }) {
  const tCommon = useTranslations('common');
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
        {tCommon('cancel')}
      </Button>
      <Button size="sm" onClick={onNext} disabled={isPending || nextDisabled}>
        {nextLabel}
      </Button>
    </div>
  );
}

function StepSection({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{body}</p>
      {children}
    </div>
  );
}

function UrlStep({
  hostname,
  onHostnameChange,
  onNext,
  ...nav
}: StepNavProps & {
  hostname: string;
  onHostnameChange: (value: string) => void;
  onNext: () => void;
}) {
  const t = useTranslations('wizard');
  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-5">
      <StepSection title={t('url.title')} body={t('url.body')} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{t('url.hostnameLabel')}</span>
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={253}
          value={hostname}
          onChange={(e) => onHostnameChange(e.target.value.trim().toLowerCase())}
          placeholder={t('url.hostnamePlaceholder')}
          className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
        <span className="mt-1 block text-xs text-muted">{t('url.hostnameHint')}</span>
      </label>
      <StepFooter {...nav} onNext={onNext} nextLabel={t('next')} />
    </section>
  );
}

export function EnvsStep({
  preparing,
  prepared,
  fields,
  values,
  onValueChange,
  onNext,
  ...nav
}: StepNavProps & {
  preparing: boolean;
  prepared: PreparedBuild | null;
  fields: EnvField[];
  values: Record<string, string>;
  onValueChange: (key: string, value: string) => void;
  onNext: () => void;
}) {
  const t = useTranslations('wizard');
  const missingRequired = fields
    .filter((f) => f.isRequired && (values[f.key] ?? '').trim() === '')
    .map((f) => f.key);

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-5">
      <StepSection title={t('envs.title')} body={t('envs.body')} />

      {preparing && <p className="text-sm text-muted">{t('envs.preparing')}</p>}

      {prepared?.vpsPartial && (
        <p className="flex items-start gap-2 rounded-sm border border-warning/30 bg-warning/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>{prepared.vpsPartialNotes ?? t('envs.vpsPartialFallback')}</span>
        </p>
      )}

      {!preparing && prepared && fields.length === 0 && (
        <p className="text-sm text-muted">{t('envs.noFields')}</p>
      )}

      {fields.map((field) => (
        <EnvFieldInput
          key={field.key}
          field={field}
          value={values[field.key] ?? ''}
          onChange={(value) => onValueChange(field.key, value)}
        />
      ))}

      {missingRequired.length > 0 && (
        <p className="text-xs text-danger">
          {t('envs.missingRequired', { keys: missingRequired.join(', ') })}
        </p>
      )}

      <StepFooter
        {...nav}
        onNext={onNext}
        nextLabel={t('next')}
        nextDisabled={preparing || !prepared || missingRequired.length > 0}
      />
    </section>
  );
}

function EnvFieldInput({
  field,
  value,
  onChange,
}: {
  field: EnvField;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('wizard');
  const [revealed, setRevealed] = useState(!field.isSecret);

  return (
    <label className="block text-sm">
      <span className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono font-medium">
          {field.key}
          {field.isRequired && <span className="ml-1 text-danger">*</span>}
        </span>
        {field.isSecret && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            className="text-muted hover:text-fg"
            aria-label={revealed ? t('envs.hide') : t('envs.reveal')}
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </span>
      <input
        type={revealed ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        aria-label={field.key}
      />
      {field.description && (
        <span className="mt-1 block text-xs text-muted">{field.description}</span>
      )}
    </label>
  );
}

function AuthStep({
  requiresAuthEmbedded,
  bindingFailure,
  onNext,
  ...nav
}: StepNavProps & {
  requiresAuthEmbedded: boolean;
  bindingFailure: WizardAuthBindingFailure | null;
  onNext: () => void;
}) {
  const t = useTranslations('wizard');

  // Contrato embedded (Phase 6): step informativo, nenhum vínculo. Na rota
  // nova esse ramo só aparece se uma sessão antiga parou aqui (AC-ase-13).
  if (requiresAuthEmbedded) {
    return (
      <section className="space-y-4 rounded-md border border-border bg-card p-5">
        <StepSection title={t('auth.title')} body={t('auth.body')} />
        <StepFooter {...nav} onNext={onNext} nextLabel={t('next')} />
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-5" data-step="auth-binding">
      <StepSection title={t('auth.bindingTitle')} body={t('auth.bindingBody')} />
      {bindingFailure && (
        <p
          role="alert"
          data-binding-failure={bindingFailure}
          className="rounded-sm border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
        >
          {t(`auth.failure.${bindingFailure}`)}
        </p>
      )}
      <StepFooter
        {...nav}
        onNext={onNext}
        nextLabel={bindingFailure ? t('auth.retry') : t('auth.createBinding')}
      />
    </section>
  );
}

/** banco-do-app — the database line of the Revisão (AC-bda-01). */
export type ReviewDatabase =
  | { plan: 'play_server'; engine: string | null }
  /** bancos-gerenciados (AC-bgr-26): "novo, no PostgreSQL deste Play (<banco>)". */
  | { plan: 'managed_server'; engine: string | null; database: string | null }
  /** AC-bda-06: the host only — the password never reaches the Revisão. */
  | { plan: 'external'; host: string | null };

/** bancos-gerenciados (AC-bgr-30, AC-bgr-45) — the Redis line of the Revisão: the prefix, or the external host. */
export type ReviewRedis = { plan: 'managed'; prefix: string } | { plan: 'external'; host: string | null };

export function ReviewStep({
  appSlug,
  version,
  hostname,
  values,
  checksum,
  database,
  redis = null,
  onStartInstall,
  ...nav
}: StepNavProps & {
  appSlug: string;
  version: string;
  hostname: string;
  values: Record<string, string>;
  checksum: string | null;
  database: ReviewDatabase | null;
  redis?: ReviewRedis | null;
  onStartInstall: () => void;
}) {
  const t = useTranslations('wizard');
  const filledCount = Object.values(values).filter((v) => v !== '').length;

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-5">
      <StepSection title={t('review.title')} body={t('review.body')} />
      <dl className="space-y-2 text-sm">
        <ReviewRow label={t('review.app')} value={`${appSlug} v${version}`} />
        <ReviewRow label={t('review.hostname')} value={hostname || t('review.noHostname')} />
        <ReviewRow label={t('review.envCount')} value={String(filledCount)} />
        {database && (
          <ReviewRow
            label={t('review.database')}
            value={
              database.plan === 'play_server'
                ? t('review.databasePlayServer', { engine: t(`database.engines.${engineKey(database.engine)}`) })
                : database.plan === 'managed_server'
                  ? t('review.databaseManaged', { engine: t(`database.engines.${engineKey(database.engine)}`), database: database.database ?? '—' })
                  : t('review.databaseExternal', { host: database.host ?? '?' })
            }
          />
        )}
        {redis && (
          <ReviewRow
            label={t('review.redis')}
            value={redis.plan === 'managed' ? t('review.redisManaged', { prefix: redis.prefix }) : t('review.redisExternal', { host: redis.host ?? '?' })}
          />
        )}
        {checksum && <ReviewRow label={t('review.checksum')} value={`${checksum.slice(0, 16)}…`} />}
      </dl>
      <StepFooter
        {...nav}
        onNext={onStartInstall}
        nextLabel={nav.isPending ? t('review.starting') : t('review.startInstall')}
      />
    </section>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="truncate font-mono text-xs">{value}</dd>
    </div>
  );
}
