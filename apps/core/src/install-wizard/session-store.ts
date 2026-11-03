import type { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';

import type { WizardStep } from './state-machine.js';

export interface CreateSessionInput {
  appSlug: string;
  manifestVersion: string;
  ownerUserId: string;
  requiresAuthEmbedded: boolean;
  /** IF-cloud-02: pricing of the Catálogo row that started the session. */
  catalogPricing?: 'free' | 'paid';
}

export interface InstallSessionRow {
  id: bigint;
  sessionId: string;
  appSlug: string;
  manifestVersion: string;
  step: WizardStep;
  hostname: string | null;
  dnsStatus: string | null;
  formDataEncrypted: string | null;
  formDataIv: string | null;
  formDataAuthTag: string | null;
  requiresAuthEmbedded: boolean;
  catalogPricing: string | null;
  /** gateway-ia-central: outcome of the AI step (`issued`, `no_credential`, …). */
  aiPlatformState: string | null;
  /**
   * banco-do-app (CAP-bda-wizard-step): `play_server` or `external` when the
   * build needs a database, `null` otherwise. Written by `prepare`.
   * bancos-gerenciados (IF-bgr-10): also `managed_server` (a server the Play
   * installed) and `install_server` (until that server is up) — the column's
   * VarChar(16) holds both.
   */
  databasePlan: string | null;
  /** The engine of the database the app will get (`mariadb`, `mysql`, `postgresql`, `unknown`). */
  databaseEngine: string | null;
  /** bancos-gerenciados (CAP-bgr-redis-app): `managed`, `install` or `external`; NULL for a build without Redis. */
  redisPlan: string | null;
  resourceEstimate: unknown;
  ownerUserId: string;
  tarballPath: string | null;
  tarballChecksum: string | null;
  errorMessage: string | null;
  errorStep: string | null;
  appId: bigint | null;
  startedAt: Date;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface SessionStoreLike {
  create(input: CreateSessionInput): Promise<InstallSessionRow>;
  findBySessionId(sessionId: string): Promise<InstallSessionRow | null>;
  findActiveBySlug(appSlug: string, ownerUserId: string): Promise<InstallSessionRow | null>;
  updateStep(sessionId: string, step: WizardStep, extra?: Partial<UpdateFields>): Promise<void>;
  complete(sessionId: string, step: 'done' | 'cancelled' | 'error', extra?: Partial<UpdateFields>): Promise<void>;
}

export interface UpdateFields {
  hostname: string | null;
  dnsStatus: string | null;
  formDataEncrypted: string | null;
  formDataIv: string | null;
  formDataAuthTag: string | null;
  resourceEstimate: unknown;
  tarballPath: string | null;
  tarballChecksum: string | null;
  errorMessage: string | null;
  errorStep: string | null;
  appId: bigint | null;
  aiPlatformState: string | null;
  databasePlan: string | null;
  databaseEngine: string | null;
  redisPlan: string | null;
}

function buildUpdateData(extra?: Partial<UpdateFields>): Record<string, unknown> {
  if (!extra) return {};
  const { appId, ...rest } = extra;
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) data[k] = v;
  }
  if (appId !== undefined) {
    data.app = appId !== null ? { connect: { id: appId } } : { disconnect: true };
  }
  return data;
}

export class PrismaWizardSessionStore implements SessionStoreLike {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateSessionInput): Promise<InstallSessionRow> {
    const row = await this.prisma.installSession.create({
      data: {
        sessionId: uuidv7(),
        appSlug: input.appSlug,
        manifestVersion: input.manifestVersion,
        ownerUserId: input.ownerUserId,
        requiresAuthEmbedded: input.requiresAuthEmbedded,
        // Absent stays absent (NULL): never written as 'free' by default.
        ...(input.catalogPricing ? { catalogPricing: input.catalogPricing } : {}),
        step: 'url',
      },
    });
    return row as unknown as InstallSessionRow;
  }

  async findBySessionId(sessionId: string): Promise<InstallSessionRow | null> {
    const row = await this.prisma.installSession.findUnique({
      where: { sessionId },
    });
    return row ? (row as unknown as InstallSessionRow) : null;
  }

  async findActiveBySlug(appSlug: string, ownerUserId: string): Promise<InstallSessionRow | null> {
    const row = await this.prisma.installSession.findFirst({
      where: {
        appSlug,
        ownerUserId,
        step: { notIn: ['done', 'cancelled', 'error'] },
      },
      orderBy: { startedAt: 'desc' },
    });
    return row ? (row as unknown as InstallSessionRow) : null;
  }

  async updateStep(sessionId: string, step: WizardStep, extra?: Partial<UpdateFields>): Promise<void> {
    await this.prisma.installSession.update({
      where: { sessionId },
      data: { step, ...buildUpdateData(extra) },
    });
  }

  async complete(
    sessionId: string,
    step: 'done' | 'cancelled' | 'error',
    extra?: Partial<UpdateFields>,
  ): Promise<void> {
    await this.prisma.installSession.update({
      where: { sessionId },
      data: { step, completedAt: new Date(), ...buildUpdateData(extra) },
    });
  }
}
