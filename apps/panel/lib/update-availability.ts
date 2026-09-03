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

export type PublishedVersionLookup =
  /** O Catálogo respondeu; `version` é `null` quando este app não está nele. */
  | { consulted: true; version: string | null }
  /** Não foi possível consultar (identidade, assinatura ou indisponibilidade). */
  | { consulted: false };

export type UpdateAvailability =
  | { state: 'up_to_date'; version: string }
  | { state: 'update_available'; installedVersion: string; targetVersion: string }
  | { state: 'target_unknown'; cause: 'lookup_failed' | 'not_listed' };

export function resolveUpdateAvailability(
  installedVersion: string,
  lookup: PublishedVersionLookup,
): UpdateAvailability {
  if (!lookup.consulted) {
    return { state: 'target_unknown', cause: 'lookup_failed' };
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
