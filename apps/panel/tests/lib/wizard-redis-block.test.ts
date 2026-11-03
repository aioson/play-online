import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-redis-app, AC-bgr-30, AC-bgr-45, BR-bgr-08,
// BR-bgr-22) — the Redis block of the "Banco de dados" step, rendered with the
// real pt-BR catalog: the app's user and prefix with the four variables; the
// queue warning at 85%; a missing server installed from the step; the
// external URL where the Play cannot install (masked, never autocompleted,
// its shape checked); the Envs form without the Redis variables; the step of a
// build with Redis and no database; the Review line.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../lib/wizard-actions.js', () => ({
  advanceWizardAuthStep: vi.fn(),
  advanceWizardStep: vi.fn(),
  cancelWizardSession: vi.fn(),
  prepareWizardSession: vi.fn(),
  installWizardServerAction: vi.fn(),
  chooseWizardDatabaseAction: vi.fn(),
  testWizardDatabaseConnection: vi.fn(),
}));
vi.mock('../../lib/db-server-actions.js', () => ({ dbServerJobAction: vi.fn() }));

import { DatabaseStep, envFieldsForForm } from '../../components/features/wizard/DatabaseStep.js';
import { ReviewStep } from '../../components/features/wizard/InstallWizardFlow.js';
import { RedisBlock, isRedisVariable, redisCanContinue, redisHostOf, redisUrlProblem } from '../../components/features/wizard/RedisBlock.js';

const nav = { isPending: false, onCancel: vi.fn() };
const BLOCK = { username: 'queue-probe', prefix: 'queue-probe:' };

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function field(key: string) {
  return { key, defaultValue: '', description: null, section: null, isSecret: false, isRequired: false };
}

describe('the Redis block (AC-bgr-30)', () => {
  it('AC-bgr-30: the user, the prefix and the four variables the app gets', () => {
    const html = renderToStaticMarkup(createElement(RedisBlock, { plan: 'managed', ...BLOCK, queueUsage: 84 }));
    expect(text(html)).toContain('O Play cria o usuário queue-probe nos servidores de cache e fila, restrito às chaves queue-probe:* . O app recebe:');
    expect(html).toContain('<code class="whitespace-nowrap font-mono text-[13px]">queue-probe</code>');
    for (const name of ['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX']) expect(text(html)).toContain(name);
    expect(text(html)).toContain('REDIS_URL no .env.example');
    expect(text(html)).not.toContain('do teto');
  });

  it('BR-bgr-08: a queue at 85% of its cap or more warns, with the way to Serviços', () => {
    const html = renderToStaticMarkup(createElement(RedisBlock, { plan: 'managed', ...BLOCK, queueUsage: 91 }));
    expect(text(html)).toContain('O servidor de fila está em 91% do teto');
    expect(text(html)).toContain('no teto, novas escritas falham');
    expect(html.match(/<a[^>]*data-redis-action="see-services"[^>]*>/)![0]).toContain('href="/services"');
  });

  it('AC-bgr-30: a missing server is named, with "Instalar Redis e continuar"; the install shows its progress', () => {
    const idle = renderToStaticMarkup(createElement(RedisBlock, { plan: 'install', ...BLOCK, missing: ['redis-queue'] }));
    expect(text(idle)).toContain('Este app usa Redis, e o Redis fila ainda não está instalado neste Play');
    expect(text(idle)).toContain('segue para criar o usuário queue-probe, restrito às chaves queue-probe:*');
    expect(idle).toContain('data-redis-action="install-server"');
    expect(text(idle)).toContain('Instalar Redis e continuar');

    const both = renderToStaticMarkup(createElement(RedisBlock, { plan: 'install', ...BLOCK, missing: ['redis-cache', 'redis-queue'] }));
    expect(text(both)).toContain('o Redis cache e Redis fila ainda não está instalado');

    const job = { id: '7', serverKey: 'redis-queue', operation: 'install', state: 'running', step: 'package', steps: [], error: null, createdAt: '', finishedAt: null };
    const running = renderToStaticMarkup(
      createElement(RedisBlock, { plan: 'install', ...BLOCK, missing: ['redis-queue'], installing: 'redis-queue', install: { kind: 'running', job: job as never } }),
    );
    expect(running).toContain('data-redis-install="running"');
    expect(text(running)).toContain('Instalando o Redis fila neste Play');
    expect(running).not.toContain('data-redis-action="install-server"');
  });

  it('AC-bgr-45 (BR-bgr-22): on the image the block asks for an external URL — masked, never autocompleted, with its format', () => {
    const html = renderToStaticMarkup(createElement(RedisBlock, { plan: 'external', ...BLOCK, reason: 'image', url: '' }));
    expect(text(html)).toContain('Esta instância não instala o Redis');
    expect(text(html)).toContain('O Play entrega a URL nas quatro variáveis que o app espera, com o prefixo queue-probe:.');
    const input = html.match(/<input[^>]*>/)![0];
    expect(input).toContain('type="password"');
    expect(input).toMatch(/autocomplete="off"/i);
    expect(input).toMatch(/inputmode="url"/i);
    expect(input).toMatch(/maxlength="512"/i);
    expect(input).toContain('aria-invalid="false"');
    expect(input).toMatch(/aria-describedby="[^"]+-help"/);
    expect(text(html)).toContain('Formato: redis://usuário:senha@host:porta');

    const legacy = renderToStaticMarkup(createElement(RedisBlock, { plan: 'external', ...BLOCK, reason: 'helper_missing' }));
    expect(text(legacy)).toContain('rode o install.sh de novo');
  });

  it('AC-bgr-45: the format check the core repeats, and "Continuar" for each plan', () => {
    expect(redisUrlProblem('redis://app:s3cret@redis.exemplo.com:6380')).toBeNull();
    expect(redisUrlProblem('rediss://app:s3cret@redis.exemplo.com')).toBeNull();
    expect(redisUrlProblem('')).toBe('empty');
    for (const bad of ['redis://redis.exemplo.com:6379', 'http://a:b@c:1', 'redis://a:b@c:99999', 'redis://a:b@c:6379/x']) expect(redisUrlProblem(bad), bad).toBe('format');
    expect(redisHostOf(' redis://app:s3cret@redis.exemplo.com:6380 ')).toBe('redis.exemplo.com');
    expect(redisHostOf('redis://sem-senha@x')).toBeNull();

    expect(redisCanContinue('managed', '')).toBe(true);
    expect(redisCanContinue(null, '')).toBe(true);
    expect(redisCanContinue('install', '')).toBe(false);
    expect(redisCanContinue('external', 'redis://a@b')).toBe(false);
    expect(redisCanContinue('external', 'redis://a:b@c:6379')).toBe(true);
  });
});

describe('the step and the forms around the Redis block', () => {
  it('AC-bgr-30: with Redis planned, the Envs form shows none of the Redis variables', () => {
    const fields = ['APP_KEY', 'REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'PROJECT_CACHE_REDIS_URL', 'PROJECT_SESSION_REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX', 'DATABASE_URL'].map(field);
    expect(envFieldsForForm(fields, null, 'managed').map((f) => f.key)).toEqual(['APP_KEY', 'DATABASE_URL']);
    expect(envFieldsForForm(fields, 'play_server', 'external').map((f) => f.key)).toEqual(['APP_KEY']);
    expect(envFieldsForForm(fields, null, null)).toHaveLength(fields.length);
    expect(isRedisVariable('REDIS_HOST')).toBe(false);
  });

  it('a build with Redis and no database: the step holds the Redis block alone, and "Continuar" waits for its URL', () => {
    const html = renderToStaticMarkup(
      createElement(DatabaseStep, {
        ...nav,
        plan: null,
        serverEngine: 'mariadb',
        onNext: vi.fn(),
        canContinue: false,
        redisWaiting: 'url',
        redisBlock: createElement(RedisBlock, { plan: 'external', ...BLOCK, reason: 'image' }),
      }),
    );
    expect(html).toContain('data-database-plan="none"');
    expect(text(html)).toContain('Banco de dados');
    expect(html).toContain('data-redis-block');
    expect(text(html)).toContain('Informe a URL do Redis externo para continuar');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-database-action="next"/);
  });

  it('the footer names what still waits: the database server first, then the Redis — never a server already installed', () => {
    const job = { id: '3', serverKey: 'postgresql', operation: 'install', state: 'succeeded', step: 'done', steps: [], error: null, createdAt: '', finishedAt: '' };
    const step = (databaseReady: boolean, install: unknown) =>
      text(
        renderToStaticMarkup(
          createElement(DatabaseStep, {
            ...nav,
            plan: 'install_server',
            serverEngine: 'mariadb',
            databaseEngine: 'postgresql',
            onNext: vi.fn(),
            install: install as never,
            databaseReady,
            canContinue: false,
            redisWaiting: 'install',
            redisBlock: createElement(RedisBlock, { plan: 'install', ...BLOCK, missing: ['redis-cache'] }),
          }),
        ),
      );
    const installed = step(true, { kind: 'done', job });
    expect(installed).toContain('O Redis precisa estar instalado para continuar');
    expect(installed).not.toContain('Instale o PostgreSQL para continuar.');

    const missing = step(false, { kind: 'idle' });
    expect(missing).not.toContain('O Redis precisa estar instalado para continuar');
    expect(missing).toContain('Instale o PostgreSQL para continuar.');
  });

  it('the database part and the Redis part side by side; the Review names the prefix or the external host', () => {
    const step = renderToStaticMarkup(
      createElement(DatabaseStep, {
        ...nav,
        plan: 'play_server',
        serverEngine: 'mariadb',
        onNext: vi.fn(),
        redisBlock: createElement(RedisBlock, { plan: 'managed', ...BLOCK }),
      }),
    );
    expect(step.indexOf('data-database-summary="play_server"')).toBeLessThan(step.indexOf('data-redis-block'));
    expect(step).not.toMatch(/<button[^>]*disabled=""[^>]*data-database-action="next"/);

    const review = (redis: unknown) =>
      text(renderToStaticMarkup(createElement(ReviewStep, { ...nav, appSlug: 'queue-probe', version: '1.0.0', hostname: '', values: {}, checksum: null, database: null, redis: redis as never, onStartInstall: vi.fn() })));
    expect(review({ plan: 'managed', prefix: 'queue-probe:' })).toContain('Redis usuário próprio nos servidores de cache e fila, prefixo queue-probe:');
    expect(review({ plan: 'external', host: 'redis.exemplo.com' })).toContain('Redis Redis externo em redis.exemplo.com');
    expect(review(null)).not.toContain('Redis');
  });

  it('no browser dialog in the block', () => {
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'wizard', 'RedisBlock.tsx'), 'utf8');
    expect(source).not.toMatch(/(^|[^.\w])(confirm|alert|prompt)\s*\(/);
  });
});
