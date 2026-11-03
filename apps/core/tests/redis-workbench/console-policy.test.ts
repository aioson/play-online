import { describe, expect, it } from 'vitest';

import { formatError, formatReply, planConsole, resolveKey, splitCommand } from '../../src/redis-workbench/console-policy.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, RULE-bgr-15, RULE-bgr-17,
// AC-bgr-34) — the console's policy: split like redis-cli, each refusal of
// the rule, KEYS suggesting SCAN, FLUSHDB/FLUSHALL opening the confirmation,
// keys outside the prefix refused, writes only with the seal open.

const OPEN = { prefix: 'queue-probe:', otherPrefixes: ['queue-probe:', 'loja:'], writeOpen: true };
const LOCKED = { ...OPEN, writeOpen: false };

describe('the Redis console — RULE-bgr-15, AC-bgr-34', () => {
  it('splits like redis-cli', () => {
    expect(splitCommand(`SET "a b" 'c d' "x\\"y" e`)).toEqual(['SET', 'a b', 'c d', 'x"y', 'e']);
    expect(splitCommand('  GET   key  ')).toEqual(['GET', 'key']);
    expect(splitCommand('SET k "aberto')).toBeNull();
    expect(splitCommand('')).toEqual([]);
  });

  it('AC-bgr-34: every command of RULE-bgr-15 is refused; KEYS suggests SCAN', () => {
    for (const line of ['CONFIG GET maxmemory', 'config set x 1', 'ACL LIST', 'SHUTDOWN', 'AUTH aioson_admin x', 'HELLO 3', 'MONITOR', 'SUBSCRIBE c', 'PSUBSCRIBE c*', 'DEBUG SLEEP 0', 'SCRIPT LOAD x', 'EVAL "return 1" 0', 'MODULE LIST', 'MIGRATE h 1 k 0 1', 'REPLICAOF h 1']) {
      expect(planConsole(line, OPEN), line).toMatchObject({ kind: 'refused', code: 'reserved' });
    }
    expect(planConsole('KEYS *', OPEN)).toEqual({ kind: 'refused', code: 'keys', command: 'KEYS', hint: 'scan' });
    expect(planConsole('OBJECT ENCODING k', OPEN)).toEqual({ kind: 'refused', code: 'not_allowed', command: 'OBJECT' });
    expect(planConsole('', OPEN)).toEqual({ kind: 'refused', code: 'empty' });
    expect(planConsole('a'.repeat(501), OPEN)).toEqual({ kind: 'refused', code: 'too_long' });
  });

  it('AC-bgr-34: FLUSHDB and FLUSHALL never run as the app — they open the confirmation of emptying the server', () => {
    expect(planConsole('FLUSHALL', LOCKED)).toEqual({ kind: 'confirm_flush' });
    expect(planConsole('flushdb async', OPEN)).toEqual({ kind: 'confirm_flush' });
  });

  it('AC-bgr-34: keys are relative to the prompt\'s prefix or written in full; another app\'s prefix is refused', () => {
    expect(planConsole('TTL queue-probe:x', LOCKED)).toEqual({ kind: 'run', command: 'TTL', args: ['queue-probe:x'], write: false });
    expect(planConsole('TTL sessao:8f2c1a', LOCKED)).toEqual({ kind: 'run', command: 'TTL', args: ['queue-probe:sessao:8f2c1a'], write: false });
    expect(planConsole('GET loja:carrinho', LOCKED)).toEqual({ kind: 'refused', code: 'outside_prefix', command: 'GET' });
    expect(planConsole('MGET a loja:b', LOCKED)).toEqual({ kind: 'refused', code: 'outside_prefix', command: 'MGET' });
    expect(planConsole('HGET queue-probe:h field', LOCKED)).toEqual({ kind: 'run', command: 'HGET', args: ['queue-probe:h', 'field'], write: false });
    expect(resolveKey('loja:', { prefix: 'queue-probe:', otherPrefixes: ['loja:'] })).toBeNull();
    expect(planConsole('SCAN 0 MATCH bull:*', LOCKED)).toEqual({ kind: 'scan', pattern: 'queue-probe:bull:*' });
    expect(planConsole('SCAN 0', LOCKED)).toEqual({ kind: 'scan', pattern: 'queue-probe:*' });
    expect(planConsole('SCAN 0 MATCH loja:*', LOCKED)).toMatchObject({ kind: 'refused', code: 'outside_prefix' });
    expect(planConsole('DBSIZE', LOCKED)).toEqual({ kind: 'dbsize' });
  });

  it('RULE-bgr-14: a write needs the seal open; reads do not', () => {
    expect(planConsole('DEL queue-probe:x', LOCKED)).toEqual({ kind: 'refused', code: 'write_locked', command: 'DEL' });
    expect(planConsole('EXPIRE x 60', LOCKED)).toEqual({ kind: 'refused', code: 'write_locked', command: 'EXPIRE' });
    expect(planConsole('DEL queue-probe:x queue-probe:y', OPEN)).toEqual({ kind: 'run', command: 'DEL', args: ['queue-probe:x', 'queue-probe:y'], write: true });
    expect(planConsole('SET x 1', OPEN)).toEqual({ kind: 'run', command: 'SET', args: ['queue-probe:x', '1'], write: true });
    expect(planConsole('GET', OPEN)).toEqual({ kind: 'refused', code: 'arguments', command: 'GET' });
  });

  it('answers like redis-cli', () => {
    expect(formatReply(null, 'GET')).toBe('(nil)');
    expect(formatReply(3, 'TTL')).toBe('(integer) 3');
    expect(formatReply('OK', 'SET')).toBe('OK');
    expect(formatReply('string', 'TYPE')).toBe('string');
    expect(formatReply('a"b\n', 'GET')).toBe('"a\\"b\\n"');
    expect(formatReply(['0', ['queue-probe:a', 'queue-probe:b']], 'SCAN')).toBe('1) "0"\n2) 1) "queue-probe:a"\n   2) "queue-probe:b"');
    expect(formatReply([], 'LRANGE')).toBe('(empty array)');
    expect(formatError(new Error('NOPERM this user has no permissions to access one of the keys used as arguments'))).toBe('(error) NOPERM this user has no permissions to access one of the keys used as arguments');
  });
});
