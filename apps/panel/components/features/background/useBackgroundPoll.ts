'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { InternalApiResult } from '../../../lib/internal-api.js';

// play-vivo Phase 1 (CAP-pv-heartbeat) — o polling das telas de trabalho de
// fundo. Chama uma Server Action a cada 10 s e para com a aba oculta: ninguém
// está olhando, e o core não precisa responder a uma tela que ninguém vê. Ao
// voltar à aba, lê na hora em vez de esperar o próximo ciclo.

export const BACKGROUND_POLL_INTERVAL_MS = 10_000;

export interface BackgroundPollState<T> {
  data: T | undefined;
  /** Mensagem da última leitura que falhou; some na próxima que der certo. */
  error: string | undefined;
  loading: boolean;
  /** Lê agora, fora do ciclo — depois de uma ação, por exemplo. */
  refresh: () => Promise<void>;
}

export function useBackgroundPoll<T>(
  action: () => Promise<InternalApiResult<T>>,
  options: { initialData?: T; intervalMs?: number } = {},
): BackgroundPollState<T> {
  const { initialData, intervalMs = BACKGROUND_POLL_INTERVAL_MS } = options;
  const [data, setData] = useState<T | undefined>(initialData);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(initialData === undefined);
  const actionRef = useRef(action);
  actionRef.current = action;
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const result = await actionRef.current();
      if (result.ok) {
        setData(result.data);
        setError(undefined);
      } else {
        setError(result.errorMessage);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;

    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      stop();
      timer = setInterval(() => void refresh(), intervalMs);
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        void refresh();
        start();
      }
    };

    if (initialData === undefined) void refresh();
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // `initialData` só decide a primeira leitura; mudar depois não reinicia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, intervalMs]);

  return { data, error, loading, refresh };
}
