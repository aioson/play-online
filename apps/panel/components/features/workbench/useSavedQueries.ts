'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  createSavedQueryAction,
  listSavedQueriesAction,
  removeSavedQueryAction,
  renameSavedQueryAction,
  updateSavedQueryAction,
  type SavedQueryChange,
  type SavedQueryViewModel,
} from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import type { QueryTab } from './QueryTabs.js';
import type { SaveQueryError, SaveQueryMode } from './SaveQueryDialog.js';
import type { LibraryLoad } from './SavedQueriesDrawer.js';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13) — the library's
// state: the drawer and its list (read from the core each time it opens, so
// it survives a reload by construction), the save/rename dialog, and the
// removal, which confirms in a design-system modal first.

type SaveTarget = { kind: 'tab'; tab: QueryTab; savedName?: string } | { kind: 'rename'; query: SavedQueryViewModel };

function saveError(result: Extract<SavedQueryChange, { ok: false }>): SaveQueryError {
  if (result.reason === 'name_taken') return { kind: 'name_taken' };
  if (result.reason === 'invalid') return { kind: 'invalid', ...(result.message ? { message: result.message } : {}) };
  return { kind: 'failed', ...(result.message ? { message: result.message } : {}) };
}

export function useSavedQueries(callbacks: {
  onSavedFromTab: (tabId: string, query: SavedQueryViewModel) => void;
  onOpen: (query: SavedQueryViewModel) => void;
}) {
  const t = useTranslations('workbench.saved');
  const toast = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [load, setLoad] = useState<LibraryLoad>({ status: 'loading' });
  const [target, setTarget] = useState<SaveTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SaveQueryError | null>(null);
  const [removing, setRemoving] = useState<SavedQueryViewModel | null>(null);

  const refresh = useCallback(async () => {
    setLoad({ status: 'loading' });
    const result = await listSavedQueriesAction();
    setLoad(result.ok ? { status: 'ready', queries: result.data } : { status: 'error', message: result.errorMessage });
  }, []);

  const openDrawer = useCallback(() => {
    setDrawerOpen(true);
    void refresh();
  }, [refresh]);

  /** "Salvar consulta" from a tab; a tab of a saved query also offers "Atualizar <nome>". */
  const askSave = useCallback(async (tab: QueryTab) => {
    setError(null);
    let savedName: string | undefined;
    if (tab.savedQueryId) {
      const list = await listSavedQueriesAction();
      savedName = list.ok ? list.data.find((query) => query.id === tab.savedQueryId)?.name : undefined;
    }
    setTarget({ kind: 'tab', tab, ...(savedName ? { savedName } : {}) });
  }, []);

  const save = useCallback(
    async (name: string) => {
      if (!target) return;
      setBusy(true);
      setError(null);
      const result =
        target.kind === 'rename'
          ? await renameSavedQueryAction({ id: target.query.id, name })
          : await createSavedQueryAction({ name, databaseKey: target.tab.databaseKey, sql: target.tab.sql });
      setBusy(false);
      if (!result.ok) return setError(saveError(result));
      if (target.kind === 'tab') callbacks.onSavedFromTab(target.tab.id, result.query);
      toast.show(target.kind === 'rename' ? t('renamedToast', { name: result.query.name }) : t('savedToast', { name: result.query.name }));
      setTarget(null);
      if (drawerOpen) void refresh();
    },
    [target, callbacks, toast, t, drawerOpen, refresh],
  );

  /** "Atualizar <nome>": the saved query keeps its name and takes this tab's SQL and database. */
  const update = useCallback(async () => {
    if (target?.kind !== 'tab' || !target.tab.savedQueryId) return;
    setBusy(true);
    const result = await updateSavedQueryAction({ id: target.tab.savedQueryId, databaseKey: target.tab.databaseKey, sql: target.tab.sql });
    setBusy(false);
    if (!result.ok) return setError(saveError(result));
    toast.show(t('updatedToast', { name: result.query.name }));
    setTarget(null);
  }, [target, toast, t]);

  const remove = useCallback(async () => {
    if (!removing) return;
    setBusy(true);
    const result = await removeSavedQueryAction(removing.id);
    setBusy(false);
    toast.show(result.ok ? t('removedToast', { name: removing.name }) : t('removeFailed'), { tone: result.ok ? 'warning' : 'error' });
    setRemoving(null);
    void refresh();
  }, [removing, toast, t, refresh]);

  const dialogMode: SaveQueryMode =
    target?.kind === 'rename'
      ? { kind: 'rename', currentName: target.query.name }
      : target?.savedName
        ? { kind: 'from_saved', savedName: target.savedName }
        : { kind: 'new' };

  return {
    drawerOpen,
    load,
    openDrawer,
    closeDrawer: () => setDrawerOpen(false),
    open: (query: SavedQueryViewModel) => {
      callbacks.onOpen(query);
      setDrawerOpen(false);
    },
    target,
    dialogMode,
    initialName: target?.kind === 'rename' ? target.query.name : target?.tab.name && !target.tab.name.startsWith('Consulta ') ? target.tab.name : '',
    busy,
    error,
    askSave: (tab: QueryTab) => void askSave(tab),
    askRename: (query: SavedQueryViewModel) => {
      setError(null);
      setTarget({ kind: 'rename', query });
    },
    closeDialog: () => setTarget(null),
    save: (name: string) => void save(name),
    update: () => void update(),
    removing,
    askRemove: setRemoving,
    cancelRemove: () => setRemoving(null),
    remove: () => void remove(),
  };
}
