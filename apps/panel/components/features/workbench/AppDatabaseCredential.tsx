'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogDatabaseView } from '../../../lib/workbench-actions.js';
import { Button } from '../../ui/button.js';
import { AppCredentialDialog } from './AppCredentialDialog.js';

export function AppDatabaseCredential({ database, running }: { database: CatalogDatabaseView; running: boolean }) {
  const t = useTranslations('workbench.appDatabases.credential');
  const [operation, setOperation] = useState<'reveal' | 'rotate' | null>(null);
  const [rotated, setRotated] = useState(false);
  const info = database.credential;
  if (!info) return <p role="alert" className="p-4">{t('unavailable')}</p>;
  return <div className="grid gap-4 p-4 @min-[800px]:grid-cols-2">
    <section className="space-y-3 rounded-md border border-border p-4">
      <h3 className="font-semibold">{t('workbenchTitle')}</h3>
      <p>{t(info.legacyMysql ? 'legacyHelp' : 'workbenchHelp', { user: info.workbenchUser })}</p>
      <Button variant="secondary" disabled={!running || info.legacyMysql} aria-describedby="rotation-note"
        onClick={() => { setRotated(false); setOperation('rotate'); }}>{t('rotate')}</Button>
      <p id="rotation-note" className="text-sm text-muted">{t(info.legacyMysql ? 'legacyReason' : 'rotationNote')}</p>
      {rotated && <p role="status">{t('rotated')}</p>}
    </section>
    <section className="space-y-3 rounded-md border border-border p-4">
      <h3 className="font-semibold">{t('appTitle')}</h3>
      <p>{t('revealHelp')}</p>
      {info.administrator && <p className="text-warning">{t('adminWarning')}</p>}
      <Button onClick={() => setOperation('reveal')}>{t('reveal')}</Button>
      <p className="text-sm text-muted">{t('auditNote')}</p>
    </section>
    {operation && <AppCredentialDialog databaseKey={database.key} name={database.name} administrator={info.administrator}
      operation={operation} onClose={() => setOperation(null)} onRotated={() => { setRotated(true); setOperation(null); }} />}
  </div>;
}
