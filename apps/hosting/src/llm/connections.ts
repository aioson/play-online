import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * play-online-service Phase 3 (CAP-04, AC-04, AC-11) — as Conexões LLM do
 * operador.
 *
 * A chave do provedor é do operador e fica **fora do alcance de qualquer
 * instância**. Aqui ela é cifrada em repouso com AES-256-GCM, e a chave de
 * cifra vem do ambiente do serviço administrativo — nunca do banco, para que
 * um dump do banco não seja um vazamento de chave de provedor.
 *
 * Toda leitura para fora é mascarada. O texto claro só sai por
 * `resolveForGateway`, que é chamado em processo pelo gateway e nunca é
 * serializado em resposta HTTP.
 */

const ENCRYPTION_ENV = 'HOSTING_LLM_ENCRYPTION_KEY';
const ADMIN_SURFACE_ENV = 'HOSTING_ADMIN_SURFACE';
const IV_BYTES = 12;

export interface LlmConnectionRecord {
  id: string;
  provider: string;
  label: string;
  model: string;
  baseUrl: string | null;
  apiKeyCiphertext: string;
  apiKeyIv: string;
  apiKeyAuthTag: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** O que o operador vê. Nunca inclui a chave, nem cifrada. */
export interface LlmConnectionView {
  id: string;
  provider: string;
  label: string;
  model: string;
  baseUrl: string | null;
  enabled: boolean;
  /** Últimos 4 caracteres, para o operador reconhecer qual chave está lá. */
  apiKeyMask: string;
  updatedAt: Date;
}

export interface LlmConnectionInput {
  provider: string;
  label: string;
  model: string;
  baseUrl?: string | null;
  /** Texto claro. Só atravessa esta chamada; nunca é gravado como veio. */
  apiKey?: string;
  enabled?: boolean;
}

export interface LlmConnectionStore {
  list(): Promise<LlmConnectionRecord[]>;
  findById(id: string): Promise<LlmConnectionRecord | null>;
  findEnabled(): Promise<LlmConnectionRecord | null>;
  create(record: LlmConnectionRecord): Promise<void>;
  update(id: string, patch: Partial<LlmConnectionRecord>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface ResolvedConnection {
  id: string;
  provider: string;
  model: string;
  baseUrl: string | null;
  /** Texto claro. Só para uso em processo pelo gateway. */
  apiKey: string;
}

export class LlmConnectionError extends Error {
  readonly code: 'no_encryption_key' | 'not_found' | 'invalid_input' | 'no_connection';
  constructor(code: LlmConnectionError['code'], message: string) {
    super(message);
    this.name = 'LlmConnectionError';
    this.code = code;
  }
}

/**
 * A superfície administrativa só existe no deployment do operador. O papel não
 * pode vir de query, cookie editável nem configuração do tenant (AC-11): vem
 * de uma variável que o `provisioner` recusa injetar em instância.
 */
export function isAdminSurfaceEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[ADMIN_SURFACE_ENV] === 'true';
}

function encryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const secret = env[ENCRYPTION_ENV];
  if (!secret || secret.length < 32) {
    throw new LlmConnectionError(
      'no_encryption_key',
      `${ENCRYPTION_ENV} is required (32+ chars) to store an LLM connection`,
    );
  }
  return createHash('sha256').update(secret).digest();
}

interface SealedKey {
  apiKeyCiphertext: string;
  apiKeyIv: string;
  apiKeyAuthTag: string;
}

export function sealApiKey(apiKey: string, env: NodeJS.ProcessEnv = process.env): SealedKey {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(env), iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
  return {
    apiKeyCiphertext: ciphertext.toString('base64'),
    apiKeyIv: iv.toString('base64'),
    apiKeyAuthTag: cipher.getAuthTag().toString('base64'),
  };
}

export function openApiKey(sealed: SealedKey, env: NodeJS.ProcessEnv = process.env): string {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(env),
    Buffer.from(sealed.apiKeyIv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(sealed.apiKeyAuthTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(sealed.apiKeyCiphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function maskApiKey(apiKey: string): string {
  const tail = apiKey.slice(-4);
  return tail.length === 4 ? `••••${tail}` : '••••';
}

export function toView(record: LlmConnectionRecord, env: NodeJS.ProcessEnv = process.env): LlmConnectionView {
  let apiKeyMask = '••••';
  try {
    apiKeyMask = maskApiKey(openApiKey(record, env));
  } catch {
    // Chave de cifra girada ou ausente: a conexão continua listável, e o
    // operador vê que precisa reinformar a chave em vez de um erro opaco.
    apiKeyMask = '•••• (reinformar)';
  }
  return {
    id: record.id,
    provider: record.provider,
    label: record.label,
    model: record.model,
    baseUrl: record.baseUrl,
    enabled: record.enabled,
    apiKeyMask,
    updatedAt: record.updatedAt,
  };
}

export interface LlmConnectionServiceDeps {
  store: LlmConnectionStore;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  newId?: () => string;
}

export class LlmConnectionService {
  private readonly store: LlmConnectionStore;
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => Date;
  private readonly newId: () => string;

  constructor(deps: LlmConnectionServiceDeps) {
    this.store = deps.store;
    this.env = deps.env ?? process.env;
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => randomBytes(16).toString('hex'));
  }

  async list(): Promise<LlmConnectionView[]> {
    const records = await this.store.list();
    return records.map((record) => toView(record, this.env));
  }

  async create(input: LlmConnectionInput): Promise<LlmConnectionView> {
    if (!input.apiKey || input.apiKey.trim().length === 0) {
      throw new LlmConnectionError('invalid_input', 'apiKey is required to create a connection');
    }
    if (!input.provider || !input.model || !input.label) {
      throw new LlmConnectionError('invalid_input', 'provider, model and label are required');
    }

    const timestamp = this.now();
    const record: LlmConnectionRecord = {
      id: this.newId(),
      provider: input.provider,
      label: input.label,
      model: input.model,
      baseUrl: input.baseUrl ?? null,
      ...sealApiKey(input.apiKey.trim(), this.env),
      enabled: input.enabled ?? true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    // Uma conexão habilitada por vez: o gateway precisa de uma resposta só
    // sobre qual provedor atende, e "duas habilitadas" não é uma pergunta com
    // resposta óbvia para quem opera.
    if (record.enabled) await this.disableOthers(record.id);
    await this.store.create(record);
    return toView(record, this.env);
  }

  async update(id: string, input: Partial<LlmConnectionInput>): Promise<LlmConnectionView> {
    const current = await this.store.findById(id);
    if (!current) throw new LlmConnectionError('not_found', 'connection not found');

    const patch: Partial<LlmConnectionRecord> = { updatedAt: this.now() };
    if (input.provider !== undefined) patch.provider = input.provider;
    if (input.label !== undefined) patch.label = input.label;
    if (input.model !== undefined) patch.model = input.model;
    if (input.baseUrl !== undefined) patch.baseUrl = input.baseUrl ?? null;
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    // Chave em branco significa "mantenha a que está", não "apague".
    if (input.apiKey && input.apiKey.trim().length > 0) {
      Object.assign(patch, sealApiKey(input.apiKey.trim(), this.env));
    }

    if (patch.enabled === true) await this.disableOthers(id);
    await this.store.update(id, patch);
    return toView({ ...current, ...patch }, this.env);
  }

  async remove(id: string): Promise<void> {
    const current = await this.store.findById(id);
    if (!current) throw new LlmConnectionError('not_found', 'connection not found');
    await this.store.delete(id);
  }

  /**
   * O texto claro, para uso em processo. Não existe caminho HTTP que devolva
   * o retorno desta função (AC-04, AC-11).
   */
  async resolveForGateway(): Promise<ResolvedConnection> {
    const record = await this.store.findEnabled();
    if (!record) {
      throw new LlmConnectionError('no_connection', 'no enabled LLM connection configured');
    }
    return {
      id: record.id,
      provider: record.provider,
      model: record.model,
      baseUrl: record.baseUrl,
      apiKey: openApiKey(record, this.env),
    };
  }

  private async disableOthers(keepId: string): Promise<void> {
    const records = await this.store.list();
    for (const record of records) {
      if (record.id !== keepId && record.enabled) {
        await this.store.update(record.id, { enabled: false, updatedAt: this.now() });
      }
    }
  }
}

// ---- Prisma-facing structural types ----------------------------------------
//
// Os delegates são declarados à mão, método a método, como em
// `tenant-directory.ts`: o cliente gerado tem assinaturas profundamente
// genéricas, e um `where: Record<string, unknown>` compilaria aqui e pararia
// de aceitar o `PrismaClient` real.

type LlmConnectionRow = LlmConnectionRecord;

type LlmConnectionWriteData = Partial<Omit<LlmConnectionRecord, 'id'>>;

interface LlmConnectionDelegate {
  findMany(args: { orderBy: { updatedAt: 'desc' } }): PromiseLike<LlmConnectionRow[]>;
  findUnique(args: { where: { id: string } }): PromiseLike<LlmConnectionRow | null>;
  findFirst(args: {
    where: { enabled: boolean };
    orderBy: { updatedAt: 'desc' };
  }): PromiseLike<LlmConnectionRow | null>;
  create(args: { data: LlmConnectionRecord }): PromiseLike<unknown>;
  update(args: { where: { id: string }; data: LlmConnectionWriteData }): PromiseLike<unknown>;
  delete(args: { where: { id: string } }): PromiseLike<unknown>;
}

export interface LlmConnectionClient {
  llmConnection: LlmConnectionDelegate;
}

export class PrismaLlmConnectionStore implements LlmConnectionStore {
  private readonly prisma: LlmConnectionClient;

  constructor(prisma: LlmConnectionClient) {
    this.prisma = prisma;
  }

  list(): Promise<LlmConnectionRecord[]> {
    return Promise.resolve(this.prisma.llmConnection.findMany({ orderBy: { updatedAt: 'desc' } }));
  }

  findById(id: string): Promise<LlmConnectionRecord | null> {
    return Promise.resolve(this.prisma.llmConnection.findUnique({ where: { id } }));
  }

  findEnabled(): Promise<LlmConnectionRecord | null> {
    return Promise.resolve(
      this.prisma.llmConnection.findFirst({ where: { enabled: true }, orderBy: { updatedAt: 'desc' } }),
    );
  }

  async create(record: LlmConnectionRecord): Promise<void> {
    await this.prisma.llmConnection.create({ data: record });
  }

  async update(id: string, patch: Partial<LlmConnectionRecord>): Promise<void> {
    const { id: _ignored, ...data } = patch;
    await this.prisma.llmConnection.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.llmConnection.delete({ where: { id } });
  }
}

/** Store em memória — usada pelos testes e por um boot sem tabelas ainda. */
export class InMemoryLlmConnectionStore implements LlmConnectionStore {
  private readonly rows = new Map<string, LlmConnectionRecord>();

  async list(): Promise<LlmConnectionRecord[]> {
    return [...this.rows.values()].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
  }

  async findById(id: string): Promise<LlmConnectionRecord | null> {
    return this.rows.get(id) ?? null;
  }

  async findEnabled(): Promise<LlmConnectionRecord | null> {
    return (await this.list()).find((row) => row.enabled) ?? null;
  }

  async create(record: LlmConnectionRecord): Promise<void> {
    this.rows.set(record.id, record);
  }

  async update(id: string, patch: Partial<LlmConnectionRecord>): Promise<void> {
    const current = this.rows.get(id);
    if (!current) throw new LlmConnectionError('not_found', 'connection not found');
    this.rows.set(id, { ...current, ...patch });
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }
}
