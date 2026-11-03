import { describe, expect, it } from 'vitest';

import { appAclRules, supportsChannelRules } from '../../src/app-redis/acl-rules.js';

// bancos-gerenciados (CAP-bgr-redis-app, RULE-bgr-13) — the app's ACL user:
// its own prefix only, no administrative or dangerous command, no SCAN, and
// channel rules only where the server understands them (6.2+).

describe('appAclRules — RULE-bgr-13', () => {
  it('AC-bgr-30: Redis 7 — keys and channels under {slug}:*, no admin, no dangerous, no SCAN nor RANDOMKEY, INFO back', () => {
    expect(appAclRules('queue-probe', '7.0.15')).toEqual([
      '~queue-probe:*',
      'resetchannels',
      '&queue-probe:*',
      '+@all',
      '-@admin',
      '-@dangerous',
      '-scan',
      '-randomkey',
      '+info',
    ]);
  });

  it('Redis 6.0 (Ubuntu 22.04) has no channel rules, and CLIENT SETNAME/GETNAME come back alone', () => {
    const rules = appAclRules('queue-probe', '6.0.16');
    expect(rules).not.toContain('resetchannels');
    expect(rules.slice(-2)).toEqual(['+client|setname', '+client|getname']);
    expect(appAclRules('queue-probe', '6.2.14')).toContain('+client|setname');
    expect(rules.some((rule) => rule.startsWith('&'))).toBe(false);
    expect(rules[0]).toBe('~queue-probe:*');
    expect(supportsChannelRules('6.2.0')).toBe(true);
    expect(supportsChannelRules('6.0.16')).toBe(false);
    expect(supportsChannelRules(null)).toBe(false);
  });

  it('refuses a user that is not a slug before anything reaches the server', () => {
    expect(() => appAclRules('a b', '7.0.0')).toThrow();
    expect(() => appAclRules('x ~* +@all', '7.0.0')).toThrow();
    expect(() => appAclRules('', '7.0.0')).toThrow();
  });
});
