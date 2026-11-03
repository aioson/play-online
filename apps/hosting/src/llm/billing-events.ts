import {
  DEFAULT_MONTHLY_ALLOWANCE,
  type UsageLedger,
} from './usage-ledger.js';

/**
 * play-online-service Phase 4 (CAP-05, IF-04, AC-10, AC-16, AC-18, AC-19) —
 * o consumo das concessões vindas do AIOSON.com.
 *
 * O caminho fechado no plano é Business Kit cobra → AIOSON.com valida e
 * publica a concessão → Play Online aplica. Este módulo é a última perna: ele
 * **puxa** um feed autenticado em vez de receber um webhook público, porque um
 * evento público sem vínculo é exatamente o que a revisão do PRD recusou.
 *
 * Nada aqui confia em campo de navegador, e nada credita antecipadamente: uma
 * concessão só vira saldo depois de o emissor tê-la publicado como paga. Cair
 * no meio de uma página não duplica nada — o `eventId` é único e o ledger
 * ignora repetição.
 */

export type BillingEventKind = 'grant' | 'renewal' | 'subscription_status';

export interface BillingEvent {
  /** Id único da concessão no emissor. É a chave de idempotência. */
  eventId: string;
  kind: BillingEventKind;
  accountId: string;
  appSlug: string;
  /** Extras comprados, em respostas. Só em `grant`. */
  amount?: number;
  /** Janela do ciclo, em ISO 8601. Só em `renewal`. */
  cycleStart?: string;
  cycleEnd?: string;
  /** Só em `subscription_status`. */
  active?: boolean;
}

export interface BillingFeedPage {
  items: BillingEvent[];
  /** `null` quando não há mais páginas agora. */
  nextCursor: string | null;
}

export interface BillingFeedClient {
  fetchPage(cursor: string | null): Promise<BillingFeedPage>;
}

export interface BillingCursorStore {
  read(source: string): Promise<string | null>;
  write(source: string, cursor: string | null): Promise<void>;
}

export interface BillingSyncReport {
  applied: number;
  /** Eventos que já tinham sido processados antes. */
  skipped: number;
  /** Eventos malformados; contados e ignorados, nunca aplicados pela metade. */
  invalid: number;
  cursor: string | null;
  pages: number;
}

export interface BillingEventConsumerDeps {
  ledger: UsageLedger;
  feed: BillingFeedClient;
  cursors: BillingCursorStore;
  source?: string;
  /** Teto de páginas por passada, para uma sincronização não virar um loop. */
  maxPages?: number;
  logger?: { warn(message: string): void };
}

const DEFAULT_SOURCE = 'aioson-com';
const DEFAULT_MAX_PAGES = 20;

export class BillingEventConsumer {
  private readonly deps: BillingEventConsumerDeps;

  constructor(deps: BillingEventConsumerDeps) {
    this.deps = deps;
  }

  /**
   * Uma passada pelo feed. O cursor só avança depois de a página inteira ter
   * sido aplicada: uma queda no meio reprocessa a página, e reprocessar é
   * inofensivo porque cada evento é idempotente no ledger.
   */
  async syncOnce(): Promise<BillingSyncReport> {
    const source = this.deps.source ?? DEFAULT_SOURCE;
    const maxPages = this.deps.maxPages ?? DEFAULT_MAX_PAGES;

    let cursor = await this.deps.cursors.read(source);
    const report: BillingSyncReport = { applied: 0, skipped: 0, invalid: 0, cursor, pages: 0 };

    for (let page = 0; page < maxPages; page += 1) {
      const result = await this.deps.feed.fetchPage(cursor);
      report.pages += 1;

      for (const event of result.items) {
        const outcome = await this.applyOne(event);
        if (outcome === 'applied') report.applied += 1;
        else if (outcome === 'skipped') report.skipped += 1;
        else report.invalid += 1;
      }

      // Sem próxima página, não há cursor novo a gravar: o emissor ainda não
      // publicou nada além do que acabou de ser aplicado.
      if (result.nextCursor === null) break;

      cursor = result.nextCursor;
      await this.deps.cursors.write(source, cursor);
      report.cursor = cursor;
    }

    return report;
  }

  private async applyOne(event: BillingEvent): Promise<'applied' | 'skipped' | 'invalid'> {
    if (!event.eventId || !event.accountId || !event.appSlug) {
      this.deps.logger?.warn(`evento de cobrança sem identificação: ${event.eventId || '(sem id)'}`);
      return 'invalid';
    }

    try {
      if (event.kind === 'grant') {
        // Um extra sem quantidade não é um extra; creditar "algo" seria pior
        // do que recusar.
        if (!Number.isInteger(event.amount) || (event.amount as number) <= 0) return 'invalid';
        const result = await this.deps.ledger.applyGrant({
          eventId: event.eventId,
          accountId: event.accountId,
          appSlug: event.appSlug,
          amount: event.amount as number,
        });
        return result.applied ? 'applied' : 'skipped';
      }

      if (event.kind === 'renewal') {
        const cycleStart = parseDate(event.cycleStart);
        const cycleEnd = parseDate(event.cycleEnd);
        if (!cycleStart || !cycleEnd) return 'invalid';
        const result = await this.deps.ledger.applyRenewal({
          eventId: event.eventId,
          accountId: event.accountId,
          appSlug: event.appSlug,
          cycleStart,
          cycleEnd,
          allowance: Number.isInteger(event.amount) && (event.amount as number) > 0
            ? (event.amount as number)
            : DEFAULT_MONTHLY_ALLOWANCE,
        });
        return result.applied ? 'applied' : 'skipped';
      }

      if (event.kind === 'subscription_status') {
        if (typeof event.active !== 'boolean') return 'invalid';
        const result = await this.deps.ledger.setSubscriptionActive({
          eventId: event.eventId,
          accountId: event.accountId,
          appSlug: event.appSlug,
          active: event.active,
        });
        return result.applied ? 'applied' : 'skipped';
      }

      return 'invalid';
    } catch (error) {
      // Falha de sincronização não credita antecipadamente e não avança nada:
      // a passada seguinte reprocessa a mesma página.
      this.deps.logger?.warn(
        `falha ao aplicar evento ${event.eventId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// ---- Feed HTTP autenticado --------------------------------------------------

export interface HttpBillingFeedOptions {
  /** Base do AIOSON.com, sem barra final. */
  baseUrl: string;
  /** Credencial do operador junto ao AIOSON.com. */
  bearer: string;
  fetchImpl?: typeof fetch;
  pageSize?: number;
}

/**
 * O feed de concessões de `D`: autenticado, paginado e por instalação. Nunca
 * aceita e-mail livre — quem responde por conta e app é a credencial.
 */
export class HttpBillingFeed implements BillingFeedClient {
  private readonly options: HttpBillingFeedOptions;

  constructor(options: HttpBillingFeedOptions) {
    this.options = options;
  }

  async fetchPage(cursor: string | null): Promise<BillingFeedPage> {
    const url = new URL(`${this.options.baseUrl.replace(/\/$/, '')}/api/apps/ai/grants`);
    if (cursor) url.searchParams.set('cursor', cursor);
    url.searchParams.set('limit', String(this.options.pageSize ?? 100));

    const fetchImpl = this.options.fetchImpl ?? fetch;
    const response = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${this.options.bearer}` },
    });
    if (!response.ok) throw new Error(`grants feed responded ${response.status}`);

    const payload = (await response.json()) as { items?: BillingEvent[]; nextCursor?: string | null };
    return {
      items: Array.isArray(payload.items) ? payload.items : [],
      nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
    };
  }
}

// ---- Cursor em Prisma -------------------------------------------------------

export interface BillingCursorClient {
  aiBillingCursor: {
    findUnique(args: { where: { id: string } }): PromiseLike<{ cursor: string | null } | null>;
    upsert(args: {
      where: { id: string };
      create: { id: string; cursor: string | null };
      update: { cursor: string | null };
    }): PromiseLike<unknown>;
  };
}

export class PrismaBillingCursorStore implements BillingCursorStore {
  private readonly prisma: BillingCursorClient;

  constructor(prisma: BillingCursorClient) {
    this.prisma = prisma;
  }

  async read(source: string): Promise<string | null> {
    const row = await this.prisma.aiBillingCursor.findUnique({ where: { id: source } });
    return row?.cursor ?? null;
  }

  async write(source: string, cursor: string | null): Promise<void> {
    await this.prisma.aiBillingCursor.upsert({
      where: { id: source },
      create: { id: source, cursor },
      update: { cursor },
    });
  }
}
