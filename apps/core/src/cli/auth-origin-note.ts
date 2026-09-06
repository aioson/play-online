import type { PrismaClient } from '@prisma/client';

// auth-servico-embarcado (CAP-ase-origin-sync, AC-ase-14 — correção QA-ASE-403)
//
// As origens permitidas do vínculo no Auth são mantidas pelas actions de
// domínio do painel, e só podem ser: o Bearer do dono é resolvido da sessão do
// operador e existe apenas no servidor do painel (RULE-ase-02). O core, que é
// quem serve a CLI, não tem como falar com a API administrativa do Auth.
//
// Consequência: `domain-add` e `domain-rm` mexem no Caddy sem tocar o vínculo.
// O QA encontrou a metade cara disso — remover um domínio pela CLI deixava a
// origem registrada, e o login por um hostname já retirado continuava aceito.
// A remoção passou a existir em Domínios, que sincroniza na mesma operação;
// a CLI continua como saída de operação, e o mínimo que ela deve é dizer o
// que deixou para trás.

/**
 * The line to print after a CLI domain change, or `null` when there is nothing
 * to reconcile: an app with no Auth binding, or one that declares embedded
 * authentication and never had one.
 */
export async function authOriginDriftNote(
  prisma: PrismaClient,
  slug: string,
): Promise<string | null> {
  const app = await prisma.app.findUnique({
    where: { slug },
    select: { authBindingId: true, authBindingStatus: true },
  });
  if (!app?.authBindingId || app.authBindingStatus === 'embedded') return null;

  return (
    `! the Auth binding of ${slug} was not touched: its allowed origins no longer ` +
    'match the app\'s hostnames. Reconcile with "Recover connection" under Services, ' +
    'or manage domains under Domains in the panel, which syncs in the same operation'
  );
}
