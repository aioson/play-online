'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Copy, Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';

import {
  changeServerUserAccessAction,
  changeServerUserPasswordAction,
  createServerUserAction,
  dropServerUserAction,
  type ServerUserRow,
  type UserAccessView,
} from '../../../lib/server-view-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { Drawer } from '../../ui/drawer.js';
import { useToast } from '../../ui/toast.js';
import { NameField } from './ServerDatabasesPanel.js';
import type { ListLoad, useServerView } from './useServerView.js';
import { ConfirmActionDialog } from './WriteConfirmDialog.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-16, RULE-bgr-19,
// RULE-bgr-25) — the "Usuários" tab: one row per user with its hosts, access
// and database; "Criar usuário" hands the generated password back once, with
// reveal and copy; "Trocar senha" does the same for a standalone user;
// "Alterar acesso" never makes an app's user read-only; "Apagar" confirms in
// the design-system modal and is refused, with the way out, for an app's user.

export const USER_NAME_MIN = 3;
export const USER_NAME_MAX = 32;
const NAME = /^[a-z][a-z0-9_]*$/;
const RESERVED = /^(aioson|app_|play)|^(mysql|information_schema|performance_schema|sys|postgres|template0|template1|root)$/;

type Translate = (key: string, values?: Record<string, string | number>) => string;
type Bench = ReturnType<typeof useServerView>;
type Editing = { kind: 'create' } | { kind: 'access'; user: ServerUserRow };
type Secret = { title: string; password: string };

export function userNameError(name: string, taken: readonly string[], t: Translate): string | undefined {
  const value = name.trim();
  if (!value) return t('users.nameRequired');
  if (value.length > USER_NAME_MAX || value.length < USER_NAME_MIN || !NAME.test(value)) return t('users.namePattern');
  if (RESERVED.test(value)) return t('users.nameReserved');
  if (taken.includes(value)) return t('users.nameTaken');
  return undefined;
}

export function userTokenError(token: string, t: Translate): string {
  if (token === 'name_taken') return t('users.nameTaken');
  if (token === 'name_invalid:reserved') return t('users.nameReserved');
  if (token.startsWith('name_invalid')) return t('users.namePattern');
  if (token.startsWith('app_user_access:')) return t('users.appUserAccess', { app: token.slice('app_user_access:'.length) });
  if (token === 'not_found') return t('users.databaseGone');
  return t('failed');
}

export function ServerUsersPanel({ bench, serverLabel }: { bench: Bench; serverLabel: string }) {
  const t = useTranslations('serverView');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [rotating, setRotating] = useState<ServerUserRow | null>(null);
  const [dropping, setDropping] = useState<ServerUserRow | null>(null);
  const hosts = bench.server ? hostsOf(bench.users) : '';
  const databases = useMemo(() => (bench.databases.status === 'ready' ? bench.databases.rows.map((row) => row.name) : []), [bench.databases]);

  return (
    <div data-server-panel="users">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <p className="max-w-[72ch] text-[13px] text-secondary">{t('users.intro', { hosts: hosts || '127.0.0.1' })}</p>
        <Button size="sm" onClick={() => setEditing({ kind: 'create' })} disabled={databases.length === 0} className="gap-1.5 max-[899px]:min-h-11" data-server-action="create-user">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('users.create')}
        </Button>
      </div>
      <UserRows load={bench.users} onAccess={(user) => setEditing({ kind: 'access', user })} onRotate={setRotating} onDrop={setDropping} />
      <UserDrawer editing={editing} serverLabel={serverLabel} databases={databases} bench={bench} onSecret={setSecret} onClose={() => setEditing(null)} />
      <RotatePasswordDialog user={rotating} bench={bench} onSecret={setSecret} onClose={() => setRotating(null)} />
      <DropUserDialog user={dropping} bench={bench} onClose={() => setDropping(null)} />
      <PasswordOnceDialog secret={secret} onClose={() => setSecret(null)} />
    </div>
  );
}

/** The hosts the users of this server enter by (RULE-bgr-25), as the rows show them. */
function hostsOf(load: ListLoad<ServerUserRow>): string {
  const first = load.status === 'ready' ? load.rows.find((row) => !row.appSlug) ?? load.rows[0] : undefined;
  return first?.hosts.join(', ') ?? '';
}

function UserRows({ load, onAccess, onRotate, onDrop }: { load: ListLoad<ServerUserRow>; onAccess: (user: ServerUserRow) => void; onRotate: (user: ServerUserRow) => void; onDrop: (user: ServerUserRow) => void }) {
  const t = useTranslations('serverView');
  if (load.status === 'loading' || load.status === 'idle') return <p className="px-4 py-6 text-sm text-muted">{t('loading')}</p>;
  if (load.status === 'error') return <p className="px-4 py-6 text-sm text-danger" role="alert">{t('loadFailed', { message: load.message })}</p>;
  if (load.rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center" data-server-empty="users">
        <h2 className="text-base font-semibold">{t('users.emptyTitle')}</h2>
        <p className="max-w-[52ch] text-sm text-secondary">{t('users.emptyText')}</p>
      </div>
    );
  }
  return (
    <div role="table" aria-label={t('users.tableLabel')} className="mt-3 text-sm">
      <div role="row" className="grid grid-cols-[minmax(0,2fr)_6rem_minmax(0,1fr)_auto] gap-3 border-y border-border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted max-[899px]:hidden">
        <span role="columnheader">{t('users.columns.name')}</span>
        <span role="columnheader">{t('users.columns.access')}</span>
        <span role="columnheader">{t('users.columns.database')}</span>
        <span role="columnheader" className="sr-only">{t('actions')}</span>
      </div>
      {load.rows.map((user) => (
        <UserRow key={user.name} user={user} onAccess={() => onAccess(user)} onRotate={() => onRotate(user)} onDrop={() => onDrop(user)} />
      ))}
    </div>
  );
}

function UserRow({ user, onAccess, onRotate, onDrop }: { user: ServerUserRow; onAccess: () => void; onRotate: () => void; onDrop: () => void }) {
  const t = useTranslations('serverView');
  const access = user.access === 'full' ? t('users.accessFull') : user.access === 'read' ? t('users.accessRead') : t('users.accessOther');
  return (
    <div role="row" className="grid grid-cols-[minmax(0,2fr)_6rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-2.5 max-[899px]:grid-cols-[minmax(0,1fr)] max-[899px]:gap-1.5" data-server-user={user.name}>
      <span role="cell" className="flex min-w-0 flex-col">
        <b className="truncate font-mono text-[13px]">{user.name}</b>
        <span className="truncate font-mono text-xs text-muted">
          {`@${user.hosts.join(', @')}`}
          {user.appSlug ? ` · ${t('users.appUser', { app: user.appSlug })}` : ''}
        </span>
      </span>
      <span role="cell">
        <span className={user.access === 'full' ? 'rounded-sm border border-primary/45 px-2 py-0.5 text-xs text-primary-ink' : 'rounded-sm border border-border-strong px-2 py-0.5 text-xs text-secondary'} data-server-access={user.access ?? 'none'}>
          {access}
        </span>
      </span>
      <span role="cell" className="truncate font-mono text-xs text-secondary">
        {user.database ?? t('users.noDatabase')}
      </span>
      <span role="cell" className="flex flex-wrap justify-end gap-1">
        {!user.appSlug && (
          <Button size="sm" variant="ghost" onClick={onRotate} className="gap-1.5 max-[899px]:min-h-11" data-server-action="rotate-password" aria-label={t('users.rotateNamed', { name: user.name })}>
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            {t('users.rotate')}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onAccess} className="max-[899px]:min-h-11" data-server-action="change-access" aria-label={t('users.accessNamed', { name: user.name })}>
          {t('users.changeAccess')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDrop} className="gap-1.5 text-danger max-[899px]:min-h-11" data-server-action="drop-user" aria-label={t('users.dropNamed', { name: user.name })}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t('users.drop')}
        </Button>
      </span>
    </div>
  );
}

function UserDrawer({ editing, serverLabel, databases, bench, onSecret, onClose }: { editing: Editing | null; serverLabel: string; databases: string[]; bench: Bench; onSecret: (secret: Secret) => void; onClose: () => void }) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const titleId = useId();
  const ids = { field: useId(), help: useId(), error: useId(), database: useId() };
  const [name, setName] = useState('');
  const [database, setDatabase] = useState('');
  const [access, setAccess] = useState<UserAccessView>('read');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const taken = bench.users.status === 'ready' ? bench.users.rows.map((row) => row.name) : [];

  // The fields start over when the drawer opens — never while the person types.
  useEffect(() => {
    setError(undefined);
    setName('');
    setDatabase(editing?.kind === 'access' ? (editing.user.database ?? databases[0] ?? '') : (databases[0] ?? ''));
    setAccess(editing?.kind === 'access' && editing.user.access === 'full' ? 'full' : 'read');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list of databases is read when the drawer opens
  }, [editing]);

  const save = async () => {
    if (!editing || !bench.server) return;
    if (editing.kind === 'create') {
      const local = userNameError(name, taken, t);
      if (local) return setError(local);
    }
    setBusy(true);
    const serverKey = bench.server.key;
    if (editing.kind === 'create') {
      const created = await createServerUserAction({ serverKey, name: name.trim(), database, access });
      setBusy(false);
      if (!created.ok) return void (bench.refused(created) || setError(userTokenError(created.token, t)));
      onClose();
      void bench.refresh();
      onSecret({ title: t('users.createdTitle', { name: created.user.name }), password: created.password });
      return;
    }
    const changed = await changeServerUserAccessAction({ serverKey, name: editing.user.name, database, access });
    setBusy(false);
    if (!changed.ok) return void (bench.refused(changed) || setError(userTokenError(changed.token, t)));
    onClose();
    void bench.refresh();
    toast.show(t('users.accessChanged', { name: changed.user.name, access: access === 'full' ? t('users.accessFull') : t('users.accessRead') }), { tone: 'done' });
  };

  const creating = editing?.kind === 'create';
  return (
    <Drawer
      open={editing !== null}
      onClose={busy ? () => undefined : onClose}
      labelledBy={titleId}
      closeLabel={t('close')}
      title={<span id={titleId}>{creating ? t('users.createTitle') : t('users.accessTitle', { name: editing?.kind === 'access' ? editing.user.name : '' })}</span>}
      context={t('users.drawerContext', { server: serverLabel })}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button onClick={() => void save()} disabled={busy || !database} className="max-[899px]:min-h-11" data-server-confirm={creating ? 'create-user' : 'change-access'}>
            {creating ? t('users.create') : t('users.saveAccess')}
          </Button>
        </div>
      }
    >
      <form noValidate onSubmit={(event) => (event.preventDefault(), void save())} data-server-dialog={creating ? 'create-user' : 'change-access'}>
        {creating && (
          <NameField id={ids.field} helpId={ids.help} errorId={ids.error} label={t('users.nameLabel')} help={t('users.nameHelp', { min: USER_NAME_MIN, max: USER_NAME_MAX })} value={name} maxLength={USER_NAME_MAX} placeholder="bi_leitura" error={error} onChange={(value) => (setName(value), setError(undefined))} marker="user-name" />
        )}
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor={ids.database} className="text-[13px] font-semibold text-secondary">
            {t('users.databaseLabel')}
          </label>
          <select id={ids.database} value={database} onChange={(event) => setDatabase(event.target.value)} className="min-h-10 rounded-sm border border-border-strong bg-subtle px-3 font-mono text-sm max-[899px]:min-h-11" data-server-field="user-database">
            {databases.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <AccessChoice value={access} onChange={setAccess} />
        {!creating && error && (
          <p className="mt-3 text-xs text-danger" role="alert" data-server-error="access">
            {error}
          </p>
        )}
      </form>
    </Drawer>
  );
}

function AccessChoice({ value, onChange }: { value: UserAccessView; onChange: (value: UserAccessView) => void }) {
  const t = useTranslations('serverView');
  return (
    <fieldset className="mt-4 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-2 text-[13px] font-semibold text-secondary">{t('users.accessLabel')}</legend>
      {(['read', 'full'] as const).map((option) => (
        <label key={option} className="flex cursor-pointer items-start gap-2 rounded-sm border border-border px-3 py-2 hover:bg-card-hover">
          <input type="radio" name="access" value={option} checked={value === option} onChange={() => onChange(option)} className="mt-1" data-server-field={`access-${option}`} />
          <span className="flex flex-col">
            <b className="text-sm">{option === 'full' ? t('users.accessFull') : t('users.accessRead')}</b>
            <small className="text-xs text-muted">{option === 'full' ? t('users.accessFullText') : t('users.accessReadText')}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function RotatePasswordDialog({ user, bench, onSecret, onClose }: { user: ServerUserRow | null; bench: Bench; onSecret: (secret: Secret) => void; onClose: () => void }) {
  const t = useTranslations('serverView');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    if (!user || !bench.server) return;
    setBusy(true);
    const answer = await changeServerUserPasswordAction({ serverKey: bench.server.key, name: user.name });
    setBusy(false);
    onClose();
    if (!answer.ok) {
      bench.refused(answer);
      return;
    }
    onSecret({ title: t('users.rotatedTitle', { name: user.name }), password: answer.password });
  };
  return (
    <ConfirmActionDialog
      open={user !== null}
      title={t('users.rotateTitle', { name: user?.name ?? '' })}
      text={t('users.rotateText')}
      action={t('users.rotate')}
      busy={busy}
      onClose={onClose}
      onConfirm={() => void confirm()}
      marker="rotate-password"
    />
  );
}

function DropUserDialog({ user, bench, onClose }: { user: ServerUserRow | null; bench: Bench; onClose: () => void }) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  if (user?.appSlug) {
    return (
      <Dialog open onClose={onClose} labelledBy={titleId}>
        <div data-server-dialog="app-user">
          <DialogTitle id={titleId}>{t('users.appTitle', { name: user.name, app: user.appSlug })}</DialogTitle>
          <DialogDescription>{t('users.appText')}</DialogDescription>
          <DialogFooter>
            <Button onClick={onClose} className="max-[899px]:min-h-11">
              {t('close')}
            </Button>
          </DialogFooter>
        </div>
      </Dialog>
    );
  }
  const confirm = async () => {
    if (!user || !bench.server) return;
    setBusy(true);
    const answer = await dropServerUserAction({ serverKey: bench.server.key, name: user.name });
    setBusy(false);
    onClose();
    if (!answer.ok) {
      if (!bench.refused(answer)) toast.show(t('failed'), { tone: 'error' });
      return;
    }
    toast.show(t('users.dropped', { name: user.name }), { tone: 'warning' });
    void bench.refresh();
  };
  return (
    <ConfirmActionDialog
      open={user !== null}
      title={t('users.dropTitle', { name: user?.name ?? '' })}
      text={t('users.dropText', { database: user?.database ?? '' })}
      action={t('users.drop')}
      danger
      busy={busy}
      onClose={onClose}
      onConfirm={() => void confirm()}
      marker="drop-user"
    />
  );
}

/** AC-bgr-16: the password, once — hidden until revealed, with copy. */
function PasswordOnceDialog({ secret, onClose }: { secret: Secret | null; onClose: () => void }) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const ids = { title: useId(), field: useId() };
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [secret]);
  if (!secret) return null;
  return (
    <Dialog open onClose={onClose} labelledBy={ids.title}>
      <div data-server-dialog="password-once">
        <DialogTitle id={ids.title}>{secret.title}</DialogTitle>
        <DialogDescription>{t('users.passwordOnce')}</DialogDescription>
        <label htmlFor={ids.field} className="mt-4 block text-[13px] font-semibold text-secondary">
          {t('users.passwordLabel')}
        </label>
        <div className="mt-1.5 flex gap-2">
          <input id={ids.field} type={revealed ? 'text' : 'password'} value={secret.password} readOnly autoComplete="off" className="min-h-10 w-full rounded-sm border border-border-strong bg-subtle px-3 font-mono text-sm max-[899px]:min-h-11" data-server-field="password" />
          <Button variant="ghost" onClick={() => setRevealed((value) => !value)} aria-label={revealed ? t('users.hidePassword') : t('users.showPassword')} className="max-[899px]:min-h-11 max-[899px]:min-w-11">
            {revealed ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </Button>
          <Button
            variant="secondary"
            onClick={() => void navigator.clipboard?.writeText(secret.password).then(() => toast.show(t('users.copied'), { tone: 'done' }))}
            aria-label={t('users.copyPassword')}
            className="max-[899px]:min-h-11 max-[899px]:min-w-11"
            data-server-action="copy-password"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose} className="max-[899px]:min-h-11" data-server-confirm="password-done">
            {t('users.passwordDone')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
