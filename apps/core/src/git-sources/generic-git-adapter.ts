import { isIP } from 'node:net';

import type { GitRepositorySourceInput } from './types.js';

export function createGenericGitSource(input: {
  repositoryUrl: string;
  branch: string;
  commitSha: string;
}): GitRepositorySourceInput {
  validateGitUrl(input.repositoryUrl);
  return {
    sourceKind: 'generic_git',
    repositoryUrl: input.repositoryUrl,
    repositoryOwner: null,
    repositoryName: null,
    branch: input.branch,
    commitSha: input.commitSha,
  };
}

export function validateGitUrl(repositoryUrl: string): void {
  const parsed = parseGitUrl(repositoryUrl);

  if (parsed.hasCredentials) {
    throw new Error('repositoryUrl must not contain credentials');
  }

  if (isBlockedHost(parsed.hostname)) {
    throw new Error('repositoryUrl host is not allowed');
  }
}

function parseGitUrl(repositoryUrl: string): { hostname: string; hasCredentials: boolean } {
  if (repositoryUrl.startsWith('git@')) {
    const match = /^git@([^:\s]+):(.+)$/.exec(repositoryUrl);
    const rawHostname = match?.[1];
    const path = match?.[2];
    if (!rawHostname || !path?.trim()) {
      throw new Error('repositoryUrl must be a valid Git URL');
    }
    return { hostname: normalizeHostname(rawHostname), hasCredentials: false };
  }

  let parsed: URL;
  try {
    parsed = new URL(repositoryUrl);
  } catch {
    throw new Error('repositoryUrl must be a valid Git URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'ssh:') {
    throw new Error('repositoryUrl must use https, ssh, or git@');
  }

  if (!parsed.hostname) {
    throw new Error('repositoryUrl must be a valid Git URL');
  }

  return {
    hostname: normalizeHostname(parsed.hostname),
    hasCredentials: parsed.protocol === 'https:' ? Boolean(parsed.username || parsed.password) : Boolean(parsed.password),
  };
}

function normalizeHostname(hostname: string): string {
  let normalized = hostname.trim().toLowerCase();
  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1);
  }
  return normalized.replace(/\.$/, '');
}

function isBlockedHost(hostname: string): boolean {
  if (!hostname || /\s/.test(hostname) || hostname.includes('@')) return true;
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) return true;
  if (isNumericHostAlias(hostname)) return true;

  const ipVersion = isIP(hostname);
  if (ipVersion === 4) return isBlockedIpv4(hostname);
  if (ipVersion === 6) return isBlockedIpv6(hostname);

  return !hostname.includes('.');
}

function isNumericHostAlias(hostname: string): boolean {
  if (isIP(hostname)) return false;
  return /^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+))*$/i.test(hostname);
}

function isBlockedIpv4(hostname: string): boolean {
  const [first = 0, second = 0] = hostname.split('.').map((part) => Number.parseInt(part, 10));
  return (
    first === 0 ||
    first === 10 ||
    (first === 100 && second >= 64 && second <= 127) ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && (second === 0 || second === 2 || second === 168)) ||
    (first === 198 && (second === 18 || second === 19 || second === 51)) ||
    (first === 203 && second === 0) ||
    first >= 224
  );
}

function isBlockedIpv6(hostname: string): boolean {
  const mappedIpv4 = hostname.match(/(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mappedIpv4 && isIP(mappedIpv4) === 4) return isBlockedIpv4(mappedIpv4);
  if (hostname === '::' || hostname === '::1') return true;

  const firstHextet = Number.parseInt(hostname.split(':').find(Boolean) ?? '0', 16);
  return (
    (firstHextet & 0xfe00) === 0xfc00 ||
    (firstHextet & 0xffc0) === 0xfe80 ||
    (firstHextet & 0xff00) === 0xff00
  );
}
