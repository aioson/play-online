'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Database, Download, Link2, SquareTerminal } from 'lucide-react';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import {
  applyAppMigrationsAction,
  connectExternalDatabaseAction,
  createAppDatabaseAction,
  createAppDumpAction,
  registerExternalDatabaseAction,
  removeDatabaseForAppAction,
  testAppDatabaseConnectionAction,
  type AppDatabaseChangeState,
  type AppDatabaseStatusView,
} from '../../lib/database-actions.js';
import { dbServerJobAction, type JobViewModel } from '../../lib/db-server-actions.js';
import { ApplyMigrationsDialog, ConnectExternalDialog, CreateDatabaseDialog, RemoveContainerDialog } from './AppDatabaseDialogs.js';
import { createAppCopy, copyDownloadUrl } from '../../lib/app-container-db-actions.js';
import { useCopyMessages } from './workbench/AppDatabaseCopies.js';
import { jobRunning } from './services/server-labels.js';
import { ServerInstallProgress } from './services/ServerInstallProgress.js';
import { DatabaseConnectionField, useConnectionTest } from './wizard/DatabaseConnectionField.js';

// banco-do-app (CAP-bda-settings, AC-bda-09, AC-bda-10, AC-bda-11) — the card
// "Banco do app" on the app page (it was "Banco gerenciado"). It shows the
// app's database from any origin, without the password: the one the Play
// created on its server, a container created before this feature, or a
// connection the Play did not create. "Criar banco" exists only when there is
// none (RULE-bda-02) and asks no engine; "Aplicar migrations" runs the pending
// ones without a reinstall; every change confirms in the design-system modal.

export interface ManagedDatabaseCardProps {
  appSlug: string;
  /** `null` when the core could not answer — the page still opens. */
  status: AppDatabaseStatusView | null;
}

/** The card's anchor: the update that needs a database links here (BR-bda-12). */
export const APP_DATABASE_CARD_ANCHOR = 'banco-do-app';

/** bancos-gerenciados (AC-bgr-06): where "Abrir na bancada" goes — the workbench with this database selected. */
export function workbenchHref(workbenchKey: string): string {
  return `/workbench?db=${encodeURIComponent(workbenchKey)}`;
}

type Dialog = 'create' | 'apply' | 'connect' | 'remove' | null;
type Busy = 'create' | 'apply' | 'connect' | 'remove' | 'dump' | 'register' | null;
type Outcome = { tone: 'success' | 'error'; text: string } | null;

const ENGINES = new Set(['mariadb', 'mysql', 'postgresql']);

/** The engine as the i18n catalog names it. */
export function engineLabelKey(engine: string | undefined): string {
  return `database.engines.${engine && ENGINES.has(engine) ? engine : 'unknown'}`;
}

/** bancos-gerenciados (AC-bgr-18): where "Baixar dump" sends the browser once the dump is written. */
/** The engine as Serviços names it, for the install progress on the card. */
export function engineName(engine?: string | null): string {
  return engine === 'postgresql' ? 'PostgreSQL' : engine === 'mariadb' ? 'MariaDB' : engine === 'mysql' ? 'MySQL' : '—';
}

export function dumpDownloadHref(dumpId: string): string {
  return `/api/dumps/download?id=${encodeURIComponent(dumpId)}`;
}

/** What the card says after a change, from what the core answered (never a password: the core sends none). */
export function outcomeText(
  action: Exclude<Busy, null | 'remove' | 'dump'>,
  result: AppDatabaseChangeState,
  t: (key: string, values?: Record<string, string | number>) => string,
  tWizard: (key: string, values?: Record<string, string | number>) => string,
): Outcome {
  if (result.ok) {
    const done =
      action === 'create'
        ? t('result.created')
        : action === 'register'
          ? t('result.registered')
        : action === 'connect'
          ? t('result.connected')
          : result.applied > 0
            ? t('result.applied', { count: result.applied })
            : t('result.nonePending');
    return { tone: 'success', text: result.restarted || action === 'apply' || action === 'register' ? done : `${done}. ${t('result.notRestarted')}` };
  }
  if (result.reason === 'migration_failed') {
    const head = result.failedMigration ? t('failure.migration_failed_named', { name: result.failedMigration }) : t('failure.migration_failed');
    return { tone: 'error', text: result.message ? `${head} ${result.message}` : head };
  }
  const known = new Set([
    'already_exists',
    'play_server_unavailable',
    'play_server_available',
    'name_conflict',
    'create_failed',
    'no_database',
    'no_migrations',
    'targets_play_database',
  ]);
  if (known.has(result.reason)) return { tone: 'error', text: t(`failure.${result.reason}`) };
  // The connection passed its test in the field a moment ago; if the core's
  // own test refuses it now, the cause still has its text. (An engine mismatch
  // cannot come back here: the field tested against the same engine.)
  const connection = new Set(['invalid_format', 'unreachable', 'auth_failed', 'database_missing', 'forbidden_target', 'rate_limited']);
  if (connection.has(result.reason)) return { tone: 'error', text: tWizard(`database.external.failure.${result.reason}`) };
  return { tone: 'error', text: t('failure.failed') };
}

function useAppDatabaseCard(appSlug: string, runningInstall: JobViewModel | null, containerKey?: string) {
  const copyMessages = useCopyMessages();
  const t = useTranslations('apps.detail.database');
  const tWizard = useTranslations('wizard');
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [typed, setTyped] = useState('');
  // QA-BGR-F2: reloaded while the server installs, the card follows it again;
  // it creates the database by itself only when "Criar banco" asked for it here.
  const [serverJob, setServerJob] = useState<JobViewModel | null>(runningInstall);
  const createWhenUp = useRef(false);
  const [, startTransition] = useTransition();
  const connection = useConnectionTest((url) => testAppDatabaseConnectionAction(appSlug, url));

  const run = (action: Exclude<Busy, null | 'remove' | 'dump'>, call: () => Promise<AppDatabaseChangeState>) => {
    setDialog(null);
    setOutcome(null);
    setBusy(action);
    startTransition(async () => {
      const result = await call();
      // AC-bgr-28: the server of the app's engine is being installed first —
      // the card follows the job and creates the database when it is up.
      if (!result.ok && result.reason === 'server_installing' && 'job' in result) {
        createWhenUp.current = true;
        setServerJob(result.job);
        return;
      }
      setBusy(null);
      setOutcome(outcomeText(action, result, t, tWizard));
      if (result.ok) {
        setServerJob(null);
        router.refresh();
      }
    });
  };

  // RULE-bgr-23: the install runs on the server; the card reads it every 1.5 s.
  const followed = serverJob && jobRunning(serverJob) ? serverJob.id : null;
  useEffect(() => {
    if (!followed) return;
    const timer = setInterval(async () => {
      const answer = await dbServerJobAction(followed);
      if (!answer.ok) return;
      setServerJob(answer.job);
      if (answer.job.state === 'succeeded') {
        if (createWhenUp.current) run('create', () => createAppDatabaseAction(appSlug));
        else router.refresh();
      } else if (!jobRunning(answer.job)) {
        setBusy(null);
        setOutcome({ tone: 'error', text: t('failure.server_install_failed') });
      }
    }, 1_500);
    return () => clearInterval(timer);
  }, [followed]); // eslint-disable-line react-hooks/exhaustive-deps -- follow one job at a time

  /** AC-bgr-18: the core writes the dump; the browser then downloads it through the session-checked route. */
  const dump = () => {
    setOutcome(null);
    setBusy('dump');
    startTransition(async () => {
      if (containerKey) {
        const copy = await createAppCopy(containerKey);
        setBusy(null);
        if (!copy.ok) { setOutcome({ tone: 'error', text: copyMessages.failure(copy) }); return; }
        const url = await copyDownloadUrl({ databaseKey: containerKey, id: copy.id });
        if (url) window.location.assign(url); else setOutcome({ tone: 'error', text: copyMessages.t('failed') });
        return;
      }
      const result = await createAppDumpAction(appSlug);
      setBusy(null);
      if (!result.ok) {
        setOutcome({ tone: 'error', text: result.reason === 'dump_failed' ? t(`dumpFailure.${result.cause ?? 'failed'}`) : t('dumpFailure.failed') });
        return;
      }
      setOutcome({ tone: 'success', text: t('result.dumped', { file: result.file }) });
      window.location.assign(dumpDownloadHref(result.dumpId));
    });
  };

  const removeContainer = (databaseServiceId: string) => {
    setBusy('remove');
    setOutcome(null);
    startTransition(async () => {
      const result = await removeDatabaseForAppAction({ appSlug, databaseServiceId, typedConfirmation: typed });
      setBusy(null);
      if (!result.ok) {
        setOutcome({ tone: 'error', text: result.errorMessage ?? t('errors.removeFailed') });
        return;
      }
      setDialog(null);
      setTyped('');
      setOutcome({ tone: 'success', text: t('result.removed') });
      router.refresh();
    });
  };

  return {
    dialog,
    open: (next: Exclude<Dialog, null>) => {
      setOutcome(null);
      setTyped('');
      setDialog(next);
    },
    close: () => setDialog(null),
    busy,
    outcome,
    typed,
    setTyped,
    connection,
    serverJob,
    create: () => run('create', () => createAppDatabaseAction(appSlug)),
    apply: () => run('apply', () => applyAppMigrationsAction(appSlug)),
    connect: () => run('connect', () => connectExternalDatabaseAction(appSlug, connection.value.trim())),
    register: () => run('register', () => registerExternalDatabaseAction(appSlug)),
    dump,
    removeContainer,
  };
}

export function ManagedDatabaseCard({ appSlug, status }: ManagedDatabaseCardProps) {
  const t = useTranslations('apps.detail.database');
  const card = useAppDatabaseCard(appSlug, status?.serverJob ?? null, status?.kind === 'container' && !status.containerId ? status.workbenchKey : undefined);
  const tested = card.connection.state.kind === 'ok' ? card.connection.state : null;

  return (
    <Card id={APP_DATABASE_CARD_ANCHOR} className="scroll-mt-4" data-app-database-card data-kind={status?.kind ?? 'unavailable'}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {card.busy && (
          <p className="text-sm text-muted" role="status" aria-live="polite" data-app-database-progress={card.busy}>
            {card.serverJob && jobRunning(card.serverJob) ? t('progress.install', { engine: engineName(status?.playServer.engine) }) : t(`progress.${card.busy}`)}
          </p>
        )}
        {card.serverJob && (
          <div className="rounded-md border border-border" data-app-database-install>
            <ServerInstallProgress job={card.serverJob} engine={engineName(status?.playServer.engine)} version={null} busy={card.busy !== null && jobRunning(card.serverJob)} onRetry={card.create} />
          </div>
        )}
        {card.outcome && (
          <p
            className={`text-sm ${card.outcome.tone === 'success' ? 'text-success' : 'text-danger'}`}
            role={card.outcome.tone === 'success' ? 'status' : 'alert'}
            data-app-database-outcome={card.outcome.tone}
          >
            {card.outcome.text}
          </p>
        )}

        {!status ? (
          <p className="text-sm text-muted">{t('unavailable')}</p>
        ) : status.kind === 'none' ? (
          <NoDatabase
            status={status}
            busy={card.busy !== null}
            onCreate={() => card.open('create')}
            connectionField={
              <DatabaseConnectionField
                value={card.connection.value}
                onChange={card.connection.setValue}
                state={card.connection.state}
                onTest={card.connection.test}
                onInvalid={card.connection.markInvalid}
                appEngine={status.playServer.engine ?? null}
                disabled={card.busy !== null}
              />
            }
            canConnect={tested !== null}
            onConnect={() => card.open('connect')}
          />
        ) : (
          <DatabaseDetails
            status={status}
            busy={card.busy !== null}
            onApply={() => card.open('apply')}
            onRemove={() => card.open('remove')}
            onDump={card.dump}
            onRegister={card.register}
          />
        )}
      </CardContent>

      <CreateDatabaseDialog
        open={card.dialog === 'create'}
        appSlug={appSlug}
        busy={card.busy !== null}
        onClose={card.close}
        onConfirm={card.create}
        {...(status?.plan === 'install_server' ? { installEngine: engineName(status.playServer.engine) } : {})}
      />
      <ApplyMigrationsDialog
        open={card.dialog === 'apply'}
        appSlug={appSlug}
        pending={status?.pendingMigrations ?? null}
        busy={card.busy !== null}
        onClose={card.close}
        onConfirm={card.apply}
      />
      <ConnectExternalDialog
        open={card.dialog === 'connect'}
        appSlug={appSlug}
        host={tested?.host ?? ''}
        busy={card.busy !== null}
        onClose={card.close}
        onConfirm={card.connect}
      />
      {status?.kind === 'container' && status.containerId && (
        <RemoveContainerDialog
          open={card.dialog === 'remove'}
          appSlug={appSlug}
          databaseName={status.name ?? ''}
          typed={card.typed}
          onTypedChange={card.setTyped}
          busy={card.busy !== null}
          onClose={card.close}
          onConfirm={() => card.removeContainer(status.containerId!)}
        />
      )}
    </Card>
  );
}

function NoDatabase({
  status,
  busy,
  onCreate,
  connectionField,
  canConnect,
  onConnect,
}: {
  status: AppDatabaseStatusView;
  busy: boolean;
  onCreate: () => void;
  connectionField: React.ReactNode;
  canConnect: boolean;
  onConnect: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  const tWizard = useTranslations('wizard');

  if (status.playServer.reason === 'file_database') {
    return <p className="text-sm text-muted">{t('fileDatabase')}</p>;
  }
  if (status.canCreate) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" data-app-database-plan={status.plan ?? 'play_server'}>
          {status.plan === 'install_server'
            ? t('emptyInstall', { engine: engineName(status.playServer.engine) })
            : status.plan === 'managed_server'
              ? t('emptyManaged', { engine: engineName(status.playServer.engine) })
              : t('empty')}
        </p>
        <Button size="sm" onClick={onCreate} disabled={busy} data-app-database-action="create">
          {t('createCta')}
        </Button>
      </div>
    );
  }
  if (status.canConnectExternal) {
    return (
      <div data-app-database-external>
        <p className="text-sm">
          {tWizard(`database.reason.${status.playServer.reason ?? 'no_privilege'}`, {
            server: tWizard(engineLabelKey(status.playServer.engine)),
            engine: tWizard(engineLabelKey(status.playServer.engine)),
          })}
        </p>
        {connectionField}
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={onConnect} disabled={busy || !canConnect} data-app-database-action="connect">
            {t('connectCta')}
          </Button>
        </div>
      </div>
    );
  }
  return <p className="text-sm text-muted">{t('empty')}</p>;
}

function DatabaseDetails({
  status,
  busy,
  onApply,
  onRemove,
  onDump,
  onRegister,
}: {
  status: AppDatabaseStatusView;
  busy: boolean;
  onApply: () => void;
  onRemove: () => void;
  onDump: () => void;
  onRegister: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  const tWizard = useTranslations('wizard');
  const location =
    status.kind === 'play_server'
      ? t('location.play_server')
      : status.kind === 'installed_server'
        ? t('location.installed_server', { engine: tWizard(engineLabelKey(status.engine)) })
        : status.kind === 'container'
        ? t(status.containerId ? 'location.container' : 'location.appContainer')
        : t('location.external', { host: status.hostLabel ?? '?' });
  // RULE-bgr-02: the Play keeps (and dumps) its own databases and the containers;
  // a connection it never recorded only gets the offer to register it.
  const kept = Boolean(status.workbenchKey) && status.kind !== 'external';
  const unrecorded = status.kind === 'external' && !status.workbenchKey;

  return (
    <div className="space-y-4">
      <dl className="space-y-1.5 text-sm">
        <DetailRow label={t('fields.name')} value={status.name ?? '?'} mono />
        <DetailRow label={t('fields.engine')} value={[tWizard(engineLabelKey(status.engine)), status.version].filter(Boolean).join(' ')} />
        <DetailRow label={t('fields.location')} value={location} />
        {status.hasMigrations && <DetailRow label={t('fields.migrations')} value={migrationsSummary(status, t)} />}
      </dl>
      {status.hasMigrations && <PendingMigrations status={status} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {status.workbenchKey && (
          <Link
            href={workbenchHref(status.workbenchKey)}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-card px-3 text-xs font-semibold text-fg hover:border-border-hover hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
            data-app-database-action="workbench"
          >
            <SquareTerminal className="h-3.5 w-3.5" aria-hidden="true" />
            {t('openWorkbench')}
          </Link>
        )}
        {unrecorded && (
          <Button size="sm" variant="secondary" onClick={onRegister} disabled={busy} className="gap-1.5" data-app-database-action="register">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('registerCta')}
          </Button>
        )}
        {kept && (
          <Button size="sm" variant="secondary" onClick={onDump} disabled={busy} className="gap-1.5" data-app-database-action="dump">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t(status.kind === 'container' && !status.containerId ? 'copyCta' : 'dumpCta')}
          </Button>
        )}
        {status.hasMigrations && <ApplyButton status={status} busy={busy} onApply={onApply} />}
        {status.kind === 'container' && status.containerId && (
          <Button size="sm" variant="danger" onClick={onRemove} disabled={busy} data-app-database-action="remove">
            {t('removeCta')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** AC-bgr-19: "N aplicadas · M pendentes", or that the database did not answer. */
export function migrationsSummary(status: Pick<AppDatabaseStatusView, 'appliedCount' | 'pendingMigrations'>, t: (key: string, values?: Record<string, string | number>) => string): string {
  if (status.appliedCount === undefined || status.pendingMigrations === undefined) return t('migrations.unknown');
  return t('migrations.summary', { applied: status.appliedCount, pending: status.pendingMigrations.length });
}

function PendingMigrations({ status }: { status: AppDatabaseStatusView }) {
  const t = useTranslations('apps.detail.database');
  if (!status.pendingMigrations?.length) return null;
  return (
    <div className="rounded-sm border border-border bg-subtle px-3 py-2 text-sm" data-app-database-pending={status.pendingMigrations.length}>
      <p className="text-secondary">{t('migrations.pendingTitle', { count: status.pendingMigrations.length })}</p>
      <ul className="mt-1 space-y-0.5 font-mono text-xs [overflow-wrap:anywhere]">
        {status.pendingMigrations.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </div>
  );
}

/** "Aplicar migrations" — off, saying so, when nothing is pending (AC-bgr-19). */
function ApplyButton({ status, busy, onApply }: { status: AppDatabaseStatusView; busy: boolean; onApply: () => void }) {
  const t = useTranslations('apps.detail.database');
  const nonePending = status.pendingMigrations !== undefined && status.pendingMigrations.length === 0;
  return (
    <>
      {nonePending && (
        <span className="text-xs text-muted" data-app-database-none-pending>
          {t('migrations.nonePending')}
        </span>
      )}
      <Button size="sm" variant="secondary" onClick={onApply} disabled={busy || nonePending} data-app-database-action="apply">
        {t('applyCta')}
      </Button>
    </>
  );
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-x-4">
      <dt className="text-muted">{label}</dt>
      <dd className={mono ? 'truncate font-mono text-xs' : 'truncate'}>{value}</dd>
    </div>
  );
}
