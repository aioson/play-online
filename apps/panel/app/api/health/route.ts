import { NextResponse, type NextRequest } from 'next/server';

import { queryCall } from '../../../lib/internal-api.js';
import { probeAuthorized } from '../../../lib/probe-auth.js';

// play-online-cloud Phase 2 (CAP-cloud-health-version, AC-cloud-14) — a sonda
// autenticada de quem opera a instalação de fora: `curl -H 'Authorization:
// Bearer <PLAY_PROBE_TOKEN>' https://play.<domínio>/api/health` devolve a
// versão instalada e a saúde dos componentes. A agregação vive no core
// (`installations.health`); esta rota só autentica e repassa.
//
// Sem token — ou sem `PLAY_PROBE_TOKEN` no ambiente — a resposta é 401 e nada
// sobre a instalação vaza. O `/health` do core em loopback (`{ ok: true }`)
// segue intocado: ele é liveness, isto aqui é diagnóstico.

export const dynamic = 'force-dynamic';

/** Shape servido por `buildInstallationHealth` no core (IF-cloud-05). */
interface InstallationHealthPayload {
  version: string;
  aiosonPlayId: string | null;
  busy: boolean;
  components: Record<string, string>;
  hostnames: string[];
}

export async function GET(request: NextRequest) {
  // Sem `PLAY_PROBE_TOKEN` no ambiente a resposta é a mesma de um token errado.
  if (!probeAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const result = await queryCall<InstallationHealthPayload>('installations.health', null);
  if (!result.ok) {
    // O core não respondeu: a sonda diz isso em vez de inventar saúde.
    return NextResponse.json(
      { ok: false, error: 'core_unreachable', errorMessage: result.errorMessage },
      { status: 503 },
    );
  }

  return NextResponse.json(result.data);
}
