import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, AC-bgr-20 to
// AC-bgr-25, AC-bgr-42) — Serviços' database servers with the real pt-BR
// catalog: the rows in each state, the install progress, the detail drawer,
// the uninstall and cap decisions, the legacy VPS and the image, and "Pede
// atenção".

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../lib/db-server-actions.js', () => ({}));
vi.mock('../../lib/workbench-actions.js', () => ({}));

import { DatabaseServerRow, rowBadge, rowUsage } from '../../components/features/services/DatabaseServerRow.js';
import { ServerAttention } from '../../components/features/services/ServerAttention.js';
import { ServerDetailDrawer } from '../../components/features/services/ServerDetailDrawer.js';
import { atRestMb, InstallServerDialog, maxmemoryError, MaxmemoryDialog, RestartServerDialog, UninstallServerDialog } from '../../components/features/services/ServerDialogs.js';
import { progressLines, ServerInstallProgress } from '../../components/features/services/ServerInstallProgress.js';
import { formatSize } from '../../components/features/services/server-labels.js';
import { refusalText } from '../../components/features/services/useDbServers.js';
import type { JobViewModel, ServerRowViewModel, ServerSignalView } from '../../lib/db-server-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'services.servers' as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
}

const MB = 1024 * 1024;
const PANEL: ServerRowViewModel = { key: 'panel', engine: 'mariadb', packageEngine: null, state: 'panel', version: '10.6.23', usage: { databases: 5, dataBytes: 48 * MB }, reason: 'panel_server', apps: [], job: null, actions: ['detail', 'logs'] };
const PG_MISSING: ServerRowViewModel = { key: 'postgresql', engine: 'postgresql', packageEngine: null, state: 'not_installed', version: null, usage: null, reason: null, apps: [], job: null, actions: ['install'] };
const PG_UP: ServerRowViewModel = { ...PG_MISSING, state: 'running', version: '14.13', usage: { databases: 1, dataBytes: 8 * MB, diskPercent: 40 }, apps: ['agenda-clinica'], actions: ['detail', 'restart', 'uninstall', 'logs', 'change_password'] };
const QUEUE: ServerRowViewModel = { key: 'redis-queue', engine: 'redis', packageEngine: null, state: 'running', version: '6.0.16', usage: { memoryUsedBytes: 233 * MB, maxmemoryBytes: 256 * MB }, reason: null, apps: [], job: null, actions: ['detail', 'restart', 'uninstall', 'logs', 'change_password', 'set_maxmemory'] };
const MYSQL_NA: ServerRowViewModel = { key: 'mysql', engine: 'mysql', packageEngine: 'mysql', state: 'not_applicable', version: null, usage: null, reason: 'panel_mariadb', apps: [], job: null, actions: [] };

function row(server: ServerRowViewModel): string {
  return renderToStaticMarkup(createElement(DatabaseServerRow, { row: server, busy: false, onInstall: vi.fn(), onRestart: vi.fn(), onDetail: vi.fn(), onRetry: vi.fn() }));
}

describe('the rows (AC-bgr-20)', () => {
  it("AC-bgr-20: the panel's MariaDB: up, its version, app databases and data, no uninstall nor restart", () => {
    const html = row(PANEL);
    expect(text(html)).toContain('MariaDB · servidor do Play');
    expect(text(html)).toContain('127.0.0.1:3306 · guarda também o painel e o Auth');
    expect(text(html)).toContain('10.6.23');
    expect(text(html)).toContain('5 bancos de app · 48 MB de dados');
    expect(html).not.toContain('data-server-action="install"');
    expect(html).not.toContain('data-server-action="restart"');
  });

  it("AC-bgr-20: a PostgreSQL panel's own server: 5432, and the PostgreSQL row does not apply", () => {
    const pgPanel = { ...PANEL, engine: 'postgresql' as const, version: '15.14' };
    expect(text(row(pgPanel))).toContain('PostgreSQL · servidor do Play');
    expect(text(row(pgPanel))).toContain('127.0.0.1:5432 · guarda também o painel e o Auth');
    const pgNa = { ...PG_MISSING, state: 'not_applicable' as const, reason: 'is_panel' as const, actions: [] };
    expect(rowUsage(pgNa, t)).toBe('É o servidor do painel; os apps PostgreSQL ganham banco nele.');
    expect(row(pgNa)).not.toContain('data-server-action="install"');
  });

  it('AC-bgr-20: PostgreSQL not installed: "não instalado", no version, "Instalar", and why apps use an external connection meanwhile', () => {
    const html = row(PG_MISSING);
    expect(rowBadge(PG_MISSING, t)).toEqual({ text: 'não instalado', tone: 'neutro' });
    expect(text(html)).toContain('—');
    expect(html).toContain('data-server-action="install"');
    expect(text(html)).toContain('Apps PostgreSQL usam conexão externa enquanto ele não existir');
  });

  it('AC-bgr-20: Redis: the memory used and the cap on a meter; at 90 % or more, "perto do teto"', () => {
    const html = row(QUEUE);
    expect(html).toMatch(/role="meter"[^>]*aria-valuenow="91"/);
    expect(text(html)).toContain('233 de 256 MB');
    expect(rowBadge(QUEUE, t)).toEqual({ text: 'perto do teto', tone: 'aviso' });
  });

  it('AC-bgr-20: MySQL beside the panel MariaDB: "não se aplica", with the reason', () => {
    expect(rowBadge(MYSQL_NA, t).text).toBe('não se aplica');
    expect(rowUsage(MYSQL_NA, t)).toContain('O servidor do Play é MariaDB e atende os apps MySQL.');
    expect(rowUsage({ ...PG_UP, usage: { databases: 0, dataBytes: 0 } }, t)).toBe('nenhum banco de app · 0 KB de dados');
    expect(formatSize(48 * MB)).toBe('48 MB');
    expect(row({ ...MYSQL_NA, state: 'not_installed', reason: null, packageEngine: 'mariadb', actions: ['install'] })).toContain('MySQL (MariaDB desta distribuição)');
  });

  it('AC-bgr-20, AC-bgr-25: a server that is down: "fora", the apps without their database, and "Reiniciar"', () => {
    const html = row({ ...PG_UP, state: 'stopped', usage: null });
    expect(text(html)).toContain('fora');
    expect(text(html)).toContain('1 app sem banco');
    expect(html).toContain('data-server-action="restart"');
  });
});

const JOB: JobViewModel = {
  id: '7',
  serverKey: 'postgresql',
  operation: 'install',
  state: 'running',
  step: 'securing',
  steps: [
    { step: 'requested', at: '', detail: 'postgresql-install' },
    { step: 'apt_wait', at: '', detail: 'waiting' },
    { step: 'package', at: '', detail: 'postgresql' },
    { step: 'starting', at: '', detail: 'postgresql@14-main' },
    { step: 'securing', at: '', detail: '' },
  ],
  error: null,
  createdAt: '',
  finishedAt: null,
};

describe('the install progress (AC-bgr-21, RULE-bgr-23)', () => {
  it('AC-bgr-21: the steps in order, the current one live; the end names the engine and the version', () => {
    expect(progressLines(JOB, 'PostgreSQL', null, t).map((line) => [line.step, line.tone])).toEqual([
      ['requested', 'done'],
      ['apt_wait', 'done'],
      ['package', 'done'],
      ['starting', 'done'],
      ['securing', 'now'],
    ]);
    expect(progressLines({ ...JOB, steps: JOB.steps.slice(0, 2) }, 'PostgreSQL', null, t).at(-1)).toMatchObject({ tone: 'wait', text: expect.stringContaining('Aguardando o apt') });
    // a job just asked for, before the helper's first line: requested, never an empty list
    expect(progressLines({ ...JOB, state: 'requested' as const, steps: [] }, 'Redis cache', null, t)).toEqual([{ step: 'requested', text: 'Pedido ao auxiliar de instalação', tone: 'now' }]);
    expect(progressLines({ ...JOB, state: 'failed' as const, steps: [], error: { errorClass: 'failed', message: 'x' } as never }, 'Redis cache', null, t).map((line) => line.step)).toEqual(['failed']);
    const done = { ...JOB, state: 'succeeded' as const, steps: [...JOB.steps, { step: 'done' as const, at: '', detail: '' }, { step: 'proof' as const, at: '', detail: '' }] };
    expect(progressLines(done, 'PostgreSQL', '14.13', t).at(-1)).toMatchObject({ step: 'done', text: 'PostgreSQL 14.13 instalado e no ar' });
    // the wizard and the card have no row: the version comes with the job
    const html = renderToStaticMarkup(createElement(ServerInstallProgress, { job: { ...done, state: 'succeeded' as const, version: '14.24' }, engine: 'PostgreSQL', version: null, onRetry: vi.fn() }));
    expect(text(html)).toContain('PostgreSQL 14.24 instalado e no ar');
  });

  it('AC-bgr-21: a failure says why with "Tentar de novo"; an interruption by a restart says so', () => {
    const failed = { ...JOB, state: 'failed' as const, error: { class: 'helper_failed', message: 'apt-get install failed: E: Unable to locate package' } };
    expect(progressLines(failed, 'PostgreSQL', null, t).at(-1)).toEqual({ step: 'failed', text: 'Falhou: apt-get install failed: E: Unable to locate package', tone: 'failed' });
    const html = row({ ...PG_MISSING, job: failed });
    expect(html).toContain('data-server-action="retry"');
    expect(progressLines({ ...JOB, state: 'interrupted', error: { class: 'interrupted', message: '' } }, 'PostgreSQL', null, t).at(-1)!.text).toBe('A operação foi interrompida por um reinício do Play.');
  });

  it('AC-bgr-21, AC-bgr-22: a restart or an uninstall that ended says how, with every step done', () => {
    const restart = { ...JOB, operation: 'restart' as const, state: 'succeeded' as const, steps: [{ step: 'requested' as const, at: '', detail: '' }, { step: 'starting' as const, at: '', detail: 'redis-server@queue' }, { step: 'done' as const, at: '', detail: '' }] };
    expect(progressLines(restart, 'Redis', '6.0.16', t).map((line) => [line.text, line.tone])).toEqual([
      ['Pedido ao auxiliar de instalação', 'done'],
      ['Inicializando redis-server@queue, escutando só em 127.0.0.1', 'done'],
      ['Reiniciado.', 'done'],
    ]);
    const purge = { ...restart, operation: 'purge' as const, steps: [{ step: 'requested' as const, at: '', detail: '' }, { step: 'package' as const, at: '', detail: 'redis-server' }, { step: 'done' as const, at: '', detail: '' }] };
    expect(progressLines(purge, 'Redis', null, t).map((line) => line.text)).toEqual(['Pedido ao auxiliar de instalação', 'Removendo o pacote redis-server', 'Desinstalado com os dados apagados (o dump ficou guardado).']);
    // the helper names only the package: the sentence is the panel's, in the owner's language
    expect(progressLines({ ...JOB, steps: JOB.steps.slice(0, 3) }, 'PostgreSQL', null, t).at(-1)!.text).toBe('Instalando o pacote postgresql da distribuição');
    const stays = { ...purge, operation: 'remove' as const, steps: [{ step: 'package' as const, at: '', detail: '' }, { step: 'done' as const, at: '', detail: '' }] };
    expect(progressLines(stays, 'Redis', null, t)[0]!.text).toBe('Instância parada; o pacote fica para a outra instância do Redis');
    expect(row({ ...QUEUE, job: restart })).toContain('data-server-job="succeeded"');
    expect(row({ ...QUEUE, job: restart })).not.toContain('data-server-action="retry"');
  });

  it('AC-bgr-21, BR-bgr-07: on Debian 12 the MySQL row ends naming MariaDB, the engine the distribution brings', () => {
    const debian = { ...MYSQL_NA, state: 'running' as const, reason: null, packageEngine: 'mariadb' as const, version: '10.11.14', actions: [] };
    const done = { ...JOB, serverKey: 'mysql' as const, state: 'succeeded' as const, steps: [{ step: 'requested' as const, at: '', detail: '' }, { step: 'done' as const, at: '', detail: '' }] };
    expect(text(row({ ...debian, job: done }))).toContain('MariaDB 10.11.14 instalado e no ar');
    expect(text(row({ ...debian, job: done }))).not.toContain('MySQL 10.11.14');
  });

  it('AC-bgr-21: an install running shows the progress under its row instead of "Instalar"', () => {
    const html = row({ ...PG_MISSING, state: 'installing', job: JOB });
    expect(html).toContain('data-server-job="running"');
    expect(html).not.toContain('data-server-action="install"');
  });
});

describe('the decisions (AC-bgr-21, AC-bgr-22, AC-bgr-42)', () => {
  it('AC-bgr-21: install names the package, 127.0.0.1 only and the memory at rest', () => {
    const html = text(renderToStaticMarkup(createElement(InstallServerDialog, { row: PG_MISSING, busy: false, onClose: vi.fn(), onConfirm: vi.fn() })));
    expect(html).toContain('Instalar PostgreSQL?');
    expect(html).toContain('pacote postgresql da distribuição');
    expect(html).toContain('só em 127.0.0.1');
    expect(html).toContain(`cerca de ${atRestMb(PG_MISSING)} MB de memória`);
  });

  it('AC-bgr-22: restart says the apps reconnect; the cache comes back empty', () => {
    const cache = { ...QUEUE, key: 'redis-cache' as const };
    expect(text(renderToStaticMarkup(createElement(RestartServerDialog, { row: cache, busy: false, onClose: vi.fn(), onConfirm: vi.fn() })))).toContain('O Redis de cache volta vazio');
    expect(text(renderToStaticMarkup(createElement(RestartServerDialog, { row: PG_UP, busy: false, onClose: vi.fn(), onConfirm: vi.fn() })))).toContain('reconectam sozinhos');
  });

  it('AC-bgr-42: BR-bgr-14: with apps bound, uninstall lists them instead of a confirmation', () => {
    const html = renderToStaticMarkup(createElement(UninstallServerDialog, { row: PG_UP, busy: false, error: null, onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(html).toContain('data-server-dialog="apps-bound"');
    expect(html).toContain('href="/apps/agenda-clinica"');
    expect(html).not.toContain('data-server-confirm="uninstall"');
  });

  it('AC-bgr-42: without apps: keep the data checked by default; deleting asks for the name and promises the dump', () => {
    const html = renderToStaticMarkup(createElement(UninstallServerDialog, { row: { ...PG_UP, apps: [] }, busy: false, error: null, onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(html).toMatch(/<input[^>]*checked=""[^>]*data-server-field="keep-data"|data-server-field="keep-data"[^>]*checked=""/);
    expect(text(html)).toContain('o Play gera um dump de tudo e guarda por 7 dias');
    expect(html).toContain('data-server-confirm="uninstall"');
  });

  it('AC-bgr-22: the cap: a whole number of MB within the limits, the error beside the field', () => {
    expect(maxmemoryError('', null, t)).toBe('Use um número inteiro de MB.');
    expect(maxmemoryError('300.5', null, t)).toBe('Use um número inteiro de MB.');
    expect(maxmemoryError('50', { minMb: 234, maxMb: 3999 }, t)).toBe('Use um teto entre 234 e 3999 MB.');
    expect(refusalText({ ok: false, code: 'BAD_REQUEST', token: 'maxmemory_range:234:3999' }, t)).toBe('Use um teto entre 234 e 3999 MB.');
    const html = renderToStaticMarkup(createElement(MaxmemoryDialog, { row: QUEUE, currentMb: 256, busy: false, error: 'Use um teto entre 234 e 3999 MB.', onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(html).toMatch(/<input[^>]*type="number"[^>]*inputMode="numeric"|inputmode="numeric"/i);
    expect(html).toMatch(/aria-invalid="true"/);
    expect(text(html)).toContain('maior que a memória já em uso (233 MB)');
  });

  it('AC-bgr-23, AC-bgr-42: refusals read as copy: apps bound, the install form, the panel server', () => {
    expect(refusalText({ ok: false, code: 'PRECONDITION_FAILED', token: 'apps_linked:agenda-clinica,crm' }, t)).toBe('Estes apps ainda usam o servidor: agenda-clinica, crm.');
    expect(refusalText({ ok: false, code: 'PRECONDITION_FAILED', token: 'install_form:legacy_vps' }, t)).toBe('Rode o install.sh de novo para instalar servidores pelo painel.');
    expect(refusalText({ ok: false, code: 'PRECONDITION_FAILED', token: 'install_form:image' }, t)).toBe('Instalar servidores só existe no VPS instalado pelo install.sh.');
  });
});

describe('the detail drawer (AC-bgr-22)', () => {
  const detail = { row: PG_UP, packageName: 'postgresql', listen: '127.0.0.1:5432', dataDir: '/var/lib/postgresql/14/main', unit: 'postgresql@14-main', credentialEncrypted: true, maxmemoryMb: null, installedAt: null, removedAt: null };

  it('AC-bgr-22: package, 127.0.0.1 only, data, the encrypted credential (never shown), apps with links and the actions', () => {
    const html = renderToStaticMarkup(createElement(ServerDetailDrawer, { detail, log: { status: 'ready', text: 'database system is ready to accept connections' }, busy: false, onClose: vi.fn(), onLogs: vi.fn(), onRestart: vi.fn(), onUninstall: vi.fn(), onChangePassword: vi.fn(), onMaxmemory: vi.fn() }));
    expect(text(html)).toContain('postgresql 14.13');
    expect(text(html)).toContain('127.0.0.1:5432 (só local)');
    expect(text(html)).toContain('/var/lib/postgresql/14/main');
    expect(html).toContain('data-server-credential="encrypted"');
    expect(html).toContain('href="/apps/agenda-clinica"');
    expect(text(html)).toContain('database system is ready to accept connections');
    for (const action of ['change-password', 'restart-from-drawer', 'uninstall']) expect(html).toContain(`data-server-action="${action}"`);
  });

  it("AC-bgr-20, AC-bgr-42: the panel's server says why it is never stopped nor removed, and offers neither", () => {
    const html = renderToStaticMarkup(createElement(ServerDetailDrawer, { detail: { ...detail, row: PANEL, credentialEncrypted: false }, log: { status: 'idle' }, busy: false, onClose: vi.fn(), onLogs: vi.fn(), onRestart: vi.fn(), onUninstall: vi.fn(), onChangePassword: vi.fn(), onMaxmemory: vi.fn() }));
    expect(text(html)).toContain('O painel não para nem desinstala este servidor');
    expect(html).not.toContain('data-server-action="uninstall"');
  });
});

describe('"Pede atenção" (AC-bgr-25)', () => {
  const signals: ServerSignalView[] = [
    { kind: 'server_down', target: 'postgresql', apps: ['agenda-clinica'], actions: ['restart', 'logs'] },
    { kind: 'redis_near_cap', target: 'redis-queue', percent: 91, actions: ['queue_keys', 'detail'] },
    { kind: 'disk_full', target: 'panel', percent: 86, actions: ['detail'] },
  ];

  it('AC-bgr-25: each signal with its actions; a server down makes the block an alert', () => {
    const html = renderToStaticMarkup(createElement(ServerAttention, { signals, rows: [PANEL, PG_UP, QUEUE], onRestart: vi.fn(), onLogs: vi.fn(), onDetail: vi.fn() }));
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain('Pede atenção');
    expect(text(html)).toContain('PostgreSQL está fora');
    expect(text(html)).toContain('1 app sem banco: agenda-clinica');
    expect(text(html)).toContain('Redis · fila em 91% do teto');
    expect(html).toContain('href="/workbench/redis?server=queue"');
    expect(text(html)).toContain('Disco dos dados de MariaDB · servidor do Play em 86%');
    expect(html).toContain('data-signal-action="restart"');
    expect(html).toContain('data-signal-action="logs"');
  });

  it('AC-bgr-25: no signal, no block', () => {
    expect(renderToStaticMarkup(createElement(ServerAttention, { signals: [], rows: [PANEL], onRestart: vi.fn(), onLogs: vi.fn(), onDetail: vi.fn() }))).toBe('');
  });
});
