'use client';

import type {
  DockerServiceRow, DockerServicesSnapshot, DockerServicesViewResult,
} from '@aioson-play-online/shared';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, useTransition, type ReactNode } from 'react';

import { readDockerServices, startDockerAuth } from '../../../lib/docker-services-actions.js';
import { Button } from '../../ui/button.js';

export function DockerServicesView({ initial }: { initial: DockerServicesViewResult }) {
  const t = useTranslations('services.docker');
  const [view, setView] = useState(initial);
  const [reading, read] = useTransition();
  const [starting, start] = useTransition();
  const [startFailed, setStartFailed] = useState(false);
  const busy = reading || starting;
  const refresh = () => read(async () => {
    setStartFailed(false);
    setView(await readDockerServices());
  });
  const startAuth = () => start(async () => {
    setStartFailed(false);
    setStartFailed(!await startDockerAuth());
    setView(await readDockerServices());
  });

  return (
    <div className="space-y-4">
      <ServicesHeader refresh={refresh} busy={busy} />
      {reading ? (
        <LoadingStatus />
      ) : view.kind === 'docker' ? (
        <DockerServicesContents snapshot={view.snapshot} starting={starting} startFailed={startFailed} startAuth={startAuth} />
      ) : (
        <div className="space-y-3 rounded-lg border border-danger/40 bg-card p-4 text-sm" role="alert">
          <p className="font-semibold">{t('readError')}</p>
          <Button size="sm" variant="outline" onClick={refresh}>{t('retry')}</Button>
        </div>
      )}
    </div>
  );
}

export function DockerServicesLoading() {
  return <div className="space-y-4"><ServicesHeader busy /><LoadingStatus /></div>;
}

function ServicesHeader({ refresh, busy }: { refresh?: () => void; busy: boolean }) {
  const t = useTranslations('services');
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-secondary">{t('docker.subtitle')}</p>
      </div>
      <Button variant="outline" disabled={busy} onClick={refresh}>{t('docker.refresh')}</Button>
    </header>
  );
}

function LoadingStatus() {
  const t = useTranslations('services.docker');
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4 text-sm" role="status" aria-busy="true">
      <p>{t('loading')}</p>
      <div aria-hidden="true" className="space-y-2">
        <div className="h-5 rounded-sm bg-muted/15 motion-safe:animate-pulse" />
        <div className="h-5 rounded-sm bg-muted/15 motion-safe:animate-pulse" />
        <div className="h-5 rounded-sm bg-muted/15 motion-safe:animate-pulse" />
      </div>
    </div>
  );
}

export function DockerServicesContents({ snapshot, starting, startFailed, startAuth }: {
  snapshot: DockerServicesSnapshot; starting: boolean; startFailed: boolean; startAuth: () => void;
}) {
  const t = useTranslations('services.docker');
  const { auth } = snapshot;
  return (
    <>
      <MemorySummary snapshot={snapshot} />
      <ServiceTable title={t('platform')} part={t('service')}>
        <tbody>
          {snapshot.platform.map((row) => (
            <ServiceRow key={row.name ?? row.role} row={row} starting={row.role === 'auth' && starting}
              label={row.role === 'other' ? row.name : t(`platformNames.${row.role}`)} detail={
                row.role === 'database' ? (
                  <details>
                    <summary className="cursor-pointer text-primary">{t('databaseQuestion')}</summary>
                    <p className="mt-1 max-w-md text-secondary">{t('databaseAnswer')}</p>
                  </details>
                ) : row.role === 'auth' ? (
                  <div className="space-y-2">
                    {auth.host === null ? (
                      <>
                        <p>{t('auth.noAddress')} {t(auth.requested ? 'auth.loginRequested' : 'auth.loginUnused')}</p>
                        <Link className="font-medium text-primary underline underline-offset-2" href="/settings#platform-addresses">
                          {t('auth.addAddress')}
                        </Link>
                      </>
                    ) : (
                      <>
                        <p>{row.state === 'missing' ? t('auth.missing') : auth.issue ? t(`auth.${auth.issue}`)
                          : row.state === 'stopped' ? t('auth.stopped') : auth.host}</p>
                        {(row.state === 'stopped' || row.state === 'missing' || starting) && (
                          <Button size="sm" variant="outline" onClick={startAuth} disabled={starting}>
                            {t(starting ? 'auth.starting' : 'auth.start')}
                          </Button>
                        )}
                      </>
                    )}
                    {startFailed && <p role="alert" className="text-danger">{t('auth.startFailed')}</p>}
                  </div>
                ) : row.role === 'other' ? null : t(`platformDetails.${row.role}`)
              } />
          ))}
        </tbody>
      </ServiceTable>
      <ServiceTable title={t('apps')} part={t('part')}>
        {!snapshot.apps.length && <tbody><tr><td colSpan={4} className="p-4" role="status">{t('noApps')}</td></tr></tbody>}
        {snapshot.apps.map((app) => (
          <tbody key={app.slug} className="border-t border-border">
            {app.rows.map((row) => (
              <ServiceRow key={row.name ?? row.role} row={row} unused={row.role === 'redis' && row.state === 'missing'}
                label={row.role === 'app' ? app.name : row.role === 'worker' ? t('worker', { name: row.worker ?? row.name ?? '' })
                  : row.role === 'other' ? row.name : t(`appNames.${row.role}`)}
                detail={row.role === 'database' && app.workbenchKey ? (
                  <Link className="font-medium text-primary underline underline-offset-2"
                    href={'/workbench?db=' + encodeURIComponent(app.workbenchKey)}>{t('openWorkbench')}</Link>
                ) : row.role === 'app' ? app.slug : row.role === 'redis' && row.name ? t('redisDetail') : null} />
            ))}
          </tbody>
        ))}
      </ServiceTable>
    </>
  );
}

function MemorySummary({ snapshot }: { snapshot: DockerServicesSnapshot }) {
  const t = useTranslations('services.docker');
  const { memory, apps, platform } = snapshot;
  const platformMb = sumMemory(platform);
  const appsMb = sumMemory(apps.flatMap((app) => app.rows));
  const free = Math.max(0, memory.totalMb - memory.usedMb);
  const other = Math.max(0, memory.usedMb - platformMb - appsMb);
  const platformPercent = Math.min(memory.usedMb, platformMb) * 100 / Math.max(1, memory.totalMb);
  const appsPercent = Math.max(0, Math.min(memory.usedMb - platformMb, appsMb)) * 100 / Math.max(1, memory.totalMb);
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4" data-memory-summary>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <strong>{t('memory', { used: memory.usedMb, total: memory.totalMb })}{' '}
          {memory.swapUsedMb === null ? t('swapUnavailable') : t('swap', { used: memory.swapUsedMb })}</strong>
        <span className="text-muted">{t('readNow')}</span>
      </div>
      <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-muted/25">
        <span className="bg-secondary" style={{ width: platformPercent + '%' }} />
        <span className="bg-primary" style={{ width: appsPercent + '%' }} />
        <span className="bg-muted/60" style={{ width: Math.max(0, memory.usedMb * 100 / Math.max(1, memory.totalMb) - platformPercent - appsPercent) + '%' }} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <MemoryLabel color="bg-secondary">{t('platformMemory', { used: platformMb })}</MemoryLabel>
        <MemoryLabel color="bg-primary">{t('appsMemory', { used: appsMb })}</MemoryLabel>
        {other > 0 && <MemoryLabel color="bg-muted/60">{t('otherMemory', { used: other })}</MemoryLabel>}
        <MemoryLabel color="bg-muted/25">{t('freeMemory', { free })}</MemoryLabel>
      </div>
    </div>
  );
}

function MemoryLabel({ color, children }: { color: string; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className={'size-2 rounded-full ' + color} />{children}</span>;
}

function sumMemory(rows: DockerServiceRow<unknown>[]): number {
  return Math.round(rows.reduce((total, row) => total + (row.memoryBytes ?? 0), 0) / 1024 ** 2);
}

function ServiceTable({ title, part, children }: { title: string; part: string; children: ReactNode }) {
  const t = useTranslations('services.docker');
  return (
    <section className="rounded-lg border border-border bg-card">
      <h2 className="px-4 py-3 text-base font-semibold">{title}</h2>
      <div className="overflow-x-auto" role="region" aria-label={title} tabIndex={0}>
        <table className="w-full min-w-[540px] border-collapse text-left text-sm">
          <thead className="border-y border-border bg-muted/10 text-xs text-secondary">
            <tr>{[part, t('state'), t('memoryColumn'), t('details')].map((column) => (
              <th key={column} scope="col" className="px-4 py-2 font-medium">{column}</th>
            ))}</tr>
          </thead>
          {children}
        </table>
      </div>
    </section>
  );
}

function ServiceRow({ row, label, detail, unused, starting }: {
  row: DockerServiceRow<unknown>; label: ReactNode; detail: ReactNode; unused?: boolean; starting?: boolean;
}) {
  const t = useTranslations('services.docker');
  const format = useFormatter();
  const state = starting ? 'starting' : row.state;
  return (
    <tr className="border-b border-border last:border-b-0" data-container={row.name ?? undefined} data-service-state={state}>
      <th scope="row" className="break-words px-4 py-2.5 font-medium">{label}</th>
      <td className="whitespace-nowrap px-4 py-2.5">
        <span role="status" aria-busy={state === 'starting' || undefined}
          className={state === 'running' ? 'text-success' : 'text-secondary'}>
          {unused ? t('unused') : t(`states.${state}`)}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{row.memoryBytes === null
        ? t(row.state === 'running' ? 'noMeasurement' : 'noUsage')
        : format.number(row.memoryBytes / 1024 ** 2, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 })}</td>
      <td className="px-4 py-2.5 text-secondary">{detail}</td>
    </tr>
  );
}
