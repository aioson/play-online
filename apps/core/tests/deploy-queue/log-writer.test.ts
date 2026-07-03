import { describe, expect, it, vi } from 'vitest';

import { DeploymentLogWriter, redactDeploymentLogMessage } from '../../src/deploy-queue/log-writer.js';

describe('redactDeploymentLogMessage', () => {
  it('redacts credentials embedded in repository URLs', () => {
    expect(
      redactDeploymentLogMessage('cloning https://ghp_abcdefghijklmnopqrstuvwxyz@github.com/acme/demo.git'),
    ).toBe('cloning https://[redacted]@github.com/acme/demo.git');
  });

  it('redacts common token, secret and password formats', () => {
    const message = [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
      'DATABASE_URL=mysql://user:pass@db.internal/app',
      'OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz',
      'url=https://example.test/hook?access_token=abc123&safe=1',
    ].join('\n');

    const redacted = redactDeploymentLogMessage(message);

    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('user:pass');
    expect(redacted).not.toContain('sk-abcdefghijklmnopqrstuvwxyz');
    expect(redacted).not.toContain('access_token=abc123');
    expect(redacted).toContain('Authorization: [redacted]');
    expect(redacted).toContain('mysql://[redacted]@db.internal/app');
    expect(redacted).toContain('OPENAI_API_KEY=[redacted]');
    expect(redacted).toContain('access_token=[redacted]');
  });
});

describe('DeploymentLogWriter', () => {
  it('redacts messages before persisting log lines (AC-dip-010)', async () => {
    const create = vi.fn(async (input) => input);
    const writer = new DeploymentLogWriter(42n, { create });

    await writer.stdout('token=ghp_abcdefghijklmnopqrstuvwxyz build complete');

    expect(create).toHaveBeenCalledWith({
      deploymentJobId: 42n,
      sequence: 1,
      stream: 'stdout',
      message: 'token=[redacted] build complete',
    });
  });
});
