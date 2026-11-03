import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

import { downloadTarball } from '../../src/install-wizard/marketplace-client.js';

// play-online-cloud Phase 1 — AC-cloud-01: o download viaja sob a identidade do
// dono; com direito o build vem com checksum, sem direito o aioson.com recusa e
// o core não decide nada por conta própria (RULE-cloud-01). Cada recusa tem
// razão própria porque cada uma tem uma saída diferente na tela (AC-cloud-02).

const BEARER = 'owner-bearer-super-secret';

describe('downloadTarball', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'mkt-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function fakeBody(content: Buffer): ReadableStream<Uint8Array> {
    return new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(content));
        controller.close();
      },
    });
  }

  function sha256(buf: Buffer): string {
    return createHash('sha256').update(buf).digest('hex');
  }

  it('AC-cloud-01: sends the owner identity to the /api/aioson-play download route', async () => {
    const payload = Buffer.from('entitled-build');
    const fetchImpl = vi.fn(async () => new Response(fakeBody(payload), {
      status: 200,
      headers: { 'x-checksum-sha256': sha256(payload), 'content-length': String(payload.length) },
    }));

    const result = await downloadTarball('flow-deck', '1.0.0', tempDir, {
      bearer: BEARER,
      baseURL: 'https://aioson.test/',
      fetch: fetchImpl,
    });

    expect(result.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://aioson.test/api/aioson-play/apps/flow-deck/versions/1.0.0/download');
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${BEARER}`);
  });

  it('downloads and writes tarball to target dir', async () => {
    const payload = Buffer.from('fake-tarball-content');
    const checksum = sha256(payload);

    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(fakeBody(payload), {
        status: 200,
        headers: { 'x-checksum-sha256': checksum, 'content-length': String(payload.length) },
      }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.tarballPath).toBe(join(tempDir, 'demo-1.0.0.tgz'));
    expect(result.checksum).toBe(checksum);
    expect(result.sizeBytes).toBe(payload.length);

    const written = await readFile(result.tarballPath);
    expect(written.toString()).toBe('fake-tarball-content');
  });

  it('returns checksum_mismatch when hash diverges', async () => {
    const payload = Buffer.from('real-content');

    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(fakeBody(payload), {
        status: 200,
        headers: { 'x-checksum-sha256': 'badhash', 'content-length': String(payload.length) },
      }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('checksum_mismatch');
  });

  it('AC-cloud-01: a refused identity is unauthenticated and writes nothing', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(
        JSON.stringify({ ok: false, error: 'authentication_required' }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    });

    expect(result).toMatchObject({ ok: false, reason: 'unauthenticated' });
    expect(await readdir(tempDir)).toEqual([]);
  });

  it('AC-cloud-01: a 403 without a subscription is entitlement_required and writes nothing', async () => {
    const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(
        JSON.stringify({
          ok: false,
          error: 'app_subscription_required',
          code: 'app_subscription_required',
        }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      ),
    });

    expect(result).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_required',
    });
    expect(await readdir(tempDir)).toEqual([]);
  });

  it('AC-cloud-02: an expired subscription keeps its own code', async () => {
    const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(
        JSON.stringify({ ok: false, code: 'app_subscription_expired' }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      ),
    });

    expect(result).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_expired',
    });
  });

  it('reads a 403 with an unusable body as "subscribe" — the outcome offered to the owner', async () => {
    const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response('<html>forbidden</html>', { status: 403 }),
    });

    expect(result).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_required',
    });
  });

  it('returns unavailable on a non-2xx that is neither 401 nor 403', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(null, { status: 404 }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('unavailable');
    expect(result.errorMessage).toContain('404');
  });

  it('returns unavailable when the network fails', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => { throw new Error('network unreachable'); },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('unavailable');
    expect(result.errorMessage).toContain('network unreachable');
  });

  it('returns too_large when content-length exceeds maxBytes', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      maxBytes: 10,
      fetch: async () => new Response(null, {
        status: 200,
        headers: { 'content-length': '9999' },
      }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('too_large');
  });

  it('succeeds without checksum header (no verification)', async () => {
    const payload = Buffer.from('no-checksum-content');

    const result = await downloadTarball('demo', '2.0.0', tempDir, {
      bearer: BEARER,
      fetch: async () => new Response(fakeBody(payload), { status: 200 }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.checksum).toBe(sha256(payload));
  });

  // licenca-por-workspace — CAP-lpw-workspace-entitlement (AC-lpw-02).
  //
  // O direito passa a poder vir do workspace da empresa, e a pergunta desta
  // suíte é o que muda AQUI: nada. O core continua sem decidir direito nenhum
  // (RULE-lpw-01) e as cinco razões de recusa continuam distinguíveis entre si
  // (RULE-cloud-09) — colapsar duas delas apagaria uma saída da tela do dono.
  it('AC-lpw-02: direito herdado do workspace entrega o build como qualquer outro 200', async () => {
    const payload = Buffer.from('build-comprado-pela-empresa');
    const fetchImpl = vi.fn(async () => new Response(fakeBody(payload), {
      status: 200,
      headers: { 'x-checksum-sha256': sha256(payload), 'content-length': String(payload.length) },
    }));

    // A conta do membro não tem compra pessoal: quem concede é o aioson.com,
    // resolvendo (app, usuário, workspace). Daqui isso é indistinguível de uma
    // compra pessoal, e é essa indistinção que prova que nada no core decide.
    const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
      bearer: 'member-bearer',
      baseURL: 'https://aioson.test/',
      fetch: fetchImpl,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.checksum).toBe(sha256(payload));
    expect(await readdir(tempDir)).toHaveLength(1);
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    // A identidade que viaja é a do membro logado, não uma sessão emprestada.
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer member-bearer');
  });

  it('AC-lpw-02: as cinco razões de recusa continuam distinguíveis entre si', async () => {
    const responses: Array<[string, () => Promise<Response>]> = [
      ['unauthenticated', async () => new Response('{}', { status: 401 })],
      [
        'entitlement_required',
        async () => new Response(
          JSON.stringify({ ok: false, code: 'app_subscription_required' }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        ),
      ],
      ['unavailable', async () => new Response('{}', { status: 503 })],
      [
        'checksum_mismatch',
        async () => new Response(fakeBody(Buffer.from('conteudo')), {
          status: 200,
          headers: { 'x-checksum-sha256': 'f'.repeat(64) },
        }),
      ],
      [
        'too_large',
        async () => new Response(fakeBody(Buffer.from('grande demais')), {
          status: 200,
          headers: { 'content-length': '999999' },
        }),
      ],
    ];

    const reasons: string[] = [];
    for (const [, fetchImpl] of responses) {
      const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
        bearer: BEARER,
        maxBytes: 1_000,
        fetch: fetchImpl,
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      reasons.push(result.reason);
    }

    expect(reasons).toEqual(responses.map(([expected]) => expected));
    expect(new Set(reasons).size).toBe(5);
  });

  it('AC-lpw-12: assinatura do workspace vencida não colapsa em "nunca assinou"', async () => {
    async function codeFor(code: string): Promise<string | undefined> {
      const result = await downloadTarball('paid-app', '2.0.0', tempDir, {
        bearer: 'member-bearer',
        fetch: async () => new Response(
          JSON.stringify({ ok: false, error: code, code }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        ),
      });
      return result.ok ? undefined : result.code;
    }

    // Renovar e assinar do zero são ofertas diferentes na tela; o código é o
    // que as separa desde o download.
    expect(await codeFor('app_subscription_expired')).toBe('app_subscription_expired');
    expect(await codeFor('app_subscription_required')).toBe('app_subscription_required');
    expect(await readdir(tempDir)).toEqual([]);
  });

  it('RULE-cloud-01: the owner Bearer never reaches the error message', async () => {
    const result = await downloadTarball('demo', '1.0.0', tempDir, {
      bearer: BEARER,
      // Um provedor que ecoasse a credencial no erro a colocaria na tela e no
      // log do dono; a mensagem é redigida antes de sair daqui.
      fetch: async () => { throw new Error(`upstream rejected Bearer ${BEARER}`); },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorMessage).not.toContain(BEARER);
    expect(result.errorMessage).toContain('[bearer redacted]');
  });
});
