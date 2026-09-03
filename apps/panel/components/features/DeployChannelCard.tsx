'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.js';
import {
  enableDeployChannelAction,
  publishPendingAction,
  type DeployChannelStatus,
  type PendingDeployment,
} from '../../lib/deploy-actions.js';
import type { DeployChannelAccess } from '../../lib/workspace-role.js';
import {
  deriveDeployGate,
  deriveMigrationRequirement,
  DeployGateDialog,
  MigrationNotice,
} from './DeployGateDialog.js';
// Directive-free on purpose: the app detail page is a Server Component and
// calls this during the server render, which a `'use client'` export cannot
// survive. See `lib/app-channel-cards.ts`.
import {
  resolveAppChannelCards,
  type AppInstallSource,
} from '../../lib/app-channel-cards.js';

export type { AppInstallSource };

export type PendingDelivery = PendingDeployment;

export interface DeployChannelCardProps {
  appSlug: string;
  installSource: AppInstallSource;
  status: DeployChannelStatus;
  deliveries: PendingDelivery[];
  /**
   * What this identity may do here (RULE-pdc-06). Resolved on the server and
   * passed in, because the role decides whether the surface exists at all and
   * a client-side answer would be a suggestion rather than a gate.
   */
  access: DeployChannelAccess;
  /** Where the published build is served — the gate names the destination. */
  host: string;
  /** The managed database the backup confirmation is about, when there is one. */
  databaseName?: string | null;
}

export interface PendingDeliveryView {
  total: number;
  visible: PendingDelivery[];
  hasMore: boolean;
}

const COLLAPSED_DELIVERY_LIMIT = 3;


/**
 * AC-pdc-05: the production baseline defines the slice. The newest deliveries
 * are shown first, while expansion keeps the complete accumulated list.
 */
export function derivePendingDeliveryView(
  deliveries: PendingDelivery[],
  lastPublishedAt: string | null,
  expanded: boolean,
): PendingDeliveryView {
  const cutoff = lastPublishedAt ? Date.parse(lastPublishedAt) : Number.NEGATIVE_INFINITY;
  const pending = deliveries
    .filter((delivery) => {
      const deliveredAt = Date.parse(delivery.receivedAt);
      // An unreadable timestamp keeps the delivery visible: hiding work that
      // may still be pending is the worse of the two failures.
      return Number.isNaN(cutoff) || Number.isNaN(deliveredAt) || deliveredAt > cutoff;
    })
    .map((delivery, index) => ({ delivery, index }))
    .sort((left, right) => {
      const timeDifference =
        Date.parse(right.delivery.receivedAt) - Date.parse(left.delivery.receivedAt);
      return Number.isNaN(timeDifference) || timeDifference === 0
        ? left.index - right.index
        : timeDifference;
    })
    .map(({ delivery }) => delivery);

  return {
    total: pending.length,
    visible: expanded ? pending : pending.slice(0, COLLAPSED_DELIVERY_LIMIT),
    hasMore: pending.length > COLLAPSED_DELIVERY_LIMIT,
  };
}

export function DeployChannelCard({
  appSlug,
  installSource,
  status: initialStatus,
  deliveries,
  access,
  host,
  databaseName = null,
}: DeployChannelCardProps) {
  const t = useTranslations('apps.detail.deploy');
  const locale = useLocale();
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [expanded, setExpanded] = useState(false);
  const [enableError, setEnableError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [gateOpen, setGateOpen] = useState(false);
  const [isEnabling, startEnabling] = useTransition();
  const [isPublishing, startPublishing] = useTransition();
  const view = useMemo(
    () => derivePendingDeliveryView(deliveries, status.lastPublishedAt, expanded),
    [deliveries, expanded, status.lastPublishedAt],
  );
  // RULE-pdc-03: the requirement is read before the choice. It is derived from
  // the whole pendency and never from the collapsed slice — a migration
  // declared in the fourth delivery is still run by this publication.
  const migration = useMemo(() => deriveMigrationRequirement(deliveries), [deliveries]);
  const gate = useMemo(
    () =>
      deriveDeployGate(deliveries, {
        host,
        lastPublishedCommit: status.lastPublishedCommit ?? null,
        lastPublishedAt: status.lastPublishedAt,
      }),
    [deliveries, host, status.lastPublishedAt, status.lastPublishedCommit],
  );

  if (!resolveAppChannelCards(installSource).showDeploy) return null;
  // AC-pdc-11: an identity the workspace does not answer for gets no surface
  // at all. Rendering a blocked card would tell them the app is here, which is
  // the one thing an unresolved role must not disclose.
  if (!access.visible) return null;

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date(value));

  const handleEnable = () => {
    setEnableError(null);
    startEnabling(async () => {
      const result = await enableDeployChannelAction(appSlug);
      if (!result.ok) {
        setEnableError(result.errorMessage || t('enable.failed'));
        return;
      }
      setStatus({
        enabled: result.enabled,
        enabledAt: result.enabledAt,
        lastPublishedAt: result.lastPublishedAt,
        lastPublishedBy: result.lastPublishedBy,
        lastPublishedCommit: result.lastPublishedCommit,
      });
      router.refresh();
    });
  };

  const handlePublish = () => {
    setPublishError(null);
    startPublishing(async () => {
      const result = await publishPendingAction(appSlug);
      if (!result.ok) {
        // AC-pdc-09 / AC-pdc-17: a failure keeps the gate's own message and
        // leaves the pendency alone. The list is re-read rather than guessed.
        setPublishError(result.errorMessage || t('publish.failed'));
        setGateOpen(false);
        router.refresh();
        return;
      }
      setGateOpen(false);
      router.refresh();
    });
  };

  if (!status.enabled) {
    return (
      // `off` and not `disabled`: the prototype reserves the disabled state for
      // the MEMBER role, which sees an enabled channel without the action.
      <Card data-state="off" className="border-dashed">
        <DeployCardHeader badge={<StatusBadge tone="neutral">{t('status.disabled')}</StatusBadge>}>
          {t('title')}
        </DeployCardHeader>
        <CardContent className="space-y-3">
          <p className="text-secondary">{t('enable.body')}</p>
          {/* RULE-pdc-11: turning the channel on is the owner's act. A MEMBER
              reads that the channel is off; they do not get the switch. */}
          {access.canPublish ? (
            <Button type="button" variant="outline" onClick={handleEnable} disabled={isEnabling}>
              {isEnabling ? t('enable.enabling') : t('enable.cta')}
            </Button>
          ) : (
            <p className="text-secondary">{t('enable.memberBody')}</p>
          )}
          {enableError && (
            <p className="text-fg" role="alert">
              {enableError}
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  // AC-pdc-12: nothing waiting is a healthy state, not a failure and not an
  // absent card. It stays in place and says when production last moved.
  if (view.total === 0) {
    return (
      <Card data-state="empty" className="border-dashed">
        <DeployCardHeader badge={<StatusBadge tone="success">{t('status.upToDate')}</StatusBadge>}>
          {t('title')}
        </DeployCardHeader>
        <CardContent className="space-y-3">
          {status.lastPublishedAt ? (
            <dl className="space-y-1">
              <MetadataRow label={t('lastPublished')}>
                <time dateTime={status.lastPublishedAt} className="tabular-nums">
                  {formatDate(status.lastPublishedAt)}
                </time>
              </MetadataRow>
              {status.lastPublishedBy && (
                <MetadataRow label={t('publishedBy')}>{status.lastPublishedBy}</MetadataRow>
              )}
              {status.lastPublishedCommit && (
                <MetadataRow label={t('commit')} mono>
                  {status.lastPublishedCommit}
                </MetadataRow>
              )}
            </dl>
          ) : (
            <p className="text-secondary">{t('neverPublished')}</p>
          )}
          <p className="text-secondary">{t('emptyHint')}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-state="pending">
      <DeployCardHeader
        badge={
          <StatusBadge tone="warning">{t('status.pending', { count: view.total })}</StatusBadge>
        }
      >
        {t('title')}
      </DeployCardHeader>
      <CardContent>
        <p className="text-secondary">
          {status.lastPublishedAt
            ? t('pendingSince', { date: formatDate(status.lastPublishedAt) })
            : t('pendingSinceNever')}
        </p>

        {/* RULE-pdc-03 / AC-pdc-08: the requirement is read before the action,
            never in the log afterwards. */}
        <MigrationNotice requirement={migration} />

        <ul className="mt-3" aria-label={t('status.pending', { count: view.total })}>
          {view.visible.map((delivery) => (
            <li
              key={delivery.id}
              className="grid grid-cols-[0.5rem_minmax(0,1fr)] items-start gap-3 border-t border-border py-3 first:border-t-0 sm:grid-cols-[0.5rem_minmax(0,1fr)_7.5rem]"
            >
              <span className="mt-1 h-2 w-2 rounded-full bg-install-pending" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-fg">{delivery.commitMsg ?? delivery.commitHash}</p>
                <p className="mt-1 text-xs text-secondary">
                  {t('deliveryAuthor', { author: delivery.commitAuthor })}{' '}
                  <span aria-hidden="true">·</span>{' '}
                  <code className="font-mono tabular-nums">{delivery.commitHash}</code>
                </p>
              </div>
              <time
                dateTime={delivery.receivedAt}
                className="col-start-2 text-xs tabular-nums text-secondary sm:col-start-3 sm:text-right"
              >
                {formatDate(delivery.receivedAt)}
              </time>
            </li>
          ))}
        </ul>

        {view.hasMore && (
          // The arrow carries the affordance, as in the prototype. The 44px
          // target is spent where the pointer is coarse, not on the desktop
          // density the panel is operated at.
          <button
            type="button"
            className="mt-2 inline-flex items-center py-1 font-medium text-secondary transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-sm:min-h-11"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? t('showRecent') : t('showAll', { count: view.total })}
          </button>
        )}

        {/* RULE-pdc-05: the button opens the gate and never publishes on its
            own. The publication happens on the gate's own confirmation. */}
        {access.canPublish && gate && (
          <div className="mt-4" data-action="publish">
            <Button type="button" onClick={() => setGateOpen(true)} disabled={isPublishing}>
              {isPublishing ? t('gate.publishing') : t('publish.cta')}
            </Button>
            {publishError && (
              <p className="mt-2 text-fg" role="alert">
                {publishError}
              </p>
            )}
          </div>
        )}

        {access.canPublish && gate && (
          <DeployGateDialog
            open={gateOpen}
            appName={appSlug}
            gate={gate}
            databaseName={databaseName}
            publishing={isPublishing}
            onCancel={() => setGateOpen(false)}
            onConfirm={handlePublish}
          />
        )}

        {/* AC-pdc-13: the block belongs to the role and says so. It sits where
            the publish action would be, so what is missing reads as authority
            and never as "there is nothing here to publish". */}
        {access.publishBlockedBy === 'role' && (
          <div
            data-state="role-blocked"
            className="mt-4 rounded-md border border-border bg-subtle p-3"
          >
            <p className="font-semibold text-fg">{t('role.memberTitle')}</p>
            <p className="mt-1 text-secondary">{t('role.memberBody')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The prototype sets the title and the state badge on one row. The shared
 * CardHeader is a block, so the row is composed here instead of handing the
 * primitive flex utilities it would never apply. The title keeps `text-base`,
 * the size the neighbouring Actions and Update cards already use.
 */
function DeployCardHeader({
  children,
  badge,
}: {
  children: React.ReactNode;
  badge: React.ReactNode;
}) {
  return (
    <CardHeader>
      <div className="flex items-center justify-between gap-2">
        <CardTitle className="truncate text-base">{children}</CardTitle>
        {badge}
      </div>
    </CardHeader>
  );
}

function StatusBadge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: 'neutral' | 'success' | 'warning';
}) {
  // AC-pdc-15: the accent stays in the tint and the border, never in the label.
  // On the light ground the accents themselves read between 1.65:1 and 3.45:1,
  // so the text keeps the body ink and the semantic signal rides the surface.
  const toneClass = {
    neutral: 'border-border bg-subtle text-secondary',
    success: 'border-success/50 bg-success/10 text-fg',
    warning: 'border-warning/50 bg-warning/10 text-fg',
  }[tone];

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-sm border px-2 py-1 text-xs font-semibold tabular-nums ${toneClass}`}
    >
      {children}
    </span>
  );
}

function MetadataRow({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[13rem_minmax(0,1fr)] items-baseline gap-x-6">
      <dt className="text-secondary">{label}</dt>
      <dd className={mono ? 'm-0 truncate font-mono text-xs tabular-nums' : 'm-0 truncate'}>
        {children}
      </dd>
    </div>
  );
}
