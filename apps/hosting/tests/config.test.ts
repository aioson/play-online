// play-online-cloud Phase 4 (CAP-cloud-operator-config, AC-cloud-12, RULE-cloud-06).
//
// What AC-cloud-12 promises is not "there is a config file" — it is that the
// same public code, with no edit, brings the hosting mode up for AIOSON and for
// a third-party operator on their own base domain. The measurable form of that
// promise is this file: two environments loaded by the same function, in the
// same process, produce two independent configurations, and a mistyped variable
// is named back to whoever mistyped it.

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DOCKER_NETWORK,
  HostingConfigError,
  loadHostingConfig,
  loadHostingConfigFromFile,
  loadPublicAiConfig,
  type HostingEnv,
} from '../src/config.js';
import { makeProofKeys } from './helpers/proof-keys.js';

/** AIOSON's own edition. */
const AIOSON_OPERATOR: HostingEnv = {
  HOSTING_OPERATOR_BEARER: 'aioson-operator-bearer',
  HOSTING_BASE_DOMAIN: 'play.aioson.com',
  HOSTING_EDGE_TARGET: 'edge.play.aioson.com',
  HOSTING_FREE_APP_QUOTA: '3',
  HOSTING_RELEASE_IMAGE: 'play-online:v0.1.0-rc.1',
  HOSTING_AIOSON_COM_URL: 'https://aioson.com',
  HOSTING_API_KEY: 'aioson-hosting-api-key-0001',
  HOSTING_EDGE_ADMIN_URL: 'http://edge:2019',
  DATABASE_URL: 'mysql://hosting:secret@hosting-db:3306/hosting',
  HOSTING_DOCKER_NETWORK: 'aioson-play-online',
};

/** A third-party operator running the same repository on their own domain. */
const THIRD_PARTY_OPERATOR: HostingEnv = {
  HOSTING_OPERATOR_BEARER: 'agencia-bearer',
  HOSTING_BASE_DOMAIN: 'plays.agencia.dev',
  HOSTING_EDGE_TARGET: 'borda.agencia.dev',
  HOSTING_FREE_APP_QUOTA: '10',
  HOSTING_RELEASE_IMAGE: 'ghcr.io/agencia/play-online:v0.1.0-rc.1',
  HOSTING_AIOSON_COM_URL: 'https://aioson.com',
  HOSTING_API_KEY: 'agencia-hosting-api-key-0002',
  HOSTING_EDGE_ADMIN_URL: 'http://borda:2019',
  DATABASE_URL: 'mysql://hosting:outra@db.agencia.dev:3306/hosting',
  HOSTING_DOCKER_NETWORK: 'agencia-plays',
};

const withoutVariable = (env: HostingEnv, variable: string): HostingEnv => {
  const copy = { ...env };
  delete copy[variable];
  return copy;
};

const expectIssue = (env: HostingEnv, variable: string): string => {
  try {
    loadHostingConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(HostingConfigError);
    const issues = (error as HostingConfigError).issues;
    const issue = issues.find((candidate) => candidate.variable === variable);
    expect(issue, `no issue named ${variable}; got ${JSON.stringify(issues)}`).toBeDefined();
    return issue!.message;
  }
  throw new Error(`expected loadHostingConfig to reject because of ${variable}`);
};

describe('loadHostingConfig — two operators, one codebase (AC-cloud-12)', () => {
  it('AC-cloud-12: two operator environments produce two independent configurations', () => {
    const aioson = loadHostingConfig(AIOSON_OPERATOR);
    const thirdParty = loadHostingConfig(THIRD_PARTY_OPERATOR);

    expect(aioson.baseDomain).toBe('play.aioson.com');
    expect(aioson.operatorBearer).toBe('aioson-operator-bearer');
    expect(aioson.freeAppQuota).toBe(3);
    expect(aioson.dockerNetwork).toBe('aioson-play-online');

    expect(thirdParty.baseDomain).toBe('plays.agencia.dev');
    expect(thirdParty.operatorBearer).toBe('agencia-bearer');
    expect(thirdParty.freeAppQuota).toBe(10);
    expect(thirdParty.dockerNetwork).toBe('agencia-plays');

    // RULE-cloud-06: nothing of AIOSON's edition leaks into the other operator.
    expect(thirdParty.edgeTarget).not.toContain('aioson.com');
    expect(thirdParty.releaseImage).not.toBe(aioson.releaseImage);
    expect(thirdParty.apiKey).not.toBe(aioson.apiKey);
    expect(thirdParty.databaseUrl).not.toBe(aioson.databaseUrl);
  });

  it('AC-cloud-12: loading one operator never mutates the other (no module state)', () => {
    const first = loadHostingConfig(AIOSON_OPERATOR);
    loadHostingConfig(THIRD_PARTY_OPERATOR);
    const again = loadHostingConfig(AIOSON_OPERATOR);

    expect(again).toEqual(first);
  });

  it('AC-cloud-12: the operator only has to declare what is theirs — the rest defaults', () => {
    const minimal = withoutVariable(
      withoutVariable(THIRD_PARTY_OPERATOR, 'HOSTING_FREE_APP_QUOTA'),
      'HOSTING_DOCKER_NETWORK',
    );

    const config = loadHostingConfig(minimal);

    expect(config.freeAppQuota).toBe(3);
    expect(config.dockerNetwork).toBe(DEFAULT_DOCKER_NETWORK);
    expect(config.baseDomain).toBe('plays.agencia.dev');
  });

  // RULE-cloud-05: the tenant never joins the operator network; the edge and
  // the API named here are attached to the tenant's network instead. The
  // simulation lists the docker/dev-vps network so tenants reach the simulated
  // aioson.com and Auth without the edge's admin API ever being on it.
  it('AC-cloud-12: each operator names its own edge and API containers, and the tenant extras', () => {
    const defaults = loadHostingConfig(AIOSON_OPERATOR);
    expect(defaults.edgeContainer).toBe('hosting-edge');
    expect(defaults.apiContainer).toBeNull();
    expect(defaults.tenantNetworks).toEqual([]);
    expect(defaults.tenantAuthUrl).toBeNull();

    const simulation = loadHostingConfig({
      ...THIRD_PARTY_OPERATOR,
      HOSTING_EDGE_CONTAINER: 'borda',
      HOSTING_API_CONTAINER: 'agencia-hosting-api',
      HOSTING_TENANT_NETWORKS: 'aioson-play-online, agencia-sim',
      HOSTING_TENANT_AUTH_URL: 'https://auth.plays.agencia.dev/',
    });
    expect(simulation.edgeContainer).toBe('borda');
    expect(simulation.apiContainer).toBe('agencia-hosting-api');
    expect(simulation.tenantNetworks).toEqual(['aioson-play-online', 'agencia-sim']);
    expect(simulation.tenantAuthUrl).toBe('https://auth.plays.agencia.dev');
    expect(simulation.tenantAuthInternalUrl).toBe('https://auth.plays.agencia.dev');

    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_TENANT_NETWORKS: 'ok-net,bad net' }, 'HOSTING_TENANT_NETWORKS')).toMatch(/network names/);
    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_EDGE_CONTAINER: '-edge' }, 'HOSTING_EDGE_CONTAINER')).toMatch(/container name/);
  });
});

describe('loadHostingConfig — normalization', () => {
  it('normalizes the base domain: case, root label and a wildcard prefix', () => {
    const config = loadHostingConfig({
      ...AIOSON_OPERATOR,
      HOSTING_BASE_DOMAIN: '*.Play.AIOSON.com.',
      HOSTING_EDGE_TARGET: 'Edge.Play.Aioson.com.',
    });

    expect(config.baseDomain).toBe('play.aioson.com');
    expect(config.edgeTarget).toBe('edge.play.aioson.com');
  });

  it('accepts the simulation base domain of docker/hosting', () => {
    const config = loadHostingConfig({
      ...AIOSON_OPERATOR,
      HOSTING_BASE_DOMAIN: '127-0-0-1.sslip.io',
      HOSTING_EDGE_TARGET: 'edge.127-0-0-1.sslip.io',
    });

    expect(config.baseDomain).toBe('127-0-0-1.sslip.io');
  });

  it('drops trailing slashes from both URLs so callers can concatenate paths', () => {
    const config = loadHostingConfig({
      ...AIOSON_OPERATOR,
      HOSTING_AIOSON_COM_URL: 'https://aioson.com/',
      HOSTING_EDGE_ADMIN_URL: 'http://edge:2019//',
    });

    expect(config.aiosonComUrl).toBe('https://aioson.com');
    expect(config.edgeAdminUrl).toBe('http://edge:2019');
  });

  it('treats a blank value as absent instead of configuring an empty domain', () => {
    const config = loadHostingConfig({ ...AIOSON_OPERATOR, HOSTING_FREE_APP_QUOTA: '   ' });
    expect(config.freeAppQuota).toBe(3);

    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_BASE_DOMAIN: '' }, 'HOSTING_BASE_DOMAIN')).toContain(
      'required',
    );
  });
});

describe('loadHostingConfig — a mistake names the variable (AC-cloud-12)', () => {
  it.each([
    'HOSTING_OPERATOR_BEARER',
    'HOSTING_BASE_DOMAIN',
    'HOSTING_EDGE_TARGET',
    'HOSTING_RELEASE_IMAGE',
    'HOSTING_AIOSON_COM_URL',
    'HOSTING_API_KEY',
    'HOSTING_EDGE_ADMIN_URL',
    'DATABASE_URL',
  ])('AC-cloud-12: a missing %s is reported by name', (variable) => {
    expect(expectIssue(withoutVariable(AIOSON_OPERATOR, variable), variable)).toContain('required');
  });

  it('AC-cloud-12: reports every offending variable at once, not the first one', () => {
    try {
      loadHostingConfig({ HOSTING_BASE_DOMAIN: 'not a domain' });
      throw new Error('expected loadHostingConfig to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(HostingConfigError);
      const named = (error as HostingConfigError).issues.map((issue) => issue.variable);
      expect(named).toContain('HOSTING_BASE_DOMAIN');
      expect(named).toContain('HOSTING_OPERATOR_BEARER');
      expect(named).toContain('DATABASE_URL');
      expect((error as HostingConfigError).message).toContain('HOSTING_BASE_DOMAIN');
    }
  });

  it('rejects a base domain that is not a hostname', () => {
    expect(
      expectIssue({ ...AIOSON_OPERATOR, HOSTING_BASE_DOMAIN: 'http://play.aioson.com' }, 'HOSTING_BASE_DOMAIN'),
    ).toContain('hostname');
    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_BASE_DOMAIN: 'localhost' }, 'HOSTING_BASE_DOMAIN')).toContain(
      'hostname',
    );
  });

  // The provisioner injects this number into the tenant as `PLAY_FREE_APP_QUOTA`,
  // and apps/panel/lib/free-app-quota.ts fails closed on anything it cannot
  // parse — a typo there would silently deny every FREE install in the tenant.
  // Refusing the same shapes here keeps that from ever leaving the operator's
  // `.env`.
  it.each(['three', '-1', '2.5', '1e3', '٣'])(
    'refuses the quota value %s that the panel would read as zero',
    (raw) => {
      expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_FREE_APP_QUOTA: raw }, 'HOSTING_FREE_APP_QUOTA')).toContain(
        'non-negative integer',
      );
    },
  );

  it('accepts a paid-only operator (quota 0), which the panel understands', () => {
    expect(loadHostingConfig({ ...AIOSON_OPERATOR, HOSTING_FREE_APP_QUOTA: '0' }).freeAppQuota).toBe(0);
  });

  it('rejects a non-http aioson.com URL and a non-mysql directory URL', () => {
    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_AIOSON_COM_URL: 'aioson.com' }, 'HOSTING_AIOSON_COM_URL')).toContain(
      'http',
    );
    expect(
      expectIssue({ ...AIOSON_OPERATOR, DATABASE_URL: 'postgresql://h:s@db:5432/hosting' }, 'DATABASE_URL'),
    ).toContain('mysql://');
  });

  it('rejects an api key short enough to guess', () => {
    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_API_KEY: 'changeme' }, 'HOSTING_API_KEY')).toContain(
      '16 characters',
    );
  });
});

// gateway-ia-central Phase 1 (CAP-gic-remote-access, RULE-gic-17, OQ-2).
describe('loadHostingConfig — a IA que o operador serve', () => {
  it('sem declarar nada: nenhum app servido e os limites padrão do plano', () => {
    const config = loadHostingConfig(AIOSON_OPERATOR);

    expect(config.ai).toEqual({
      servedApps: [],
      pairRatePerMinute: 120,
      ipRatePerMinute: 300,
      issueRatePerHour: 10,
      // Fase 3: sem hostname público, só o caminho hospedado; revalidação de hora em hora.
      publicHostname: null,
      revalidateMinutes: 60,
    });
  });

  it('Fase 3: o hostname público do gateway é normalizado; a janela passa de 1.440 é recusada', () => {
    const config = loadHostingConfig({
      ...AIOSON_OPERATOR,
      HOSTING_AI_PUBLIC_HOSTNAME: 'IA.aioson.com.',
      HOSTING_AI_REVALIDATE_MINUTES: '30',
    });
    expect(config.ai).toMatchObject({ publicHostname: 'ia.aioson.com', revalidateMinutes: 30 });

    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_AI_PUBLIC_HOSTNAME: 'não é host' }, 'HOSTING_AI_PUBLIC_HOSTNAME')).toMatch(
      /hostname/,
    );
    expect(expectIssue({ ...AIOSON_OPERATOR, HOSTING_AI_REVALIDATE_MINUTES: '2880' }, 'HOSTING_AI_REVALIDATE_MINUTES')).toMatch(
      /at most 1440/,
    );
  });

  it('lê a lista de apps servidos, sem espaços nem repetição, e os limites ajustados', () => {
    const config = loadHostingConfig({
      ...AIOSON_OPERATOR,
      HOSTING_AI_SERVED_APPS: ' atendimento-pwa, agenda-pwa ,atendimento-pwa',
      HOSTING_AI_PAIR_RATE_PER_MINUTE: '60',
      HOSTING_AI_IP_RATE_PER_MINUTE: '600',
      HOSTING_AI_ISSUE_RATE_PER_HOUR: '5',
    });

    expect(config.ai.servedApps).toEqual(['atendimento-pwa', 'agenda-pwa']);
    expect(config.ai).toMatchObject({ pairRatePerMinute: 60, ipRatePerMinute: 600, issueRatePerHour: 5 });
  });

  it('recusa um slug de app inválido na lista, pelo nome da variável', () => {
    expect(
      expectIssue({ ...AIOSON_OPERATOR, HOSTING_AI_SERVED_APPS: 'atendimento-pwa,Agenda PWA' }, 'HOSTING_AI_SERVED_APPS'),
    ).toMatch(/app slugs/);
  });

  it.each(['HOSTING_AI_PAIR_RATE_PER_MINUTE', 'HOSTING_AI_IP_RATE_PER_MINUTE', 'HOSTING_AI_ISSUE_RATE_PER_HOUR'])(
    'recusa %s zerado ou que não seja inteiro',
    (variable) => {
      expect(expectIssue({ ...AIOSON_OPERATOR, [variable]: '0' }, variable)).toMatch(/positive integer/);
      expect(expectIssue({ ...AIOSON_OPERATOR, [variable]: '1.5' }, variable)).toMatch(/positive integer/);
    },
  );
});

describe('loadPublicAiConfig — a superfície pública inteira ou nada (AC-gic-33, RULE-gic-19)', () => {
  const keys = makeProofKeys('prod-2026-09-1');
  const PUBLIC_AI: HostingEnv = {
    DATABASE_URL: 'mysql://hosting:secret@hosting-db:3306/hosting',
    HOSTING_AI_PUBLIC_ORIGIN: 'https://IA.aioson.com/',
    HOSTING_AI_CREDENTIAL_KEY: 'vps-credential-key-0123456789abcdef-0123',
    HOSTING_AI_PROOF_PUBLIC_KEYS_JSON: keys.keysetJson,
    HOSTING_AI_TRUSTED_PROXY: 'uniquelocal',
    HOSTING_LLM_ENCRYPTION_KEY: 'llm-encryption-key-0123456789',
    HOSTING_AI_SERVED_APPS: 'atendimento-pwa',
  };

  const publicIssue = (env: HostingEnv, variable: string): string => {
    try {
      loadPublicAiConfig(env);
    } catch (error) {
      const issue = (error as HostingConfigError).issues.find((candidate) => candidate.variable === variable);
      expect(issue, `no issue named ${variable}`).toBeDefined();
      return issue!.message;
    }
    throw new Error(`expected loadPublicAiConfig to reject because of ${variable}`);
  };

  it('completa: a audiência vira a origem HTTPS, o keyset é lido, os limites têm padrão', () => {
    const config = loadPublicAiConfig(PUBLIC_AI);
    expect(config).toMatchObject({
      audience: 'https://ia.aioson.com',
      trustedProxy: ['uniquelocal'],
      servedApps: ['atendimento-pwa'],
      pairRatePerMinute: 120,
      ipRatePerMinute: 300,
      issueRatePerHour: 10,
    });
    expect([...config.proofKeyset.keys()]).toEqual(['prod-2026-09-1']);
  });

  it('não pede nem lê HOSTING_API_KEY, o bearer do operador ou a borda', () => {
    expect(() => loadPublicAiConfig(PUBLIC_AI)).not.toThrow();
    const config = loadPublicAiConfig({ ...PUBLIC_AI, HOSTING_API_KEY: 'segredo-do-operador-0001' });
    expect(JSON.stringify(config)).not.toContain('segredo-do-operador-0001');
  });

  it.each([
    'HOSTING_AI_PUBLIC_ORIGIN',
    'HOSTING_AI_CREDENTIAL_KEY',
    'HOSTING_AI_PROOF_PUBLIC_KEYS_JSON',
    'HOSTING_AI_TRUSTED_PROXY',
    'HOSTING_LLM_ENCRYPTION_KEY',
    'DATABASE_URL',
  ])('AC-gic-33: sem %s a superfície pública não sobe, e diz qual variável falta', (variable) => {
    expect(publicIssue(withoutVariable(PUBLIC_AI, variable), variable)).toMatch(/required/);
  });

  it('recusa origem http, com caminho, chave curta, keyset quebrado e proxy que não é endereço', () => {
    expect(publicIssue({ ...PUBLIC_AI, HOSTING_AI_PUBLIC_ORIGIN: 'http://ia.aioson.com' }, 'HOSTING_AI_PUBLIC_ORIGIN')).toMatch(/https/);
    expect(publicIssue({ ...PUBLIC_AI, HOSTING_AI_PUBLIC_ORIGIN: 'https://ia.aioson.com/v1' }, 'HOSTING_AI_PUBLIC_ORIGIN')).toMatch(
      /without a path/,
    );
    expect(publicIssue({ ...PUBLIC_AI, HOSTING_AI_CREDENTIAL_KEY: 'curta' }, 'HOSTING_AI_CREDENTIAL_KEY')).toMatch(/32 characters/);
    expect(
      publicIssue({ ...PUBLIC_AI, HOSTING_AI_PROOF_PUBLIC_KEYS_JSON: '{"keys":[]}' }, 'HOSTING_AI_PROOF_PUBLIC_KEYS_JSON'),
    ).toMatch(/at least one key/);
    expect(publicIssue({ ...PUBLIC_AI, HOSTING_AI_TRUSTED_PROXY: 'edge.local' }, 'HOSTING_AI_TRUSTED_PROXY')).toMatch(/IPs, CIDRs/);
  });
});

describe('loadHostingConfigFromFile — one edition per file (AC-cloud-12)', () => {
  const writeEnvFile = (name: string, env: HostingEnv): string => {
    const dir = mkdtempSync(join(tmpdir(), 'aioson-hosting-'));
    const path = join(dir, name);
    const body = Object.entries(env)
      .map(([key, value]) => `${key}=${value ?? ''}`)
      .join('\n');
    writeFileSync(path, `# ${name}\n${body}\n`, 'utf8');
    return path;
  };

  it('AC-cloud-12: two .env files bring up two operators side by side', () => {
    const aiosonFile = writeEnvFile('aioson.env', AIOSON_OPERATOR);
    const thirdPartyFile = writeEnvFile('agencia.env', THIRD_PARTY_OPERATOR);

    const aioson = loadHostingConfigFromFile(aiosonFile, {});
    const thirdParty = loadHostingConfigFromFile(thirdPartyFile, {});

    expect(aioson.baseDomain).toBe('play.aioson.com');
    expect(thirdParty.baseDomain).toBe('plays.agencia.dev');
    expect(thirdParty.freeAppQuota).toBe(10);
  });

  it('lets the process environment override the file, and reads quoted values', () => {
    const path = writeEnvFile('quoted.env', {
      ...AIOSON_OPERATOR,
      HOSTING_OPERATOR_BEARER: '"bearer with spaces"',
    });

    const config = loadHostingConfigFromFile(path, { HOSTING_BASE_DOMAIN: 'staging.aioson.com' });

    expect(config.operatorBearer).toBe('bearer with spaces');
    expect(config.baseDomain).toBe('staging.aioson.com');
  });
});
