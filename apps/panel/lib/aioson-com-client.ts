// Phase 3 (panel-ui-core, slice 29) — aioson.com auth client.
//
// Architect Phase 3 BR-PUC-05: timeout 30s + circuit breaker (3 failures
// in a row → open 60s; half-open one trial after; close on success).
// Architect Phase 3 round 2: NO JWT signature validation (trust aioson.com
// as the only issuer; no public key fetch v1).

export interface BearerPayload {
  /** seconds-since-epoch. Required for session.expiresAt mapping. */
  exp: number;
  /** Aioson.com user id. */
  user_id: string;
  /** Owner email for the UI (saves a round-trip). */
  email: string;
  /** Optional — present in newer aioson.com Bearers. */
  iat?: number;
}

export type ExchangeResult =
  | { ok: true; bearer: string; payload: BearerPayload }
  | {
      ok: false;
      reason: 'invalid_credentials' | 'aioson_com_unavailable' | 'unknown';
      errorMessage: string;
    };

export interface AiosonComClient {
  exchangeCredentials(email: string, password: string): Promise<ExchangeResult>;
  /** Inspect circuit breaker state — useful for the degraded-mode banner. */
  health(): { isOpen: boolean; failures: number; openedAtMs: number | null };
}

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface HttpAiosonComClientOptions {
  baseURL?: string;
  /** Per-request timeout in ms. Default 30_000 (BR-PUC-05). */
  timeoutMs?: number;
  /** Consecutive failures before the breaker opens. Default 3. */
  openThreshold?: number;
  /** How long the breaker stays open before half-open. Default 60_000. */
  openDurationMs?: number;
  /** Injectable fetch + clock for tests. */
  fetch?: FetchLike;
  now?: () => number;
}

const DEFAULT_BASE_URL = 'https://aioson.com';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_OPEN_THRESHOLD = 3;
const DEFAULT_OPEN_DURATION_MS = 60_000;

export class HttpAiosonComClient implements AiosonComClient {
  private readonly baseURL: string;
  private readonly timeoutMs: number;
  private readonly openThreshold: number;
  private readonly openDurationMs: number;
  private readonly doFetch: FetchLike;
  private readonly now: () => number;

  private failures = 0;
  private openedAtMs: number | null = null;

  constructor(opts: HttpAiosonComClientOptions = {}) {
    this.baseURL = (opts.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.openThreshold = opts.openThreshold ?? DEFAULT_OPEN_THRESHOLD;
    this.openDurationMs = opts.openDurationMs ?? DEFAULT_OPEN_DURATION_MS;
    this.doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.now = opts.now ?? (() => Date.now());
  }

  async exchangeCredentials(
    email: string,
    password: string,
  ): Promise<ExchangeResult> {
    if (this.isOpen()) {
      return {
        ok: false,
        reason: 'aioson_com_unavailable',
        errorMessage: 'aioson.com circuit breaker is open',
      };
    }

    const url = `${this.baseURL}/api/app-auth/token`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);

    let res: Response;
    try {
      res = await this.doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: ctl.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const reason = isAbort(err) ? 'timeout' : 'network';
      this.recordFailure();
      return {
        ok: false,
        reason: 'aioson_com_unavailable',
        errorMessage: `aioson.com ${reason}: ${describe(err)}`,
      };
    }
    clearTimeout(timer);

    if (res.status >= 500) {
      this.recordFailure();
      const body = await safeText(res);
      return {
        ok: false,
        reason: 'aioson_com_unavailable',
        errorMessage: `aioson.com ${res.status}: ${truncate(body)}`,
      };
    }
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      // 4xx is a successful round-trip from aioson.com (not infra failure)
      // → do NOT count toward the breaker. Operator just entered bad creds.
      const body = await safeText(res);
      return {
        ok: false,
        reason: 'invalid_credentials',
        errorMessage: parseErrorMessage(body) ?? 'invalid credentials',
      };
    }
    if (!res.ok) {
      // Other unexpected 4xx — neither breaker fault nor obvious creds issue.
      this.recordFailure();
      const body = await safeText(res);
      return {
        ok: false,
        reason: 'unknown',
        errorMessage: `aioson.com ${res.status}: ${truncate(body)}`,
      };
    }

    const json = (await res.json().catch(() => null)) as
      | { bearer?: string }
      | null;
    const bearer = json?.bearer;
    if (typeof bearer !== 'string' || bearer.length === 0) {
      this.recordFailure();
      return {
        ok: false,
        reason: 'unknown',
        errorMessage: 'aioson.com response missing bearer',
      };
    }
    const payload = parseBearerPayload(bearer);
    if (!payload) {
      this.recordFailure();
      return {
        ok: false,
        reason: 'unknown',
        errorMessage: 'aioson.com bearer payload unparseable',
      };
    }

    this.recordSuccess();
    return { ok: true, bearer, payload };
  }

  health(): { isOpen: boolean; failures: number; openedAtMs: number | null } {
    return {
      isOpen: this.isOpen(),
      failures: this.failures,
      openedAtMs: this.openedAtMs,
    };
  }

  private isOpen(): boolean {
    if (this.openedAtMs === null) return false;
    const elapsed = this.now() - this.openedAtMs;
    if (elapsed >= this.openDurationMs) {
      // Half-open window — let the next call probe. We do NOT reset
      // failures here; only `recordSuccess` does. If the probe fails the
      // breaker re-opens via `recordFailure` resetting openedAtMs.
      return false;
    }
    return true;
  }

  private recordFailure(): void {
    this.failures++;
    if (this.failures >= this.openThreshold) {
      this.openedAtMs = this.now();
    }
  }

  private recordSuccess(): void {
    this.failures = 0;
    this.openedAtMs = null;
  }
}

/**
 * Decode the payload of a JWT-shaped Bearer WITHOUT validating the signature.
 * Architect Phase 3: panel trusts aioson.com as the only issuer; signature
 * validation would require fetching aioson.com's public key per token —
 * out-of-scope v1.
 *
 * Returns null when the token is malformed.
 */
export function parseBearerPayload(bearer: string): BearerPayload | null {
  const parts = bearer.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = Buffer.from(parts[1]!, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as Partial<BearerPayload>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.user_id !== 'string' ||
      typeof parsed.email !== 'string'
    ) {
      return null;
    }
    const result: BearerPayload = {
      exp: parsed.exp,
      user_id: parsed.user_id,
      email: parsed.email,
    };
    if (typeof parsed.iat === 'number') result.iat = parsed.iat;
    return result;
  } catch {
    return null;
  }
}

function isAbort(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  ) {
    return true;
  }
  return false;
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

/**
 * Tira o Bearer de um texto que vai virar mensagem visível.
 *
 * Só faz sentido sobre texto que a gente não escreveu — mensagem de exceção de
 * terceiro. As mensagens próprias deste módulo nunca interpolam o segredo, e é
 * assim que devem continuar; isto aqui é a rede de segurança do que vem de
 * fora, não uma licença para relaxar lá.
 */
export function redactBearer(message: string, bearer: string): string {
  if (!bearer) return message;
  return message.split(bearer).join('[bearer redigido]');
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function truncate(s: string, max = 200): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function parseErrorMessage(body: string): string | null {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { error?: string; message?: string };
    return parsed.error ?? parsed.message ?? null;
  } catch {
    return null;
  }
}

// ─── Workspace helpers (used by FirstRun + Settings) ─────────────────────────

export interface AiosonWorkspace {
  id: string;
  name: string;
  slug: string;
}

export async function fetchWorkspaces(
  bearer: string,
  baseUrl = 'https://aioson.com',
): Promise<AiosonWorkspace[]> {
  try {
    const res = await fetch(`${baseUrl}/api/workspaces`, {
      headers: { Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{ id: string; name: string; slug: string }>;
    return data.map((w) => ({ id: w.id, name: w.name, slug: w.slug }));
  } catch {
    return [];
  }
}

/** Papel do membro no workspace. OWNER/ADMIN é quem entra no painel. */
export interface AiosonWorkspaceMember {
  userId: string;
  email: string;
  displayName: string | null;
  role: string;
}

export interface LinkedWorkspace {
  projectId: string;
  projectName: string | null;
  members: AiosonWorkspaceMember[];
}

/**
 * licenca-por-workspace (AC-lpw-10, AC-lpw-11) — o workspace vinculado a esta
 * instalação, do jeito que o aioson.com o enxerga.
 *
 * Fonte única do `/members` no painel: o gate de login (`requirePanelAccess`)
 * e o card de Configurações leem daqui, então não há dois recortes do mesmo
 * contrato para divergirem. Falha fechada por construção — 403 (nem dono nem
 * membro), 404, corpo inválido, timeout e rede fora devolvem todos `null`, e
 * quem chama nunca recebe uma lista vazia que pareça "workspace sem membros".
 */
export async function fetchLinkedWorkspace(
  bearer: string,
  aiosonPlayId: string,
  baseUrl = 'https://aioson.com',
): Promise<LinkedWorkspace | null> {
  try {
    const res = await fetch(
      `${baseUrl}/api/aioson-play/installations/by-id/${aiosonPlayId}/members`,
      {
        headers: { Authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      project_id?: string | null;
      project_name?: string | null;
      members?: Array<{
        user_id?: string;
        email?: string;
        display_name?: string | null;
        role?: string;
      }>;
    };
    if (!data.project_id || !Array.isArray(data.members)) return null;

    return {
      projectId: data.project_id,
      projectName: data.project_name ?? null,
      members: data.members.flatMap((member) =>
        member.user_id && member.role
          ? [
              {
                userId: member.user_id,
                email: member.email ?? '',
                displayName: member.display_name ?? null,
                role: member.role,
              },
            ]
          : [],
      ),
    };
  } catch {
    return null;
  }
}

export async function linkPlayToWorkspace(
  bearer: string,
  aiosonPlayId: string,
  projectId: string,
  baseUrl = 'https://aioson.com',
): Promise<boolean> {
  try {
    const res = await fetch(
      `${baseUrl}/api/aioson-play/installations/by-id/${aiosonPlayId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ project_id: projectId }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

// ─── Marketplace catalog (canal Catálogo — AC-refound-02) ───────────────────

export type CatalogPricing = 'free' | 'paid';

export type CatalogEntitlement = 'not_required' | 'active' | 'missing' | 'expired';

export interface MarketplaceCatalogEntry {
  slug: string;
  name: string;
  version: string;
  description: string | null;
  vpsPartial: boolean;
  vpsPartialNotes: string | null;
  requiresAuthEmbedded: boolean;
  /** AC-cloud-04 — cobrança por app: um app FREE instala sem assinatura. */
  pricing: CatalogPricing;
  /** AC-cloud-04 — o direito por app, por linha (o antigo estado (d) de conta). */
  entitlement: CatalogEntitlement;
  /** Saída para assinar um app PAID sem direito ("Assine para instalar"). */
  subscribeUrl: string | null;
}

export type CatalogFailureReason =
  /** aioson.com recusou a identidade do dono (BR-refound-09). */
  | 'unauthenticated'
  /**
   * Rede, timeout ou qualquer outro status não-2xx. RULE-cloud-02: o gate por
   * plano saiu da listagem e o direito passou a viajar por linha, então um 403
   * aqui é anomalia do servidor — cai neste estado com a mensagem, nunca num
   * estado próprio de conta.
   */
  | 'unavailable'
  /** Resposta 200 num shape que o normalizador não reconhece. */
  | 'invalid_response';

export type CatalogResult =
  | { ok: true; apps: MarketplaceCatalogEntry[] }
  | { ok: false; reason: CatalogFailureReason; errorMessage: string };

const CATALOG_ENTITLEMENTS: readonly CatalogEntitlement[] = [
  'not_required',
  'active',
  'missing',
  'expired',
];

/**
 * Linha sem direito declarado (ou fora do enum): FREE não exige nada; PAID
 * assume "sem assinatura" — o contrário ofereceria um download que o servidor
 * recusa por direito (RULE-cloud-01).
 */
function normalizeEntitlement(raw: unknown, pricing: CatalogPricing): CatalogEntitlement {
  if (CATALOG_ENTITLEMENTS.includes(raw as CatalogEntitlement)) {
    return raw as CatalogEntitlement;
  }
  return pricing === 'free' ? 'not_required' : 'missing';
}

function normalizeCatalogEntry(raw: unknown): MarketplaceCatalogEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const slug = row.slug;
  const version = row.version ?? row.latest_version;
  if (typeof slug !== 'string' || slug.length === 0) return null;
  if (typeof version !== 'string' || version.length === 0) return null;

  // Linha publicada antes da cobrança por app não declara `pricing` — FREE é a
  // leitura retro-compatível (nada muda para quem já instalava).
  const pricing: CatalogPricing = row.pricing === 'paid' ? 'paid' : 'free';

  return {
    slug,
    name: typeof row.name === 'string' && row.name.length > 0 ? row.name : slug,
    version,
    description: typeof row.description === 'string' ? row.description : null,
    vpsPartial: row.vps_partial === true,
    vpsPartialNotes:
      typeof row.vps_partial_notes === 'string' && row.vps_partial_notes.length > 0
        ? row.vps_partial_notes
        : null,
    requiresAuthEmbedded: row.requires_auth_embedded === true,
    pricing,
    entitlement: normalizeEntitlement(row.entitlement, pricing),
    subscribeUrl:
      typeof row.subscribe_url === 'string' && row.subscribe_url.length > 0
        ? row.subscribe_url
        : null,
  };
}

/**
 * Lista completa dos apps elegíveis a VPS, com o direito por app por linha.
 *
 * O Catálogo é sempre consultado sob a identidade do dono (RULE-refound-07):
 * é ela que resolve `entitlement` por linha no aioson.com, então uma chamada
 * anônima devolveria um catálogo que não é o desta instalação. Contrato do
 * endpoint em `.aioson/docs/integrations/play-online-vps-catalog.md`.
 *
 * AC-cloud-04 / RULE-cloud-02: a listagem não tem gate por plano — toda conta
 * vê a lista inteira com `pricing` FREE/PAID e o direito por linha. Cada modo
 * de falha tem razão própria porque o painel escolhe saídas diferentes:
 * identidade recusada manda reautenticar; indisponibilidade, tentar de novo.
 * Lista vazia nunca representa erro — o operador a leria como "catálogo sem
 * apps".
 */
export async function fetchMarketplaceCatalog(
  bearer: string,
  baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com',
  fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init),
): Promise<CatalogResult> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/aioson-play/apps?targets=vps`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { accept: 'application/json', authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // `describe(err)` devolve a mensagem da exceção verbatim, e a página
    // renderiza esse texto como diagnóstico. A mensagem vem de quem lançou —
    // undici hoje diz só "fetch failed", mas nada nesse contrato impede um
    // erro de rede de carregar a URL ou o header que a produziu. Redigir aqui
    // custa uma varredura e fecha a classe inteira, em vez de depender de qual
    // biblioteca está no caminho.
    return {
      ok: false,
      reason: 'unavailable',
      errorMessage: redactBearer(describe(err), bearer),
    };
  }

  if (res.status === 401) {
    return { ok: false, reason: 'unauthenticated', errorMessage: 'catalog 401' };
  }
  if (res.status === 403) {
    // RULE-cloud-02: o 403 de catálogo deixou de existir — o direito é por
    // app, por linha. Um 403 residual não é um estado de conta.
    return { ok: false, reason: 'unavailable', errorMessage: 'catalog 403' };
  }
  if (!res.ok) {
    return { ok: false, reason: 'unavailable', errorMessage: `catalog ${res.status}` };
  }

  const json = (await res.json().catch(() => null)) as unknown;
  const rows = Array.isArray(json)
    ? json
    : typeof json === 'object' && json !== null && Array.isArray((json as { apps?: unknown }).apps)
      ? ((json as { apps: unknown[] }).apps)
      : null;

  if (!rows) {
    return { ok: false, reason: 'invalid_response', errorMessage: 'unexpected catalog payload' };
  }

  const apps = rows
    .map(normalizeCatalogEntry)
    .filter((entry): entry is MarketplaceCatalogEntry => entry !== null);

  return { ok: true, apps };
}

// ─── Prova de posse para o gateway de IA (gateway-ia-central Phase 3) ────────

/**
 * IF-gic-06 — as cinco razões de não haver prova, cada uma com saída própria
 * no cartão: `installation_unavailable` vira "Instalação não vinculada";
 * `unauthenticated` pede para entrar de novo; o resto deixa "Sem credencial"
 * com "Reconectar IA".
 */
export type AiGatewayProofFailure =
  | 'unauthenticated'
  | 'installation_unavailable'
  | 'operator_unknown'
  | 'rate_limited'
  | 'unavailable';

export type AiGatewayProofResult =
  | { ok: true; proof: string }
  | { ok: false; reason: AiGatewayProofFailure; errorMessage: string };

/**
 * O dono pede ao aioson.com, com a própria sessão, uma prova de uso único de
 * que esta instalação é dele — endereçada ao gateway de IA do operador
 * (`audience`). A prova é o que desce ao core e atravessa até o gateway; o
 * Bearer fica aqui (RULE-gic-02, RULE-gic-21). O corpo leva só app e
 * audiência: nem e-mail, nem o Bearer, nem nada que o dono digitou.
 *
 * `proof` volta como texto JSON, pronto para o campo `aiProof` do core.
 */
export async function requestAiGatewayProof(
  bearer: string,
  input: { aiosonPlayId: string; appSlug: string; audience: string },
  baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com',
  fetchImpl: FetchLike = (url, init) => globalThis.fetch(url, init),
): Promise<AiGatewayProofResult> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/aioson-play/installations/by-id/${encodeURIComponent(input.aiosonPlayId)}/ai-proof`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ app_slug: input.appSlug, audience: input.audience }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    return { ok: false, reason: 'unavailable', errorMessage: redactBearer(describe(err), bearer) };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, reason: 'unauthenticated', errorMessage: `ai-proof ${res.status}` };
  }
  if (res.status === 404) {
    return { ok: false, reason: 'installation_unavailable', errorMessage: 'ai-proof 404' };
  }
  if (res.status === 429) return { ok: false, reason: 'rate_limited', errorMessage: 'ai-proof 429' };
  const json = (await res.json().catch(() => null)) as { proof?: unknown; error?: unknown } | null;
  if (res.status === 400 && json?.error === 'operator_unknown') {
    return { ok: false, reason: 'operator_unknown', errorMessage: 'ai-proof operator_unknown' };
  }
  if (res.status !== 201 || !json?.proof || typeof json.proof !== 'object') {
    return { ok: false, reason: 'unavailable', errorMessage: `ai-proof ${res.status}` };
  }
  return { ok: true, proof: JSON.stringify(json.proof) };
}

// ─── Provisioning token exchange (CAP-cloud-headless-first-run) ─────────────

export interface ProvisioningExchangeInput {
  aioson_play_id: string;
  platform?: string;
  machine_label?: string;
  app_version?: string;
}

/**
 * AC-cloud-05 — cada recusa tem razão própria porque a auditoria e o instalador
 * precisam distinguir "token já gasto" de "token vencido" de "token que nunca
 * existiu". `aioson_com_unavailable` é a única razão que não julga o token:
 * o provedor não respondeu, e o instalador pode tentar de novo com o MESMO
 * token — nada foi consumido.
 */
export type ProvisioningTokenRejection =
  | 'token_reused'
  | 'token_expired'
  | 'token_invalid';

export type ProvisioningExchangeResult =
  | { ok: true; ownerUserId: string; ownerEmail: string; projectId: string | null }
  | {
      ok: false;
      reason: ProvisioningTokenRejection | 'aioson_com_unavailable';
      errorMessage: string;
    };

/**
 * Troca de uso único (IF-cloud-06): o aioson.com consome o token, registra a
 * instalação `aioson_play_id` em nome do cliente e devolve o dono. Contrato do
 * provedor: 200 `{ owner_user_id, owner_email, project_id }`; 410 com
 * `code: 'token_consumed' | 'token_expired'`; 404 para token desconhecido
 * (resposta uniforme — quem adivinha não aprende nada).
 */
export async function exchangeProvisioningToken(
  token: string,
  input: ProvisioningExchangeInput,
  baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com',
  fetchImpl: FetchLike = (target, init) => globalThis.fetch(target, init),
): Promise<ProvisioningExchangeResult> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/aioson-play/provisioning-tokens/exchange`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ token, ...input }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // Mesma postura de `fetchMarketplaceCatalog`: a mensagem da exceção é de
    // terceiro e vira diagnóstico visível — o token nunca viaja nela.
    return {
      ok: false,
      reason: 'aioson_com_unavailable',
      errorMessage: redactBearer(describe(err), token),
    };
  }

  if (res.status === 410) {
    const body = (await res.json().catch(() => null)) as { code?: string } | null;
    const reason: ProvisioningTokenRejection =
      body?.code === 'token_expired' ? 'token_expired' : 'token_reused';
    return { ok: false, reason, errorMessage: `exchange 410: ${body?.code ?? 'token_consumed'}` };
  }
  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
    return {
      ok: false,
      reason: 'token_invalid',
      errorMessage: `exchange ${res.status}: provisioning token not recognized`,
    };
  }
  if (!res.ok) {
    const body = await safeText(res);
    return {
      ok: false,
      reason: 'aioson_com_unavailable',
      errorMessage: redactBearer(`exchange ${res.status}: ${truncate(body)}`, token),
    };
  }

  const json = (await res.json().catch(() => null)) as
    | { owner_user_id?: unknown; owner_email?: unknown; project_id?: unknown }
    | null;
  if (
    !json ||
    typeof json.owner_user_id !== 'string' ||
    json.owner_user_id.length === 0 ||
    typeof json.owner_email !== 'string' ||
    json.owner_email.length === 0
  ) {
    // 200 num shape irreconhecível é anomalia do provedor, não veredito sobre
    // o token — mas o token FOI consumido; a mensagem diz isso ao instalador.
    return {
      ok: false,
      reason: 'aioson_com_unavailable',
      errorMessage: 'exchange 200 with malformed body — token may have been consumed',
    };
  }

  return {
    ok: true,
    ownerUserId: json.owner_user_id,
    ownerEmail: json.owner_email,
    projectId:
      typeof json.project_id === 'string' && json.project_id.length > 0
        ? json.project_id
        : null,
  };
}

export async function registerPlayInstallation(
  bearer: string,
  input: { aioson_play_id: string; platform?: string; machine_label?: string },
  baseUrl = 'https://aioson.com',
): Promise<{ ok: boolean; aiosonPlayId?: string }> {
  try {
    const res = await fetch(`${baseUrl}/api/aioson-play/installations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { record?: { aioson_play_id?: string } };
    return { ok: true, aiosonPlayId: data.record?.aioson_play_id };
  } catch {
    return { ok: false };
  }
}
