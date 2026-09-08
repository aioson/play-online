// Refoundation Phase 6 (RULE-refound-08, BR-refound-11) — a decisão do card de
// atualização, isolada como função pura no precedente de
// `database-confirmation.ts`.
//
// O painel nunca oferece uma atualização cuja versão-alvo ele não conseguiu
// determinar. Atualizar e reinstalar baixam o mesmo build do aioson.com, então
// nenhuma das duas é fallback da outra: sem versão publicada em mãos, o card
// não oferece nenhuma.
//
// A consulta tem três desfechos, não dois. "Consultei e o app não está no
// Catálogo que esta conta enxerga" é diferente de "não consegui consultar" —
// as duas impedem a oferta, mas dizem coisas diferentes ao dono.

import type { CatalogEntitlement } from './aioson-com-client.js';

export type PublishedVersionLookup =
  /** O Catálogo respondeu; `version` é `null` quando este app não está nele. */
  | { consulted: true; version: string | null }
  /** Não foi possível consultar (identidade, assinatura ou indisponibilidade). */
  | { consulted: false };

export type UpdateAvailability =
  | { state: 'up_to_date'; version: string }
  | { state: 'update_available'; installedVersion: string; targetVersion: string }
  | { state: 'target_unknown'; cause: 'lookup_failed' | 'not_listed' }
  /** AC-cloud-02: assinatura vencida ou cancelada num app PAID — sem oferta. */
  | { state: 'subscription_expired' };

export function resolveUpdateAvailability(
  installedVersion: string,
  lookup: PublishedVersionLookup,
  entitlement?: CatalogEntitlement,
): UpdateAvailability {
  if (!lookup.consulted) {
    return { state: 'target_unknown', cause: 'lookup_failed' };
  }
  // AC-cloud-02 (RULE-cloud-01): atualizar e reinstalar baixam o mesmo build,
  // e o aioson.com recusaria as duas sem o direito — `expired` e `missing`
  // (assinatura cancelada, BR-cloud-05) tiram a oferta inteira do card. O
  // direito vem da linha do Catálogo desta consulta, nunca de valor gravado no
  // install; num app FREE ele normaliza para `not_required` e não passa aqui.
  if (entitlement === 'expired' || entitlement === 'missing') {
    return { state: 'subscription_expired' };
  }
  if (lookup.version === null || lookup.version.length === 0) {
    return { state: 'target_unknown', cause: 'not_listed' };
  }
  if (lookup.version === installedVersion) {
    return { state: 'up_to_date', version: lookup.version };
  }
  return {
    state: 'update_available',
    installedVersion,
    targetVersion: lookup.version,
  };
}
