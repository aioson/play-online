'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { FolderOpen, Pencil, Trash2 } from 'lucide-react';

import type { SavedQueryViewModel } from '../../../lib/workbench-actions.js';
import { Button } from '../../ui/button.js';
import { Drawer } from '../../ui/drawer.js';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13) — "Consultas
// salvas": each query with its name, database and SQL, and "Abrir" (a new tab
// with that database and SQL, never run by the click), "Renomear" and
// "Apagar" (a design-system modal decides). An empty library says what to do.

export type LibraryLoad = { status: 'loading' } | { status: 'ready'; queries: SavedQueryViewModel[] } | { status: 'error'; message: string };

export function SavedQueriesDrawer({
  open,
  load,
  databaseName,
  onClose,
  onOpen,
  onRename,
  onRemove,
}: {
  open: boolean;
  load: LibraryLoad;
  /** The database's name for a key; `undefined` when the Play no longer knows it. */
  databaseName: (key: string) => string | undefined;
  onClose: () => void;
  onOpen: (query: SavedQueryViewModel) => void;
  onRename: (query: SavedQueryViewModel) => void;
  onRemove: (query: SavedQueryViewModel) => void;
}) {
  const t = useTranslations('workbench.saved');
  const titleId = useId();
  const count = load.status === 'ready' ? load.queries.length : 0;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      closeLabel={t('close')}
      title={<span id={titleId}>{t('drawerTitle')}</span>}
      context={load.status === 'ready' ? t('drawerContext', { count }) : undefined}
      footer={
        <Button variant="ghost" onClick={onClose} className="max-[899px]:min-h-11">
          {t('close')}
        </Button>
      }
    >
      {load.status === 'loading' ? (
        <p className="text-sm text-muted" role="status">
          {t('loading')}
        </p>
      ) : load.status === 'error' ? (
        <p className="text-sm text-danger" role="alert">
          {t('loadFailed', { message: load.message })}
        </p>
      ) : load.queries.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center" data-saved-queries="empty">
          <h2 className="text-base font-semibold">{t('emptyTitle')}</h2>
          <p className="max-w-[42ch] text-sm text-secondary">{t('emptyText')}</p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" data-saved-queries={load.queries.length}>
          {load.queries.map((query) => (
            <li key={query.id} className="flex items-start justify-between gap-3 border-t border-border py-3 first:border-t-0" data-saved-query={query.id}>
              <div className="flex min-w-0 flex-col gap-1">
                <b className="text-sm font-semibold">{query.name}</b>
                <span className="font-mono text-xs text-muted">{databaseName(query.databaseKey) ?? t('databaseGone')}</span>
                <code className="font-mono text-xs text-muted [overflow-wrap:anywhere]">{query.sql.replace(/\s+/g, ' ').slice(0, 240)}</code>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onOpen(query)}
                  disabled={databaseName(query.databaseKey) === undefined}
                  className="gap-1.5 max-[899px]:min-h-11"
                  data-saved-query-action="open"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('open')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onRename(query)} aria-label={t('renameNamed', { name: query.name })} className="max-[899px]:min-h-11 max-[899px]:min-w-11" data-saved-query-action="rename">
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onRemove(query)} aria-label={t('removeNamed', { name: query.name })} className="max-[899px]:min-h-11 max-[899px]:min-w-11" data-saved-query-action="remove">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
