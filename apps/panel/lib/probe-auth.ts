import { timingSafeEqual } from 'node:crypto';

// A sonda de quem opera a instalação de fora (`PLAY_PROBE_TOKEN`): o
// `/api/health` (play-online-cloud, AC-cloud-14) e a batida do operador num
// Play hospedado (`/api/heartbeat`, play-vivo CAP-pv-hosted-heartbeat).
//
// Instalação sem sonda configurada é uma sonda que não existe — mesma resposta
// de um token errado, para não virar oráculo de configuração.

/** `Authorization: Bearer <token>` igual a `token`, comparado em tempo constante. */
export function bearerMatches(header: string | null, token: string): boolean {
  if (!token || !header || !/^Bearer\s+/i.test(header)) return false;
  const received = Buffer.from(header.replace(/^Bearer\s+/i, '').trim());
  const expected = Buffer.from(token);
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}

/** A requisição traz o `PLAY_PROBE_TOKEN` do ambiente (falso quando ele não existe). */
export function probeAuthorized(header: string | null, env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return bearerMatches(header, env.PLAY_PROBE_TOKEN ?? '');
}
