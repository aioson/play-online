import { join } from 'node:path';

import type { AuditLogger } from '../audit/index.js';
import { appResourceNames } from '../docker/app-engine.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import { parseUrl } from '../sql-workbench/connection-resolver.js';
import type { CatalogRef, DatabaseCatalog } from '../sql-workbench/database-catalog.js';
import { WorkbenchUsers } from '../sql-workbench/workbench-users.js';
import type { ContainerDatabase, ContainerDatabaseRef } from './container-database.js';
import type { ContainerWorkbenchUsers } from './container-workbench-users.js';

type AppRef = Extract<CatalogRef, { kind: 'app_container' }>;
export function credentialDetails(ref: ContainerDatabaseRef) {
  const legacyMysql = ref.engine === 'mysql' && !ref.adminUsername;
  return {
    workbenchUser: legacyMysql ? ref.username : WorkbenchUsers.usernameFor(`app:${ref.appId}`, ref.databaseName),
    legacyMysql,
    administrator: ref.engine === 'postgresql' && !ref.adminUsername,
  };
}

export async function readContainerLogin(ref: Omit<ContainerDatabaseRef, 'appId'> & { installDir: string }) {
  const file = await readEnvFile(join(ref.installDir, '.env'));
  const url = file?.values.DATABASE_URL ?? '';
  const parsed = parseUrl(url);
  if (!url.startsWith(ref.engine + '://') || !parsed?.password || parsed.user !== ref.username
    || parsed.user === ref.adminUsername || parsed.host !== appResourceNames(ref.slug).database
    || parsed.port !== (ref.engine === 'mysql' ? 3306 : 5432) || parsed.database !== ref.databaseName) {
    throw new Error('credential_invalid');
  }
  return parsed;
}

export class AppCredential {
  constructor(
    private readonly catalog: Pick<DatabaseCatalog, 'find'>,
    private readonly containers: Pick<ContainerDatabase, 'locate'>,
    private readonly users: Pick<ContainerWorkbenchUsers, 'rotate'>,
    private readonly audit: Pick<AuditLogger, 'log'>,
  ) {}

  private async database(key: string): Promise<AppRef> {
    const entry = await this.catalog.find(key);
    if (entry?.ref.kind !== 'app_container') throw new Error('database_not_found');
    return entry.ref;
  }

  private record(ref: AppRef, actorUserId: string, action: 'db_credential_reveal' | 'db_workbench_password_rotate', result: 'success' | 'fail') {
    this.audit.log({ appId: ref.appId, appSlug: ref.slug, action, result, actorUserId, metadata: { database: ref.databaseName, source: 'panel' } });
  }

  async denied(key: string, actor: string, operation: 'reveal' | 'rotate') {
    this.record(await this.database(key), actor, operation === 'reveal' ? 'db_credential_reveal' : 'db_workbench_password_rotate', 'fail');
  }

  async reveal(key: string, actor: string) {
    const ref = await this.database(key);
    try {
      const parsed = await readContainerLogin(ref);
      this.record(ref, actor, 'db_credential_reveal', 'success');
      return { user: parsed.user, password: parsed.password, database: parsed.database, administrator: credentialDetails(ref).administrator };
    } catch {
      this.record(ref, actor, 'db_credential_reveal', 'fail');
      throw new Error('credential_invalid');
    }
  }

  async rotate(key: string, actor: string) {
    const ref = await this.database(key);
    try {
      if (credentialDetails(ref).legacyMysql) throw new Error('legacy_mysql');
      const location = await this.containers.locate(ref);
      if (location.state !== 'running') throw new Error('database_unavailable');
      const credentialId = await this.users.rotate(ref, location.id);
      this.record(ref, actor, 'db_workbench_password_rotate', 'success');
      return { credential_id: credentialId };
    } catch {
      this.record(ref, actor, 'db_workbench_password_rotate', 'fail');
      throw new Error(credentialDetails(ref).legacyMysql ? 'legacy_mysql' : 'rotation_failed');
    }
  }
}
