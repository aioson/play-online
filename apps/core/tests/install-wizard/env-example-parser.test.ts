import { describe, expect, it } from 'vitest';

import { parseEnvExample } from '../../src/install-wizard/env-example-parser.js';

describe('parseEnvExample', () => {
  it('parses simple KEY=value lines', () => {
    const result = parseEnvExample('PORT=3000\nHOST=0.0.0.0\n');
    expect(result.fields).toHaveLength(2);
    expect(result.fields[0]).toMatchObject({ key: 'PORT', defaultValue: '3000' });
    expect(result.fields[1]).toMatchObject({ key: 'HOST', defaultValue: '0.0.0.0' });
  });

  it('extracts sections from === delimiters', () => {
    const raw = [
      '# === Database ===',
      'DATABASE_URL=mysql://localhost/db',
      '',
      '# === API Keys ===',
      'API_KEY=changeme',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.sections).toEqual(['Database', 'API Keys']);
    expect(result.fields[0]!.section).toBe('Database');
    expect(result.fields[1]!.section).toBe('API Keys');
  });

  it('marks SECRET fields from comment annotation', () => {
    const raw = [
      '# SECRET',
      'STRIPE_KEY=sk_test_xxx',
      '# Not a secret',
      'LOG_LEVEL=info',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.isSecret).toBe(true);
    expect(result.fields[1]!.isSecret).toBe(false);
  });

  it('marks required fields from comment annotation', () => {
    const raw = [
      '# required — the app will not start without this',
      'DATABASE_URL=',
      '# optional fallback',
      'CACHE_TTL=300',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.isRequired).toBe(true);
    expect(result.fields[1]!.isRequired).toBe(false);
  });

  it('captures description from preceding comment lines', () => {
    const raw = [
      '# The main connection string for the database',
      'DATABASE_URL=mysql://localhost/db',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.description).toBe('The main connection string for the database');
  });

  it('joins multi-line comments into single description', () => {
    const raw = [
      '# First line of description',
      '# Second line continues',
      'MY_KEY=value',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.description).toBe(
      'First line of description Second line continues',
    );
  });

  it('handles empty value (KEY=)', () => {
    const result = parseEnvExample('EMPTY_KEY=\n');
    expect(result.fields[0]).toMatchObject({ key: 'EMPTY_KEY', defaultValue: '' });
  });

  it('skips blank lines and bare # lines', () => {
    const raw = '\n#\n\nPORT=3000\n';
    const result = parseEnvExample(raw);
    expect(result.fields).toHaveLength(1);
  });

  it('skips unparseable lines', () => {
    const raw = 'this is not a valid env line\nPORT=3000\n';
    const result = parseEnvExample(raw);
    expect(result.fields).toHaveLength(1);
    expect(result.fields[0]!.key).toBe('PORT');
  });

  it('resets pending comments after unparseable line', () => {
    const raw = [
      '# SECRET',
      'not a key value',
      'PORT=3000',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.isSecret).toBe(false);
    expect(result.fields[0]!.description).toBeNull();
  });

  it('handles combined SECRET + required in one comment block', () => {
    const raw = [
      '# SECRET',
      '# required — do not leave empty',
      'JWT_SECRET=',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.fields[0]!.isSecret).toBe(true);
    expect(result.fields[0]!.isRequired).toBe(true);
    expect(result.fields[0]!.description).toBe('SECRET required — do not leave empty');
  });

  it('fields before any section have null section', () => {
    const raw = 'EARLY=1\n# === Later ===\nLATE=2\n';
    const result = parseEnvExample(raw);
    expect(result.fields[0]!.section).toBeNull();
    expect(result.fields[1]!.section).toBe('Later');
  });

  it('does not duplicate section names', () => {
    const raw = [
      '# === DB ===',
      'A=1',
      '# === DB ===',
      'B=2',
    ].join('\n');

    const result = parseEnvExample(raw);
    expect(result.sections).toEqual(['DB']);
  });
});
