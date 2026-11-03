import { hostname } from 'node:os';
import type { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';

import {
  exchangeProvisioningToken,
  type ProvisioningExchangeInput,
  type ProvisioningExchangeResult,
  type ProvisioningTokenRejection,
} from './aioson-com-client.js';
import { PrismaPanelAuditEmitter, type AuditEmitter } from './audit-emit.js';
import {
  PrismaInstallationStore,
  type InstallationStoreLike,
} from './installation-store.js';

// play-online-cloud Phase 2 (CAP-cloud-headless-first-run, AC-cloud-05) — o
// primeiro acesso sem navegador. `install.sh --provision-token` chama a rota
// interna `/api/provision`, que delega aqui: o token é trocado no aioson.com
// (uso único, IF-cloud-06), a `Installation` nasce já com dono e registrada em
// nome do cliente, e o vínculo de workspace é gravado quando o token o traz.
//
// Nenhum ramo cria sessão: o cliente entra depois pelo `/login` normal, que o
// reconhece como dono. Cada ramo audita — numa VPS provisionada sem ninguém
// olhando, a trilha é a única testemunha (BR-cloud-07).

export type ProvisioningFailureReason =
  | ProvisioningTokenRejection
  | 'aioson_com_unavailable'
  | 'already_claimed';

export type ProvisioningResult =
  | { ok: true; aiosonPlayId: string; ownerEmail: string; projectId: string | null }
  | { ok: false; reason: ProvisioningFailureReason; errorMessage: string };

export interface ClaimDeps {
  installations: InstallationStoreLike;
  audit: AuditEmitter;
  exchange: (
    token: string,
    input: ProvisioningExchangeInput,
  ) => Promise<ProvisioningExchangeResult>;
  env?: NodeJS.ProcessEnv;
}

/** IF-cloud-07 — a versão que `install.sh` estampou, ou o marcador de dev. */
export function releaseVersion(env: NodeJS.ProcessEnv = process.env): string {
  return env.PLAY_RELEASE_VERSION?.trim() || '0.0.0-dev';
}

export async function claimWithProvisioningToken(
  token: string,
  deps: ClaimDeps,
): Promise<ProvisioningResult> {
  const env = deps.env ?? process.env;

  // Antes de qualquer chamada de rede: o token é de uso único, e gastá-lo
  // contra uma instalação que já tem dono queimaria o token do cliente sem
  // entregar nada.
  const existing = await deps.installations.get();
  if (existing) {
    return reject(deps.audit, {
      reason: 'already_claimed',
      errorMessage: 'installation already has an owner — token not consumed',
    });
  }

  const aiosonPlayId = uuidv7();
  const exchanged = await deps.exchange(token, {
    aioson_play_id: aiosonPlayId,
    platform: 'linux',
    machine_label: hostname(),
    app_version: releaseVersion(env),
  });
  if (!exchanged.ok) {
    return reject(deps.audit, exchanged);
  }

  // Uma escrita só: o id que o aioson.com acabou de registrar e o workspace
  // que o token trouxe entram no INSERT da linha. Sem segunda escrita não
  // existe janela em que a linha local e o registro no aioson.com discordem.
  //
  // licenca-por-workspace (AC-lpw-11, RULE-lpw-07): o workspace vai na coluna
  // `project_id`. Antes ele era gravado como o atalho `ws:<projectId>` **por
  // cima** de `vps_hostname`, e uma VPS provisionada com workspace nunca
  // mostrava a máquina em que roda.
  const claimed = await deps.installations.firstRun({
    ownerUserId: exchanged.ownerUserId,
    ownerEmail: exchanged.ownerEmail,
    version: releaseVersion(env),
    aiosonPlayId,
    ...(exchanged.projectId ? { projectId: exchanged.projectId } : {}),
  });
  if (!claimed.ok) {
    // Corrida perdida DEPOIS da troca: o token já foi consumido no aioson.com.
    // A trilha diz isso com todas as letras para o suporte não caçar fantasma.
    return reject(deps.audit, {
      reason: 'already_claimed',
      errorMessage: 'another owner claimed this installation — token was consumed',
    });
  }

  await deps.audit.emit({
    action: 'panel_provisioned',
    actorUserId: exchanged.ownerUserId,
    result: 'success',
    metadata: {
      aioson_play_id: aiosonPlayId,
      ...(exchanged.projectId ? { project_id: exchanged.projectId } : {}),
    },
  });

  return {
    ok: true,
    aiosonPlayId,
    ownerEmail: exchanged.ownerEmail,
    projectId: exchanged.projectId,
  };
}

/** Todo ramo recusado audita `panel_provision_rejected` e não cria nada. */
async function reject(
  audit: AuditEmitter,
  failure: { reason: ProvisioningFailureReason; errorMessage: string },
): Promise<ProvisioningResult> {
  await audit.emit({
    action: 'panel_provision_rejected',
    actorUserId: 'unknown',
    result: 'fail',
    errorMessage: failure.errorMessage,
    metadata: { reason: failure.reason },
  });
  return { ok: false, reason: failure.reason, errorMessage: failure.errorMessage };
}

/**
 * Ligações reais para a rota `/api/provision`. Ficam aqui, e não na rota, para
 * a rota permanecer um handler fino: validar, autorizar, delegar, responder.
 */
export function prismaClaimDeps(prisma: PrismaClient): ClaimDeps {
  return {
    installations: new PrismaInstallationStore(prisma),
    audit: new PrismaPanelAuditEmitter(prisma),
    exchange: (token, input) => exchangeProvisioningToken(token, input),
  };
}
