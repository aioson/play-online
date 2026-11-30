import type { FastifyReply } from 'fastify';
import { PLAY_CONTRACT_SCHEMA, type PlayErrorCode } from '@aioson-play-online/shared';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-20, RULE-pdvb-20) —
// every refusal of the Play API is `{schema, code, detail}`: the code of §6
// the Play translates, and a technical detail it only shows in the full log.
// The detail is redacted here, at the one exit, so no route has to remember.

export class PlayApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: PlayErrorCode,
    readonly detail: string = '',
  ) {
    super(`${code}: ${detail}`);
  }
}

export function sendFailure(reply: FastifyReply, failure: PlayApiFailure, secrets: readonly string[] = []): FastifyReply {
  return reply.code(failure.status).send({
    schema: PLAY_CONTRACT_SCHEMA,
    code: failure.code,
    detail: redact(failure.detail, secrets),
  });
}

/**
 * RULE-pdvb-03: what a detail may never carry. The known secrets of the
 * process are cut out by value; URLs lose their userinfo and anything shaped
 * like `password=…`, `token=…` or a Bearer loses its value.
 */
export function redact(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length >= 6) out = out.split(secret).join('[redacted]');
  }
  return out
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1[redacted]@')
    .replace(/\b(bearer)\s+[^\s"']+/gi, '$1 [redacted]')
    .replace(/\b([A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|CREDENTIAL|KEY)[A-Z0-9_]*)=([^\s"']+)/gi, '$1=[redacted]')
    .slice(0, 2000);
}

/** The data of a core result, or the §6 refusal it carries, as it is. */
export function unwrap<T>(result: { ok: true; data: T } | { ok: false; code: PlayErrorCode; detail: string; status: number }): T {
  if (result.ok) return result.data;
  throw new PlayApiFailure(result.status, result.code, result.detail);
}
