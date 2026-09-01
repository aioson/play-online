import type { PrismaClient } from '@prisma/client';

// Refoundation Phase 3 (AC-refound-05, BR-refound-05) — rate-limit do login do
// painel. Janela deslizante contada na tabela `panel_login_attempts`, que é a
// fonte única (nada em memória: o painel roda sob PM2 e pode reiniciar).
//
// BR-refound-05 é explícito: bloqueio é sempre TEMPORÁRIO. Não existe lockout
// permanente — a janela expira sozinha e o dono do VPS nunca fica trancado
// para fora do próprio painel.
//
// A contagem é dupla: por e-mail (protege uma conta específica) e por IP
// (protege contra varredura de vários e-mails a partir da mesma origem).

export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
}

/** Limites configuráveis por env, com o default 5 tentativas / 15 min. */
export function loadRateLimitConfig(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  const maxAttempts = Number.parseInt(env.PANEL_LOGIN_MAX_ATTEMPTS ?? '', 10);
  const windowMs = Number.parseInt(env.PANEL_LOGIN_WINDOW_MS ?? '', 10);
  return {
    maxAttempts:
      Number.isInteger(maxAttempts) && maxAttempts > 0 ? maxAttempts : DEFAULT_MAX_ATTEMPTS,
    windowMs: Number.isInteger(windowMs) && windowMs > 0 ? windowMs : DEFAULT_WINDOW_MS,
  };
}

export interface LoginAttemptStore {
  countFailuresSince(input: {
    identifier: string;
    ipAddress: string | null;
    since: Date;
  }): Promise<{ byIdentifier: number; byIp: number }>;
  record(input: {
    identifier: string;
    ipAddress: string | null;
    success: boolean;
  }): Promise<void>;
  clearFor(identifier: string): Promise<void>;
}

export class PrismaLoginAttemptStore implements LoginAttemptStore {
  constructor(private readonly prisma: PrismaClient) {}

  async countFailuresSince(input: {
    identifier: string;
    ipAddress: string | null;
    since: Date;
  }): Promise<{ byIdentifier: number; byIp: number }> {
    const [byIdentifier, byIp] = await Promise.all([
      this.prisma.panelLoginAttempt.count({
        where: {
          identifier: input.identifier,
          success: false,
          attemptedAt: { gte: input.since },
        },
      }),
      input.ipAddress
        ? this.prisma.panelLoginAttempt.count({
            where: {
              ipAddress: input.ipAddress,
              success: false,
              attemptedAt: { gte: input.since },
            },
          })
        : Promise.resolve(0),
    ]);
    return { byIdentifier, byIp };
  }

  async record(input: {
    identifier: string;
    ipAddress: string | null;
    success: boolean;
  }): Promise<void> {
    await this.prisma.panelLoginAttempt.create({
      data: {
        identifier: input.identifier,
        ipAddress: input.ipAddress,
        success: input.success,
      },
    });
  }

  /** Um login bem-sucedido zera a janela daquele e-mail. */
  async clearFor(identifier: string): Promise<void> {
    await this.prisma.panelLoginAttempt.deleteMany({
      where: { identifier, success: false },
    });
  }
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Segundos até a janela liberar. Sempre finito — nunca lockout permanente. */
  retryAfterSeconds: number;
  /** Qual contador estourou primeiro (para auditoria). */
  reason?: 'identifier' | 'ip';
  failures: { byIdentifier: number; byIp: number };
}

export interface CheckLoginRateLimitInput {
  store: LoginAttemptStore;
  identifier: string;
  ipAddress: string | null;
  config?: RateLimitConfig;
  now?: Date;
}

/**
 * Decide se a tentativa de login pode seguir. Chamado ANTES de trocar as
 * credenciais no aioson.com: um atacante não deve conseguir usar o painel como
 * oráculo de força-bruta contra o serviço de identidade.
 */
export async function checkLoginRateLimit(
  input: CheckLoginRateLimitInput,
): Promise<RateLimitDecision> {
  const config = input.config ?? loadRateLimitConfig();
  const now = input.now ?? new Date();
  const since = new Date(now.getTime() - config.windowMs);

  const failures = await input.store.countFailuresSince({
    identifier: normalizeIdentifier(input.identifier),
    ipAddress: input.ipAddress,
    since,
  });

  const overIdentifier = failures.byIdentifier >= config.maxAttempts;
  const overIp = failures.byIp >= config.maxAttempts;

  if (!overIdentifier && !overIp) {
    return { allowed: true, retryAfterSeconds: 0, failures };
  }

  return {
    allowed: false,
    retryAfterSeconds: Math.ceil(config.windowMs / 1000),
    reason: overIdentifier ? 'identifier' : 'ip',
    failures,
  };
}

export async function recordLoginAttempt(input: {
  store: LoginAttemptStore;
  identifier: string;
  ipAddress: string | null;
  success: boolean;
}): Promise<void> {
  const identifier = normalizeIdentifier(input.identifier);
  await input.store.record({
    identifier,
    ipAddress: input.ipAddress,
    success: input.success,
  });
  if (input.success) {
    await input.store.clearFor(identifier);
  }
}

export function normalizeIdentifier(identifier: string): string {
  return identifier.trim().toLowerCase().slice(0, 320);
}
