import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SCHEDULE_TIMEZONE,
  ScheduleError,
  everyToCron,
  isValidTimeZone,
  minIntervalMinutes,
  nextOccurrences,
  occurrencesBetween,
  parseSchedule,
  safeParseSchedule,
} from '../../src/index.js';

const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

describe('every → cron (CAP-pv-run-engine)', () => {
  it('rewrites Nm with N dividing 60 and Nh with N dividing 24', () => {
    expect(everyToCron('1m')).toBe('* * * * *');
    expect(everyToCron('5m')).toBe('*/5 * * * *');
    expect(everyToCron('15m')).toBe('*/15 * * * *');
    expect(everyToCron('60m')).toBe('0 * * * *');
    expect(everyToCron('1h')).toBe('0 * * * *');
    expect(everyToCron('6h')).toBe('0 */6 * * *');
    expect(everyToCron('24h')).toBe('0 0 * * *');
  });

  it('refuses intervals that do not divide the hour or the day', () => {
    for (const bad of ['7m', '0m', '90m', '5h', '48h', '5s', '5', 'm', '1d', '']) {
      expect(() => everyToCron(bad), bad).toThrow(ScheduleError);
    }
  });

  it('parseSchedule marks the source and keeps a 5-field cron', () => {
    expect(parseSchedule({ every: '10m', timezone: 'UTC' })).toEqual({
      cron: '*/10 * * * *',
      timezone: 'UTC',
      source: 'every',
    });
  });
});

describe('parseSchedule validation', () => {
  it('defaults the time zone to Brasília (RULE-pv-03)', () => {
    expect(DEFAULT_SCHEDULE_TIMEZONE).toBe('America/Sao_Paulo');
    expect(parseSchedule({ cron: '0 3 * * *' }).timezone).toBe('America/Sao_Paulo');
  });

  it('normalizes whitespace in cron', () => {
    expect(parseSchedule({ cron: '  */5   *  * * * ', timezone: 'UTC' }).cron).toBe('*/5 * * * *');
  });

  it.each([
    [{ cron: '* * * * * *' }, 'invalid_cron'],
    [{ cron: '* * * *' }, 'invalid_cron'],
    [{ cron: '61 * * * *' }, 'invalid_cron'],
    [{ cron: 'not a cron at all' }, 'invalid_cron'],
    [{ cron: '0 3 * * *', every: '5m' }, 'schedule_ambiguous'],
    [{}, 'schedule_missing'],
    [{ every: '7m' }, 'invalid_every'],
    [{ cron: '0 3 * * *', timezone: 'Mars/Olympus' }, 'invalid_timezone'],
  ])('rejects %j with %s', (input, code) => {
    const result = safeParseSchedule(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(code);
  });

  it('isValidTimeZone accepts IANA zones and rejects garbage', () => {
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimeZone('Europe/Lisbon')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('occurrences in a time zone', () => {
  it('a daily 03:00 in São Paulo fires at 06:00 UTC', () => {
    const schedule = parseSchedule({ cron: '0 3 * * *', timezone: 'America/Sao_Paulo' });
    expect(iso(nextOccurrences(schedule, 2, new Date('2026-10-01T12:00:00Z')))).toEqual([
      '2026-10-02T06:00:00.000Z',
      '2026-10-03T06:00:00.000Z',
    ]);
  });

  it('the same expression in UTC fires at 03:00 UTC', () => {
    const schedule = parseSchedule({ cron: '0 3 * * *', timezone: 'UTC' });
    expect(iso(nextOccurrences(schedule, 1, new Date('2026-10-01T12:00:00Z')))).toEqual([
      '2026-10-02T03:00:00.000Z',
    ]);
  });

  it('nextOccurrences is strictly after the reference', () => {
    const schedule = parseSchedule({ every: '5m', timezone: 'UTC' });
    expect(iso(nextOccurrences(schedule, 2, new Date('2026-10-01T12:05:00Z')))).toEqual([
      '2026-10-01T12:10:00.000Z',
      '2026-10-01T12:15:00.000Z',
    ]);
  });
});

describe('occurrencesBetween', () => {
  const everyMinute = parseSchedule({ every: '1m', timezone: 'UTC' });

  it('lists (from, to] oldest first', () => {
    const from = new Date('2026-10-01T12:00:00Z');
    const to = new Date('2026-10-01T12:03:30Z');
    expect(iso(occurrencesBetween(everyMinute, from, to))).toEqual([
      '2026-10-01T12:01:00.000Z',
      '2026-10-01T12:02:00.000Z',
      '2026-10-01T12:03:00.000Z',
    ]);
  });

  it('includes an occurrence exactly at `to`, excludes one exactly at `from`', () => {
    const at = new Date('2026-10-01T12:05:00Z');
    expect(iso(occurrencesBetween(everyMinute, new Date('2026-10-01T12:04:00Z'), at))).toEqual([
      '2026-10-01T12:05:00.000Z',
    ]);
    expect(occurrencesBetween(everyMinute, at, at)).toEqual([]);
  });

  it('keeps only the most recent occurrences when the limit cuts the list', () => {
    const from = new Date('2026-10-01T12:00:00Z');
    const to = new Date('2026-10-01T12:10:00Z');
    expect(iso(occurrencesBetween(everyMinute, from, to, 2))).toEqual([
      '2026-10-01T12:09:00.000Z',
      '2026-10-01T12:10:00.000Z',
    ]);
  });
});

describe('minIntervalMinutes', () => {
  it.each([
    [{ every: '1m' }, 1],
    [{ every: '5m' }, 5],
    [{ every: '6h' }, 360],
    [{ cron: '0 3 * * *' }, 1440],
    [{ cron: '0,10 * * * *' }, 10],
    [{ cron: '0 9,17 * * 1-5' }, 480],
  ])('%j → %i min', (input, expected) => {
    expect(minIntervalMinutes(parseSchedule({ ...input, timezone: 'UTC' }))).toBe(expected);
  });
});
