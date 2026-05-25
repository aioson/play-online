'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { Button } from '../ui/button.js';
import { saveAppEnvAction } from '../../lib/env-actions.js';

// Phase 3 (panel-ui-core, slice 34) — Edit .env form.
// AC-PUC-09:
//   - Pre-filled with non-secret values visible, secrets masked with a
//     reveal toggle.
//   - Save triggers `pm2 restart <slug>` automatically (with a warning
//     banner when the app is currently running).
//   - Operators can add new keys / remove existing ones — Save overwrites
//     the file (same semantics as the install pipeline's write_env step).

export interface EnvField {
  key: string;
  value: string;
  isSecret: boolean;
}

export interface EnvFormGeneratorProps {
  slug: string;
  status: string;
  initialFields: EnvField[];
}

interface RowState extends EnvField {
  id: string;
  revealed: boolean;
}

let rowIdCounter = 0;
const nextRowId = () => `row-${++rowIdCounter}`;

export function EnvFormGenerator({
  slug,
  status,
  initialFields,
}: EnvFormGeneratorProps) {
  const t = useTranslations('apps.env');
  const [rows, setRows] = useState<RowState[]>(() =>
    initialFields.map((f) => ({ ...f, id: nextRowId(), revealed: false })),
  );
  const [restart, setRestart] = useState(true);
  const [message, setMessage] = useState<
    | { kind: 'success'; text: string }
    | { kind: 'error'; text: string }
    | null
  >(null);
  const [isPending, startTransition] = useTransition();

  const isRunning = status === 'running';

  const updateRow = (id: string, patch: Partial<RowState>) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  const removeRow = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
  };

  const addRow = () => {
    setRows((current) => [
      ...current,
      { id: nextRowId(), key: '', value: '', isSecret: false, revealed: true },
    ]);
  };

  const handleSubmit = () => {
    setMessage(null);
    const fields = rows
      .map((r) => ({ key: r.key.trim(), value: r.value }))
      .filter((r) => r.key !== '');

    // Reject duplicates client-side — the server would coalesce them
    // silently otherwise.
    const seen = new Set<string>();
    for (const f of fields) {
      if (seen.has(f.key)) {
        setMessage({ kind: 'error', text: t('duplicateKey', { key: f.key }) });
        return;
      }
      seen.add(f.key);
    }

    startTransition(async () => {
      const result = await saveAppEnvAction(slug, fields, restart);
      if (!result.ok) {
        setMessage({ kind: 'error', text: result.errorMessage ?? t('saveFailed') });
        return;
      }
      const base =
        result.restarted === 'restarted'
          ? t('savedRestarted')
          : result.restarted === 'skipped_not_running'
            ? t('savedSkipped')
            : t('savedNoRestart');
      const suffix = result.restartError
        ? ` ${t('restartErrorSuffix', { error: result.restartError })}`
        : '';
      setMessage({ kind: 'success', text: `${base}${suffix}` });
    });
  };

  return (
    <div className="space-y-4">
      {isRunning && (
        <div
          className="flex items-start gap-2 rounded border border-warning/50 bg-warning/10 p-3 text-sm text-warning"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>{t.rich('runningWarning', { bold: (chunks) => <strong>{chunks}</strong> })}</div>
        </div>
      )}

      <div className="space-y-2">
        {rows.length === 0 && (
          <p className="rounded border border-dashed border-border p-4 text-sm text-muted">
            {t('emptyState')}
          </p>
        )}
        {rows.map((row) => (
          <EnvRow
            key={row.id}
            row={row}
            onUpdate={(patch) => updateRow(row.id, patch)}
            onRemove={() => removeRow(row.id)}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={addRow}>
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('addEntry')}
        </Button>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={restart}
            onChange={(e) => setRestart(e.target.checked)}
            className="accent-primary"
          />
          {t('restartAfterSave')}
        </label>
        <div className="ml-auto">
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending ? t('saving') : t('save')}
          </Button>
        </div>
      </div>

      {message && (
        <p
          className={`text-sm ${
            message.kind === 'success' ? 'text-success' : 'text-danger'
          }`}
          role="alert"
        >
          {message.text}
        </p>
      )}
    </div>
  );
}

function EnvRow({
  row,
  onUpdate,
  onRemove,
}: {
  row: RowState;
  onUpdate: (patch: Partial<RowState>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('apps.env');
  const inputType = row.isSecret && !row.revealed ? 'password' : 'text';
  return (
    <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
      <input
        type="text"
        value={row.key}
        onChange={(e) => onUpdate({ key: e.target.value })}
        placeholder={t('keyPlaceholder')}
        aria-label={t('keyAriaLabel')}
        className="w-48 rounded border border-border bg-transparent px-2 py-1 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <input
        type={inputType}
        value={row.value}
        onChange={(e) => onUpdate({ value: e.target.value })}
        placeholder={t('valuePlaceholder')}
        aria-label={
          row.key
            ? t('valueAriaLabel', { key: row.key })
            : t('valueAriaLabelEmpty')
        }
        className="flex-1 rounded border border-border bg-transparent px-2 py-1 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      />
      {row.isSecret && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onUpdate({ revealed: !row.revealed })}
          aria-label={row.revealed ? t('hideAriaLabel') : t('revealAriaLabel')}
          type="button"
        >
          {row.revealed ? (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={onRemove}
        aria-label={
          row.key ? t('removeAriaLabel', { key: row.key }) : t('removeAriaLabelEmpty')
        }
        type="button"
      >
        <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
      </Button>
    </div>
  );
}
