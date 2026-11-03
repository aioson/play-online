import { NextResponse, type NextRequest } from 'next/server';

import { mutationCall } from '../../../lib/internal-api.js';
import { probeAuthorized } from '../../../lib/probe-auth.js';

// play-vivo (CAP-pv-hosted-heartbeat, AC-pv-06, AC-pv-47) — a batida do
// operador num Play hospedado. A cada minuto o reconciliador do hosting chama
// `POST /api/heartbeat` com `Authorization: Bearer <PLAY_PROBE_TOKEN>` e
// `{ "installationState": "active" | "suspended" }`; a rota autentica com a
// mesma sonda do `/api/health` e repassa ao core como `background.beat` com
// origem `operator` (IF-pv-02). Com `suspended` o core não planeja nada e as
// agendas aparecem pausadas; a primeira batida `active` aplica a política de
// execução perdida (RULE-pv-10).
//
// 401 sem token (ou sem `PLAY_PROBE_TOKEN` no ambiente), 400 com corpo
// inválido, 503 quando o core não respondeu. Qualquer 2xx vale como batida
// entregue para o hosting.

export const dynamic = 'force-dynamic';

const INSTALLATION_STATES = ['active', 'suspended'] as const;
type InstallationState = (typeof INSTALLATION_STATES)[number];

/** Resposta de `background.beat` no core (IF-pv-02). */
interface BeatPayload {
  beatId: string;
  at: string;
  coreMs: number;
  due: number;
  recovered: number;
  skipped: number;
}

export async function POST(request: NextRequest) {
  if (!probeAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const installationState = await readInstallationState(request);
  if (!installationState) {
    return NextResponse.json({ ok: false, error: 'invalid_installation_state' }, { status: 400 });
  }

  const result = await mutationCall<BeatPayload>('background.beat', { source: 'operator', installationState });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: 'core_unreachable', errorMessage: result.errorMessage },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true, installationState, ...result.data });
}

/** `installationState` do corpo; sem corpo vale `active`. Null quando inválido. */
async function readInstallationState(request: NextRequest): Promise<InstallationState | null> {
  const raw = await request.text().catch(() => '');
  if (!raw.trim()) return 'active';
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!body || typeof body !== 'object') return null;
  const state = (body as { installationState?: unknown }).installationState;
  if (state === undefined) return 'active';
  return (INSTALLATION_STATES as readonly unknown[]).includes(state) ? (state as InstallationState) : null;
}
