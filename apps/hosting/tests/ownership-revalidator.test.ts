// gateway-ia-central Phase 3 — a revalidação da posse das instalações de VPS
// (CAP-gic-revocation; AC-gic-17, AC-gic-27, RULE-gic-13, BR-gic-07, BR-gic-10).
//
// O revalidador de verdade com o store Prisma sobre o banco em memória e o
// aioson.com simulado por um `fetch` falso — o mesmo `HttpAiosonComClient`
// que o `hosting-api` usa. O relógio é controlado.

import { describe, expect, it } from 'vitest';

import { HttpAiosonComClient } from '../src/aioson-com-client.js';
import { loadHostingConfig } from '../src/config.js';
import { OwnershipRevalidator, PrismaRevalidationStore } from '../src/llm/ownership-revalidator.js';
import { APP } from './helpers/ai-harness.js';
import { makePublicAiHarness } from './helpers/public-ai-harness.js';

const OPERATOR_BEARER = 'operator-bearer-NUNCA-NO-LOG-7731';
const INSTALLATION_A = '01a08d74-2b0d-70f9-9b0c-00000000000a';
const INSTALLATION_B = '01a08d74-2b0d-70f9-9b0c-00000000000b';
const ACCOUNT = 'usr_dono_vps';
const PROMPT = { operation: 'generate', messages: [{ role: 'user', content: 'Oi' }] };

type Mode = 'ok' | 'down' | 'lost-a';

/** O aioson.com simulado: responde por par, ou cai. Guarda o que recebeu. */
function fakeAiosonCom() {
  const state = { mode: 'ok' as Mode, calls: [] as Array<{ auth: string | null; items: unknown[] }> };
  const fetchImpl = async (_url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { items: Array<{ aioson_play_id: string; account_id: string }> };
    state.calls.push({ auth: new Headers(init?.headers).get('authorization'), items: body.items });
    if (state.mode === 'down') throw new TypeError('fetch failed');
    const items = body.items.map((item) => ({
      ...item,
      status: state.mode === 'lost-a' && item.aioson_play_id === INSTALLATION_A ? 'lost' : 'active',
    }));
    return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { state, client: new HttpAiosonComClient({ baseURL: 'https://aioson.test', fetch: fetchImpl }) };
}

async function setup() {
  let clock = Date.parse('2026-09-10T12:00:00.000Z');
  const harness = await makePublicAiHarness({ now: () => clock });
  harness.seed(ACCOUNT);
  const credentialA = (await harness.claim({ installationId: INSTALLATION_A, accountId: ACCOUNT })).json().credential as string;
  const credentialB = (await harness.claim({ installationId: INSTALLATION_B, accountId: ACCOUNT })).json().credential as string;

  const aiosonCom = fakeAiosonCom();
  const warnings: string[] = [];
  const revalidator = new OwnershipRevalidator({
    store: new PrismaRevalidationStore(harness.db),
    check: { revalidate: (items) => aiosonCom.client.revalidateInstallations(OPERATOR_BEARER, items) },
    intervalMinutes: 60,
    now: () => new Date(clock),
    logger: { info: () => undefined, warn: (message) => void warnings.push(message) },
  });
  const generate = (credential: string) => harness.post('/ai/gateway', { credential, ...PROMPT });
  const advance = (minutes: number) => {
    clock += minutes * 60_000;
  };
  return { harness, aiosonCom, revalidator, warnings, credentialA, credentialB, generate, advance };
}

describe('revalidação da posse (AC-gic-17)', () => {
  it('AC-gic-17: instalação removida no aioson.com perde a IA na passada seguinte; a outra segue', async () => {
    const { aiosonCom, revalidator, credentialA, credentialB, generate, advance } = await setup();

    expect((await revalidator.runOnce()).revoked).toBe(0);
    expect((await generate(credentialA)).statusCode).toBe(200);

    aiosonCom.state.mode = 'lost-a';
    advance(60);
    const report = await revalidator.runOnce();
    expect(report).toMatchObject({ checked: 2, lost: 1, active: 1, revoked: 1, failed: null });

    const denied = await generate(credentialA);
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ reason: 'credential_revoked', detail: 'ownership_lost' });
    expect((await generate(credentialB)).statusCode).toBe(200);
  });

  it('pergunta com o bearer do operador, em pares (instalação, conta), sem repetir o que já conferiu na janela', async () => {
    const { aiosonCom, revalidator, advance } = await setup();

    await revalidator.runOnce();
    expect(aiosonCom.state.calls).toHaveLength(1);
    expect(aiosonCom.state.calls[0]!.auth).toBe(`Bearer ${OPERATOR_BEARER}`);
    expect(aiosonCom.state.calls[0]!.items).toEqual(
      expect.arrayContaining([
        { aioson_play_id: INSTALLATION_A, account_id: ACCOUNT },
        { aioson_play_id: INSTALLATION_B, account_id: ACCOUNT },
      ]),
    );

    // Mesma janela: nada vencido, nenhuma pergunta.
    await revalidator.runOnce();
    expect(aiosonCom.state.calls).toHaveLength(1);

    advance(61);
    await revalidator.runOnce();
    expect(aiosonCom.state.calls).toHaveLength(2);
  });

  it('lotes de até 200: 450 instalações viram três perguntas numa passada só', async () => {
    const { harness, aiosonCom, revalidator } = await setup();
    const now = new Date();
    for (let index = 0; index < 448; index += 1) {
      harness.db.credentials.push({
        accountId: `usr_${index}`,
        tenantSlug: null,
        appSlug: APP,
        installationId: `inst-lote-${index}`,
        installationKind: 'vps',
        accountEmail: null,
        credentialHash: `hash-${index}`,
        revokedAt: null,
        revokedReason: null,
        issuedAt: now,
        lastUsedAt: null,
        lastRevalidatedAt: null,
      });
    }
    const report = await revalidator.runOnce();
    expect(report.checked).toBe(450);
    expect(aiosonCom.state.calls.map((call) => call.items.length)).toEqual([200, 200, 50]);
  });

  it('AC-gic-17: a janela não aceita valor acima de 24 horas', () => {
    const base = {
      HOSTING_OPERATOR_BEARER: 'op',
      HOSTING_BASE_DOMAIN: 'play.aioson.com',
      HOSTING_EDGE_TARGET: 'edge.play.aioson.com',
      HOSTING_RELEASE_IMAGE: 'play-online:v0.1.0',
      HOSTING_AIOSON_COM_URL: 'https://aioson.com',
      HOSTING_API_KEY: 'k'.repeat(32),
      HOSTING_EDGE_ADMIN_URL: 'http://edge:2019',
      DATABASE_URL: 'mysql://u:p@db:3306/hosting',
    };
    expect(loadHostingConfig(base).ai.revalidateMinutes).toBe(60);
    expect(loadHostingConfig({ ...base, HOSTING_AI_REVALIDATE_MINUTES: '1440' }).ai.revalidateMinutes).toBe(1_440);
    expect(() => loadHostingConfig({ ...base, HOSTING_AI_REVALIDATE_MINUTES: '1441' })).toThrow(
      /HOSTING_AI_REVALIDATE_MINUTES: must be at most 1440 minutes/,
    );
  });
});

describe('aioson.com fora do ar (AC-gic-27, RULE-gic-13)', () => {
  it('AC-gic-27: sem resposta nada é revogado; quando volta dizendo "removida", revoga na passada seguinte', async () => {
    const { aiosonCom, revalidator, warnings, credentialA, generate, advance } = await setup();

    aiosonCom.state.mode = 'down';
    const offline = await revalidator.runOnce();
    expect(offline).toMatchObject({ revoked: 0, failed: 'unavailable' });
    expect((await generate(credentialA)).statusCode).toBe(200);
    expect(warnings.join('\n')).not.toContain(OPERATOR_BEARER);

    // Sem resposta, a credencial segue vencida: a passada seguinte pergunta de
    // novo, mesmo dentro da janela.
    advance(5);
    aiosonCom.state.mode = 'lost-a';
    const back = await revalidator.runOnce();
    expect(back).toMatchObject({ lost: 1, revoked: 1 });
    expect((await generate(credentialA)).json()).toMatchObject({ detail: 'ownership_lost' });
  });

  it('bearer recusado ou conta que não é operador também não revogam nada', async () => {
    const { harness, credentialA, generate } = await setup();
    for (const status of [401, 403, 500]) {
      const client = new HttpAiosonComClient({
        baseURL: 'https://aioson.test',
        fetch: async () => new Response('{}', { status }),
      });
      const strict = new OwnershipRevalidator({
        store: new PrismaRevalidationStore(harness.db),
        check: { revalidate: (items) => client.revalidateInstallations(OPERATOR_BEARER, items) },
        intervalMinutes: 60,
      });
      const report = await strict.runOnce();
      expect(report.revoked, String(status)).toBe(0);
      expect(report.failed, String(status)).toBe(status === 401 ? 'credential_rejected' : status === 403 ? 'not_an_operator' : 'unavailable');
    }
    expect((await generate(credentialA)).statusCode).toBe(200);
  });

  it('status que o aioson.com não conhece, ou par que ele não devolveu, conta como "unknown" — nunca "lost"', async () => {
    const { harness, credentialA, credentialB, generate } = await setup();
    const client = new HttpAiosonComClient({
      baseURL: 'https://aioson.test',
      fetch: async () =>
        new Response(JSON.stringify({ items: [{ aioson_play_id: INSTALLATION_A, account_id: ACCOUNT, status: 'removida' }] }), {
          status: 200,
        }),
    });
    const revalidator = new OwnershipRevalidator({
      store: new PrismaRevalidationStore(harness.db),
      check: { revalidate: (items) => client.revalidateInstallations(OPERATOR_BEARER, items) },
      intervalMinutes: 60,
    });
    expect(await revalidator.runOnce()).toMatchObject({ unknown: 2, lost: 0, revoked: 0 });
    expect((await generate(credentialA)).statusCode).toBe(200);
    expect((await generate(credentialB)).statusCode).toBe(200);
  });
});
