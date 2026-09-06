'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import {
  getAuthServiceStatus,
  recoverAuthConnection,
  restartAuthService,
  retryAuthCertificate,
  type AuthServiceSignal,
  type AuthServiceStatus,
  type OpenAuthManagerFailure,
} from '../../lib/auth-service-actions.js';
import { AuthServiceRestartDialog } from './AuthServiceRestartDialog.js';

// auth-servico-embarcado Phase 1 (AC-ase-02, AC-ase-03, AC-ase-04,
// AC-ase-30) — o card do Auth na página Serviços: estado, versão de
// `/health`, domínio com HTTPS ou HTTP, motor do banco de `/ready` e os três
// sinais de atenção (F13). Um sinal ausente não vem no array e não rende
// markup nenhum. "Abrir gerenciador" só habilita com HTTPS e com o handoff
// ligado (RULE-ase-13); a Fase 2 (AC-ase-08) liga `onOpenManager` à action
// `openAuthManager` — o sucesso redireciona, a falha volta como causa tipada
// e vira mensagem aqui.

/** O que o card mostra: os estados do serviço mais os dois transitórios. */
export type AuthServiceCardView =
  | 'checking'
  | 'restarting'
  | 'active'
  | 'stopped'
  | 'error'
  | 'awaiting_setup';

/**
 * Sem status e sem erro é a consulta em curso (o fallback do Suspense);
 * a API interna inalcançável é erro; um reinício em voo cobre o resto
 * até `/ready` voltar (AC-ase-02, AC-ase-04).
 */
export function deriveCardView(
  status: AuthServiceStatus | null,
  errorMessage: string | null | undefined,
  restarting: boolean,
): AuthServiceCardView {
  if (restarting) return 'restarting';
  if (status) return status.state;
  if (errorMessage) return 'error';
  return 'checking';
}

/** RULE-ase-13: o gerenciador exige HTTPS — e o handoff da Fase 2 ligado. */
export function canOpenManager(status: AuthServiceStatus | null, wired: boolean): boolean {
  return wired && status?.https === true;
}

const VIEW_TONES: Record<AuthServiceCardView, { dot: string; label: string }> = {
  checking: { dot: 'bg-primary animate-pulse', label: 'text-secondary' },
  restarting: { dot: 'bg-primary animate-pulse', label: 'text-primary-ink' },
  active: { dot: 'bg-success', label: 'text-success' },
  stopped: { dot: 'bg-warning', label: 'text-warning' },
  error: { dot: 'bg-danger', label: 'text-danger' },
  awaiting_setup: { dot: 'bg-primary', label: 'text-primary-ink' },
};

const RESTART_POLL_MS = 3_000;
const RESTART_POLL_LIMIT = 30;

export interface AuthServiceCardProps {
  status: AuthServiceStatus | null;
  errorMessage?: string | null;
  /**
   * Handoff do gerenciador (CAP-ase-owner-handoff): a página passa a action
   * `openAuthManager`, que redireciona no sucesso e devolve a causa tipada
   * na falha. Ausente, o botão fica desabilitado — handoff não ligado.
   */
  onOpenManager?: () => void | Promise<void | OpenAuthManagerFailure>;
}

export function AuthServiceCard({ status, errorMessage, onOpenManager }: AuthServiceCardProps) {
  const t = useTranslations('services.auth');
  const httpsWarnId = useId();
  const [liveStatus, setLiveStatus] = useState<AuthServiceStatus | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [isPending, startTransition] = useTransition();
  const pollCount = useRef(0);

  const current = liveStatus ?? status;
  const view = deriveCardView(current, errorMessage, restarting);
  const tone = VIEW_TONES[view];

  // "Reiniciando" até `/ready` responder (AC-ase-04): consulta o status em
  // intervalo curto e sai quando o serviço volta a responder — com um teto
  // para não ficar preso se a unit nunca subir.
  useEffect(() => {
    if (!restarting) return;
    pollCount.current = 0;
    const id = setInterval(async () => {
      pollCount.current += 1;
      const result = await getAuthServiceStatus();
      if (result.ok && result.status) {
        setLiveStatus(result.status);
        if (result.status.state === 'active' || result.status.state === 'awaiting_setup') {
          setRestarting(false);
          return;
        }
      }
      if (pollCount.current >= RESTART_POLL_LIMIT) setRestarting(false);
    }, RESTART_POLL_MS);
    return () => clearInterval(id);
  }, [restarting]);

  const handleRestartConfirm = () => {
    setDialogOpen(false);
    setActionError(null);
    setRestarting(true);
    startTransition(async () => {
      const result = await restartAuthService();
      if (!result.ok) {
        setRestarting(false);
        setActionError(
          result.reason ? t(`errors.${result.reason}`) : (result.errorMessage ?? t('errors.restartFailed')),
        );
      }
    });
  };

  const handleRecover = () => {
    setActionError(null);
    startTransition(async () => {
      const result = await recoverAuthConnection();
      if (!result.ok) {
        setActionError(
          result.reason ? t(`errors.${result.reason}`) : (result.errorMessage ?? t('errors.recoverFailed')),
        );
        return;
      }
      const refreshed = await getAuthServiceStatus();
      if (refreshed.ok && refreshed.status) setLiveStatus(refreshed.status);
    });
  };

  // AC-ase-08: o clique delega à action — que redireciona ao gerenciador no
  // sucesso; só a falha volta para cá, como causa tipada, nunca com segredo.
  const handleOpenManager = () => {
    if (!onOpenManager) return;
    setActionError(null);
    startTransition(async () => {
      const failure = await onOpenManager();
      if (failure && failure.ok === false) {
        setActionError(t(`errors.${failure.reason}`));
      }
    });
  };

  const managerEnabled = canOpenManager(current, Boolean(onOpenManager));
  const httpsBlocked = current !== null && !current.https;

  return (
    <Card data-service="auth">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">{t('name')}</CardTitle>
          <span
            data-state={view}
            className={`inline-flex items-center gap-2 text-xs font-medium ${tone.label}`}
          >
            <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
            {t(`state.${view}`)}
          </span>
        </div>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {view === 'error' && errorMessage && (
          <p className="text-sm text-danger" role="alert">
            {t('errors.unreachable')}
          </p>
        )}
        {actionError && (
          <p className="text-sm text-danger" role="alert">
            {actionError}
          </p>
        )}

        {view !== 'checking' && current && (
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            <MetaRow label={t('meta.version')}>
              {current.version ?? t('meta.versionUnknown')}
            </MetaRow>
            <MetaRow label={t('meta.domain')}>
              {current.publicUrl ? (
                <span className="inline-flex items-center gap-2">
                  <span className="font-mono">{current.publicUrl}</span>
                  <span
                    className={`text-xs font-medium ${current.https ? 'text-success' : 'text-warning'}`}
                  >
                    {current.https ? t('meta.httpsOn') : t('meta.httpsOff')}
                  </span>
                </span>
              ) : (
                t('meta.domainUnset')
              )}
            </MetaRow>
            <MetaRow label={t('meta.database')}>
              {current.databaseProvider ?? t('meta.databaseUnknown')}
            </MetaRow>
          </dl>
        )}

        {current && current.signals.length > 0 && (
          <section data-signals="" className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
              {t('signals.title')}
            </h3>
            <ul className="space-y-2">
              {current.signals.map((signal) => (
                <SignalRow
                  key={signal.kind}
                  signal={signal}
                  hostname={deriveAuthHostname(current.publicUrl)}
                  httpsWarnId={httpsWarnId}
                />
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDialogOpen(true)}
            disabled={restarting || view === 'checking'}
          >
            {restarting ? t('state.restarting') : t('actions.restart')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRecover}
            disabled={isPending || restarting || view === 'checking'}
          >
            {t('actions.recover')}
          </Button>
          <Button
            size="sm"
            disabled={!managerEnabled || isPending}
            aria-describedby={httpsBlocked ? httpsWarnId : undefined}
            onClick={handleOpenManager}
          >
            {t('actions.openManager')}
          </Button>
        </div>
      </CardContent>

      <AuthServiceRestartDialog
        open={dialogOpen}
        restarting={restarting}
        onClose={() => setDialogOpen(false)}
        onConfirm={handleRestartConfirm}
      />
    </Card>
  );
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-secondary">{label}</dt>
      <dd className="m-0 mt-1">{children}</dd>
    </div>
  );
}

/** O host que o sinal sem HTTPS nomeia — lido da própria URL pública. */
export function deriveAuthHostname(publicUrl: string | null): string | null {
  if (!publicUrl) return null;
  try {
    return new URL(publicUrl).hostname;
  } catch {
    return null;
  }
}

function SignalRow({
  signal,
  hostname,
  httpsWarnId,
}: {
  signal: AuthServiceSignal;
  hostname: string | null;
  httpsWarnId: string;
}) {
  const t = useTranslations('services.auth.signals');
  const [retrying, startRetry] = useTransition();
  const [failed, setFailed] = useState<string | null>(null);

  if (signal.kind === 'service_down') {
    return (
      <li data-signal="service-down" className="text-sm text-danger">
        {signal.cause === 'database_unreachable' ? t('databaseDown') : t('serviceDown')}
      </li>
    );
  }

  if (signal.kind === 'binding_failed') {
    return (
      <li data-signal="binding-failed" className="text-sm text-danger">
        {t('failedBindings', { count: signal.count })}
        {signal.apps.length > 0 && (
          <span className="ml-2 inline-flex flex-wrap gap-2">
            {signal.apps.map((slug) => (
              <Link key={slug} href={`/apps/${slug}`} className="font-mono underline">
                {slug}
              </Link>
            ))}
          </span>
        )}
      </li>
    );
  }

  return (
    <li data-signal="domain-insecure" className="text-sm text-warning">
      <span id={httpsWarnId}>
        {hostname ? t('httpOnly', { hostname }) : t('httpOnlyNoDomain')} {t('managerBlocked')}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="ml-2"
        disabled={retrying}
        onClick={() => {
          setFailed(null);
          startRetry(async () => {
            const result = await retryAuthCertificate();
            if (!result.ok) setFailed(result.errorMessage ?? t('retryFailed'));
          });
        }}
      >
        {retrying ? t('retrying') : t('retryNow')}
      </Button>
      {failed && (
        <span className="ml-2 text-danger" role="alert">
          {failed}
        </span>
      )}
    </li>
  );
}
