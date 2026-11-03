// AIOSON Play Online — the operator's client for aioson.com (IF-cloud-06).
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09).
//
// One call: the operator asks aioson.com for a single-use provisioning token in
// a customer's name. The token is what makes the instance be born already
// registered to that customer (`aioson_play_id`), which is the half of
// AC-cloud-09 the hosting mode cannot fake — the instance itself spends the
// token against aioson.com at first boot (IF-cloud-07 → IF-cloud-08), and the
// provisioner only ever reads the result back from the instance's own probe.
//
// Every failure is a value, never a throw. The provisioner turns each one into
// a reason a human reads on the failed row (BR-cloud-11), and "the customer has
// no aioson.com account" must not look like "aioson.com is down": the first is
// something the operator fixes in a second, the second is something they wait
// out. That distinction is the entire reason this file has a `reason` union
// instead of an `Error`.
//
// The operator credential never appears in a message. It is the one secret that
// buys a token for *any* customer of this operator, and error strings end up in
// logs, in `tenants.last_error` and on an operator's screen.

/** The shape `POST /api/aioson-play/provisioning-tokens` answers with on 201. */
export interface ProvisioningToken {
  /** Single-use, short-lived; injected as `PLAY_PROVISION_TOKEN` and never stored. */
  token: string;
  expiresAt: Date;
}

export interface IssueProvisioningTokenInput {
  /** The aioson.com account the instance is being provisioned for. */
  customerEmail: string;
  /** Workspace the installation is linked to, when the customer picked one. */
  projectId?: string;
  /** Lifetime of the token; aioson.com defaults to 60 when absent. */
  ttlMinutes?: number;
}

export type IssueProvisioningTokenResult =
  | ({ ok: true } & ProvisioningToken)
  | {
      ok: false;
      /**
       * `customer_not_found` — the e-mail has no aioson.com account (404).
       * `credential_rejected` — the operator credential was refused (401/403).
       * `rate_limited` — too many issuances for now (429).
       * `unavailable` — network, timeout, 5xx or an answer we cannot read.
       */
      reason: 'customer_not_found' | 'credential_rejected' | 'rate_limited' | 'unavailable';
      errorMessage: string;
    };

export interface AiosonComClientLike {
  issueProvisioningToken(
    operatorBearer: string,
    input: IssueProvisioningTokenInput,
  ): Promise<IssueProvisioningTokenResult>;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface HttpAiosonComClientOptions {
  /** aioson.com base URL, without a trailing slash. */
  baseURL: string;
  /** Per-request timeout in ms. Default 30_000, the same budget the panel gives aioson.com. */
  timeoutMs?: number;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
}

/**
 * gateway-ia-central Phase 3 (CAP-gic-revocation, IF-gic-07) — one instalação
 * the operator's gateway asks about, and aioson.com's answer for it.
 */
export interface OwnershipQuery {
  aiosonPlayId: string;
  accountId: string;
}

/**
 * `active` — still active under the same account. `lost` — gone, not active,
 * or owned by someone else. `unknown` — this operator never got a proof for it.
 */
export type OwnershipStatus = 'active' | 'lost' | 'unknown';

export type RevalidateInstallationsResult =
  | { ok: true; items: Array<OwnershipQuery & { status: OwnershipStatus }> }
  | {
      ok: false;
      /**
       * `credential_rejected` — the operator bearer was refused (401).
       * `not_an_operator` — the account is not in aioson.com's operator list (403).
       * `unavailable` — network, timeout, 5xx or an answer we cannot read.
       */
      reason: 'credential_rejected' | 'not_an_operator' | 'unavailable';
      errorMessage: string;
    };

const DEFAULT_TIMEOUT_MS = 30_000;
const TOKENS_PATH = '/api/aioson-play/provisioning-tokens';
const REVALIDATE_PATH = '/api/aioson-play/ai-gateway/revalidate';
/** The same 10 s budget every AI-gateway call gets (Engineering Controls). */
const REVALIDATE_TIMEOUT_MS = 10_000;
const OWNERSHIP_STATUSES = new Set<OwnershipStatus>(['active', 'lost', 'unknown']);

export class HttpAiosonComClient implements AiosonComClientLike {
  private readonly baseURL: string;
  private readonly timeoutMs: number;
  private readonly doFetch: FetchLike;

  constructor(opts: HttpAiosonComClientOptions) {
    this.baseURL = opts.baseURL.replace(/\/+$/, '');
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async issueProvisioningToken(
    operatorBearer: string,
    input: IssueProvisioningTokenInput,
  ): Promise<IssueProvisioningTokenResult> {
    const url = `${this.baseURL}${TOKENS_PATH}`;
    const body: Record<string, unknown> = { customer_email: input.customerEmail };
    if (input.projectId) body.project_id = input.projectId;
    if (input.ttlMinutes !== undefined) body.ttl_minutes = input.ttlMinutes;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.doFetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${operatorBearer}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      return {
        ok: false,
        reason: 'unavailable',
        errorMessage: redact(
          `aioson.com ${isAbort(error) ? 'timeout' : 'network'}: ${describe(error)}`,
          operatorBearer,
        ),
      };
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        reason: 'credential_rejected',
        errorMessage: 'aioson.com refused the operator credential (HTTP ' + response.status + ')',
      };
    }
    if (response.status === 404) {
      return {
        ok: false,
        reason: 'customer_not_found',
        errorMessage: `aioson.com has no account for ${input.customerEmail}`,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        reason: 'rate_limited',
        errorMessage: 'aioson.com is rate limiting provisioning tokens — try again shortly',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        reason: 'unavailable',
        // Redacted *before* the clip, never after: a credential straddling the
        // 200-character boundary would survive as a prefix that `redact` can no
        // longer recognise, and a prefix of this secret is still more of it than
        // an error message is allowed to carry.
        errorMessage: truncate(
          redact(`aioson.com ${response.status}: ${await safeText(response)}`, operatorBearer),
        ),
      };
    }

    const parsed = await readJson(response);
    if (!parsed) {
      return {
        ok: false,
        reason: 'unavailable',
        errorMessage: 'aioson.com answered the token endpoint with a body that is not JSON',
      };
    }

    const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
    if (!token) {
      return {
        ok: false,
        reason: 'unavailable',
        errorMessage: 'aioson.com answered 201 without a token',
      };
    }

    // A missing or unparseable `expires_at` is not worth failing a provisioning
    // over: the token is spent within seconds, and aioson.com is the only side
    // that enforces the deadline anyway.
    const expiresAt = parseDate(parsed.expires_at) ?? new Date(Date.now() + 60 * 60_000);
    return { ok: true, token, expiresAt };
  }

  /**
   * gateway-ia-central (IF-gic-07, RULE-gic-13) — are these installations
   * still active under the same account? Up to 200 per call. A failure is a
   * value: the revalidator keeps every credential when aioson.com cannot
   * answer (AC-gic-27), so "down" must never look like "lost".
   */
  async revalidateInstallations(
    operatorBearer: string,
    items: OwnershipQuery[],
  ): Promise<RevalidateInstallationsResult> {
    let response: Response;
    try {
      response = await this.doFetch(`${this.baseURL}${REVALIDATE_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${operatorBearer}`,
        },
        body: JSON.stringify({
          items: items.map((item) => ({ aioson_play_id: item.aiosonPlayId, account_id: item.accountId })),
        }),
        signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
      });
    } catch (error) {
      return {
        ok: false,
        reason: 'unavailable',
        errorMessage: redact(`aioson.com ${isAbort(error) ? 'timeout' : 'network'}: ${describe(error)}`, operatorBearer),
      };
    }

    if (response.status === 401) {
      return { ok: false, reason: 'credential_rejected', errorMessage: 'aioson.com refused the operator credential (HTTP 401)' };
    }
    if (response.status === 403) {
      return {
        ok: false,
        reason: 'not_an_operator',
        errorMessage: 'aioson.com does not list this account as an AI gateway operator (HTTP 403)',
      };
    }
    const parsed = response.ok ? await readJson(response) : null;
    if (!parsed || !Array.isArray(parsed.items)) {
      return { ok: false, reason: 'unavailable', errorMessage: `aioson.com answered the revalidation with HTTP ${response.status}` };
    }
    return { ok: true, items: parsed.items.flatMap(toOwnershipAnswer) };
  }
}

function toOwnershipAnswer(raw: unknown): Array<OwnershipQuery & { status: OwnershipStatus }> {
  const item = raw as { aioson_play_id?: unknown; account_id?: unknown; status?: unknown } | null;
  if (typeof item?.aioson_play_id !== 'string' || typeof item.account_id !== 'string') return [];
  // Anything aioson.com says that is not one of the three is not a "lost".
  const status = OWNERSHIP_STATUSES.has(item.status as OwnershipStatus) ? (item.status as OwnershipStatus) : 'unknown';
  return [{ aiosonPlayId: item.aioson_play_id, accountId: item.account_id, status }];
}

/**
 * The one place a secret could reach an error string: the two messages built
 * from something the other side sent back. An upstream that echoes the request
 * — a proxy error page, a debug handler, a WAF quoting the headers it refused —
 * would otherwise put the operator credential into `tenants.last_error`, into
 * the logs and onto an operator's screen, where it buys a provisioning token for
 * any customer of this operator. The redaction is cheap; the leak would be
 * permanent, because a failure message is exactly the thing people paste around.
 */
function redact(text: string, secret: string): string {
  // A very short credential is not distinctive enough to search for without
  // mangling unrelated text; `config.ts` does not allow one in practice.
  if (secret.length < 8 || !text.includes(secret)) return text;
  return text.split(secret).join('«operator credential»');
}

function isAbort(error: unknown): boolean {
  const name = typeof error === 'object' && error !== null && 'name' in error ? (error as { name?: unknown }).name : null;
  // `AbortSignal.timeout` rejects with a `TimeoutError`; a manual abort with `AbortError`.
  return name === 'AbortError' || name === 'TimeoutError';
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function truncate(text: string, max = 200): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  const text = await safeText(response);
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseDate(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}
