import { describe, expect, it } from 'vitest';
import { describeResult } from './describe-result.js';

// QA-FINDING-06 regression. The four gated E2E tests (C2 cli-install, C3
// caddy-bind ×2, C4 caddy-fallback) all assert `expect(result.ok, <message>)`
// on payloads carrying a Prisma bigint. Before this helper the message threw
// on the success path, so the tests could not pass in any environment while
// the harness contract still reported C2/C4 as green.
describe('describeResult', () => {
  it('serializes a bigint-carrying success payload instead of throwing', () => {
    const installSuccess = {
      ok: true,
      appId: 42n,
      slug: 'demo',
      port: 3300,
    };
    expect(() => JSON.stringify(installSuccess)).toThrow(TypeError);
    expect(describeResult(installSuccess)).toBe(
      '{"ok":true,"appId":"42n","slug":"demo","port":3300}',
    );
  });

  it('serializes a nested bigint (BindResult.appDomainId shape)', () => {
    const bindSuccess = {
      ok: true,
      appDomainId: 7n,
      caddyRouteId: 'play-online-demo-abc123def456',
      certStatus: 'pending',
    };
    expect(describeResult(bindSuccess)).toContain('"appDomainId":"7n"');
  });

  it('keeps ordinary failure payloads readable', () => {
    const failure = { ok: false, reason: 'hostname_taken', errorMessage: 'taken' };
    expect(describeResult(failure)).toBe(
      '{"ok":false,"reason":"hostname_taken","errorMessage":"taken"}',
    );
  });

  it('degrades to a marker instead of throwing on a circular payload', () => {
    const circular: Record<string, unknown> = { ok: true };
    circular.self = circular;
    expect(describeResult(circular)).toContain('<unserializable result:');
  });

  it('renders undefined without returning undefined', () => {
    expect(describeResult(undefined)).toBe('undefined');
  });
});
