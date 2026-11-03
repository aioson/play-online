'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { applyEditsAction, type ExecuteView } from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import { editableKeyColumn } from './ResultGrid.js';

// bancos-gerenciados (AC-bgr-10, BR-bgr-12, BR-bgr-23) — the grid's edits of
// each tab: pending until "Aplicar alterações", which confirms in a modal and
// sends them with the values the grid had read, so the core can tell a row
// someone else changed. A conflict names the keys and changes nothing;
// "Descartar" drops them without touching the database; the seal closing
// (the 10 minutes, or "Voltar ao protegido") discards them too.

type Pending = Record<string, Record<string, string | null>>;
type Rows = Extract<ExecuteView, { kind: 'rows' }>;

export interface EditPayload {
  table: { schema?: string; name: string };
  primaryKey: string;
  edits: Array<{ pk: string; column: string; original: string | null; value: string | null }>;
}

/** The edits to send: each pending cell with the value the grid read for it. */
export function editsFor(result: Rows, pending: Pending): EditPayload | null {
  const keyColumn = editableKeyColumn(result);
  const source = result.source;
  if (keyColumn === -1 || !source?.primaryKey) return null;
  const columnIndex = new Map(result.columns.map((column, index) => [column.name, index]));
  const edits: EditPayload['edits'] = [];
  for (const [pk, cells] of Object.entries(pending)) {
    const row = result.rows.find((candidate) => candidate[keyColumn] === pk);
    if (!row) continue;
    for (const [column, value] of Object.entries(cells)) {
      const original = row[columnIndex.get(column) ?? -1];
      if (original === undefined || (typeof original === 'object' && original !== null)) continue;
      edits.push({ pk, column, original, value });
    }
  }
  return { table: { ...(source.schema ? { schema: source.schema } : {}), name: source.table }, primaryKey: source.primaryKey, edits };
}

export function useGridEdits(onApplied: (tabId: string) => void) {
  const t = useTranslations('workbench.edit');
  const toast = useToast();
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const [conflicts, setConflicts] = useState<Record<string, string[] | null>>({});
  const [confirming, setConfirming] = useState<{ tabId: string; databaseKey: string; payload: EditPayload } | null>(null);
  const [applying, setApplying] = useState(false);

  const edit = useCallback((tabId: string, pk: string, column: string, value: string | null) => {
    setPending((current) => ({ ...current, [tabId]: { ...current[tabId], [pk]: { ...current[tabId]?.[pk], [column]: value } } }));
    setConflicts((current) => ({ ...current, [tabId]: null }));
  }, []);

  /** Drops the pending edits of some tabs (a new result, "Descartar", the seal closing). */
  const discard = useCallback((tabIds: string[]) => {
    setPending((current) => {
      const next = { ...current };
      for (const id of tabIds) delete next[id];
      return next;
    });
    setConflicts((current) => {
      const next = { ...current };
      for (const id of tabIds) delete next[id];
      return next;
    });
  }, []);

  const askApply = useCallback(
    (tabId: string, databaseKey: string, result: Rows) => {
      const payload = editsFor(result, pending[tabId] ?? {});
      if (payload && payload.edits.length > 0) setConfirming({ tabId, databaseKey, payload });
    },
    [pending],
  );

  const apply = useCallback(async () => {
    if (!confirming) return;
    setApplying(true);
    const answer = await applyEditsAction({ databaseKey: confirming.databaseKey, ...confirming.payload });
    setApplying(false);
    const tabId = confirming.tabId;
    setConfirming(null);
    if (!answer.ok) {
      toast.show(t('applyFailed', { message: answer.errorMessage }), { tone: 'error' });
      return;
    }
    if (answer.data.kind === 'conflicts') {
      setConflicts((current) => ({ ...current, [tabId]: answer.data.kind === 'conflicts' ? answer.data.conflicts : null }));
      return;
    }
    discard([tabId]);
    toast.show(t('applied', { count: answer.data.rows, table: confirming.payload.table.name }), { tone: 'done' });
    onApplied(tabId);
  }, [confirming, discard, onApplied, t, toast]);

  return {
    pendingOf: (tabId: string): Pending => pending[tabId] ?? {},
    conflictsOf: (tabId: string): string[] | null => conflicts[tabId] ?? null,
    edit,
    discard,
    confirming,
    applying,
    askApply,
    apply: () => void apply(),
    cancelApply: () => setConfirming(null),
  };
}
