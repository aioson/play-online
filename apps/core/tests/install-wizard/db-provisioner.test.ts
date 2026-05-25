import { describe, expect, it, vi } from 'vitest';

import {
  DbProvisioner,
  toDbIdent,
  type SqlRunnerLike,
} from '../../src/install-wizard/db-provisioner.js';

function makeRunner(): SqlRunnerLike & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    execute: vi.fn(async (sql: string) => { calls.push(sql); }),
  };
}

describe('toDbIdent', () => {
  it('converts slug hyphens to underscores and prefixes', () => {
    expect(toDbIdent('my-app')).toBe('aioson_app_my_app');
    expect(toDbIdent('demo')).toBe('aioson_app_demo');
    expect(toDbIdent('long-slug-name')).toBe('aioson_app_long_slug_name');
  });
});

describe('DbProvisioner — MySQL', () => {
  it('provisions database, user, and grants', async () => {
    const runner = makeRunner();
    const prov = new DbProvisioner(runner, 'mysql', 'localhost');

    const result = await prov.provision('demo-app');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.databaseName).toBe('aioson_app_demo_app');
    expect(result.username).toBe('aioson_app_demo_app');
    expect(result.password).toHaveLength(24);
    expect(result.databaseUrl).toMatch(/^mysql:\/\/aioson_app_demo_app:.+@localhost\/aioson_app_demo_app$/);

    expect(runner.calls).toHaveLength(4);
    expect(runner.calls[0]).toContain('CREATE DATABASE');
    expect(runner.calls[1]).toContain('CREATE USER');
    expect(runner.calls[2]).toContain('GRANT ALL');
    expect(runner.calls[3]).toBe('FLUSH PRIVILEGES');
  });

  it('deprovisions database and user', async () => {
    const runner = makeRunner();
    const prov = new DbProvisioner(runner, 'mysql', 'localhost');

    const result = await prov.deprovision('demo-app');

    expect(result.ok).toBe(true);
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[0]).toContain('DROP DATABASE');
    expect(runner.calls[1]).toContain('DROP USER');
  });

  it('returns error when runner throws on provision', async () => {
    const runner: SqlRunnerLike = {
      execute: vi.fn(async () => { throw new Error('access denied'); }),
    };
    const prov = new DbProvisioner(runner, 'mysql', 'localhost');

    const result = await prov.provision('fail-app');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorMessage).toContain('access denied');
  });
});

describe('DbProvisioner — PostgreSQL', () => {
  it('provisions with PostgreSQL syntax', async () => {
    const runner = makeRunner();
    const prov = new DbProvisioner(runner, 'postgresql', 'localhost');

    const result = await prov.provision('pg-app');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.databaseUrl).toMatch(/^postgresql:\/\//);
    expect(runner.calls).toHaveLength(3);
    expect(runner.calls[0]).toContain('CREATE DATABASE');
    expect(runner.calls[1]).toContain('CREATE USER');
    expect(runner.calls[2]).toContain('GRANT ALL');
  });

  it('deprovisions with PostgreSQL syntax', async () => {
    const runner = makeRunner();
    const prov = new DbProvisioner(runner, 'postgresql', 'localhost');

    const result = await prov.deprovision('pg-app');

    expect(result.ok).toBe(true);
    expect(runner.calls[0]).toContain('DROP DATABASE IF EXISTS');
    expect(runner.calls[1]).toContain('DROP USER IF EXISTS');
  });

  it('returns error when deprovision fails', async () => {
    const runner: SqlRunnerLike = {
      execute: vi.fn(async () => { throw new Error('connection refused'); }),
    };
    const prov = new DbProvisioner(runner, 'postgresql', 'localhost');

    const result = await prov.deprovision('fail-app');

    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain('connection refused');
  });
});
