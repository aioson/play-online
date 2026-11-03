'use client';

import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';

import { Button } from '../../ui/button.js';

// banco-do-app (CAP-bda-external, AC-bda-06, RULE-bda-05) — the connection to a
// database the owner brings when the Play cannot serve the app. The value
// carries a password, so it is masked with a reveal, never autocompleted nor
// spell-checked. "Testar conexão" runs on the server; the field shows the
// loading, the success (engine and host) or the specific cause, tied to the
// input by `aria-invalid` and `aria-describedby`. The same field serves the
// wizard step and the card on the app page.

export const MAX_DATABASE_URL = 2048;

export type ConnectionFailure =
  | 'invalid_format'
  | 'unreachable'
  | 'auth_failed'
  | 'database_missing'
  | 'engine_mismatch'
  | 'forbidden_target'
  | 'rate_limited'
  | 'failed';

export type ConnectionFieldState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok'; engine: 'mysql' | 'mariadb' | 'postgresql'; host: string; version: string | null }
  | { kind: 'failed'; reason: ConnectionFailure };

const SCHEMES = new Set(['mysql:', 'mariadb:', 'postgres:', 'postgresql:']);

/**
 * The format the field asks for, checked before anything leaves the browser:
 * `mysql://usuário:senha@host:porta/banco` or `postgresql://…`. The server
 * checks it again — this only spares a round trip.
 */
export function looksLikeDatabaseUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_DATABASE_URL) return false;
  try {
    const url = new URL(trimmed);
    return SCHEMES.has(url.protocol.toLowerCase()) && Boolean(url.hostname) && Boolean(url.username) && url.pathname.replace(/^\//, '').length > 0;
  } catch {
    return false;
  }
}

const ENGINE_KEYS = { mysql: 'mysql', mariadb: 'mariadb', postgresql: 'postgresql' } as const;

type TestResult =
  | { ok: true; engine: 'mysql' | 'mariadb' | 'postgresql'; host: string; version: string | null }
  | { ok: false; reason: ConnectionFailure };

/**
 * The field's state around one server test. Editing the value drops the last
 * result — "Continuar" only ever follows a test of what is in the field — and
 * a result that arrives after an edit is ignored for the same reason.
 */
export function useConnectionTest(run: (url: string) => Promise<TestResult>) {
  const [value, setValueState] = useState('');
  const [state, setState] = useState<ConnectionFieldState>({ kind: 'idle' });
  const latest = useRef('');

  const setValue = (next: string) => {
    latest.current = next;
    setValueState(next);
    setState({ kind: 'idle' });
  };

  const test = async () => {
    const tested = latest.current;
    setState({ kind: 'testing' });
    let result: TestResult;
    try {
      result = await run(tested.trim());
    } catch (err) {
      // A redirect to the login is the framework's, not a failed test.
      if (String((err as { digest?: unknown })?.digest ?? '').startsWith('NEXT_REDIRECT')) throw err;
      result = { ok: false, reason: 'failed' };
    }
    if (latest.current !== tested) return;
    setState(result.ok ? { kind: 'ok', engine: result.engine, host: result.host, version: result.version } : { kind: 'failed', reason: result.reason });
  };

  return {
    value,
    setValue,
    state,
    test: () => void test(),
    markInvalid: () => setState({ kind: 'failed', reason: 'invalid_format' }),
  };
}

export interface DatabaseConnectionFieldProps {
  value: string;
  onChange: (value: string) => void;
  state: ConnectionFieldState;
  /** Called with a value that passed the format check; the parent runs the server test. */
  onTest: () => void;
  /** A value that failed the format check — shown as `invalid_format`, never sent. */
  onInvalid: () => void;
  /** The app's engine, named when the connection is of another one. */
  appEngine?: string | null;
  disabled?: boolean;
}

export function DatabaseConnectionField({
  value,
  onChange,
  state,
  onTest,
  onInvalid,
  appEngine,
  disabled = false,
}: DatabaseConnectionFieldProps) {
  const t = useTranslations('wizard');
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const statusId = `${inputId}-status`;
  const [revealed, setRevealed] = useState(false);
  const failed = state.kind === 'failed';

  const test = () => {
    if (!looksLikeDatabaseUrl(value)) onInvalid();
    else onTest();
  };

  return (
    <div className="mt-4 space-y-2" data-database-connection-field data-state={state.kind}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          {t('database.external.label')}
        </label>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="text-muted hover:text-fg"
          aria-label={revealed ? t('envs.hide') : t('envs.reveal')}
          aria-controls={inputId}
        >
          {revealed ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      <input
        id={inputId}
        type={revealed ? 'text' : 'password'}
        inputMode="url"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAX_DATABASE_URL}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (value.trim() && !looksLikeDatabaseUrl(value)) onInvalid();
        }}
        placeholder="mysql://usuario:senha@host:3306/banco"
        aria-invalid={failed}
        aria-describedby={`${helpId} ${statusId}`}
        className={`block w-full rounded border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
          failed ? 'border-danger' : 'border-border'
        }`}
      />
      <p id={helpId} className="text-xs text-muted">
        {t('database.external.help')}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="secondary" onClick={test} disabled={disabled || state.kind === 'testing' || !value.trim()}>
          {state.kind === 'testing' ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t('database.external.testing')}
            </>
          ) : (
            t('database.external.test')
          )}
        </Button>
        <p id={statusId} role="status" aria-live="polite" className="text-sm">
          {state.kind === 'ok' && (
            <span className="flex items-center gap-1.5 text-success" data-connection-result="ok">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('database.external.success', {
                engine: `${t(`database.engines.${ENGINE_KEYS[state.engine]}`)}${state.version ? ` ${state.version}` : ''}`,
                host: state.host,
              })}
            </span>
          )}
          {state.kind === 'failed' && (
            <span className="text-danger" data-connection-result={state.reason}>
              {t(`database.external.failure.${state.reason}`, {
                engine: t(`database.engines.${engineKeyOf(appEngine)}`),
              })}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

function engineKeyOf(engine: string | null | undefined): 'mariadb' | 'mysql' | 'postgresql' | 'unknown' {
  return engine === 'mariadb' || engine === 'mysql' || engine === 'postgresql' ? engine : 'unknown';
}
