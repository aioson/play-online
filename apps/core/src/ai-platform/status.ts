// gateway-ia-central (CAP-gic-owner-state, CAP-gic-remote-access; AC-gic-03,
// AC-gic-23, AC-gic-24, AC-gic-29) — the platform AI as the owner of a Play
// sees it on an app's detail page.
//
// Two questions live here, because both depend on the same facts: how this
// Play asks the operator for an app credential (the install's AI step and
// "Reconectar IA" ask the same way), and what the card says about an app right
// now. The card's answer is one of the seven states of the PRD table — or
// `hidden`, when there is no platform AI to talk about.
//
// Nothing returned from this module carries a credential, a proof, a token or
// the gateway address (RULE-gic-01): the card gets a state name.

import { join } from 'node:path';

import type { AuditLogger } from '../audit/index.js';
import type { EnvWriter } from '../lifecycle/ports.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import {
  claimVpsCredential,
  fetchCredentialBalance,
  requestHostedCredential,
  type CallOptions,
  type CredentialIssueOutcome,
} from './credential-client.js';

export type AiPlatformCardState =
  | 'active'
  | 'no_subscription'
  | 'exhausted'
  | 'paused'
  | 'not_linked'
  | 'no_credential'
  | 'unavailable'
  | 'hidden';

/** How this Play reaches the operator's gateway, if it does at all. */
export type PlatformGateway =
  | { mode: 'hosted'; gatewayUrl: string; tenantToken: string }
  /** `audience` is the gateway's HTTPS origin — what the ownership proof is addressed to. */
  | { mode: 'vps'; gatewayUrl: string; audience: string };

/**
 * Two ways in, decided by what the environment carries:
 *
 * - **hosted** — the provisioner injected the gateway address on the host's
 *   private network *and* the tenant service token (RULE-gic-08);
 * - **VPS** — `install.sh --ai-gateway-url` wrote only the address. It crosses
 *   the internet, so it must be `https://` (AC-gic-32): an `http://` address
 *   here is refused as if there were no gateway at all.
 */
export function platformGateway(env: NodeJS.ProcessEnv = process.env): PlatformGateway | null {
  const gatewayUrl = env.PLAY_AI_GATEWAY_URL?.trim();
  if (!gatewayUrl) return null;
  const tenantToken = env.PLAY_TENANT_SERVICE_TOKEN?.trim();
  if (tenantToken) return { mode: 'hosted', gatewayUrl, tenantToken };
  const audience = httpsOrigin(gatewayUrl);
  return audience ? { mode: 'vps', gatewayUrl, audience } : null;
}

function httpsOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * What the panel fetched from aioson.com for the VPS path (IF-gic-08): the
 * proof itself, or why it could not get one. Never the owner's token — the
 * panel resolves the token, asks for the proof, and only the proof comes down
 * (RULE-gic-21).
 */
export type AiProofError = 'installation_unavailable' | 'unauthenticated' | 'operator_unknown' | 'rate_limited' | 'unavailable';

export interface AiProofInput {
  /** The proof envelope as JSON text (≤ 4 096 characters). */
  aiProof?: string;
  aiProofError?: AiProofError;
}

type IssueOutcome = CredentialIssueOutcome | { outcome: 'not_linked' };

/** The VPS path was asked without a proof: nobody was called. */
const PROOF_REQUIRED = 'proof_required';

/** How each issuance outcome is remembered on the session and on the app. */
const AI_STATE_FOR: Record<IssueOutcome['outcome'], string> = {
  issued: 'issued',
  not_served: 'not_served',
  refused: 'refused',
  // RULE-gic-22: no answer within the deadline is "Sem credencial", with
  // "Reconectar IA" on the card — never an install that waits.
  unavailable: 'no_credential',
  // BR-gic-02: aioson.com says the installation is not active under this
  // account — the card says so instead of offering a reconnect that cannot work.
  not_linked: 'not_linked',
};

export interface PlatformAiEnvResult {
  /** `PLAY_AI_GATEWAY_URL` + `PLAY_AI_CREDENTIAL`, or nothing — never one without the other. */
  env: Record<string, string>;
  /** `null` when this Play has no gateway: nobody was asked. */
  state: string | null;
  /** The gateway's own reason, for a refusal the owner can read. */
  reason?: string;
}

/**
 * Ask the operator for this app's credential (AC-gic-01, AC-gic-03, AC-gic-29).
 * Never throws; the deadline is the credential client's.
 */
export async function requestPlatformAiEnv(
  input: { appSlug: string; installationId: string; accountId: string; proof?: AiProofInput },
  options: { callOptions?: CallOptions; env?: NodeJS.ProcessEnv } = {},
): Promise<PlatformAiEnvResult> {
  const gateway = platformGateway(options.env);
  if (!gateway) return { env: {}, state: null };

  const result: IssueOutcome =
    gateway.mode === 'hosted'
      ? await requestHostedCredential(
          {
            gatewayUrl: gateway.gatewayUrl,
            tenantToken: gateway.tenantToken,
            appSlug: input.appSlug,
            installationId: input.installationId,
          },
          options.callOptions,
        )
      : await claimWithProof(gateway, input, options.callOptions);
  if (result.outcome === 'issued') {
    return {
      env: { PLAY_AI_GATEWAY_URL: gateway.gatewayUrl, PLAY_AI_CREDENTIAL: result.credential },
      state: 'issued',
    };
  }
  return {
    env: {},
    state: AI_STATE_FOR[result.outcome],
    ...('reason' in result ? { reason: result.reason } : {}),
  };
}

/** The VPS path: the proof the panel brought, or why there is none. */
async function claimWithProof(
  gateway: Extract<PlatformGateway, { mode: 'vps' }>,
  input: { appSlug: string; installationId: string; accountId: string; proof?: AiProofInput },
  callOptions: CallOptions | undefined,
): Promise<IssueOutcome> {
  const proof = parseProof(input.proof?.aiProof);
  if (!proof) {
    const error = input.proof?.aiProofError;
    if (error === 'installation_unavailable') return { outcome: 'not_linked' };
    if (error) return { outcome: 'unavailable', reason: error };
    // A proof that is not JSON is the panel's bug, not the owner's: refused.
    return input.proof?.aiProof
      ? { outcome: 'refused', reason: 'proof_invalid' }
      : { outcome: 'unavailable', reason: PROOF_REQUIRED };
  }
  return claimVpsCredential(
    {
      gatewayUrl: gateway.gatewayUrl,
      proof,
      installationId: input.installationId,
      accountId: input.accountId,
      appSlug: input.appSlug,
    },
    callOptions,
  );
}

function parseProof(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * What the panel needs to fetch a proof for this Play (IF-gic-06): the
 * gateway's audience and the installation id. `null` on the hosted path and on
 * a Play without platform AI — there is nothing to prove there.
 */
export async function resolveAiProofTarget(
  deps: { prisma: { installation: { findFirst(args: { orderBy: { installedAt: 'asc' }; select: { aiosonPlayId: true } }): PromiseLike<{ aiosonPlayId: string } | null> } } },
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ audience: string; aiosonPlayId: string } | null> {
  const gateway = platformGateway(env);
  if (!gateway || gateway.mode !== 'vps') return null;
  const installation = await deps.prisma.installation.findFirst({
    orderBy: { installedAt: 'asc' },
    select: { aiosonPlayId: true },
  });
  return installation ? { audience: gateway.audience, aiosonPlayId: installation.aiosonPlayId } : null;
}

/**
 * The card's state for one installed app (AC-gic-23). One balance call with the
 * app's own credential when it has one; otherwise what the last attempt to get
 * one concluded.
 */
export async function resolveAiPlatformStatus(
  app: { slug: string; installDir: string; aiPlatformState: string | null },
  options: { callOptions?: CallOptions; env?: NodeJS.ProcessEnv } = {},
): Promise<AiPlatformCardState> {
  const appEnv = await readEnvFile(join(app.installDir, '.env')).catch(() => null);
  const credential = appEnv?.values.PLAY_AI_CREDENTIAL;
  const gatewayUrl = appEnv?.values.PLAY_AI_GATEWAY_URL;

  if (credential && gatewayUrl) {
    const result = await fetchCredentialBalance({ gatewayUrl, credential }, options.callOptions);
    switch (result.outcome) {
      case 'ok': {
        const { balance } = result;
        // The operator's pause first: subscribing does not undo it.
        if (balance.operatorSuspended) return 'paused';
        if (!balance.subscriptionActive) return 'no_subscription';
        if (balance.exhausted) return 'exhausted';
        if (!result.connectionReady) return 'unavailable';
        return 'active';
      }
      case 'revoked':
        // RULE-gic-17: an app taken off the operator's list loses its card.
        if (result.detail === 'app_not_served') return 'hidden';
        if (result.detail === 'ownership_lost') return 'not_linked';
        return 'no_credential';
      case 'unauthenticated':
        return 'no_credential';
      case 'unavailable':
        return 'unavailable';
    }
  }

  if (app.aiPlatformState === 'not_served') return 'hidden';
  if (app.aiPlatformState === 'not_linked') return 'not_linked';
  // Without a gateway there is no platform AI on this Play to talk about.
  if (!platformGateway(options.env)) return 'hidden';
  return 'no_credential';
}

// ---- "Reconectar IA" (AC-gic-24, IF-gic-08) --------------------------------------

export type ReconnectResult =
  | { ok: true; restarted: boolean; state: AiPlatformCardState }
  | { ok: false; reason: 'not_served' | 'refused' | 'unavailable' | 'proof_required'; message: string };

interface ReconnectAppRow {
  id: bigint;
  slug: string;
  installDir: string;
  status: string;
  ports: Array<{ port: number }>;
}

export interface ReconnectDeps {
  prisma: {
    app: {
      findUnique(args: {
        where: { slug: string };
        select: { id: true; slug: true; installDir: true; status: true; ports: { select: { port: true }; take: 1 } };
      }): PromiseLike<ReconnectAppRow | null>;
      update(args: { where: { id: bigint }; data: { aiPlatformState: string } }): PromiseLike<unknown>;
    };
    installation: {
      findFirst(args: {
        orderBy: { installedAt: 'asc' };
        select: { aiosonPlayId: true; ownerUserId: true };
      }): PromiseLike<{ aiosonPlayId: string; ownerUserId: string } | null>;
    };
  };
  envWriter: EnvWriter;
  pm2: Pick<Pm2AppWrapper, 'applyEnv'>;
  audit: Pick<AuditLogger, 'log'>;
  installRoot: string;
  callOptions?: CallOptions;
  env?: NodeJS.ProcessEnv;
}

/**
 * Get this app a fresh credential and hand it to the app, without reinstalling
 * and without touching its data: the `.env` gains the two platform keys, and a
 * running app is restarted the way `apps.env.set` restarts it. `null` when the
 * app does not exist. Reissuing retires the previous credential of the same
 * installation and app on the gateway side (RULE-gic-18), so nothing is left
 * behind to revoke here.
 */
export async function reconnectPlatformAi(
  deps: ReconnectDeps,
  input: { slug: string; actorUserId: string; proof?: AiProofInput },
): Promise<ReconnectResult | null> {
  const app = await deps.prisma.app.findUnique({
    where: { slug: input.slug },
    select: { id: true, slug: true, installDir: true, status: true, ports: { select: { port: true }, take: 1 } },
  });
  if (!app) return null;

  const installation = await deps.prisma.installation.findFirst({
    orderBy: { installedAt: 'asc' },
    select: { aiosonPlayId: true, ownerUserId: true },
  });
  if (!installation) {
    return { ok: false, reason: 'unavailable', message: 'este Play ainda não concluiu o primeiro acesso' };
  }

  const ai = await requestPlatformAiEnv(
    {
      appSlug: app.slug,
      installationId: installation.aiosonPlayId,
      accountId: installation.ownerUserId,
      ...(input.proof ? { proof: input.proof } : {}),
    },
    { callOptions: deps.callOptions, env: deps.env },
  );
  if (ai.state === null) {
    return { ok: false, reason: 'unavailable', message: 'este Play não tem a IA da plataforma configurada' };
  }
  if (ai.state !== 'issued') return refuseReconnect(deps, app.id, ai);

  const envPath = join(app.installDir, '.env');
  const current = await readEnvFile(envPath);
  const values = { ...(current?.values ?? {}), ...ai.env };
  await deps.envWriter.write({ path: envPath, values });
  await deps.prisma.app.update({ where: { id: app.id }, data: { aiPlatformState: 'issued' } });

  let restarted = false;
  if (app.status === 'running') {
    const applied = await deps.pm2.applyEnv({
      slug: app.slug,
      rootDir: deps.installRoot,
      env: values,
      ...(app.ports[0] ? { port: app.ports[0].port } : {}),
    });
    restarted = applied.ok;
  }

  deps.audit.log({
    appSlug: app.slug,
    action: 'ai_platform_reconnected',
    result: 'success',
    actorUserId: input.actorUserId,
    metadata: { restarted },
  });

  const state = await resolveAiPlatformStatus(
    { slug: app.slug, installDir: app.installDir, aiPlatformState: 'issued' },
    { callOptions: deps.callOptions, env: deps.env },
  );
  return { ok: true, restarted, state };
}

/** No credential this time: remember why on the app, and say it in words. */
async function refuseReconnect(
  deps: ReconnectDeps,
  appId: bigint,
  ai: PlatformAiEnvResult,
): Promise<Extract<ReconnectResult, { ok: false }>> {
  // A reconnect the panel sent without a proof changes nothing on the app.
  if (ai.reason === PROOF_REQUIRED) {
    return { ok: false, reason: 'proof_required', message: 'a reconexão num VPS precisa da prova de posse do aioson.com' };
  }
  await deps.prisma.app.update({ where: { id: appId }, data: { aiPlatformState: ai.state! } });
  switch (ai.state) {
    case 'not_served':
      return { ok: false, reason: 'not_served', message: 'o fornecedor da IA não serve este app' };
    case 'not_linked':
      return { ok: false, reason: 'refused', message: 'o aioson.com não reconhece esta instalação como sua' };
    case 'refused':
      return { ok: false, reason: 'refused', message: `o fornecedor da IA recusou o pedido (${ai.reason ?? 'recusado'})` };
    default:
      return { ok: false, reason: 'unavailable', message: 'o fornecedor da IA não respondeu a tempo' };
  }
}
