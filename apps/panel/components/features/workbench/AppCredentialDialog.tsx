'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getReauthModeAction } from '../../../lib/workbench-actions.js';
import { revealAppCredentialAction, rotateWorkbenchPasswordAction, type RevealedCredential } from '../../../lib/app-container-db-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { ReauthDialog, type ReauthError } from './ReauthDialog.js';

interface Props {
  databaseKey: string;
  name: string;
  administrator: boolean;
  operation: 'reveal' | 'rotate';
  onClose: () => void;
  onRotated: () => void;
}

export function AppCredentialDialog({ databaseKey, name, administrator, operation, onClose, onRotated }: Props) {
  const t = useTranslations('workbench.appDatabases.credential');
  const [mode, setMode] = useState<'password' | 'totp' | null>(null);
  const [error, setError] = useState<ReauthError | null>(null);
  const [credential, setCredential] = useState<RevealedCredential | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const titleId = useId();
  const reveal = operation === 'reveal';
  const title = t(reveal ? 'revealTitle' : 'rotateTitle', { name });
  useEffect(() => {
    let active = true;
    getReauthModeAction().then((value) => { if (active) setMode(value); })
      .catch(() => { if (active) setError({ kind: 'failed' }); });
    return () => { active = false; };
  }, []);

  async function submit({ secret }: { secret: string }) {
    setBusy(true);
    setError(null);
    try {
      const result = reveal ? await revealAppCredentialAction(databaseKey, secret) : await rotateWorkbenchPasswordAction(databaseKey, secret);
      if (!result.ok) setError(result.reason === 'limited' ? { kind: 'limited', until: result.until } : { kind: result.reason });
      else if (result.data) setCredential(result.data);
      else onRotated();
    } catch {
      setError({ kind: 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(t('copied'));
    } catch {
      setCopyStatus(t('copyFailed'));
    }
  }

  if (!credential && mode) return <ReauthDialog open sixDigitCode title={title}
    text={[t(reveal ? 'revealHelp' : 'rotateHelp'), reveal && administrator ? t('adminWarning') : ''].filter(Boolean).join(' ')}
    mode={mode} submitLabel={t(reveal ? 'show' : 'rotate')} busy={busy} error={error} onClose={onClose} onSubmit={submit} />;

  return <Dialog open labelledBy={titleId} onClose={onClose} className="border-primary/45">
    <DialogTitle id={titleId}>{title}</DialogTitle>
    {credential ? <div className="mt-4 space-y-3" data-app-credential-result>
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-2">
        <dt>{t('user')}</dt><dd className="flex flex-wrap items-center gap-2"><code>{credential.user}</code>
          <Button variant="secondary" onClick={() => void copy(credential.user)}>{t('copy')}</Button></dd>
        <dt>{t('password')}</dt><dd className="flex flex-wrap items-center gap-2">
          <code className="break-all" data-app-password>{visible ? credential.password : '••••••••••••'}</code>
          <Button variant="secondary" aria-pressed={visible} onClick={() => setVisible(!visible)}>{t(visible ? 'hide' : 'unmask')}</Button>
          <Button variant="secondary" onClick={() => void copy(credential.password)}>{t('copy')}</Button></dd>
        <dt>{t('database')}</dt><dd><code>{credential.database}</code></dd>
      </dl>
      {credential.administrator && <p className="text-warning">{t('adminWarning')}</p>}
      <DialogDescription>{t('once')}</DialogDescription>
      <p role="status">{copyStatus}</p>
    </div> : <DialogDescription>{t(error ? 'unavailable' : 'loading')}</DialogDescription>}
    <DialogFooter><Button onClick={onClose}>{t('close')}</Button></DialogFooter>
  </Dialog>;
}
