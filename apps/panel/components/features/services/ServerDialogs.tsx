'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { cn } from '../../../lib/cn.js';
import type { ServerRowViewModel } from '../../../lib/db-server-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { engineName, serverName } from './server-labels.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-21, AC-bgr-22, AC-bgr-42,
// RULE-bgr-10) — the decisions of Serviços, each in the design-system modal:
// install (the package, 127.0.0.1 only, the memory at rest), restart (the apps
// reconnect; the cache comes back empty), uninstall (refused with bound apps;
// the data kept by default, deleted only with the option, the typed name and
// the dump), and the Redis cap with its limits beside the field.

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The memory a server uses at rest, as the install modal tells it. */
const AT_REST_MB: Record<string, number> = { postgresql: 30, mysql: 360, mariadb: 90, redis: 10 };

export function atRestMb(row: Pick<ServerRowViewModel, 'key' | 'engine' | 'packageEngine'>): number {
  if (row.key === 'mysql') return AT_REST_MB[row.packageEngine === 'mariadb' ? 'mariadb' : 'mysql']!;
  return AT_REST_MB[row.engine] ?? 30;
}

/** The core's refusal, shown until the owner edits the field again. */
function useServerError(error: string | null) {
  const [edited, setEdited] = useState(false);
  useEffect(() => setEdited(false), [error]);
  return { error: edited ? null : error, edited: () => setEdited(true) };
}

function useConfirmBusy() {
  const [armedAt, setArmedAt] = useState(0);
  return { arm: () => setArmedAt(Date.now()), armed: () => Date.now() - armedAt >= 400 };
}

export function InstallServerDialog({ row, busy, onClose, onConfirm }: { row: ServerRowViewModel | null; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const t = useTranslations('services.servers');
  const titleId = useId();
  const arming = useConfirmBusy();
  useEffect(() => arming.arm(), [row?.key]); // eslint-disable-line react-hooks/exhaustive-deps -- arm on open only
  if (!row) return null;
  const packageKey = row.key === 'mysql' && row.packageEngine === 'mariadb' ? 'mariadb' : row.key;
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} labelledBy={titleId}>
      <div data-server-dialog="install">
        <DialogTitle id={titleId}>{t('install.title', { name: serverName(row, t) })}</DialogTitle>
        <DialogDescription>{t('install.text')}</DialogDescription>
        <dl className="mt-3 grid grid-cols-[9rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted">{t('install.package')}</dt>
          <dd className="font-mono text-xs">{t(`detail.package.${packageKey}`)}</dd>
          <dt className="text-muted">{t('install.listen')}</dt>
          <dd>{t('install.listenValue')}</dd>
          <dt className="text-muted">{t('install.memory')}</dt>
          <dd>{t('install.memoryValue', { mb: atRestMb(row) })}</dd>
        </dl>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button onClick={() => arming.armed() && onConfirm()} disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="install">
            {t('actions.install')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

export function RestartServerDialog({ row, busy, onClose, onConfirm }: { row: ServerRowViewModel | null; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const t = useTranslations('services.servers');
  const titleId = useId();
  const arming = useConfirmBusy();
  useEffect(() => arming.arm(), [row?.key]); // eslint-disable-line react-hooks/exhaustive-deps -- arm on open only
  if (!row) return null;
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} labelledBy={titleId}>
      <div data-server-dialog="restart">
        <DialogTitle id={titleId}>{t('restart.title', { name: serverName(row, t) })}</DialogTitle>
        <DialogDescription>{t('restart.text')}</DialogDescription>
        {row.key === 'redis-cache' && <p className="mt-2 text-sm text-warning">{t('restart.cacheEmpty')}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button onClick={() => arming.armed() && onConfirm()} disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="restart">
            {t('actions.restart')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

export function UninstallServerDialog({
  row,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  row: ServerRowViewModel | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (input: { purgeData: boolean; typedName?: string }) => void;
}) {
  const t = useTranslations('services.servers');
  const ids = { title: useId(), field: useId(), error: useId() };
  const [purge, setPurge] = useState(false);
  const [typed, setTyped] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  const server = useServerError(error);
  const arming = useConfirmBusy();
  useEffect(() => {
    setPurge(false);
    setTyped('');
    setLocal(null);
    arming.arm();
  }, [row?.key]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on open only (a re-read row is a new object)
  if (!row) return null;
  const name = serverName(row, t);
  if (row.apps.length > 0) return <AppsBoundNotice row={row} onClose={onClose} />;
  const shown = local ?? server.error;
  const submit = () => {
    if (!arming.armed()) return;
    if (purge && typed.trim() !== row.key) return setLocal(t('uninstall.typedMismatch', { key: row.key }));
    onConfirm(purge ? { purgeData: true, typedName: typed.trim() } : { purgeData: false });
  };
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} labelledBy={ids.title} className="border-danger/45">
      <form noValidate onSubmit={(event) => (event.preventDefault(), submit())} data-server-dialog="uninstall">
        <DialogTitle id={ids.title}>{t('uninstall.title', { name })}</DialogTitle>
        <DialogDescription>{t('uninstall.text')}</DialogDescription>
        <fieldset className="mt-3 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">{t('uninstall.dataLegend')}</legend>
          {([false, true] as const).map((value) => (
            <label key={String(value)} className={cn('flex cursor-pointer items-start gap-2 rounded-sm border px-3 py-2', value && purge ? 'border-danger/45' : 'border-border')}>
              <input type="radio" name="purge" checked={purge === value} onChange={() => (setPurge(value), setLocal(null))} className="mt-1" data-server-field={value ? 'purge-data' : 'keep-data'} />
              <span className="flex flex-col">
                <b className="text-sm">{value ? t('uninstall.purge') : t('uninstall.keep')}</b>
                <small className="text-xs text-muted">{value ? t('uninstall.purgeText') : t('uninstall.keepText')}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {purge && (
          <div className="mt-3 flex flex-col gap-1.5">
            <label htmlFor={ids.field} className="text-[13px] font-semibold text-secondary">
              {t('uninstall.typeToConfirm', { key: row.key })}
            </label>
            <input
              id={ids.field}
              type="text"
              required
              value={typed}
              onChange={(event) => (setTyped(event.target.value), setLocal(null), server.edited())}
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              placeholder={row.key}
              aria-invalid={shown ? true : undefined}
              aria-describedby={shown ? ids.error : undefined}
              className={cn('min-h-10 rounded-sm border bg-subtle px-3 font-mono text-sm max-[899px]:min-h-11', shown ? 'border-danger' : 'border-border-strong')}
              data-server-field="typed-server"
            />
          </div>
        )}
        {shown && (
          <p id={ids.error} className="mt-2 text-xs text-danger" role="alert" data-server-error="uninstall">
            {shown}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button type="submit" variant="danger" disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="uninstall">
            {purge ? t('uninstall.confirmPurge') : t('uninstall.confirmKeep')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

/** BR-bgr-14: refused while apps use it — the apps, linked. */
function AppsBoundNotice({ row, onClose }: { row: ServerRowViewModel; onClose: () => void }) {
  const t = useTranslations('services.servers');
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} labelledBy={titleId}>
      <div data-server-dialog="apps-bound">
        <DialogTitle id={titleId}>{t('uninstall.appsTitle', { name: serverName(row, t) })}</DialogTitle>
        <DialogDescription>{t('uninstall.appsText', { count: row.apps.length })}</DialogDescription>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {row.apps.map((slug) => (
            <li key={slug}>
              <Link href={`/apps/${slug}`} className="text-primary-ink underline-offset-2 hover:underline" data-server-app={slug}>
                {slug}
              </Link>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose} className="max-[899px]:min-h-11">
            {t('close')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

/** AC-bgr-22: the cap in whole MB, above what Redis uses and below the VPS memory; the limits beside the field. */
export function maxmemoryError(value: string, limits: { minMb: number; maxMb: number } | null, t: Translate): string | undefined {
  const mb = Number(value);
  if (!value.trim() || !Number.isInteger(mb)) return t('maxmemory.integer');
  if (limits && (mb < limits.minMb || mb > limits.maxMb)) return t('maxmemory.range', { min: limits.minMb, max: limits.maxMb });
  return undefined;
}

export function MaxmemoryDialog({
  row,
  currentMb,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  row: ServerRowViewModel | null;
  currentMb: number | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (mb: number) => void;
}) {
  const t = useTranslations('services.servers');
  const ids = { title: useId(), field: useId(), help: useId(), error: useId() };
  const [value, setValue] = useState('');
  const [local, setLocal] = useState<string | undefined>();
  const server = useServerError(error);
  useEffect(() => {
    setValue(currentMb ? String(currentMb) : '');
    setLocal(undefined);
  }, [row?.key]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on open only (a re-read row is a new object)
  if (!row) return null;
  const usedMb = Math.ceil((row.usage?.memoryUsedBytes ?? 0) / 1048576);
  const shown = local ?? server.error ?? undefined;
  const submit = () => {
    const problem = maxmemoryError(value, null, t);
    if (problem) return setLocal(problem);
    onConfirm(Number(value));
  };
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} labelledBy={ids.title}>
      <form noValidate onSubmit={(event) => (event.preventDefault(), submit())} data-server-dialog="maxmemory">
        <DialogTitle id={ids.title}>{t('maxmemory.title', { name: serverName(row, t) })}</DialogTitle>
        <DialogDescription>{t('maxmemory.text', { engine: engineName(row.engine) })}</DialogDescription>
        <div className="mt-3 flex flex-col gap-1.5">
          <label htmlFor={ids.field} className="text-[13px] font-semibold text-secondary">
            {t('maxmemory.label')}
          </label>
          <input
            id={ids.field}
            type="number"
            inputMode="numeric"
            min={usedMb + 1}
            step={1}
            required
            value={value}
            onChange={(event) => (setValue(event.target.value), setLocal(undefined), server.edited())}
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? ids.error : ids.help}
            className={cn('min-h-10 w-40 rounded-sm border bg-subtle px-3 font-mono text-sm max-[899px]:min-h-11', shown ? 'border-danger' : 'border-border-strong')}
            data-server-field="maxmemory"
          />
          <p id={ids.help} className="text-xs text-muted">
            {t('maxmemory.help', { used: usedMb })}
          </p>
          {shown && (
            <p id={ids.error} className="text-xs text-danger" data-server-error="maxmemory">
              {shown}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="maxmemory">
            {t('maxmemory.save')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
