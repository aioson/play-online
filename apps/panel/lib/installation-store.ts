import { hostname } from 'node:os';
import type { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';

// Phase 3 (panel-ui-core, slice 30) — Installation singleton helpers.
// BR-PUC-01: exactly 1 row in production (PK=1 hardcoded). Race between
// two FirstRuns resolves via UNIQUE PK constraint — second hits a DB
// error and returns `already_claimed`.

export interface InstallationRow {
  id: bigint;
  aiosonPlayId: string;
  ownerUserId: string;
  ownerEmail: string;
  vpsHostname: string;
  version: string;
  installedAt: Date;
  updatedAt: Date;
  // Refoundation Phase 3 (CAP-refound-panel-security) — 2FA TOTP opcional.
  // `totpEnabledAt` só é preenchido depois que o owner confirma o primeiro
  // código; até lá o enrolamento não bloqueia o login.
  totpSecretEncrypted: string | null;
  totpSecretIv: string | null;
  totpSecretAuthTag: string | null;
  totpEnabledAt: Date | null;
  // licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-09) — o
  // workspace do aioson.com a que esta instalação está vinculada, ou `null`
  // quando não há vínculo. Mora ao lado de `vpsHostname`, nunca por cima dele
  // (RULE-lpw-07).
  projectId: string | null;
}

export interface FirstRunInput {
  ownerUserId: string;
  ownerEmail: string;
  version: string;
  /**
   * play-online-cloud (AC-cloud-05): the headless claim registers the
   * installation in the aioson.com before the local row exists, so the id it
   * registered is written in the same INSERT. Absent (interactive FirstRun)
   * the store generates one, as before.
   */
  aiosonPlayId?: string;
  /**
   * licenca-por-workspace (AC-lpw-09, RULE-lpw-07): the workspace the
   * provisioning token already carried, written in the same INSERT. It
   * replaces the `vpsHostname: 'ws:<projectId>'` shortcut this input used to
   * accept — that one wrote the workspace *over* the machine name, so a
   * provisioned VPS never showed the host it runs on. `vps_hostname` is now
   * always the machine.
   */
  projectId?: string;
}

export type FirstRunResult =
  | { ok: true; installation: InstallationRow }
  | { ok: false; reason: 'already_claimed' };

export interface InstallationStoreLike {
  get(): Promise<InstallationRow | null>;
  firstRun(input: FirstRunInput): Promise<FirstRunResult>;
  /**
   * licenca-por-workspace (AC-lpw-09, AC-lpw-11) — grava o vínculo **já
   * aceito** pelo aioson.com. Escreve só `project_id`: o `vps_hostname` não é
   * tocado, então vincular um workspace nunca apaga a identificação da máquina
   * (RULE-lpw-07).
   */
  linkWorkspace(projectId: string): Promise<void>;
}

export class PrismaInstallationStore implements InstallationStoreLike {
  constructor(private readonly prisma: PrismaClient) {}

  async get(): Promise<InstallationRow | null> {
    const row = await this.prisma.installation.findFirst();
    return row ? (row as InstallationRow) : null;
  }

  async firstRun(input: FirstRunInput): Promise<FirstRunResult> {
    // Pre-check + atomic insert. The PK=1 constraint catches concurrent
    // FirstRuns even if both pre-checks succeed.
    const existing = await this.prisma.installation.findFirst();
    if (existing) return { ok: false, reason: 'already_claimed' };

    try {
      const row = await this.prisma.installation.create({
        data: {
          id: 1n,
          aiosonPlayId: input.aiosonPlayId ?? uuidv7(),
          ownerUserId: input.ownerUserId,
          ownerEmail: input.ownerEmail,
          vpsHostname: hostname(),
          version: input.version,
          ...(input.projectId ? { projectId: input.projectId } : {}),
        },
      });
      return { ok: true, installation: row as InstallationRow };
    } catch (err) {
      // Prisma's known UNIQUE/constraint violation code.
      if (isUniqueViolation(err)) {
        return { ok: false, reason: 'already_claimed' };
      }
      throw err;
    }
  }

  async linkWorkspace(projectId: string): Promise<void> {
    await this.prisma.installation.update({
      where: { id: 1n },
      data: { projectId },
    });
  }
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const code = (err as { code?: string }).code;
  return code === 'P2002'; // Prisma "Unique constraint failed".
}
