import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';

export interface DownloadResult {
  ok: true;
  tarballPath: string;
  checksum: string;
  sizeBytes: number;
}

/**
 * play-online-cloud Phase 1 (CAP-cloud-entitlement-download, AC-cloud-01) —
 * por que a recusa é tipada em vez de um `download_failed` só.
 *
 * O dono tem uma saída diferente para cada uma: reautenticar não resolve falta
 * de assinatura, assinar não resolve identidade recusada, e tentar de novo só
 * resolve indisponibilidade. Colapsar as três numa razão só devolveria a falha
 * genérica que RULE-cloud-09 proíbe.
 */
export type DownloadFailureReason =
  /** 401 — o aioson.com não aceitou a identidade do dono. */
  | 'unauthenticated'
  /** 403 — identidade aceita, esta conta não tem direito a este app. */
  | 'entitlement_required'
  /** Rede, timeout, 404 e demais status: o provedor não respondeu o build. */
  | 'unavailable'
  | 'checksum_mismatch'
  | 'too_large';

/** O corpo do 403 diz qual das duas recusas de direito é (contrato §3.1). */
export type EntitlementDenialCode = 'app_subscription_required' | 'app_subscription_expired';

export interface DownloadError {
  ok: false;
  reason: DownloadFailureReason;
  /** Só em `entitlement_required`. */
  code?: EntitlementDenialCode;
  /** Nunca contém o Bearer (RULE-cloud-01). */
  errorMessage: string;
}

export type MarketplaceDownloadResult = DownloadResult | DownloadError;

export interface MarketplaceClientOptions {
  /**
   * Bearer do dono da instalação. Obrigatório: quem decide entregar o build é
   * o aioson.com, e ele só decide sob uma identidade (RULE-cloud-01). Sem
   * caminho anônimo, nenhum chamador pode esquecer de mandá-la.
   */
  bearer: string;
  baseURL?: string;
  maxBytes?: number;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
}

const DEFAULT_BASE_URL = 'https://aioson.com';
const DEFAULT_MAX_BYTES = 1024 * 1024 * 1024; // 1GB

const ENTITLEMENT_CODES: readonly EntitlementDenialCode[] = [
  'app_subscription_required',
  'app_subscription_expired',
];

export async function downloadTarball(
  slug: string,
  version: string,
  targetDir: string,
  opts: MarketplaceClientOptions,
): Promise<MarketplaceDownloadResult> {
  const baseURL = (opts.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const doFetch = opts.fetch ?? globalThis.fetch;
  // AC-cloud-01: namespace `/api/aioson-play`, o mesmo que o Catálogo já usa.
  // O antigo `/api/marketplace/...` nunca existiu no aioson.com.
  const url = `${baseURL}/api/aioson-play/apps/${encodeURIComponent(slug)}/versions/${encodeURIComponent(version)}/download`;
  const fail = (
    reason: DownloadFailureReason,
    errorMessage: string,
    code?: EntitlementDenialCode,
  ): DownloadError => ({
    ok: false,
    reason,
    ...(code ? { code } : {}),
    errorMessage: withoutBearer(errorMessage, opts.bearer),
  });

  let res: Response;
  try {
    res = await doFetch(url, {
      method: 'GET',
      headers: { authorization: `Bearer ${opts.bearer}` },
    });
  } catch (err) {
    return fail(
      'unavailable',
      `fetch failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (res.status === 401) {
    return fail('unauthenticated', 'aioson.com refused the owner identity (401)');
  }

  if (res.status === 403) {
    const code = await readDenialCode(res);
    return fail(
      'entitlement_required',
      `aioson.com refused by entitlement (403 ${code})`,
      code,
    );
  }

  if (!res.ok) {
    return fail('unavailable', `marketplace returned ${res.status}`);
  }

  const expectedChecksum = res.headers.get('x-checksum-sha256');
  const contentLength = Number(res.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    return fail('too_large', `tarball ${contentLength} bytes exceeds max ${maxBytes}`);
  }

  const filename = `${slug}-${version}.tgz`;
  const tarballPath = join(targetDir, filename);
  await mkdir(dirname(tarballPath), { recursive: true });

  const hash = createHash('sha256');
  let sizeBytes = 0;

  const body = res.body;
  if (!body) {
    return fail('unavailable', 'response has no body');
  }

  const ws = createWriteStream(tarballPath);
  try {
    const reader = (body as unknown as Readable)[Symbol.asyncIterator]
      ? (body as unknown as Readable)
      : readableFromWeb(body);

    await pipeline(
      reader,
      async function* (source: AsyncIterable<Uint8Array>) {
        for await (const chunk of source) {
          sizeBytes += chunk.length;
          if (sizeBytes > maxBytes) {
            throw new Error(`tarball exceeds max size ${maxBytes}`);
          }
          hash.update(chunk);
          yield chunk;
        }
      },
      ws,
    );
  } catch (err) {
    await safeUnlink(tarballPath);
    const reason = String(err).includes('max size') ? 'too_large' as const : 'unavailable' as const;
    return fail(reason, err instanceof Error ? err.message : String(err));
  }

  const actualChecksum = hash.digest('hex');

  if (expectedChecksum && actualChecksum !== expectedChecksum) {
    await safeUnlink(tarballPath);
    return fail('checksum_mismatch', `expected ${expectedChecksum}, got ${actualChecksum}`);
  }

  return { ok: true, tarballPath, checksum: actualChecksum, sizeBytes };
}

/**
 * Qual das duas recusas de direito o 403 é. Um provedor que responda 403 sem
 * corpo, ou com um `code` fora do contrato, ainda é uma recusa de direito — a
 * leitura conservadora é "assine", que é a saída oferecida ao dono.
 */
async function readDenialCode(res: Response): Promise<EntitlementDenialCode> {
  const raw = await res.text().catch(() => '');
  try {
    const parsed = JSON.parse(raw) as { code?: unknown };
    if (ENTITLEMENT_CODES.includes(parsed?.code as EntitlementDenialCode)) {
      return parsed.code as EntitlementDenialCode;
    }
  } catch {
    /* corpo não-JSON cai no padrão */
  }
  return 'app_subscription_required';
}

/**
 * Rede de segurança de RULE-cloud-01: a mensagem viaja até a tela e o log, e o
 * Bearer nunca pode ir junto. Nada hoje o coloca aí — é exatamente por isso que
 * a garantia é barata e vale estar escrita.
 */
function withoutBearer(message: string, bearer: string): string {
  if (!bearer) return message;
  return message.split(bearer).join('[bearer redacted]');
}

async function safeUnlink(path: string): Promise<void> {
  try { await unlink(path); } catch { /* ignore */ }
}

function readableFromWeb(body: ReadableStream<Uint8Array>): AsyncIterable<Uint8Array> {
  const reader = body.getReader();
  return {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          const { done, value } = await reader.read();
          if (done) return { done: true, value: undefined };
          return { done: false, value };
        },
      };
    },
  };
}

export async function fileExists(path: string): Promise<boolean> {
  try { await stat(path); return true; } catch { return false; }
}
