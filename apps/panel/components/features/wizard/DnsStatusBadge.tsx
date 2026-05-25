'use client';

import { useTranslations } from 'next-intl';

export type DnsStatus = 'resolved' | 'wrong_ip' | 'unresolved' | null;

interface Props {
  status: DnsStatus;
  resolvedIps?: string[];
  expectedIp?: string;
}

const STYLES: Record<string, string> = {
  resolved: 'border-success/40 bg-success/10 text-fg',
  wrong_ip: 'border-danger/40 bg-danger/10 text-fg',
  unresolved: 'border-warning/40 bg-warning/10 text-fg',
};

const ICONS: Record<string, string> = {
  resolved: '✅',
  wrong_ip: '❌',
  unresolved: '⏳',
};

export function DnsStatusBadge({ status, resolvedIps, expectedIp }: Props) {
  const t = useTranslations('wizard.dns');

  if (!status) return null;

  return (
    <div
      className={`rounded border p-3 text-sm ${STYLES[status] ?? ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="mr-1.5">{ICONS[status]}</span>
      {status === 'resolved' && t('resolved')}
      {status === 'wrong_ip' &&
        t('wrongIp', {
          actual: resolvedIps?.join(', ') ?? '?',
          expected: expectedIp ?? '?',
        })}
      {status === 'unresolved' && t('unresolved')}
    </div>
  );
}
