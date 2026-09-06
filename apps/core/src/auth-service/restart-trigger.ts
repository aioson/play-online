import { connect } from 'node:net';

// RestartTrigger — the core's only way to act on `aioson-auth.service`
// (CAP-ase-service-restart, ADR-ase-04, RULE-ase-14).
//
// The core runs under `NoNewPrivileges=true`, so it can never elevate: `sudo`
// refuses outright there (QA-ASE-401). The privilege the installer grants is a
// systemd socket unit instead — `aioson-auth-restart.socket` listens on
// `/run/aioson/auth-restart.sock`, owned by the service user with mode 0600,
// and every accepted connection spawns the root instance
// `aioson-auth-restart@.service`, whose `ExecStart` is the fixed argument
// `systemctl restart aioson-auth.service` (RULE-ase-05). Nothing is read from
// the connection: connecting is the trigger, and the peer closes the
// connection when the restart job has finished.
//
// The port keeps that boundary injectable, so the monitor is provable without
// a systemd around it, and so the panel can tell "the privilege path is not
// there" (BR-ase-17 — a host provisioned before this feature, or the socket
// unit stopped) from "the unit failed to come back".

export type TriggerResult =
  | { ok: true; durationMs: number }
  | {
      ok: false;
      /**
       * `unavailable`: the socket is missing, refused, unreadable or silent —
       * the installer has to run again (BR-ase-17). `failed`: the connection
       * was established and then broke — the unit itself is suspect.
       */
      reason: 'unavailable' | 'failed';
      message: string;
    };

export interface RestartTrigger {
  /** Fires the restart and resolves once the peer closed the connection. */
  trigger(): Promise<TriggerResult>;
}

/** `ListenStream=` of `scripts/systemd/aioson-auth-restart.socket`. */
export const DEFAULT_AUTH_RESTART_SOCKET = '/run/aioson/auth-restart.sock';

/**
 * The connect errors that mean "no privilege path here", not "the unit broke":
 * no socket file, nobody accepting on it, no permission to open it, or a
 * read-only view of `/run` (`ProtectSystem=strict` without `ReadWritePaths`).
 */
const UNAVAILABLE_CODES = new Set(['ENOENT', 'ENOTDIR', 'ECONNREFUSED', 'EACCES', 'EPERM', 'EROFS']);

/**
 * Upper bound for the whole exchange — connect plus the peer's close, which
 * only arrives after `systemctl restart` returned. The Auth unit has systemd's
 * default stop timeout in front of its start, so this is generous on purpose.
 */
const DEFAULT_TRIGGER_TIMEOUT_MS = 90_000;

export interface SocketRestartTriggerOptions {
  socketPath: string;
  timeoutMs?: number;
}

export class SocketRestartTrigger implements RestartTrigger {
  private readonly socketPath: string;
  private readonly timeoutMs: number;

  constructor(opts: SocketRestartTriggerOptions) {
    this.socketPath = opts.socketPath;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TRIGGER_TIMEOUT_MS;
  }

  trigger(): Promise<TriggerResult> {
    return new Promise((resolve) => {
      const start = Date.now();
      let settled = false;
      let connected = false;
      const socket = connect({ path: this.socketPath });

      const finish = (result: TriggerResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(result);
      };
      const timer = setTimeout(() => {
        finish({
          ok: false,
          reason: 'unavailable',
          message: `${this.socketPath}: no answer within ${this.timeoutMs}ms`,
        });
      }, this.timeoutMs);

      socket.on('connect', () => {
        connected = true;
      });
      socket.on('error', (err: NodeJS.ErrnoException) => {
        const code = err.code ?? '';
        finish({
          ok: false,
          reason: !connected && UNAVAILABLE_CODES.has(code) ? 'unavailable' : 'failed',
          message: `${this.socketPath}: ${code || err.message}`,
        });
      });
      // The peer's close is the completion signal: systemd closes the accepted
      // connection when the restart instance has exited.
      socket.on('close', (hadError) => {
        if (hadError) return; // 'error' already settled it
        if (!connected) {
          finish({
            ok: false,
            reason: 'unavailable',
            message: `${this.socketPath}: closed before the connection was established`,
          });
          return;
        }
        finish({ ok: true, durationMs: Date.now() - start });
      });
    });
  }
}
