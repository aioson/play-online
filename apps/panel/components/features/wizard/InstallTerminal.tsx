'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { installStreamUrl } from '../../../lib/install-stream.js';

interface LogEvent {
  seq: number;
  step: string;
  status: 'progress' | 'done' | 'error' | 'warning';
  message: string;
  emittedAt: string;
}

interface Props {
  sessionId: string;
  /**
   * Bumped once a retry has started (AC-bda-07): the core closed the stream
   * when the attempt failed, so a new one opens after the last line shown.
   */
  attempt?: number;
  onComplete?: (finalStep: string) => void;
  onError?: (step: string, message: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  progress: 'text-primary-ink',
  done: 'text-success',
  error: 'text-danger',
  warning: 'text-warning',
};

/**
 * The install log of a session as the core streams it. A new `attempt` opens
 * a new stream after the last line received (AC-bda-07).
 */
function useInstallLogStream({ sessionId, attempt = 0, onComplete, onError }: Props) {
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    setEnded(false);
    const es = new EventSource(installStreamUrl(sessionId, lastSeqRef.current));

    es.onopen = () => setConnected(true);

    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data) as LogEvent;
        lastSeqRef.current = event.seq;
        setEvents((prev) => [...prev, event]);

        if (event.status === 'error') {
          onError?.(event.step, event.message);
        }
      } catch { /* malformed event — ignore */ }
    };

    es.addEventListener('end', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { step: string };
        setEnded(true);
        onComplete?.(data.step);
      } catch { /* ignore */ }
      es.close();
    });

    es.addEventListener('error', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { message?: string };
        if (data.message) {
          setEvents((prev) => [
            ...prev,
            { seq: -1, step: 'system', status: 'error', message: data.message!, emittedAt: new Date().toISOString() },
          ]);
        }
      } catch { /* reconnect handled by EventSource */ }
    });

    es.onerror = () => setConnected(false);

    return () => es.close();
  }, [sessionId, attempt, onComplete, onError]);

  return { events, connected, ended };
}

export function InstallTerminal(props: Props) {
  const t = useTranslations('wizard.terminal');
  const { events, connected, ended } = useInstallLogStream(props);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [events]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">{t('title')}</h3>
        <span className={`text-xs ${connected ? 'text-success' : 'text-muted'}`}>
          {connected ? t('connected') : ended ? t('ended') : t('connecting')}
        </span>
      </div>
      <div
        ref={containerRef}
        className="max-h-[60vh] overflow-auto rounded border border-border bg-bg p-4 font-mono text-xs"
        role="log"
        aria-live="polite"
        aria-label={t('ariaLabel')}
      >
        {events.map((ev, i) => (
          <div key={`${ev.seq}-${i}`} className="flex gap-2 py-0.5">
            <span className="text-muted shrink-0 w-20">
              [{ev.step}]
            </span>
            <span className={`shrink-0 w-16 ${STATUS_COLORS[ev.status] ?? 'text-muted'}`}>
              {ev.status}
            </span>
            <span className="text-fg break-all">{ev.message}</span>
          </div>
        ))}
        {events.length === 0 && !ended && (
          <span className="text-muted">{t('waiting')}</span>
        )}
      </div>
    </div>
  );
}
