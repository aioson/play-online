import { isIPv4 } from 'node:net';

import { appResourceNames, isNoSuchObject } from '../docker/app-engine.js';
import type { DockerCommandRunner } from '../docker/types.js';

export type ContainerDatabaseEngine = 'postgresql' | 'mysql';

export interface ContainerDatabaseRef {
  appId: bigint;
  slug: string;
  engine: ContainerDatabaseEngine;
  databaseName: string;
  username: string;
  adminUsername?: string | null;
}

export interface ContainerDatabaseStatus {
  state: 'running' | 'stopped' | 'unreachable';
  version: string | null;
  sizeBytes: number | null;
}

export type ContainerDatabaseLocation =
  | { state: 'running'; id: string; name: string; address: string; port: number }
  | { state: 'stopped' | 'unreachable' };

const PORTS = { postgresql: 5432, mysql: 3306 };
const METADATA_TIMEOUT = 3_000;
const METADATA_COMMAND = {
  postgresql: `exec psql -X -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT current_setting('server_version'), pg_database_size(current_database())"`,
  mysql: `MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -NB --protocol=socket -u "$MYSQL_USER" "$MYSQL_DATABASE" -e 'SELECT VERSION(), COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'`,
};

export class ContainerDatabase {
  constructor(private readonly docker: DockerCommandRunner) {}

  async locate(database: ContainerDatabaseRef): Promise<ContainerDatabaseLocation> {
    const names = appResourceNames(database.slug);
    const format = '{{.Id}} {{.State.Status}} {{index .Config.Labels "aioson.app"}} {{index .Config.Labels "aioson.role"}} {{index .Config.Labels "aioson.database"}} {{json .NetworkSettings.Networks}}';
    try {
      const result = await this.docker.run(['container', 'inspect', '--format', format, names.database], { timeoutMs: METADATA_TIMEOUT });
      const [, id, status, app, role, engine, networks] = /^(\S+) (\S+) (\S*) (\S*) (\S*) (.+)$/.exec(result.stdout.trim()) ?? [];
      if (!id || app !== database.slug || role !== 'database' || engine !== database.engine) return { state: 'unreachable' };
      if (status !== 'running') return { state: 'stopped' };
      const address: unknown = JSON.parse(networks!)[names.network]?.IPAddress;
      if (typeof address !== 'string' || !isIPv4(address)) return { state: 'unreachable' };
      return { state: 'running', id, name: names.database, address, port: PORTS[database.engine] };
    } catch (error) {
      return { state: isNoSuchObject(error) ? 'stopped' : 'unreachable' };
    }
  }

  async metadata(database: ContainerDatabaseRef): Promise<ContainerDatabaseStatus> {
    const location = await this.locate(database);
    if (location.state !== 'running') return { state: location.state, version: null, sizeBytes: null };
    try {
      const { stdout } = await this.docker.run(['exec', location.id, 'sh', '-c', METADATA_COMMAND[database.engine]], { timeoutMs: METADATA_TIMEOUT });
      const [rawVersion, rawSize] = stdout.trim().split(database.engine === 'postgresql' ? '|' : '\t');
      const version = rawVersion?.match(/^\d+\.\d+(?:\.\d+)?/)?.[0] ?? null;
      const size = rawSize && /^\d+$/.test(rawSize) ? Number(rawSize) : NaN;
      return { state: 'running', version, sizeBytes: Number.isSafeInteger(size) ? size : null };
    } catch {
      return { state: 'running', version: null, sizeBytes: null };
    }
  }
}
