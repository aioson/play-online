'use client';

import { useId, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

import { Button } from '../ui/button.js';
import { validateSiteHost, type SiteHostInvalidReason } from '../../lib/host-format.js';
import { DnsStatusBadge, type DnsStatus } from './wizard/DnsStatusBadge.js';
import {
  bindDomainAction,
  probeHostnameAction,
  retryCertAction,
  retryOriginSyncAction,
  type DnsProbeStatus,
} from '../../lib/domain-actions.js';

// Refoundation Phase 2 (AC-refound-04, BR-refound-01, BR-refound-08) — guia de
// três passos: mostrar o destino do DNS → validar a propagação → emitir HTTPS.
// Nenhum registro é criado em provedor: o cliente cria o registro e o painel
// confere. Quando o TLS falha, o vhost segue em HTTP-only com "tentar agora".
//
// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07) — o guia tem
// dois modos, decididos pelo `domains.target` do core (BR-cloud-10): no modo IP
// tudo segue como hoje; no modo borda o registro é um CNAME para o destino
// configurado, sem campo de IP manual, e o passo 3 explica que o HTTPS é
// emitido pela borda depois da propagação — sem "tentar agora" local, porque o
// certificado não é deste VPS.
//
// auth-servico-embarcado Phase 3 (CAP-ase-origin-sync, AC-ase-15) — quando o
// bind conclui no Caddy mas a origem não chega ao Auth, o guia mostra "origem
// não registrada no Auth" com "tentar de novo"; o aviso some quando o reenvio
// sincroniza.
//
// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36, BR-pdvb-22) — o erro
// do domínio fica junto do campo, com o formato esperado
// (`form-fields-masks-and-validation`), em vez de um aviso solto no topo: o
// formato é conferido ao sair do campo e antes de consultar ou conectar, e um
// domínio que já é de outro app ou da plataforma é recusado ali mesmo — quem já
// tem o endereço continua com ele. Um registro que só responde com IPs da
// Cloudflare (proxy ligado) conta como apontado, e o guia diz isso.

export interface DomainAppOption {
  slug: string;
  port: number | null;
}

/** O modo do guia, já resolvido no server component da página (IF-cloud-04). */
export type DomainTargetMode =
  | { kind: 'ip'; detectedIp: string | null }
  | { kind: 'cname'; target: string };

export interface DomainConnectFlowProps {
  apps: DomainAppOption[];
  target: DomainTargetMode;
}

type Phase = 'dns' | 'bound';

/** O que o campo de domínio diz junto dele. */
export type HostnameFieldError =
  | { kind: 'invalid'; reason: SiteHostInvalidReason }
  | { kind: 'taken'; hostname: string };

export interface ProbeView {
  status: DnsProbeStatus | null;
  resolvedValues: string[];
  proxied: boolean;
}

const EMPTY_PROBE: ProbeView = { status: null, resolvedValues: [], proxied: false };

/** Estado do guia: destino → hostname/app → probe → bind → acompanhamento. */
function useDomainConnect(apps: DomainAppOption[], target: DomainTargetMode) {
  const t = useTranslations('domains.connect');
  const [ip, setIp] = useState(target.kind === 'ip' ? (target.detectedIp ?? '') : '');
  const [slug, setSlug] = useState(apps[0]?.slug ?? '');
  const [hostname, setHostnameState] = useState('');
  const [probe, setProbe] = useState<ProbeView>(EMPTY_PROBE);
  const [hostnameError, setHostnameError] = useState<HostnameFieldError | null>(null);
  const [phase, setPhase] = useState<Phase>('dns');
  const [certStatus, setCertStatus] = useState<string | null>(null);
  const [originPending, setOriginPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedApp = apps.find((a) => a.slug === slug) ?? null;
  /** O formato, conferido antes de qualquer chamada; o erro fica junto do campo. */
  const checkHostname = (): string | null => {
    const result = validateSiteHost(hostname);
    if (!result.ok) {
      setHostnameError({ kind: 'invalid', reason: result.reason });
      return null;
    }
    setHostnameError(null);
    return result.host;
  };
  const expected = () =>
    target.kind === 'cname'
      ? ({ kind: 'cname', value: target.target } as const)
      : ({ kind: 'ip', value: ip.trim() } as const);

  return {
    ip,
    setIp,
    slug,
    setSlug,
    hostname,
    setHostname: (value: string) => {
      setHostnameState(value);
      setProbe(EMPTY_PROBE);
      setHostnameError(null);
    },
    hostnameError,
    checkHostnameOnBlur: () => {
      if (hostname.trim() !== '') checkHostname();
    },
    probe,
    selectedApp,
    phase,
    certStatus,
    error,
    isPending,
    runProbe: () => {
      setError(null);
      const host = checkHostname();
      if (!host) return;
      startTransition(async () => {
        const result = await probeHostnameAction(host, expected());
        if (!result.ok) {
          setError(result.errorMessage ?? t('probeFailed'));
          return;
        }
        setProbe({
          status: result.status ?? null,
          resolvedValues: result.resolvedValues ?? [],
          proxied: result.proxied === true,
        });
      });
    },
    runBind: () => {
      if (!selectedApp?.port) return;
      setError(null);
      const host = checkHostname();
      if (!host) return;
      startTransition(async () => {
        const result = await bindDomainAction(slug, host, selectedApp.port!);
        if (!result.ok) {
          // BR-pdvb-22: o domínio de outro app ou da plataforma é dito junto do campo.
          if (result.conflict) setHostnameError({ kind: 'taken', hostname: host });
          else setError(result.errorMessage ?? t('errors.bindFailed'));
          return;
        }
        setCertStatus(result.certStatus ?? 'pending');
        setOriginPending(result.originSync?.status === 'origin_pending');
        setPhase('bound');
      });
    },
    runRetryCert: () => {
      setError(null);
      startTransition(async () => {
        const result = await retryCertAction(slug);
        if (!result.ok) setError(result.errorMessage ?? t('errors.retryFailed'));
      });
    },
    originPending,
    runRetryOriginSync: () => {
      setError(null);
      startTransition(async () => {
        const state = await retryOriginSyncAction(slug);
        setOriginPending(state.status === 'origin_pending');
      });
    },
  };
}

export function DomainConnectFlow({ apps, target }: DomainConnectFlowProps) {
  const flow = useDomainConnect(apps, target);
  const edgeMode = target.kind === 'cname';

  return (
    <div className="space-y-4">
      {flow.error && (
        <p className="rounded-sm border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
          {flow.error}
        </p>
      )}

      {edgeMode ? (
        <PointCnameStep edgeTarget={target.target} hostname={flow.hostname} />
      ) : (
        <PointDomainStep
          ip={flow.ip}
          hostname={flow.hostname}
          detectionFailed={target.kind === 'ip' && target.detectedIp === null}
          onIpChange={flow.setIp}
        />
      )}

      <ValidatePropagationStep
        apps={apps}
        slug={flow.slug}
        hostname={flow.hostname}
        expectedValue={edgeMode ? target.target : flow.ip}
        edgeMode={edgeMode}
        probe={flow.probe}
        hostnameError={flow.hostnameError}
        onHostnameBlur={flow.checkHostnameOnBlur}
        selectedApp={flow.selectedApp}
        isPending={flow.isPending}
        alreadyBound={flow.phase === 'bound'}
        onSlugChange={flow.setSlug}
        onHostnameChange={flow.setHostname}
        onProbe={flow.runProbe}
        onBind={flow.runBind}
      />

      {edgeMode ? (
        <EdgeHttpsStep bound={flow.phase === 'bound'} hostname={flow.hostname} />
      ) : (
        <HttpsStep
          bound={flow.phase === 'bound'}
          hostname={flow.hostname}
          certStatus={flow.certStatus}
          isPending={flow.isPending}
          onRetry={flow.runRetryCert}
        />
      )}

      {flow.phase === 'bound' && flow.originPending && (
        <OriginSyncNotice isPending={flow.isPending} onRetry={flow.runRetryOriginSync} />
      )}
    </div>
  );
}

/**
 * AC-ase-15 — o bind concluiu no Caddy, mas a origem não foi registrada no
 * Auth: o login por este domínio ainda não funciona. "Tentar de novo" reenvia
 * as origens (IF-ase-05) sem refazer o bind.
 */
function OriginSyncNotice({
  isPending,
  onRetry,
}: {
  isPending: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('domains.connect');

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-warning/30 bg-warning/5 p-3 text-sm"
      role="alert"
    >
      <span className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <span>{t('originSync.notRegistered')}</span>
      </span>
      <Button size="sm" variant="outline" onClick={onRetry} disabled={isPending}>
        <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
        {t('originSync.retry')}
      </Button>
    </div>
  );
}

function PointDomainStep({
  ip,
  hostname,
  detectionFailed,
  onIpChange,
}: {
  ip: string;
  hostname: string;
  detectionFailed: boolean;
  onIpChange: (value: string) => void;
}) {
  const t = useTranslations('domains.connect');

  return (
    <StepCard step={1} title={t('step1.title')} body={t('step1.body')}>
      {detectionFailed && (
        <p className="rounded-sm border border-warning/30 bg-warning/5 p-3 text-sm">
          {t('step1.detectionFailed')}
        </p>
      )}
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{t('step1.ipLabel')}</span>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            maxLength={45}
            value={ip}
            onChange={(e) => onIpChange(e.target.value.trim())}
            placeholder={t('step1.ipPlaceholder')}
            className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            aria-label={t('step1.ipLabel')}
          />
          <CopyButton value={ip} label={t('step1.copy')} />
        </div>
      </label>
      <DnsRecordPreview type="A" hostname={hostname} value={ip} />
    </StepCard>
  );
}

/**
 * AC-cloud-07 — modo borda: a instalação vive atrás de `PLAY_EDGE_TARGET`, o
 * cliente cria um CNAME para a borda e não digita IP nenhum. O destino é
 * read-only porque quem o define é a operação do VPS, não o guia.
 */
function PointCnameStep({ edgeTarget, hostname }: { edgeTarget: string; hostname: string }) {
  const t = useTranslations('domains.connect');

  return (
    <StepCard step={1} title={t('edge.step1.title')} body={t('edge.step1.body')}>
      <div className="text-sm">
        <span className="mb-1 block font-medium">{t('edge.step1.targetLabel')}</span>
        <div className="flex gap-2">
          <output className="block w-full truncate rounded border border-border bg-bg px-3 py-2 font-mono text-sm">
            {edgeTarget}
          </output>
          <CopyButton value={edgeTarget} label={t('edge.step1.copy')} />
        </div>
      </div>
      <DnsRecordPreview type="CNAME" hostname={hostname} value={edgeTarget} />
    </StepCard>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Button variant="outline" size="md" onClick={copy} disabled={!value} aria-label={label}>
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}

/** O registro exato que o cliente copia para o provedor de DNS. */
function DnsRecordPreview({
  type,
  hostname,
  value,
}: {
  type: 'A' | 'CNAME';
  hostname: string;
  value: string;
}) {
  const t = useTranslations('domains.connect');
  return (
    <div className="rounded-sm border border-border bg-bg p-3 text-sm">
      <p className="font-medium">{t('step1.recordTitle')}</p>
      <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 font-mono text-xs">
        <dt className="text-muted">{t('step1.recordType')}</dt>
        <dd>{type}</dd>
        <dt className="text-muted">{t('step1.recordName')}</dt>
        <dd>{hostname || t('step1.recordNamePlaceholder')}</dd>
        <dt className="text-muted">{t('step1.recordValue')}</dt>
        <dd>{value || '—'}</dd>
        <dt className="text-muted">{t('step1.recordTtl')}</dt>
        <dd>{t('step1.recordTtlValue')}</dd>
      </dl>
      <p className="mt-2 text-xs text-muted">{t('step1.providerHint')}</p>
    </div>
  );
}

/**
 * Badge de propagação do modo borda. O `DnsStatusBadge` do wizard fala de IPs
 * (`wrong_ip`, "DNS aponta para {ip}"); aqui a pergunta é de CNAME, então o
 * estado `wrong_target` ganha as próprias vozes em vez de fingir ser um IP.
 */
function CnameStatusBadge({
  status,
  resolvedTargets,
  expectedTarget,
}: {
  status: DnsProbeStatus | null;
  resolvedTargets: string[];
  expectedTarget: string;
}) {
  const t = useTranslations('domains.connect');

  if (!status) return null;

  const styles: Record<string, string> = {
    resolved: 'border-success/40 bg-success/10 text-fg',
    wrong_target: 'border-danger/40 bg-danger/10 text-fg',
    unresolved: 'border-warning/40 bg-warning/10 text-fg',
  };
  const icons: Record<string, string> = { resolved: '✅', wrong_target: '❌', unresolved: '⏳' };

  return (
    <div
      className={`rounded border p-3 text-sm ${styles[status] ?? ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="mr-1.5">{icons[status]}</span>
      {status === 'resolved' && t('edge.probe.resolved')}
      {status === 'wrong_target' &&
        t('edge.probe.wrongTarget', {
          actual: resolvedTargets.join(', ') || '?',
          expected: expectedTarget,
        })}
      {status === 'unresolved' && t('edge.probe.unresolved')}
    </div>
  );
}

function ValidatePropagationStep({
  apps,
  slug,
  hostname,
  expectedValue,
  edgeMode,
  probe,
  hostnameError,
  onHostnameBlur,
  selectedApp,
  isPending,
  alreadyBound,
  onSlugChange,
  onHostnameChange,
  onProbe,
  onBind,
}: {
  apps: DomainAppOption[];
  slug: string;
  hostname: string;
  /** IP digitado no modo IP; destino da borda no modo CNAME. */
  expectedValue: string;
  edgeMode: boolean;
  probe: ProbeView;
  hostnameError: HostnameFieldError | null;
  onHostnameBlur: () => void;
  selectedApp: DomainAppOption | null;
  isPending: boolean;
  alreadyBound: boolean;
  onSlugChange: (value: string) => void;
  onHostnameChange: (value: string) => void;
  onProbe: () => void;
  onBind: () => void;
}) {
  const t = useTranslations('domains.connect');
  const canProbe = expectedValue.trim() !== '' && hostname.trim() !== '';
  const canBind = probe.status === 'resolved' && selectedApp?.port != null && hostnameError === null;
  const hintId = useId();
  const errorId = useId();
  const hostnameErrorText = hostnameError
    ? hostnameError.kind === 'invalid'
      ? t(`step2.invalid.${hostnameError.reason}`)
      : t('errors.hostnameTaken', { hostname: hostnameError.hostname })
    : null;

  return (
    <StepCard step={2} title={t('step2.title')} body={t('step2.body')}>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{t('step2.hostnameLabel')}</span>
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={253}
          value={hostname}
          onChange={(e) => onHostnameChange(e.target.value.trim().toLowerCase())}
          onBlur={onHostnameBlur}
          placeholder={t('step2.hostnamePlaceholder')}
          className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-[invalid=true]:border-danger"
          aria-label={t('step2.hostnameLabel')}
          aria-invalid={hostnameError ? true : undefined}
          aria-describedby={hostnameError ? `${hintId} ${errorId}` : hintId}
        />
        <span id={hintId} className="mt-1 block text-xs text-muted">{t('step2.hostnameHint')}</span>
        {hostnameErrorText && (
          <span id={errorId} className="mt-1 block text-xs text-danger" role="alert" data-hostname-error={hostnameError?.kind}>
            {hostnameErrorText}
          </span>
        )}
      </label>

      <label className="block text-sm">
        <span className="mb-1 block font-medium">{t('step2.appLabel')}</span>
        <select
          value={slug}
          onChange={(e) => onSlugChange(e.target.value)}
          className="block w-full rounded border border-border bg-bg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label={t('step2.appLabel')}
        >
          {apps.length === 0 && <option value="">{t('step2.noApps')}</option>}
          {apps.map((app) => (
            <option key={app.slug} value={app.slug}>
              {app.slug}
              {app.port ? ` · :${app.port}` : ` · ${t('step2.noPort')}`}
            </option>
          ))}
        </select>
      </label>

      {edgeMode ? (
        <CnameStatusBadge
          status={probe.status}
          resolvedTargets={probe.resolvedValues}
          expectedTarget={expectedValue}
        />
      ) : (
        <DnsStatusBadge
          status={probe.status as DnsStatus}
          resolvedIps={probe.resolvedValues}
          expectedIp={expectedValue}
        />
      )}
      {!edgeMode && probe.status === 'resolved' && probe.proxied && (
        <p className="text-xs text-muted" data-probe-proxied="true">{t('step2.proxied')}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onProbe} disabled={!canProbe || isPending}>
          <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {isPending ? t('step2.checking') : t('step2.revalidate')}
        </Button>
        <Button size="sm" onClick={onBind} disabled={!canBind || isPending || alreadyBound}>
          {t('step2.connect')}
        </Button>
      </div>
      {probe.status === 'resolved' && selectedApp?.port == null && (
        <p className="text-xs text-danger">{t('step2.appHasNoPort')}</p>
      )}
    </StepCard>
  );
}

function HttpsStep({
  bound,
  hostname,
  certStatus,
  isPending,
  onRetry,
}: {
  bound: boolean;
  hostname: string;
  certStatus: string | null;
  isPending: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('domains.connect');

  if (!bound) {
    return (
      <StepCard step={3} title={t('step3.title')} body={t('step3.body')}>
        <p className="text-sm text-muted">{t('step3.waiting')}</p>
      </StepCard>
    );
  }

  const httpOnly = certStatus === 'http_only_fallback';

  return (
    <StepCard step={3} title={t('step3.title')} body={t('step3.body')}>
      <p
        className={`flex items-start gap-2 rounded-sm border p-3 text-sm ${
          httpOnly ? 'border-warning/30 bg-warning/5' : 'border-success/30 bg-success/5'
        }`}
      >
        {httpOnly ? (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        ) : (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        )}
        <span>{httpOnly ? t('step3.httpOnly') : t('step3.issuing', { hostname })}</span>
      </p>
      <Button size="sm" variant="outline" onClick={onRetry} disabled={isPending}>
        {httpOnly ? t('step3.retryNow') : t('step3.checkNow')}
      </Button>
    </StepCard>
  );
}

/**
 * AC-cloud-07 — passo 3 do modo borda: o certificado é emitido pela borda
 * quando o CNAME propaga, então não existe "tentar agora" local — forçar o
 * scheduler de TLS deste VPS não emite o certificado de quem termina o
 * tráfego lá fora.
 */
function EdgeHttpsStep({ bound, hostname }: { bound: boolean; hostname: string }) {
  const t = useTranslations('domains.connect');

  return (
    <StepCard step={3} title={t('step3.title')} body={t('edge.step3.body')}>
      {bound ? (
        <p className="flex items-start gap-2 rounded-sm border border-success/30 bg-success/5 p-3 text-sm">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <span>{t('edge.step3.issuing', { hostname })}</span>
        </p>
      ) : (
        <p className="text-sm text-muted">{t('step3.waiting')}</p>
      )}
    </StepCard>
  );
}

function StepCard({
  step,
  title,
  body,
  children,
}: {
  step: number;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-md border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary-ink">
          {step}
        </span>
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted">{body}</p>
        </div>
      </div>
      <div className="space-y-3 pl-10">{children}</div>
    </section>
  );
}
