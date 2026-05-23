import { X509Certificate } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CaddyCertificate } from './admin-client.js';

// Caddy on-disk certificate store reader (C-02 fix, slice 26).
//
// Why this exists: `HttpCaddyAdminClient.listCertificates()` hits
// `/config/apps/tls/certificates`, which returns **config-shape data**
// (cert sources / automation policies), not live cert metadata. We
// discovered this during QA Gate D round 1; documented in
// docs/installation.md § Cert detection.
//
// Caddy persists every issued cert under:
//   <stateDir>/certificates/<acme-ca-folder>/<hostname>/<hostname>.crt
//   <stateDir>/certificates/<acme-ca-folder>/<hostname>/<hostname>.json
//
// The .crt is X509 PEM — we parse it via Node's X509Certificate so the
// `notAfter` field is the real cert expiry, not config data. The .json
// sibling carries issuer URL info but we don't depend on it (varies by
// certmagic version).
//
// Default stateDir on a stock Caddy install: /var/lib/caddy/.local/share/caddy
// (install.sh writes CADDY_STATE_DIR there).
//
// Defensive: a single bad cert never aborts the walk — try/catch per file.

/**
 * Walk `<stateDir>/certificates/` and return live cert metadata for every
 * cert Caddy has persisted. Returns empty array when stateDir is unset,
 * absent, or empty.
 */
export async function listCertificatesFromState(
  stateDir: string,
): Promise<CaddyCertificate[]> {
  if (!stateDir) return [];
  const certsRoot = join(stateDir, 'certificates');
  let caDirs: string[];
  try {
    caDirs = await readdir(certsRoot);
  } catch {
    return [];
  }

  const out: CaddyCertificate[] = [];
  for (const ca of caDirs) {
    const caDir = join(certsRoot, ca);
    let hostnameDirs: string[];
    try {
      hostnameDirs = await readdir(caDir);
    } catch {
      continue;
    }
    for (const hostname of hostnameDirs) {
      const crtPath = join(caDir, hostname, `${hostname}.crt`);
      const cert = await parseCertFile(crtPath, hostname, ca);
      if (cert) out.push(cert);
    }
  }
  return out;
}

async function parseCertFile(
  crtPath: string,
  fallbackHostname: string,
  caFolder: string,
): Promise<CaddyCertificate | null> {
  let pem: string;
  try {
    pem = await readFile(crtPath, 'utf8');
  } catch {
    return null;
  }

  let x509: X509Certificate;
  try {
    x509 = new X509Certificate(pem);
  } catch {
    return null;
  }

  const subjects = parseSans(x509.subjectAltName) ?? [fallbackHostname];
  const notAfter = new Date(x509.validTo);
  if (Number.isNaN(notAfter.getTime())) return null;

  const issuer = parseIssuerCN(x509.issuer) ?? friendlyCaName(caFolder);
  return issuer !== null
    ? { subjects, notAfter, issuer }
    : { subjects, notAfter };
}

/**
 * Parse the SubjectAltName field of an X.509 cert into a flat list of DNS
 * names. Format from Node's X509Certificate.subjectAltName:
 *   "DNS:demo.example.com, DNS:www.example.com"
 * Returns null when no DNS entries are present.
 */
export function parseSans(altName: string | undefined): string[] | null {
  if (!altName) return null;
  const sans: string[] = [];
  for (const part of altName.split(',')) {
    const trimmed = part.trim();
    if (trimmed.startsWith('DNS:')) sans.push(trimmed.slice(4));
  }
  return sans.length > 0 ? sans : null;
}

/**
 * Pull a friendly issuer label out of the X.509 issuer DN string.
 * X509Certificate.issuer format varies by node version:
 *   - "C=US\nO=Let's Encrypt\nCN=R3"  (newline-separated, modern)
 *   - "C=US, O=Let's Encrypt, CN=R3"  (comma-separated, legacy)
 * We try CN first (most specific), fall back to O.
 */
export function parseIssuerCN(issuer: string): string | null {
  const cn = issuer.match(/CN=([^\n\r,]+)/);
  if (cn) return cn[1]!.trim();
  const org = issuer.match(/O=([^\n\r,]+)/);
  if (org) return org[1]!.trim();
  return null;
}

/**
 * Map Caddy's storage folder name (`acme-v02.api.letsencrypt.org-directory`)
 * to a readable issuer label when the cert's own issuer field is empty.
 * Best-effort — never throws.
 */
function friendlyCaName(folder: string): string | null {
  if (folder.includes('letsencrypt') && folder.includes('staging')) {
    return 'lets-encrypt-staging';
  }
  if (folder.includes('letsencrypt')) return 'lets-encrypt';
  return folder || null;
}
