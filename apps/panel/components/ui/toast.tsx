'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

import { cn } from '../../lib/cn.js';

// bancos-gerenciados (AC-bgr-08, AC-bgr-33) — the panel's transient notice:
// "a escrita voltou ao protegido", "consulta salva", and later the Redis
// "Desfazer" for 10 seconds. One polite live region announces each notice. A
// notice never takes the click of what is under it: only its action button
// receives pointer events (the prototype's fix for a toast over "Executar").

export type ToastTone = 'done' | 'warning' | 'error' | 'gate';

export interface ToastAction {
  label: string;
  onAction: () => void;
}

interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastApi {
  show: (text: string, options?: { tone?: ToastTone; action?: ToastAction; durationMs?: number }) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => undefined });

/** Plain notices stay 4.2 s; a notice with an action stays 10 s, the undo window. */
export function toastDuration(hasAction: boolean, override?: number): number {
  return override ?? (hasAction ? 10_000 : 4_200);
}

const TONES: Record<ToastTone, string> = {
  done: 'text-success',
  warning: 'text-warning',
  error: 'text-danger',
  gate: 'text-primary-ink',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(0);
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const show = useCallback<ToastApi['show']>(
    (text, options = {}) => {
      const id = ++next.current;
      setItems((current) => [...current.slice(-3), { id, text, tone: options.tone ?? 'done', ...(options.action ? { action: options.action } : {}) }]);
      setTimeout(() => dismiss(id), toastDuration(Boolean(options.action), options.durationMs));
    },
    [dismiss],
  );
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 left-1/2 z-[70] flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col items-center gap-2"
        data-toasts
      >
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 rounded-sm border border-border-strong bg-solid px-4 py-3 text-[13px] text-fg" data-toast={item.tone}>
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full bg-current', TONES[item.tone])} aria-hidden="true" />
            <span>{item.text}</span>
            {item.action ? (
              <button
                type="button"
                className="pointer-events-auto ml-2 min-h-8 rounded-sm border border-border-strong px-3 text-xs font-semibold hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:min-h-11"
                onClick={() => {
                  item.action?.onAction();
                  dismiss(item.id);
                }}
              >
                {item.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
