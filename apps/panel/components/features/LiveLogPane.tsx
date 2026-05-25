'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Download, Pause, Play, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button.js';
import { fetchAppLogsAction } from '../../lib/log-actions.js';

// Phase 3 (panel-ui-core, slice 33) — LiveLogPane.
// AC-PUC-08: tail pm2-logrotate files. Filter stdout/stderr/both, auto-scroll
// opt-in, download .txt. Polling every 5s (architect D3-3 default); the
// PANEL_LOG_STREAMING=sse feature flag opens room for SSE later (v1.1) but
// we ship polling for v1.

const POLL_MS = 5_000;

export type LogStreamFilter = 'stdout' | 'stderr' | 'both';

export interface LiveLogPaneProps {
  slug: string;
  initial: LogsPayload;
}

export interface LogsPayload {
  maxBytes: number;
  chunks: Array<{
    stream: 'stdout' | 'stderr';
    content: string;
    missing: boolean;
  }>;
}

export function LiveLogPane({ slug, initial }: LiveLogPaneProps) {
  const t = useTranslations('apps.logs');
  const [filter, setFilter] = useState<LogStreamFilter>('both');
  const [autoScroll, setAutoScroll] = useState(true);
  const [paused, setPaused] = useState(false);
  const [payload, setPayload] = useState<LogsPayload>(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const preRef = useRef<HTMLPreElement>(null);

  const refresh = (currentFilter: LogStreamFilter) => {
    startTransition(async () => {
      const result = await fetchAppLogsAction(slug, currentFilter);
      if (result.ok) {
        setPayload(result.data);
        setError(null);
      } else {
        setError(result.errorMessage);
      }
    });
  };

  useEffect(() => {
    if (paused) return;
    const handle = setInterval(() => refresh(filter), POLL_MS);
    return () => clearInterval(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, paused]);

  // Auto-scroll on payload change when enabled.
  useEffect(() => {
    if (!autoScroll || !preRef.current) return;
    preRef.current.scrollTop = preRef.current.scrollHeight;
  }, [payload, autoScroll]);

  const visibleText = useMemo(() => {
    const lines: string[] = [];
    for (const chunk of payload.chunks) {
      if (filter !== 'both' && filter !== chunk.stream) continue;
      if (chunk.missing) {
        lines.push(`${t('missing', { stream: chunk.stream })}\n`);
        continue;
      }
      if (chunk.content === '') {
        lines.push(`${t('empty', { stream: chunk.stream })}\n`);
        continue;
      }
      lines.push(`[${chunk.stream}]\n${chunk.content}`);
    }
    return lines.join('\n');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, filter]);

  const handleDownload = () => {
    const blob = new Blob([visibleText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    a.download = `${slug}-${filter}-${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const changeFilter = (next: LogStreamFilter) => {
    setFilter(next);
    refresh(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterButton current={filter} value="both" onChange={changeFilter}>
          {t('filterBoth')}
        </FilterButton>
        <FilterButton current={filter} value="stdout" onChange={changeFilter}>
          {t('filterStdout')}
        </FilterButton>
        <FilterButton current={filter} value="stderr" onChange={changeFilter}>
          {t('filterStderr')}
        </FilterButton>
        <span className="ml-2 text-xs text-muted">
          {t('tailInfo', { kb: (payload.maxBytes / 1024).toFixed(0) })}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-muted">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-primary"
            />
            {t('autoScroll')}
          </label>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? t('resume') : t('pause')}
          >
            {paused ? (
              <>
                <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                {t('resume')}
              </>
            ) : (
              <>
                <Pause className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                {t('pause')}
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refresh(filter)}
            disabled={isPending}
            aria-label={t('refresh')}
          >
            <RefreshCw
              className={`mr-1 h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('refresh')}
          </Button>
          <Button variant="ghost" size="sm" onClick={handleDownload}>
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            {t('download')}
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      <pre
        ref={preRef}
        className="max-h-[60vh] min-h-[20rem] overflow-auto rounded border border-border bg-muted/5 p-3 font-mono text-xs leading-relaxed"
      >
        {visibleText || t('noOutput')}
      </pre>
    </div>
  );
}

function FilterButton({
  current,
  value,
  onChange,
  children,
}: {
  current: LogStreamFilter;
  value: LogStreamFilter;
  onChange: (next: LogStreamFilter) => void;
  children: React.ReactNode;
}) {
  const isActive = current === value;
  return (
    <Button
      variant={isActive ? 'default' : 'outline'}
      size="sm"
      onClick={() => onChange(value)}
      aria-pressed={isActive}
    >
      {children}
    </Button>
  );
}
