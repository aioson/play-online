import { describe, expect, it } from 'vitest';

import { databaseNameProblem, isReservedName, userNameProblem } from '../../src/server-admin/reserved-names.js';

// bancos-gerenciados (RULE-bgr-24, AC-bgr-15, AC-bgr-16) — the names the server
// view accepts for what it creates.

describe('reserved names (RULE-bgr-24)', () => {
  it.each(['aioson', 'aioson_app_crm', 'aioson_wb_1a2b', 'app_crm', 'play', 'play_online', 'playground', 'mysql', 'information_schema', 'performance_schema', 'sys', 'postgres', 'template0', 'template1', 'root'])(
    '%s is reserved',
    (name) => {
      expect(isReservedName(name)).toBe(true);
      expect(databaseNameProblem(name)).toBe('reserved');
    },
  );

  it.each(['relatorios_bi', 'bi_leitura', 'apps', 'application', 'sysadmin_logs', 'root_cause', 'postgresql_dump'])('%s is free', (name) => {
    expect(isReservedName(name)).toBe(false);
  });
});

describe('database names (AC-bgr-15)', () => {
  it('lowercase letters, digits and _, starting with a letter, up to 64', () => {
    expect(databaseNameProblem('relatorios_bi')).toBeNull();
    expect(databaseNameProblem('r')).toBeNull();
    expect(databaseNameProblem('a'.repeat(64))).toBeNull();
    expect(databaseNameProblem('a'.repeat(65))).toBe('too_long');
    expect(databaseNameProblem('')).toBe('required');
    for (const name of ['Relatorios', '1relatorios', '_relatorios', 'relatórios', 'rel-bi', 'rel bi', 'rel`bi', "rel'bi"]) {
      expect(databaseNameProblem(name), name).toBe('pattern');
    }
  });
});

describe('user names (AC-bgr-16)', () => {
  it('the same rules, from 3 to 32 characters', () => {
    expect(userNameProblem('bi_leitura')).toBeNull();
    expect(userNameProblem('bi')).toBe('too_short');
    expect(userNameProblem('a'.repeat(32))).toBeNull();
    expect(userNameProblem('a'.repeat(33))).toBe('too_long');
    expect(userNameProblem('')).toBe('required');
    expect(userNameProblem('Bi_leitura')).toBe('pattern');
    expect(userNameProblem('root')).toBe('reserved');
    expect(userNameProblem('aioson_bi')).toBe('reserved');
  });
});
