import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn } from '../../lib/cn.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card.js';

// Phase 3 (panel-ui-core, slice 31) — AppStatusCard.
// Anti-generic UX (architect Phase 3 + UI spec @ux-ui slice 1): integra
// process status (PM2) + URL pública (Caddy + cert) + cert state em UM
// componente. Coolify/Caprover separam em 3 — pra owner ver health
// completa precisa de 3 lugares. AppStatusCard é 1.

export type AppStatusCardStatus =
  | 'installing'
  | 'running'
  | 'stopped'
  | 'error'
  | 'uninstalling';

export type CertStatusCode =
  | 'pending'
  | 'issued'
  | 'failed'
  | 'http_only_fallback'
  | 'removed';

export interface AppStatusCardProps {
  slug: string;
  version: string;
  status: AppStatusCardStatus;
  port: number | null;
  domain?: {
    hostname: string;
    scheme: 'https' | 'http';
    certStatus: CertStatusCode;
    expiresAt: Date | null;
  } | null;
  lastStartedAt: Date | null;
}

// Status → Tailwind badge classes via CSS variables (light + dark variants
// resolvem via globals.css tokens — slice 27).
const STATUS_TOKENS: Record<
  AppStatusCardStatus,
  { dot: string; label: string }
> = {
  running: { dot: 'bg-app-running', label: 'text-app-running' },
  installing: { dot: 'bg-install-pending animate-pulse', label: 'text-install-pending' },
  uninstalling: { dot: 'bg-install-pending animate-pulse', label: 'text-install-pending' },
  stopped: { dot: 'bg-app-idle', label: 'text-app-idle' },
  error: { dot: 'bg-danger', label: 'text-danger' },
};

export function AppStatusCard(props: AppStatusCardProps) {
  const t = useTranslations('apps.status');
  const statusToken = STATUS_TOKENS[props.status];
  // http_only_fallback is rendered as a warning even when status is running.
  const showHttpFallbackBadge =
    props.domain?.certStatus === 'http_only_fallback';

  return (
    <Link
      href={`/apps/${props.slug}`}
      className="block transition-shadow hover:shadow-md"
    >
      <Card className="h-full">
        <CardHeader>
          <div className="flex items-baseline justify-between gap-2">
            <CardTitle className="truncate">{props.slug}</CardTitle>
            <span className="shrink-0 font-mono text-xs text-muted">
              v{props.version}
            </span>
          </div>
          <CardDescription>
            <span
              className={cn(
                'inline-flex items-center gap-2 text-xs font-medium',
                statusToken.label,
              )}
            >
              <span
                className={cn('h-2 w-2 rounded-full', statusToken.dot)}
                aria-hidden="true"
              />
              {t(props.status)}
            </span>
            {showHttpFallbackBadge && (
              <span className="ml-2 inline-flex items-center gap-1 text-xs text-warning">
                · {t('http_only_fallback')}
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {props.domain ? (
            <div className="truncate">
              <span className="font-mono text-xs text-fg">
                {props.domain.scheme}://{props.domain.hostname}
              </span>
            </div>
          ) : props.port !== null ? (
            <div className="truncate text-xs text-muted">
              localhost:{props.port} · sem domínio público
            </div>
          ) : null}
          {props.domain?.expiresAt && (
            <div className="text-xs text-muted">
              Cert expira em{' '}
              {props.domain.expiresAt.toISOString().slice(0, 10)}
            </div>
          )}
          {props.lastStartedAt && props.status === 'running' && (
            <div className="text-xs text-muted">
              Iniciado em {props.lastStartedAt.toISOString().slice(0, 16).replace('T', ' ')}
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
