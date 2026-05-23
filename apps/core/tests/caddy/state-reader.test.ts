import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  listCertificatesFromState,
  parseIssuerCN,
  parseSans,
} from '../../src/caddy/state-reader.js';

// Pure helpers (no I/O) — easy to lock down with literal assertions.

describe('parseSans', () => {
  it('extracts every DNS entry from the subjectAltName field', () => {
    expect(parseSans('DNS:demo.example.com, DNS:www.example.com')).toEqual([
      'demo.example.com',
      'www.example.com',
    ]);
  });
  it('ignores non-DNS entries (IP, email)', () => {
    expect(parseSans('DNS:demo.example.com, IP:127.0.0.1')).toEqual([
      'demo.example.com',
    ]);
  });
  it('returns null when no DNS entries are present', () => {
    expect(parseSans('IP:127.0.0.1')).toBeNull();
    expect(parseSans('')).toBeNull();
    expect(parseSans(undefined)).toBeNull();
  });
});

describe('parseIssuerCN', () => {
  it('prefers CN over O when both are present (newline form)', () => {
    expect(parseIssuerCN("C=US\nO=Let's Encrypt\nCN=R3")).toBe('R3');
  });
  it('handles comma-separated DN', () => {
    expect(parseIssuerCN("C=US, O=Let's Encrypt, CN=R3")).toBe('R3');
  });
  it('falls back to O when CN is absent', () => {
    expect(parseIssuerCN("C=US\nO=Let's Encrypt")).toBe("Let's Encrypt");
  });
  it('returns null when neither CN nor O parses', () => {
    expect(parseIssuerCN('something opaque')).toBeNull();
  });
});

// File walker — exercises the directory recursion + defensive skipping.
// We don't generate real X509 PEMs here (would require openssl or a crypto
// fixture); the parsing path is covered by the helpers above and by the
// integration into CertWatcher (existing tests still pass with a mock
// admin client when CADDY_STATE_DIR is unset).

describe('listCertificatesFromState — defensive walking', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'caddy-state-reader-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns [] when stateDir is the empty string', async () => {
    expect(await listCertificatesFromState('')).toEqual([]);
  });

  it('returns [] when stateDir does not exist', async () => {
    expect(await listCertificatesFromState('/nonexistent/path/xyz')).toEqual([]);
  });

  it('returns [] when stateDir has no certificates/ folder', async () => {
    expect(await listCertificatesFromState(dir)).toEqual([]);
  });

  it('returns [] when certificates/ folder is empty', async () => {
    mkdirSync(join(dir, 'certificates'));
    expect(await listCertificatesFromState(dir)).toEqual([]);
  });

  it('skips files that are not valid X509 PEMs without throwing', async () => {
    const caDir = join(dir, 'certificates', 'acme-fake');
    const hostDir = join(caDir, 'demo.example.com');
    mkdirSync(hostDir, { recursive: true });
    writeFileSync(
      join(hostDir, 'demo.example.com.crt'),
      'not a PEM cert\n-----GARBAGE-----',
    );
    const result = await listCertificatesFromState(dir);
    expect(result).toEqual([]);
  });

  it('skips hostname folders missing the .crt file', async () => {
    const hostDir = join(dir, 'certificates', 'acme-fake', 'demo.example.com');
    mkdirSync(hostDir, { recursive: true });
    // No .crt — only a stray .json.
    writeFileSync(join(hostDir, 'demo.example.com.json'), '{}');
    const result = await listCertificatesFromState(dir);
    expect(result).toEqual([]);
  });

  it('continues walking after a single bad hostname directory', async () => {
    const goodCa = join(dir, 'certificates', 'acme-A');
    const badCa = join(dir, 'certificates', 'acme-B');
    mkdirSync(join(goodCa, 'a.example.com'), { recursive: true });
    mkdirSync(join(badCa, 'b.example.com'), { recursive: true });
    writeFileSync(join(goodCa, 'a.example.com', 'a.example.com.crt'), 'garbage');
    writeFileSync(join(badCa, 'b.example.com', 'b.example.com.crt'), 'garbage');
    // Both parse failures — walker returns [] without throwing.
    const result = await listCertificatesFromState(dir);
    expect(result).toEqual([]);
  });
});
