import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 1 (CAP-pv-heartbeat) — the Heartbeat screen against IF-pv-03:
// the three states (AC-pv-03), the repair command with copy and the recovered
// and skipped banner (AC-pv-04), the test beat with time and response time
// and the missed beats with their reason (AC-pv-05), and the hosted variant
// that sends the owner to the operator instead of a command (AC-pv-47). Messages are the ones
// the panel ships; Server Actions are mocked because the subject here is the
// screen, and their contract lives in `background-actions.test.ts`.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(
  readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8'),
) as Record<string, unknown>;
const enMessages = JSON.parse(
  readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'en.json'), 'utf8'),
) as Record<string, unknown>;

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, messages);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return Object.entries(values ?? {}).reduce<string>(
      (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
      message,
    );
  },
}));

const actions = vi.hoisted(() => ({
  getHeartbeatStatusAction: vi.fn(),
  getStaffAction: vi.fn(),
  testHeartbeatAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import {
  HeartbeatPanel,
  HeartbeatStatusCard,
  RecoveryBanner,
  TestBeatMessage,
  copyText,
  heartbeatTone,
  isInstallationSuspended,
  repairCommandFor,
  runTestBeat,
} from '../../components/features/background/HeartbeatStatus.js';
import { MissedBeatsList, missedMinutes, missedReasonKey } from '../../components/features/background/MissedBeatsList.js';
import type { HeartbeatStatus } from '../../lib/background-actions.js';

const REPAIR = 'sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat';

function status(overrides: Partial<HeartbeatStatus> = {}): HeartbeatStatus {
  return {
    state: 'beating',
    mode: 'vps',
    lastBeatAt: '2026-10-01T12:00:07.000Z',
    lastBeatSource: 'system',
    minutesSinceBeat: 0,
    waitingCount: 0,
    missedBeats: [],
    ...overrides,
  };
}

const card = (value: HeartbeatStatus) =>
  renderToStaticMarkup(createElement(HeartbeatStatusCard, { status: value, locale: 'pt-BR' }));

describe('AC-pv-03: the three heartbeat states', () => {
  it('maps each state to its slot tone', () => {
    expect(heartbeatTone('beating')).toBe('vivo');
    expect(heartbeatTone('late')).toBe('aviso');
    expect(heartbeatTone('stopped')).toBe('perigo');
  });

  it('"Batendo" shows the last beat in Brasília and UTC, and no repair command', () => {
    const html = card(status());
    expect(html).toContain('data-state="beating"');
    expect(html).toContain('text-success');
    expect(html).toContain('Batendo');
    expect(html).toContain('Última batida às 09:00:07 (12:00 UTC) · agora');
    expect(html).not.toContain('data-testid="repair-command"');
    expect(html).not.toContain('data-testid="waiting-count"');
    expect(html).toContain('agendador do sistema');
  });

  it('"Atrasado" after 2 min shows how long ago, the waiting runs and the repair command', () => {
    const html = card(status({ state: 'late', minutesSinceBeat: 3, waitingCount: 2, repairCommand: REPAIR }));
    expect(html).toContain('data-tone="aviso"');
    expect(html).toContain('Atrasado');
    expect(html).toContain('A última batida foi há 3 min.');
    expect(html).toContain('Execuções esperando: 2');
    expect(html).toContain(REPAIR);
  });

  it('"Parado há N min" after 5 min shows the waiting runs and the repair command with copy', () => {
    const html = card(
      status({ state: 'stopped', minutesSinceBeat: 7, waitingCount: 9, repairCommand: REPAIR }),
    );
    expect(html).toContain('data-tone="perigo"');
    expect(html).toContain('text-danger');
    expect(html).toContain('Parado há 7 min');
    expect(html).toContain('Nenhuma batida desde as 09:00.');
    expect(html).toContain('Execuções esperando: 9');
    expect(html).toContain('Reparar pela linha de comando da VPS');
    expect(html).toContain(`<code class="min-w-0 flex-1 break-all font-mono text-sm text-fg">${REPAIR}</code>`);
    expect(html).toMatch(/data-act="copy-repair"[^>]*>.*Copiar/);
  });

  it('a hosted Play has nothing to repair from the command line', () => {
    const hosted = status({ state: 'stopped', mode: 'hosted', minutesSinceBeat: 6, repairCommand: REPAIR });
    expect(repairCommandFor(hosted)).toBeNull();
    const html = card(hosted);
    expect(html).not.toContain(REPAIR);
    expect(html).toContain('data-testid="hosted-hint"');
  });

  it('a Play that never beat says so instead of a stale clock', () => {
    const html = card(status({ state: 'stopped', lastBeatAt: null, lastBeatSource: null, minutesSinceBeat: null }));
    expect(html).toContain('Sem batidas ainda');
    expect(html).not.toContain('data-testid="last-beat"');
  });
});

describe('AC-pv-47: the hosted Play hears the beat from the operator', () => {
  const hosted = (overrides: Partial<HeartbeatStatus> = {}) =>
    status({ mode: 'hosted', lastBeatSource: 'operator', ...overrides });

  it('"Batendo" says the beat comes from the operator, with nothing to repair or ask', () => {
    const html = card(hosted());
    expect(html).toContain('data-mode="hosted"');
    expect(html).toContain('A batida vem do operador da hospedagem');
    expect(html).toContain('operador da hospedagem</dd>');
    expect(html).not.toContain('data-testid="hosted-hint"');
    expect(html).not.toContain('data-testid="repair-command"');
  });

  it('"Atrasado" points to the operator, with no command line and no VPS wording', () => {
    const html = card(hosted({ state: 'late', minutesSinceBeat: 3, waitingCount: 2, repairCommand: REPAIR }));
    expect(html).toContain('data-state="late"');
    expect(html).toContain('Atrasado');
    expect(html).toContain('A última batida do operador foi');
    expect(html).toContain('Fale com o operador da hospedagem');
    expect(html).not.toContain('data-testid="repair-command"');
    expect(html).not.toContain(REPAIR);
    expect(html).not.toContain('VPS');
  });

  it('"Parado há N min" points to the operator, with no command line and no VPS wording', () => {
    const html = card(hosted({ state: 'stopped', minutesSinceBeat: 7, waitingCount: 4, lastBeatAt: '2026-10-01T12:00:07.000Z' }));
    expect(html).toContain('Parado há 7 min');
    expect(html).toContain('Nenhuma batida do operador desde as 09:00.');
    expect(html).toContain('Execuções esperando: 4');
    expect(html).toContain('Fale com o operador da hospedagem');
    expect(html).not.toContain('data-testid="repair-command"');
    expect(html).not.toContain('VPS');
  });

  it('a hosted Play the operator never reached says so without the VPS timer hint', () => {
    const html = card(hosted({ state: 'stopped', lastBeatAt: null, lastBeatSource: null, minutesSinceBeat: null }));
    expect(html).toContain('O operador da hospedagem ainda não entregou nenhuma batida.');
    expect(html).not.toContain('timer');
  });

  it('a suspended installation says the schedules stay paused', () => {
    const suspended = { ...hosted(), installationState: 'suspended' } as HeartbeatStatus;
    expect(isInstallationSuspended(suspended)).toBe(true);
    expect(isInstallationSuspended(hosted())).toBe(false);
    const html = card(suspended);
    expect(html).toContain('data-installation="suspended"');
    expect(html).toContain('Instalação suspensa pelo operador');
    expect(card(hosted())).not.toContain('data-testid="hosted-suspended"');
  });

  it('the VPS keeps its own wording and repair command', () => {
    const html = card(status({ state: 'stopped', minutesSinceBeat: 6, repairCommand: REPAIR }));
    expect(html).toContain('data-testid="repair-command"');
    expect(html).not.toContain('data-testid="hosted-source"');
    expect(html).not.toContain('operador');
  });
});

describe('AC-pv-03: copying the repair command', () => {
  it('writes the exact command to the clipboard and reports a refusal', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyText(REPAIR, { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith(REPAIR);

    expect(await copyText(REPAIR, { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).toBe(false);
    expect(await copyText(REPAIR, undefined)).toBe(false);
  });
});

describe('AC-pv-04: recovered and skipped runs when the beat comes back', () => {
  it('counts what came back once the heartbeat beats again', () => {
    const html = renderToStaticMarkup(
      createElement(RecoveryBanner, {
        status: status({ lastRecovery: { recovered: 4, skipped: 5, at: '2026-10-01T17:38:00.000Z' } }),
        locale: 'pt-BR',
      }),
    );
    expect(html).toContain('O marca-passo voltou às 14:38. Execuções atrasadas: 4 recuperadas, 5 puladas.');
  });

  it('stays hidden while the heartbeat is still down', () => {
    const html = renderToStaticMarkup(
      createElement(RecoveryBanner, {
        status: status({ state: 'stopped', lastRecovery: { recovered: 1, skipped: 0, at: '2026-10-01T17:38:00.000Z' } }),
        locale: 'pt-BR',
      }),
    );
    expect(html).toBe('');
  });
});

describe('AC-pv-05: "Testar batida agora"', () => {
  it('shows the beat time and the core response time', async () => {
    const action = vi.fn().mockResolvedValue({
      ok: true,
      data: { beatId: 'b1', at: '2026-10-01T12:00:05.000Z', coreMs: 42, due: 0, recovered: 0, skipped: 0, roundTripMs: 1200 },
    });
    const outcome = await runTestBeat(action);
    expect(action).toHaveBeenCalledTimes(1);
    expect(outcome.kind).toBe('ok');
    const html = renderToStaticMarkup(createElement(TestBeatMessage, { outcome, locale: 'pt-BR' }));
    expect(html).toContain('role="status"');
    expect(html).toContain('Batida registrada às 09:00:05. O core respondeu em 42 ms; ida e volta pelo painel em 1,2 s.');
  });

  it('surfaces the failure message instead of throwing', async () => {
    const refused = await runTestBeat(vi.fn().mockResolvedValue({ ok: false, errorMessage: 'core down' }));
    expect(refused).toEqual({ kind: 'error', message: 'core down' });
    const thrown = await runTestBeat(vi.fn().mockRejectedValue(new Error('fetch failed')));
    expect(thrown).toEqual({ kind: 'error', message: 'fetch failed' });
    const html = renderToStaticMarkup(createElement(TestBeatMessage, { outcome: refused, locale: 'pt-BR' }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('A batida de teste falhou: core down');
  });
});

describe('AC-pv-05: missed beats of the last 24 h with the known reason', () => {
  it('maps the core reasons and falls back to unknown', () => {
    expect(missedReasonKey('core_unreachable')).toBe('core_unreachable');
    expect(missedReasonKey('core_restart')).toBe('core_restart');
    expect(missedReasonKey('no_beat')).toBe('no_beat');
    expect(missedReasonKey('cosmic_ray')).toBe('unknown');
  });

  it('lists each interval with its time and reason, newest first', () => {
    const missedBeats = [
      { from: '2026-10-01T17:02:00.000Z', to: '2026-10-01T17:03:00.000Z', count: 2, reason: 'core_restart' },
      { from: '2026-10-01T20:10:00.000Z', to: '2026-10-01T20:10:00.000Z', count: 1, reason: 'core_unreachable' },
      { from: '2026-10-01T09:00:00.000Z', to: '2026-10-01T09:05:00.000Z', count: 6, reason: 'no_beat' },
    ];
    expect(missedMinutes(missedBeats)).toBe(9);
    const html = renderToStaticMarkup(createElement(MissedBeatsList, { missedBeats, locale: 'pt-BR' }));
    expect(html).toContain('Batidas perdidas · últimas 24 h');
    expect(html).toContain('01/10 14:02 – 14:03');
    expect(html).toContain('O core estava reiniciando.');
    expect(html).toContain('01/10 17:10<');
    expect(html).toContain('O core não respondeu à batida.');
    expect(html).toContain('O agendador do sistema não chamou o Play.');
    expect(html.indexOf('17:10')).toBeLessThan(html.indexOf('14:02'));
    expect(html.indexOf('14:02')).toBeLessThan(html.indexOf('06:00'));
  });

  it('says so when nothing was missed', () => {
    const html = renderToStaticMarkup(createElement(MissedBeatsList, { missedBeats: [], locale: 'pt-BR' }));
    expect(html).toContain('Nenhuma batida perdida nas últimas 24 h.');
  });
});

describe('the Marca-passo screen', () => {
  it('composes staff, state, missed beats and the test button from the first read', () => {
    const html = renderToStaticMarkup(
      createElement(HeartbeatPanel, {
        initialStatus: status({ state: 'late', minutesSinceBeat: 2, waitingCount: 1, repairCommand: REPAIR }),
        initialStaff: {
          minutes: [
            { minute: '2026-10-01T11:59:00.000Z', beat: true, notes: [] },
            { minute: '2026-10-01T12:00:00.000Z', beat: false, notes: [] },
          ],
        },
      }),
    );
    expect(html).toContain('data-testid="clock-staff"');
    expect(html).toContain('data-testid="heartbeat-status"');
    expect(html).toContain('Batidas perdidas · últimas 24 h');
    expect(html).toContain('Testar batida agora');
    expect(html).toContain(REPAIR);
  });

  it('shows the read error when the core did not answer the first read', () => {
    const html = renderToStaticMarkup(createElement(HeartbeatPanel, { initialError: 'core down' }));
    expect(html).toContain('Não foi possível ler o marca-passo: core down');
  });

  it('the page reads both through the owner-gated actions and renders the panel', () => {
    const page = readFileSync(join(PANEL_ROOT, 'app', '(panel)', 'heartbeat', 'page.tsx'), 'utf8');
    expect(page).toContain('getHeartbeatStatusAction()');
    expect(page).toContain('getStaffAction()');
    expect(page).toContain('<HeartbeatPanel');
  });

  it('every heartbeat message exists in both locales', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key))
        : [prefix];
    const pick = (bundle: Record<string, unknown>) =>
      keys((bundle.background as Record<string, unknown>).heartbeat).sort();
    expect(pick(enMessages)).toEqual(pick(messages));
  });
});
