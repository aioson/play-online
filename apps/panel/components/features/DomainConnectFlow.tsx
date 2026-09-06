'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

import { Button } from '../ui/button.js';
import { DnsStatusBadge, type DnsStatus } from './wizard/DnsStatusBadge.js';
import {
  bindDomainAction,
  probeHostnameAction,
  retryCertAction,
  retryOriginSyncAction,
} from '../../lib/domain-actions.js';

// Refoundation Phase 2 (AC-refound-04, BR-refound-01, BR-refound-08) — guia de
// três passos: mostrar o IP do VPS → validar a propagação → emitir HTTPS.
// Nenhum registro é criado em provedor: o cliente cria o A/CNAME e o painel
// confere. Quando o TLS falha, o vhost segue em HTTP-only com "tentar agora".
//
// auth-servico-embarcado Phase 3 (CAP-ase-origin-sync, AC-ase-15) — quando o
// bind conclui no Caddy mas a origem não chega ao Auth, o guia mostra "origem
// não registrada no Auth" com "tentar de novo"; o aviso some quando o reenvio
// sincroniza.

export interface DomainAppOption {
  slug: string;
  port: number | null;
}

export interface DomainConnectFlowProps {
  apps: DomainAppOption[];
  detectedIp: string | null;
  detectionFailed: boolean;
}

type Phase = 'dns' | 'bound';

/** Estado do guia: IP → hostname/app → probe → bind → acompanhamento do TLS. */
function useDomainConnect(apps: DomainAppOption[], detectedIp: string | null) {
  const t = useTranslations('domains.connect');
  const [ip, setIp] = useState(detectedIp ?? '');
  const [slug, setSlug] = useState(apps[0]?.slug ?? '');
  const [hostname, setHostnameState] = useState('');
  const [probe, setProbe] = useState<{ status: DnsStatus; resolvedIps: string[] }>({
    status: null,
    resolvedIps: [],
  });
  const [phase, setPhase] = useState<Phase>('dns');
  const [certStatus, setCertStatus] = useState<string | null>(null);
  const [originPending, setOriginPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedApp = apps.find((a) => a.slug === slug) ?? null;
  const normalizedHostname = () => hostname.trim().toLowerCase();

  return {
    ip,
    setIp,
    slug,
    setSlug,
    hostname,
    setHostname: (value: string) => {
      setHostnameState(value);
      setProbe({ status: null, resolvedIps: [] });
    },
    probe,
    selectedApp,
    phase,
    certStatus,
    error,
    isPending,
    runProbe: () => {
      setError(null);
      startTransition(async () => {
        const result = await probeHostnameAction(normalizedHostname(), ip.trim());
        if (!result.ok) {
          setError(result.errorMessage ?? t('probeFailed'));
          return;
        }
        setProbe({
          status: (result.status ?? null) as DnsStatus,
          resolvedIps: result.resolvedIps ?? [],
        });
      });
    },
    runBind: () => {
      if (!selectedApp?.port) return;
      setError(null);
      startTransition(async () => {
        const result = await bindDomainAction(slug, normalizedHostname(), selectedApp.port!);
        if (!result.ok) {
          setError(
            result.conflict
              ? t('errors.hostnameTaken', { hostname: normalizedHostname() })
              : (result.errorMessage ?? t('errors.bindFailed')),
          );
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

export function DomainConnectFlow({ apps, detectedIp, detectionFailed }: DomainConnectFlowProps) {
  const flow = useDomainConnect(apps, detectedIp);

  return (
    <div className="space-y-4">
      {flow.error && (
        <p className="rounded-sm border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
          {flow.error}
        </p>
      )}

      <PointDomainStep
        ip={flow.ip}
        hostname={flow.hostname}
        detectionFailed={detectionFailed}
        onIpChange={flow.setIp}
      />

      <ValidatePropagationStep
        apps={apps}
        slug={flow.slug}
        hostname={flow.hostname}
        ip={flow.ip}
        probe={flow.probe}
        selectedApp={flow.selectedApp}
        isPending={flow.isPending}
        alreadyBound={flow.phase === 'bound'}
        onSlugChange={flow.setSlug}
        onHostnameChange={flow.setHostname}
        onProbe={flow.runProbe}
        onBind={flow.runBind}
      />

      <HttpsStep
        bound={flow.phase === 'bound'}
        hostname={flow.hostname}
        certStatus={flow.certStatus}
        isPending={flow.isPending}
        onRetry={flow.runRetryCert}
      />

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
  const [copied, setCopied] = useState(false);

  const copyIp = async () => {
    try {
      await navigator.clipboard.writeText(ip);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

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
          <Button variant="outline" size="md" onClick={copyIp} disabled={!ip} aria-label={t('step1.copy')}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
      </label>
      <DnsRecordPreview hostname={hostname} ip={ip} />
    </StepCard>
  );
}

/** O registro exato que o cliente copia para o provedor de DNS. */
function DnsRecordPreview({ hostname, ip }: { hostname: string; ip: string }) {
  const t = useTranslations('domains.connect');
  return (
    <div className="rounded-sm border border-border bg-bg p-3 text-sm">
      <p className="font-medium">{t('step1.recordTitle')}</p>
      <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 font-mono text-xs">
        <dt className="text-muted">{t('step1.recordType')}</dt>
        <dd>A</dd>
        <dt className="text-muted">{t('step1.recordName')}</dt>
        <dd>{hostname || t('step1.recordNamePlaceholder')}</dd>
        <dt className="text-muted">{t('step1.recordValue')}</dt>
        <dd>{ip || '—'}</dd>
        <dt className="text-muted">{t('step1.recordTtl')}</dt>
        <dd>{t('step1.recordTtlValue')}</dd>
      </dl>
      <p className="mt-2 text-xs text-muted">{t('step1.providerHint')}</p>
    </div>
  );
}

function ValidatePropagationStep({
  apps,
  slug,
  hostname,
  ip,
  probe,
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
  ip: string;
  probe: { status: DnsStatus; resolvedIps: string[] };
  selectedApp: DomainAppOption | null;
  isPending: boolean;
  alreadyBound: boolean;
  onSlugChange: (value: string) => void;
  onHostnameChange: (value: string) => void;
  onProbe: () => void;
  onBind: () => void;
}) {
  const t = useTranslations('domains.connect');
  const canProbe = ip.trim() !== '' && hostname.trim() !== '';
  const canBind = probe.status === 'resolved' && selectedApp?.port != null;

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
          placeholder={t('step2.hostnamePlaceholder')}
          className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label={t('step2.hostnameLabel')}
        />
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

      <DnsStatusBadge status={probe.status} resolvedIps={probe.resolvedIps} expectedIp={ip} />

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
