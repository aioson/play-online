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
  /** Same shortcut `linkWorkspaceAction` uses (`ws:<projectId>`); absent = host name. */
  vpsHostname?: string;
}

export type FirstRunResult =
  | { ok: true; installation: InstallationRow }
  | { ok: false; reason: 'already_claimed' };

export interface InstallationStoreLike {
  get(): Promise<InstallationRow | null>;
  firstRun(input: FirstRunInput): Promise<FirstRunResult>;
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
          vpsHostname: input.vpsHostname ?? hostname(),
          version: input.version,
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
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const code = (err as { code?: string }).code;
  return code === 'P2002'; // Prisma "Unique constraint failed".
}
