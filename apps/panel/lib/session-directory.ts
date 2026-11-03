// licenca-por-workspace (AC-lpw-14, QA-LPW-02) — de quem é cada sessão viva.
//
// `owner_sessions` guarda `owner_user_id` e nada mais sobre a pessoa. A lista
// de Configurações mostrava `local-c8ddf7d157dc`, e o card de Workspace, três
// centímetros acima, mostrava `admin@simulacao.test` — sem nada ligando os
// dois. Revogar "a sessão do co-administrador" virava adivinhação entre agente
// e IP. A página já lê `/members` na mesma renderização; este módulo é o mapa
// id → pessoa que ela passa adiante.
//
// Módulo neutro de propósito: `session-actions.ts` é `'use server'` (só pode
// exportar função assíncrona) e o card é `'use client'` (nenhum módulo de
// servidor pode chamar helper dele — `client-boundary.test.ts`). Um terceiro
// arquivo é o único lugar de onde os dois lados importam a mesma função.

export interface SessionIdentity {
  email: string;
  /** Papel no workspace vinculado; `null` para o dono da instalação. */
  role: string | null;
}

/** Mapa `owner_user_id` → pessoa. Ausente = id desconhecido, não erro. */
export type SessionDirectory = Record<string, SessionIdentity>;

export function buildSessionDirectory(input: {
  owner: { userId: string; email: string } | null;
  members: ReadonlyArray<{ userId: string; email: string; role: string }>;
}): SessionDirectory {
  const directory: SessionDirectory = {};

  for (const member of input.members) {
    if (!member.userId || !member.email) continue;
    directory[member.userId] = { email: member.email, role: member.role };
  }

  // O dono da instalação entra por último e por cima: `installations.owner_email`
  // é a verdade local sobre ele e continua valendo quando o aioson.com não
  // responde ou quando não há workspace vinculado nenhum.
  if (input.owner?.userId && input.owner.email) {
    directory[input.owner.userId] = {
      email: input.owner.email,
      role: directory[input.owner.userId]?.role ?? null,
    };
  }

  return directory;
}

/**
 * Como a sessão se apresenta na linha e no nome acessível do botão de revogar.
 * O id cru continua na tela como segunda linha; aqui vale a pessoa, porque é
 * por ela que quem revoga escolhe.
 */
export function sessionLabel(
  ownerUserId: string,
  directory?: SessionDirectory,
): string {
  return directory?.[ownerUserId]?.email ?? ownerUserId;
}
