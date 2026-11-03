import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TIMEZONE,
  describeCron,
  formatClock,
  formatDateTime,
  formatDuration,
  formatRelativeMinutes,
  formatUtcClock,
  minutesSince,
} from '../../lib/background-format.js';

// play-vivo Phase 1 (CAP-pv-heartbeat) — o formato da tela Marca-passo: a hora
// da última batida no fuso (Brasília por padrão) e em UTC (AC-pv-01, AC-pv-05),
// o tempo de resposta do core (AC-pv-05), o "Parado há N min" (AC-pv-03) e o
// texto das agendas das tarefas do sistema.

const NOON_UTC = '2026-10-01T12:00:00.000Z';

describe('clock in the schedule timezone and in UTC', () => {
  it('defaults to Brasília', () => {
    expect(DEFAULT_TIMEZONE).toBe('America/Sao_Paulo');
    expect(formatClock(NOON_UTC)).toBe('09:00');
    expect(formatClock(new Date(NOON_UTC))).toBe('09:00');
  });

  it('honours another timezone and shows seconds on request', () => {
    expect(formatClock(NOON_UTC, { timeZone: 'Europe/Lisbon' })).toBe('13:00');
    expect(formatClock('2026-10-01T12:00:07.000Z', { seconds: true })).toBe('09:00:07');
  });

  it('shows the same instant in UTC with the suffix', () => {
    expect(formatUtcClock(NOON_UTC)).toBe('12:00 UTC');
    expect(formatUtcClock('2026-10-01T00:05:00.000Z', { locale: 'en' })).toBe('00:05 UTC');
  });

  it('crosses midnight with the date in the timezone, not in UTC', () => {
    expect(formatDateTime('2026-10-02T01:30:00.000Z')).toBe('01/10 22:30');
    expect(formatDateTime('2026-10-02T01:30:00.000Z', { locale: 'en' })).toBe('10/01 22:30');
  });
});

describe('duration', () => {
  it('AC-pv-05: shows the core response time in ms, seconds or minutes', () => {
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(12)).toBe('12 ms');
    expect(formatDuration(850)).toBe('850 ms');
    expect(formatDuration(1200)).toBe('1,2 s');
    expect(formatDuration(1200, 'en')).toBe('1.2 s');
    expect(formatDuration(125_000)).toBe('2 min 5 s');
    expect(formatDuration(120_000)).toBe('2 min');
  });
});

describe('relative time', () => {
  it('AC-pv-03: counts whole minutes since the last beat', () => {
    const now = new Date('2026-10-01T12:07:30.000Z');
    expect(minutesSince(NOON_UTC, now)).toBe(7);
    expect(minutesSince('2026-10-01T12:08:00.000Z', now)).toBe(0);
  });

  it('AC-pv-03: reads "há N min" in both locales', () => {
    expect(formatRelativeMinutes(0)).toBe('agora');
    expect(formatRelativeMinutes(1)).toBe('há 1 min');
    expect(formatRelativeMinutes(7)).toBe('há 7 min');
    expect(formatRelativeMinutes(7, 'en')).toBe('7 min ago');
    expect(formatRelativeMinutes(125)).toBe('há 2 h');
    expect(formatRelativeMinutes(60 * 24)).toBe('há 1 dia');
    expect(formatRelativeMinutes(60 * 72, 'en')).toBe('3 days ago');
  });
});

describe('schedule expression text', () => {
  it('describes the common forms in pt-BR', () => {
    expect(describeCron('* * * * *')).toBe('a cada minuto');
    expect(describeCron('*/15 * * * *')).toBe('a cada 15 min');
    expect(describeCron('5 * * * *')).toBe('a cada hora, no minuto 5');
    expect(describeCron('0 */6 * * *')).toBe('a cada 6 h');
    expect(describeCron('30 3 * * *')).toBe('todo dia às 03:30');
    expect(describeCron('0 4 * * 1')).toBe('toda segunda às 04:00');
    expect(describeCron('0 4 * * 0')).toBe('todo domingo às 04:00');
    expect(describeCron('0 2 1 * *')).toBe('todo dia 1 do mês às 02:00');
  });

  it('describes the common forms in en', () => {
    expect(describeCron('* * * * *', 'en')).toBe('every minute');
    expect(describeCron('*/5 * * * *', 'en')).toBe('every 5 min');
    expect(describeCron('30 3 * * *', 'en')).toBe('every day at 03:30');
    expect(describeCron('0 4 * * 1', 'en')).toBe('every Monday at 04:00');
  });

  it('falls back to the raw expression for forms it does not know', () => {
    expect(describeCron('0 9-17 * * 1-5')).toBe('0 9-17 * * 1-5');
    expect(describeCron('*/10 2 * * *')).toBe('*/10 2 * * *');
    expect(describeCron('@daily')).toBe('@daily');
  });
});
