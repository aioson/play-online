import { timingSafeEqual } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { prisma } from '../../../lib/db.js';
import {
  claimWithProvisioningToken,
  prismaClaimDeps,
  type ProvisioningFailureReason,
} from '../../../lib/provisioning.js';

// play-online-cloud Phase 2 (CAP-cloud-headless-first-run, AC-cloud-05) — a
// porta que `install.sh --provision-token` chama em loopback logo que o painel
// responde. Interna de verdade: exige o `x-internal-auth` da instalação (o
// mesmo segredo compartilhado da API interna do core) e nunca cria sessão —
// quem entra é o cliente, depois, pelo `/login` normal.
//
// O handler é fino de propósito: valida, autoriza, delega a `provisioning.ts`
// e traduz a razão em status. Toda auditoria vive na delegação.

export const dynamic = 'force-dynamic';

const provisionSchema = z.object({ token: z.string().min(1).max(512) });

/**
 * Espelha o provedor onde dá: 410 para token gasto/vencido, 404 para token
 * desconhecido, 502 quando o aioson.com não respondeu (o instalador pode
 * tentar de novo — nada foi consumido), 409 quando a instalação já tem dono.
 *
 * Toda recusa — inclusive as da própria rota, antes da delegação — sai com
 * `reason`: é o único campo que `install.sh` lê de um corpo de erro, e numa
 * entrega headless a linha que ele imprime é tudo o que o operador vê.
 */
const FAILURE_STATUS: Record<ProvisioningFailureReason, number> = {
  already_claimed: 409,
  token_reused: 410,
  token_expired: 410,
  token_invalid: 404,
  aioson_com_unavailable: 502,
};

export async function POST(request: NextRequest) {
  const secret = process.env.INTERNAL_API_SECRET ?? '';
  if (!secret) {
    // Sem segredo não há como autorizar ninguém — fechada por padrão.
    return NextResponse.json(
      { ok: false, reason: 'provisioning_not_configured' },
      { status: 503 },
    );
  }

  if (!headerMatchesSecret(request.headers.get('x-internal-auth'), secret)) {
    return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 });
  }

  const parsed = provisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, reason: 'invalid_payload' }, { status: 400 });
  }

  const result = await claimWithProvisioningToken(
    parsed.data.token,
    prismaClaimDeps(prisma),
  );

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, reason: result.reason, errorMessage: result.errorMessage },
      { status: FAILURE_STATUS[result.reason] },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      aioson_play_id: result.aiosonPlayId,
      owner_email: result.ownerEmail,
      project_id: result.projectId,
    },
    { status: 201 },
  );
}

function headerMatchesSecret(header: string | null, secret: string): boolean {
  if (!header) return false;
  const received = Buffer.from(header);
  const expected = Buffer.from(secret);
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}
