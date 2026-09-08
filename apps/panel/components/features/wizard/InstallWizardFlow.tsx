'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Eye, EyeOff } from 'lucide-react';

import { Button } from '../../ui/button.js';
import { WizardStepper, type WizardStepId } from './WizardStepper.js';
import {
  advanceWizardAuthStep,
  advanceWizardStep,
  cancelWizardSession,
  prepareWizardSession,
  type EntitlementDeniedState,
  type WizardAuthBindingFailure,
  type WizardPrepareResult,
} from '../../../lib/wizard-actions.js';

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

type PreparedBuild = NonNullable<WizardPrepareResult['data']>;
type EnvField = PreparedBuild['envFields'][number];

export interface InstallWizardFlowProps {
  sessionId: string;
  appSlug: string;
  version: string;
  initialStep: WizardStepId;
  requiresAuthEmbedded: boolean;
  initialHostname: string | null;
}

/**
 * Estado da sessão do wizard: prepara o build ao entrar no step de envs,
 * avança pelo state machine do core e leva ao stream quando o install começa.
 */
function useWizardSession(sessionId: string, initialStep: WizardStepId, initialHostname: string | null) {
  const t = useTranslations('wizard');
  const router = useRouter();

  const [step, setStep] = useState<WizardStepId>(initialStep);
  const [hostname, setHostname] = useState(initialHostname ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [prepared, setPrepared] = useState<PreparedBuild | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entitlementDenied, setEntitlementDenied] = useState<EntitlementDeniedState | null>(null);
  const [bindingFailure, setBindingFailure] = useState<WizardAuthBindingFailure | null>(null);
  const [isPending, startTransition] = useTransition();

  const prepare = useCallback(async () => {
    setPreparing(true);
    setError(null);
    setEntitlementDenied(null);
    const result = await prepareWizardSession(sessionId);
    setPreparing(false);
    if (!result.ok || !result.data) {
      // AC-cloud-02 (RULE-cloud-09): a recusa tipada tem tela própria com a
      // saída dela; só o resto cai na mensagem genérica.
      if (!result.ok && result.entitlement) setEntitlementDenied(result.entitlement);
      else setError(result.errorMessage ?? t('prepareFailed'));
      return;
    }
    const build = result.data;
    setPrepared(build);
    setValues((current) => {
      const next = { ...current };
      for (const field of build.envFields) {
        if (!(field.key in next)) next[field.key] = field.defaultValue;
      }
      return next;
    });
  }, [sessionId, t]);

  // `!error && !entitlementDenied` segura o refetch: sem isso a falha do
  // prepare re-dispararia o download sozinha em loop — e um estado de direito
  // recusado só pode tentar de novo pela saída explícita da própria tela.
  useEffect(() => {
    if (step === 'envs' && !prepared && !preparing && !error && !entitlementDenied) void prepare();
  }, [step, prepared, preparing, error, entitlementDenied, prepare]);

  const advance = (
    action: 'advance' | 'skip_auth' | 'start_install',
    data?: Record<string, unknown>,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await advanceWizardStep(sessionId, action, data);
      if (!result.ok || !result.step) {
        setError(result.errorMessage ?? t('advanceFailed'));
        return;
      }
      if (result.step === 'installing') {
        router.push(`/install/stream?sessionId=${sessionId}`);
        return;
      }
      setStep(result.step as WizardStepId);
    });
  };

  // AC-ase-10/AC-ase-11: o avanço do step de auth cria o vínculo server-side.
  // `values` só é autoritativo quando o prepare rodou neste mount — depois de
  // um reload os envs coletados vivem cifrados core-side e não são reenviados.
  const advanceAuth = () => {
    setError(null);
    setBindingFailure(null);
    startTransition(async () => {
      const result = await advanceWizardAuthStep(sessionId, prepared ? values : null);
      if (!result.ok) {
        if (result.reason) setBindingFailure(result.reason);
        else setError(result.errorMessage ?? t('advanceFailed'));
        return;
      }
      if (result.step === 'installing') {
        router.push(`/install/stream?sessionId=${sessionId}`);
        return;
      }
      if (result.step) setStep(result.step as WizardStepId);
    });
  };

  const cancel = () => {
    startTransition(async () => {
      await cancelWizardSession(sessionId);
      router.push('/install');
    });
  };

  return {
    step,
    hostname,
    setHostname,
    values,
    setValue: (key: string, value: string) => setValues((v) => ({ ...v, [key]: value })),
    prepared,
    preparing,
    error,
    entitlementDenied,
    retryPrepare: () => void prepare(),
    bindingFailure,
    advance,
    advanceAuth,
    nav: { isPending, onCancel: cancel },
  };
}

export function InstallWizardFlow({
  sessionId,
  appSlug,
  version,
  initialStep,
  requiresAuthEmbedded,
  initialHostname,
}: InstallWizardFlowProps) {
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
          fields={prepared?.envFields ?? []}
          values={values}
          onValueChange={setValue}
          onNext={() => advance(requiresAuthEmbedded ? 'skip_auth' : 'advance', { env: values })}
        />
      )}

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
          onStartInstall={() => advance('start_install')}
        />
      )}
    </div>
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
}: {
  appSlug: string;
  version: string;
  step: WizardStepId;
  skipAuth: boolean;
}) {
  const t = useTranslations('wizard');
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold">{t('installTitle', { app: appSlug })}</h1>
        <p className="mt-0.5 font-mono text-xs text-muted">v{version}</p>
      </div>
      <WizardStepper current={step} skipAuth={skipAuth} />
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

function EnvsStep({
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

function ReviewStep({
  appSlug,
  version,
  hostname,
  values,
  checksum,
  onStartInstall,
  ...nav
}: StepNavProps & {
  appSlug: string;
  version: string;
  hostname: string;
  values: Record<string, string>;
  checksum: string | null;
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
