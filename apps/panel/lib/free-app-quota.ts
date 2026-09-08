// play-online-cloud Phase 4 (CAP-cloud-free-quota, AC-cloud-13) — quota de
// apps FREE por conta. A fonte é `PLAY_FREE_APP_QUOTA` no `.env` (IF-cloud-07),
// injetada pelo provisionador do modo hospedagem; um VPS auto-hospedado não a
// tem e segue sem limite. Apps PAID nunca entram na conta (AC-cloud-13): quem
// chama informa só o número de apps instalados com `catalogPricing = 'free'`.

export interface FreeAppQuotaUsage {
  limit: number;
  used: number;
  /** `false` quando instalar mais um app FREE excederia o limite. */
  allowed: boolean;
}

export type FreeAppQuota = 'unlimited' | FreeAppQuotaUsage;

// Só um inteiro decimal não-negativo descreve um limite; `0` é válido e
// significa "nenhum app FREE" (plano só-pago).
const QUOTA_PATTERN = /^\d+$/;

/**
 * Resolve a quota de apps FREE a partir do ambiente (IF-cloud-07).
 *
 * - Ausente ou vazio → `unlimited` (instalação auto-hospedada, sem quota).
 * - Inteiro ≥ 0 → `{ limit, used, allowed }`; `allowed` é `used < limit`,
 *   então uma conta no limite já não instala o próximo FREE (RULE-cloud-10).
 * - Valor inválido → fail-closed em `limit: 0`: a variável presente diz que o
 *   operador quis limitar, e um typo virando "sem limite" seria a direção
 *   perigosa — mesmo raciocínio do `resolveChannelConfig`. A negação torna a
 *   má configuração visível em vez de enterrá-la.
 */
export function resolveFreeAppQuota(
  env: Record<string, string | undefined>,
  installedFreeCount: number,
): FreeAppQuota {
  const raw = env['PLAY_FREE_APP_QUOTA'];
  if (raw === undefined || raw.trim() === '') return 'unlimited';

  const trimmed = raw.trim();
  const limit = QUOTA_PATTERN.test(trimmed) ? Number(trimmed) : 0;
  return { limit, used: installedFreeCount, allowed: installedFreeCount < limit };
}
