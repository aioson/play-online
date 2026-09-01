'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Database } from 'lucide-react';

import { Button } from '../ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card.js';
import {
  createDatabaseForAppAction,
  injectDatabaseEnvAction,
  removeDatabaseForAppAction,
  type AppDatabaseSummary,
  type DatabaseEngine,
} from '../../lib/database-actions.js';
import { expectedDeleteConfirmation } from '../../lib/database-confirmation.js';

// Refoundation Phase 4 (AC-refound-06, RULE-refound-05, RULE-refound-06) —
// banco gerenciado 1-clique no detalhe do app, dos dois canais. A credencial
// aparece uma única vez; a remoção passa por modal de confirmação digitada do
// design system, nunca por confirm() nativo.

const ENGINES: DatabaseEngine[] = ['postgres', 'mysql', 'mariadb'];

export interface ManagedDatabaseCardProps {
  appSlug: string;
  databases: AppDatabaseSummary[];
}

interface Credentials {
  databaseName: string;
  username: string;
  password: string;
  connectionString: string;
  envVarName: string;
}

/** Estado do card: criar, injetar no .env e remover com confirmação. */
function useManagedDatabase(appSlug: string) {
  const t = useTranslations('apps.detail.database');
  const [engine, setEngine] = useState<DatabaseEngine>('postgres');
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const create = () => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const identifier = appSlug.replace(/-/g, '_').slice(0, 48);
      const result = await createDatabaseForAppAction({
        appSlug,
        engine,
        databaseName: `app_${identifier}`,
        username: `app_${identifier}`,
      });
      if (!result.ok || !result.credentials) {
        setError(result.errorMessage ?? t('errors.createFailed'));
        return;
      }
      setCredentials(result.credentials);
    });
  };

  const inject = () => {
    if (!credentials) return;
    setError(null);
    startTransition(async () => {
      const result = await injectDatabaseEnvAction({
        appSlug,
        envVarName: credentials.envVarName,
        connectionString: credentials.connectionString,
        restart: true,
      });
      if (!result.ok) {
        setError(result.errorMessage ?? t('errors.injectFailed'));
        return;
      }
      setNotice(t('injected', { key: credentials.envVarName }));
    });
  };

  const remove = (databaseServiceId: string) => {
    setError(null);
    startTransition(async () => {
      const result = await removeDatabaseForAppAction({
        appSlug,
        databaseServiceId,
        typedConfirmation: typed,
      });
      if (!result.ok) {
        setError(result.errorMessage ?? t('errors.removeFailed'));
        return;
      }
      setRemovingId(null);
      setTyped('');
      setNotice(t('removed'));
    });
  };

  return {
    engine,
    setEngine,
    credentials,
    setCredentials,
    removingId,
    setRemovingId,
    typed,
    setTyped,
    notice,
    error,
    setError,
    isPending,
    create,
    inject,
    remove,
  };
}

export function ManagedDatabaseCard({ appSlug, databases }: ManagedDatabaseCardProps) {
  const t = useTranslations('apps.detail.database');
  const db = useManagedDatabase(appSlug);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {db.error && (
          <p className="text-sm text-danger" role="alert">
            {db.error}
          </p>
        )}
        {db.notice && (
          <p className="text-sm text-success" role="status">
            {db.notice}
          </p>
        )}

        {db.credentials && (
          <CredentialsPanel
            credentials={db.credentials}
            isPending={db.isPending}
            onInject={db.inject}
            onDismiss={() => db.setCredentials(null)}
          />
        )}

        {databases.length === 0 ? (
          <CreateDatabaseForm
            engine={db.engine}
            isPending={db.isPending}
            onEngineChange={db.setEngine}
            onCreate={db.create}
          />
        ) : (
          <ul className="divide-y divide-border">
            {databases.map((database) => (
              <DatabaseRow
                key={database.id}
                appSlug={appSlug}
                database={database}
                isPending={db.isPending}
                removing={db.removingId === database.id}
                typed={db.typed}
                onTypedChange={db.setTyped}
                onStartRemove={() => {
                  db.setRemovingId(database.id);
                  db.setTyped('');
                  db.setError(null);
                }}
                onCancelRemove={() => {
                  db.setRemovingId(null);
                  db.setTyped('');
                }}
                onConfirmRemove={() => db.remove(database.id)}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CreateDatabaseForm({
  engine,
  isPending,
  onEngineChange,
  onCreate,
}: {
  engine: DatabaseEngine;
  isPending: boolean;
  onEngineChange: (engine: DatabaseEngine) => void;
  onCreate: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('empty')}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t('engineLabel')}</span>
          <select
            value={engine}
            onChange={(e) => onEngineChange(e.target.value as DatabaseEngine)}
            className="block rounded border border-border bg-bg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={t('engineLabel')}
          >
            {ENGINES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <Button size="md" onClick={onCreate} disabled={isPending}>
          {isPending ? t('creating') : t('createCta')}
        </Button>
      </div>
    </div>
  );
}

function CredentialsPanel({
  credentials,
  isPending,
  onInject,
  onDismiss,
}: {
  credentials: Credentials;
  isPending: boolean;
  onInject: () => void;
  onDismiss: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(credentials.connectionString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-success/30 bg-success/5 p-4">
      <p className="text-sm font-medium">{t('credentials.title')}</p>
      <p className="text-sm text-muted">{t('credentials.onceWarning')}</p>
      <dl className="space-y-1 text-sm">
        <Row label={t('credentials.database')} value={credentials.databaseName} />
        <Row label={t('credentials.username')} value={credentials.username} />
        <Row label={t('credentials.password')} value={credentials.password} />
      </dl>
      <div>
        <span className="mb-1 block text-sm font-medium">{t('credentials.connectionString')}</span>
        <code className="block break-all rounded border border-border bg-bg p-2 font-mono text-xs">
          {credentials.connectionString}
        </code>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={copy}>
          {copied ? (
            <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
          )}
          {t('credentials.copy')}
        </Button>
        <Button size="sm" onClick={onInject} disabled={isPending}>
          {t('credentials.injectCta', { key: credentials.envVarName })}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t('credentials.dismiss')}
        </Button>
      </div>
    </div>
  );
}

function DatabaseRow({
  appSlug,
  database,
  isPending,
  removing,
  typed,
  onTypedChange,
  onStartRemove,
  onCancelRemove,
  onConfirmRemove,
}: {
  appSlug: string;
  database: AppDatabaseSummary;
  isPending: boolean;
  removing: boolean;
  typed: string;
  onTypedChange: (value: string) => void;
  onStartRemove: () => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const expected = expectedDeleteConfirmation(appSlug);

  return (
    <li className="space-y-3 py-3 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm">
          <p className="font-medium">
            {database.engine} · <span className="font-mono">{database.databaseName}</span>
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted">
            {database.publicPort
              ? t('reachableLoopback', { port: database.publicPort })
              : t('reachableInternal', { host: database.internalHostname })}
          </p>
        </div>
        {!removing && (
          <Button size="sm" variant="danger" onClick={onStartRemove} disabled={isPending}>
            {t('removeCta')}
          </Button>
        )}
      </div>

      {removing && (
        <RemoveDatabaseDialog
          appSlug={appSlug}
          databaseName={database.databaseName}
          typed={typed}
          isPending={isPending}
          onTypedChange={onTypedChange}
          onCancel={onCancelRemove}
          onConfirm={onConfirmRemove}
        />
      )}
    </li>
  );
}

function RemoveDatabaseDialog({
  appSlug,
  databaseName,
  typed,
  isPending,
  onTypedChange,
  onCancel,
  onConfirm,
}: {
  appSlug: string;
  databaseName: string;
  typed: string;
  isPending: boolean;
  onTypedChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const expected = expectedDeleteConfirmation(appSlug);

  return (
    <div className="rounded border border-danger/40 bg-danger/5 p-4" role="dialog" aria-modal="false">
      <h3 className="text-sm font-semibold">{t('remove.title', { name: databaseName })}</h3>
      <p className="mt-1 text-sm text-muted">{t('remove.consequence')}</p>
      <label className="mt-3 block text-sm">
        <span className="mb-1 block">
          {t('remove.typePrompt')} <code className="rounded bg-muted/10 px-1 py-0.5">{expected}</code>
        </span>
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          value={typed}
          onChange={(e) => onTypedChange(e.target.value)}
          className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={t('remove.ariaLabel', { confirmation: expected })}
        />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
          {tCommon('cancel')}
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={onConfirm}
          disabled={isPending || typed.trim() !== expected}
        >
          {isPending ? t('remove.removing') : t('remove.confirmCta')}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="truncate font-mono text-xs">{value}</dd>
    </div>
  );
}
