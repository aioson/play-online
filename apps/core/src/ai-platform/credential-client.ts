// gateway-ia-central (CAP-gic-remote-access, CAP-gic-revocation,
// CAP-gic-owner-state; RULE-gic-22, IF-gic-01..04) — the Play talking to the
// operator's AI gateway.
//
// Every call here has a deadline. The AI step of an install used to wait for
// the gateway with no timeout at all, inside the wizard's `advance`: a gateway
// that accepted the connection and never answered held the owner's install
// forever (RULE-gic-22). Now every call gives up after 10 s and says why, as a
// typed outcome — the callers decide what "unavailable" means for them (the
// install goes on without AI, the uninstall queues the revocation, the card
// shows "Indisponível").
//
// Nothing in this file logs, and no outcome carries a credential or a token
// back in a message: they travel in request bodies and in the `issued`
// outcome, and nowhere else.

/** Deadline for any call to the gateway. */
export const AI_PLATFORM_CALL_TIMEOUT_MS = 10_000;

export interface CallOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export type CredentialIssueOutcome =
  | { outcome: 'issued'; credential: string }
  /** The operator does not serve this app (RULE-gic-17). */
  | { outcome: 'not_served' }
  /** The gateway answered and said no — bad token, inactive tenant, rejected proof. */
  | { outcome: 'refused'; reason: string }
  /** No answer in time, or not an answer at all. */
  | { outcome: 'unavailable'; reason: string };

export type CredentialRevokeOutcome =
  | { outcome: 'revoked' }
  /** Unknown or already revoked: for the caller it is the same confirmation. */
  | { outcome: 'already_revoked' }
  /** The seal was refused — nothing left to revoke with this string. */
  | { outcome: 'rejected'; reason: string }
  | { outcome: 'unavailable'; reason: string };

export interface CredentialBalanceView {
  allowanceTotal: number;
  allowanceRemaining: number;
  extraRemaining: number;
  pendingDeliveries: number;
  subscriptionActive: boolean;
  exhausted: boolean;
  operatorSuspended: boolean;
}

export type CredentialBalanceOutcome =
  | { outcome: 'ok'; balance: CredentialBalanceView; connectionReady: boolean }
  /** `detail` is the gateway's reason: `app_not_served`, `ownership_lost`, `revoked`… */
  | { outcome: 'revoked'; detail: string }
  | { outcome: 'unauthenticated' }
  | { outcome: 'unavailable'; reason: string };

interface JsonResponse {
  status: number;
  body: Record<string, unknown>;
}

async function postJson(
  url: string,
  payload: Record<string, unknown>,
  options: CallOptions,
): Promise<JsonResponse | { failure: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(options.timeoutMs ?? AI_PLATFORM_CALL_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, body };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    return { failure: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network' };
  }
}

function endpoint(gatewayUrl: string, path: string): string {
  return `${gatewayUrl.replace(/\/+$/, '')}${path}`;
}

function toIssueOutcome(result: JsonResponse | { failure: string }): CredentialIssueOutcome {
  if ('failure' in result) return { outcome: 'unavailable', reason: result.failure };
  const credential = result.body.credential;
  if (result.status === 201 && typeof credential === 'string' && credential.length > 0) {
    return { outcome: 'issued', credential };
  }
  const reason = String(result.body.error ?? result.body.reason ?? `http_${result.status}`);
  if (reason === 'app_not_served') return { outcome: 'not_served' };
  if (result.status >= 500 || result.status === 429) return { outcome: 'unavailable', reason };
  return { outcome: 'refused', reason };
}

/**
 * Hosted path (IF-gic-03 private twin): the tenant service token the
 * provisioner injected proves which tenant is asking. Network-private.
 */
export async function requestHostedCredential(
  input: { gatewayUrl: string; tenantToken: string; appSlug: string; installationId: string },
  options: CallOptions = {},
): Promise<CredentialIssueOutcome> {
  const result = await postJson(
    endpoint(input.gatewayUrl, '/ai/credentials'),
    { tenantToken: input.tenantToken, appSlug: input.appSlug, installationId: input.installationId },
    options,
  );
  return toIssueOutcome(result);
}

/**
 * VPS path (IF-gic-03): the ownership proof aioson.com issued to the owner's
 * session is traded for a `pac2` credential at the operator's public gateway.
 * The proof is the only thing about the owner that crosses — never the account
 * token (RULE-gic-02). Installation, account and app travel so the gateway can
 * check them against the proof; the credential takes them from the proof.
 */
export async function claimVpsCredential(
  input: { gatewayUrl: string; proof: Record<string, unknown>; installationId: string; accountId: string; appSlug: string },
  options: CallOptions = {},
): Promise<CredentialIssueOutcome> {
  const result = await postJson(
    endpoint(input.gatewayUrl, '/ai/credentials/claim'),
    { proof: input.proof, installationId: input.installationId, accountId: input.accountId, appSlug: input.appSlug },
    options,
  );
  return toIssueOutcome(result);
}

/** IF-gic-04 — revoke by the credential itself. */
export async function revokeCredential(
  input: { gatewayUrl: string; credential: string },
  options: CallOptions = {},
): Promise<CredentialRevokeOutcome> {
  const result = await postJson(endpoint(input.gatewayUrl, '/ai/credentials/revoke'), { credential: input.credential }, options);
  if ('failure' in result) return { outcome: 'unavailable', reason: result.failure };
  if (result.status === 200 && result.body.ok === true) {
    return result.body.alreadyRevoked === true ? { outcome: 'already_revoked' } : { outcome: 'revoked' };
  }
  if (result.status === 401) return { outcome: 'rejected', reason: 'unauthenticated' };
  return { outcome: 'unavailable', reason: `http_${result.status}` };
}

/** IF-gic-02 — the balance the app sees, read with the app's own credential. */
export async function fetchCredentialBalance(
  input: { gatewayUrl: string; credential: string },
  options: CallOptions = {},
): Promise<CredentialBalanceOutcome> {
  const result = await postJson(endpoint(input.gatewayUrl, '/ai/usage/balance'), { credential: input.credential }, options);
  if ('failure' in result) return { outcome: 'unavailable', reason: result.failure };
  if (result.status === 401) return { outcome: 'unauthenticated' };
  if (result.status === 403 && result.body.reason === 'credential_revoked') {
    return { outcome: 'revoked', detail: typeof result.body.detail === 'string' ? result.body.detail : 'revoked' };
  }
  const balance = result.body.balance as Partial<CredentialBalanceView> | undefined;
  if (result.status !== 200 || !balance || typeof balance !== 'object') {
    return { outcome: 'unavailable', reason: `http_${result.status}` };
  }
  return {
    outcome: 'ok',
    balance: {
      allowanceTotal: Number(balance.allowanceTotal ?? 0),
      allowanceRemaining: Number(balance.allowanceRemaining ?? 0),
      extraRemaining: Number(balance.extraRemaining ?? 0),
      pendingDeliveries: Number(balance.pendingDeliveries ?? 0),
      subscriptionActive: balance.subscriptionActive === true,
      exhausted: balance.exhausted === true,
      operatorSuspended: balance.operatorSuspended === true,
    },
    // A gateway from before this feature does not send it; absent reads as ready.
    connectionReady: result.body.connectionReady !== false,
  };
}
