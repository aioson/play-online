'use server';

import { revalidatePath } from 'next/cache';

import { mutationCall, queryCall, type InternalApiResult } from './internal-api.js';

export interface DeployChannelStatus {
  enabled: boolean;
  enabledAt: string | null;
  lastPublishedAt: string | null;
  lastPublishedBy?: string | null;
  lastPublishedCommit?: string | null;
}

export interface PendingDeployment {
  id: string;
  deliveryId: string;
  commitHash: string;
  commitMsg: string | null;
  commitAuthor: string;
  branch: string;
  requiresMigrate: boolean;
  artifactUrl: string | null;
  artifactSha256: string | null;
  receivedAt: string;
}

export type DeployChannelStatusState =
  | ({ ok: true } & DeployChannelStatus)
  | { ok: false; errorMessage: string };

export type PendingDeploymentsState =
  | {
      ok: true;
      deliveries: PendingDeployment[];
      total: number;
      lastPublishedAt: string | null;
    }
  | { ok: false; errorMessage: string };

export type PublishPendingState =
  | {
      ok: true;
      commitHash: string;
      commitMsg: string;
      consumed: number;
      pendingCount: number;
    }
  | { ok: false; errorMessage: string; failedStep?: string; pendingCount?: number };

type DomainResult<T> = ({ ok: true } & T) | { ok: false; errorMessage?: string };

interface ChannelEnableResponse {
  enabledAt: string;
  alreadyEnabled: boolean;
}

interface PendingDeploymentsResponse {
  items: PendingDeployment[];
  total: number;
  lastPublishedAt: string | null;
}

function unwrapDomainResult<T>(
  result: InternalApiResult<DomainResult<T>>,
): ({ ok: true } & T) | { ok: false; errorMessage: string } {
  if (!result.ok) return { ok: false, errorMessage: result.errorMessage };
  if (!result.data.ok) {
    return {
      ok: false,
      errorMessage: result.data.errorMessage ?? 'deploy channel request failed',
    };
  }
  return result.data;
}

/** IF-001: the owner deliberately enables the Projects channel for an app. */
export async function enableDeployChannelAction(
  slug: string,
): Promise<DeployChannelStatusState> {
  const result = unwrapDomainResult(
    await mutationCall<DomainResult<ChannelEnableResponse>>('deploy.channelEnable', { slug }),
  );
  if (!result.ok) return result;

  revalidatePath(`/apps/${slug}`);

  const status = await getDeployChannelStatusAction(slug);
  if (status.ok) return status;

  // Enabling succeeded even if the follow-up read became unavailable. Keep
  // the client on the truthful enabled state; the page refresh retries status.
  return {
    ok: true,
    enabled: true,
    enabledAt: result.enabledAt,
    lastPublishedAt: null,
  };
}

/** IF-001: read whether the channel is enabled and its production baseline. */
export async function getDeployChannelStatusAction(
  slug: string,
): Promise<DeployChannelStatusState> {
  return unwrapDomainResult(
    await queryCall<DomainResult<DeployChannelStatus>>('deploy.channelStatus', { slug }),
  );
}

/** IF-001: read the accumulated deliveries without consuming them. */
export async function listPendingDeploymentsAction(
  slug: string,
): Promise<PendingDeploymentsState> {
  const result = unwrapDomainResult(
    await queryCall<DomainResult<PendingDeploymentsResponse>>('deploy.pendingList', { slug }),
  );
  if (!result.ok) return result;

  return {
    ok: true,
    deliveries: result.items,
    total: result.total,
    lastPublishedAt: result.lastPublishedAt,
  };
}

/**
 * IF-001: publish the accumulated pendency to production.
 *
 * RULE-pdc-01: the pendency is consumed at the outcome and only there, so a
 * refusal here leaves every delivery waiting — the caller re-reads the list
 * rather than assuming what survived (AC-pdc-09, AC-pdc-17).
 */
export async function publishPendingAction(slug: string): Promise<PublishPendingState> {
  const result = unwrapDomainResult(
    await mutationCall<
      DomainResult<{
        commitHash: string;
        commitMsg: string;
        consumed: number;
        pendingCount: number;
      }>
    >('deploy.publishPending', { slug }),
  );
  if (!result.ok) return result;

  revalidatePath(`/apps/${slug}`);
  return result;
}

export async function triggerDeploy(
  slug: string,
): Promise<{ ok: boolean; commitHash?: string; errorMessage?: string }> {
  try {
    const result = await mutationCall<{ ok: boolean; commitHash?: string; errorMessage?: string }>(
      'deploy.trigger',
      { slug },
    );
    if (!result.ok) {
      return { ok: false, errorMessage: result.errorMessage };
    }
    return result.data;
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : 'deploy failed' };
  }
}
