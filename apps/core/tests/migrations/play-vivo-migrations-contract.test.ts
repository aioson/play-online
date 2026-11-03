import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline das migrations do play-vivo (0027 a 0030). Os três conjuntos
// — `migrations/` (default MySQL), `migrations-mysql/` (gêmeo do deploy MySQL)
// e `migrations-postgresql/` — andam juntos, como em
// `banco-do-app-migrations-contract.test.ts`. As migrations seguintes da
// feature entram em PLAY_VIVO_MIGRATIONS quando a fase delas chegar; que elas
// APLICAM num banco limpo é o `harness-migrate-fresh.mjs`.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const SETS = ['migrations', 'migrations-mysql', 'migrations-postgresql'] as const;
const ENGINE = '0027_background_engine';
const LIMITS = '0028_app_background_limits';
const WORKERS = '0029_background_workers';
const QUEUES = '0030_background_queues';
const PLAY_VIVO_MIGRATIONS = [ENGINE, LIMITS, WORKERS, QUEUES];

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

/** Só o DDL: as linhas `--` explicam a mudança (inclusive o SQL reverso). */
function statements(set: string, name: string): string {
  return read(set, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
}

function auditValues(sql: string): string[] {
  const body = /MODIFY COLUMN `action` ENUM\(([^)]*)\)/.exec(sql)?.[1] ?? '';
  return [...body.matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1] as string);
}

describe('play-vivo migrations', () => {
  it('ship in all three migration sets, the MySQL twin byte-identical', () => {
    for (const name of PLAY_VIVO_MIGRATIONS) {
      for (const set of SETS) {
        expect(existsSync(join(prismaRoot, set, name, 'migration.sql')), `${set}/${name} is missing`).toBe(true);
      }
      expect(read('migrations-mysql', name), name).toBe(read('migrations', name));
    }
  });

  it('are additive only — the reverse SQL lives in the header comments, never in the DDL', () => {
    for (const name of PLAY_VIVO_MIGRATIONS) {
      expect(read('migrations', name), name).toMatch(/-- Reverse \(manual\):/);
      expect(read('migrations-postgresql', name), name).toMatch(/-- Reverse \(manual\):/);
      for (const set of ['migrations', 'migrations-postgresql']) {
        const sql = statements(set, name).toUpperCase();
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bTRUNCATE\b/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bDELETE\s+FROM/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bUPDATE\s+[`"]/);
      }
    }
  });
});

describe('play-vivo migration 0027_background_engine', () => {
  it('creates the three tables in both dialects', () => {
    for (const table of ['background_schedules', 'background_runs', 'heartbeat_beats']) {
      expect(statements('migrations', ENGINE)).toContain(`CREATE TABLE \`${table}\``);
      expect(statements('migrations-postgresql', ENGINE)).toContain(`CREATE TABLE "${table}"`);
    }
  });

  it('AC-pv-08 / AC-pv-14 (RULE-pv-11): dedup_key is unique, so one occurrence never becomes two runs', () => {
    expect(statements('migrations', ENGINE)).toMatch(/UNIQUE INDEX `background_runs_dedup_key_key`\(`dedup_key`\)/);
    expect(statements('migrations-postgresql', ENGINE)).toMatch(
      /CREATE UNIQUE INDEX "background_runs_dedup_key_key" ON "background_runs"\("dedup_key"\)/,
    );
    expect(statements('migrations', ENGINE)).toMatch(/UNIQUE INDEX `background_schedules_schedule_key_key`\(`schedule_key`\)/);
  });

  it('AC-pv-08: a run records status, start, duration, attempt and output', () => {
    for (const sql of [statements('migrations', ENGINE), statements('migrations-postgresql', ENGINE)]) {
      for (const column of [
        'status',
        'started_at',
        'finished_at',
        'duration_ms',
        'attempt',
        'next_attempt_at',
        'failure_reason',
        'output',
        'output_truncated',
        'scheduled_for',
        'triggered_by',
      ]) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
    }
  });

  it('schedules cascade with the app; runs keep the history with SET NULL', () => {
    const mysql = statements('migrations', ENGINE);
    const postgres = statements('migrations-postgresql', ENGINE);
    expect(mysql).toMatch(/`background_schedules_app_id_fkey` FOREIGN KEY \(`app_id`\) REFERENCES `apps`\(`id`\) ON DELETE CASCADE/);
    expect(mysql).toMatch(/`background_runs_app_id_fkey` FOREIGN KEY \(`app_id`\) REFERENCES `apps`\(`id`\) ON DELETE SET NULL/);
    expect(mysql).toMatch(
      /`background_runs_schedule_id_fkey` FOREIGN KEY \(`schedule_id`\) REFERENCES `background_schedules`\(`id`\) ON DELETE SET NULL/,
    );
    expect(postgres).toMatch(/"background_schedules_app_id_fkey" FOREIGN KEY \("app_id"\) REFERENCES "apps"\("id"\) ON DELETE CASCADE/);
    expect(postgres).toMatch(/"background_runs_app_id_fkey" FOREIGN KEY \("app_id"\) REFERENCES "apps"\("id"\) ON DELETE SET NULL/);
    expect(postgres).toMatch(
      /"background_runs_schedule_id_fkey" FOREIGN KEY \("schedule_id"\) REFERENCES "background_schedules"\("id"\) ON DELETE SET NULL/,
    );
    expect(mysql).toMatch(/`app_slug` VARCHAR\(64\) NULL/);
  });

  it('AC-pv-45: adds background_owner_action in both dialects and keeps every audit value 0026 had', () => {
    const previous = auditValues(read('migrations', '0026_app_databases'));
    const current = auditValues(read('migrations', ENGINE));
    expect(previous.length).toBeGreaterThan(50);
    expect(current).toEqual([...previous, 'background_owner_action']);
    expect(read('migrations-postgresql', ENGINE)).toMatch(
      /ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'background_owner_action'/,
    );
  });

  it('both schemas declare what the migration creates', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    for (const source of [schema, postgresSchema]) {
      expect(source).toMatch(/^\s+background_owner_action$/m);
      expect(source).toContain('@@map("background_schedules")');
      expect(source).toContain('@@map("background_runs")');
      expect(source).toContain('@@map("heartbeat_beats")');
      expect(source).toMatch(/dedupKey\s+String\?\s+@unique @map\("dedup_key"\)/);
    }
    expect(postgresSchema).toMatch(/provider = "postgresql"/);
  });
});

describe('play-vivo migration 0028_app_background_limits', () => {
  const COLUMNS = [
    ['bg_max_schedules', 10],
    ['bg_min_interval_minutes', 1],
    ['bg_max_concurrent_runs', 2],
  ] as const;

  it('AC-pv-40 / AC-pv-41: adds the three limits to apps with their defaults in both dialects', () => {
    const mysql = statements('migrations', LIMITS);
    const postgres = statements('migrations-postgresql', LIMITS);
    expect(mysql).toContain('ALTER TABLE `apps`');
    for (const [column, fallback] of COLUMNS) {
      expect(mysql, column).toContain(`ADD COLUMN \`${column}\` INTEGER NOT NULL DEFAULT ${fallback}`);
      expect(postgres, column).toContain(`ALTER TABLE "apps" ADD COLUMN "${column}" INTEGER NOT NULL DEFAULT ${fallback};`);
    }
  });

  it('touches no audit value — the limits edit audits with what 0027 already added', () => {
    expect(statements('migrations', LIMITS)).not.toMatch(/MODIFY COLUMN/);
    expect(statements('migrations-postgresql', LIMITS)).not.toMatch(/ALTER TYPE/);
  });

  it('both schemas declare the three limits with the same defaults', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    for (const source of [schema, postgresSchema]) {
      expect(source).toMatch(/bgMaxSchedules\s+Int\s+@default\(10\) @map\("bg_max_schedules"\)/);
      expect(source).toMatch(/bgMinIntervalMinutes\s+Int\s+@default\(1\) @map\("bg_min_interval_minutes"\)/);
      expect(source).toMatch(/bgMaxConcurrentRuns\s+Int\s+@default\(2\) @map\("bg_max_concurrent_runs"\)/);
    }
  });
});

describe('play-vivo migration 0029_background_workers', () => {
  it('AC-pv-37 / AC-pv-38: creates background_workers with desired state, state and reason in both dialects', () => {
    const mysql = statements('migrations', WORKERS);
    const postgres = statements('migrations-postgresql', WORKERS);
    expect(mysql).toContain('CREATE TABLE `background_workers`');
    expect(postgres).toContain('CREATE TABLE "background_workers"');
    for (const column of ['app_id', 'name', 'command', 'memory', 'desired_state', 'state', 'state_reason']) {
      expect(mysql, column).toContain('`' + column + '`');
      expect(postgres, column).toContain('"' + column + '"');
    }
    expect(mysql).toContain("`desired_state` VARCHAR(16) NOT NULL DEFAULT 'running'");
    expect(postgres).toContain(`"desired_state" VARCHAR(16) NOT NULL DEFAULT 'running'`);
  });

  it('AC-pv-26: one row per declared name per app, and the workers go with the app (Cascade)', () => {
    const mysql = statements('migrations', WORKERS);
    const postgres = statements('migrations-postgresql', WORKERS);
    expect(mysql).toContain('UNIQUE INDEX `background_workers_app_id_name_key`(`app_id`, `name`)');
    expect(postgres).toContain(
      'CREATE UNIQUE INDEX "background_workers_app_id_name_key" ON "background_workers"("app_id", "name");',
    );
    expect(mysql).toMatch(/FOREIGN KEY \(`app_id`\) REFERENCES `apps`\(`id`\) ON DELETE CASCADE/);
    expect(postgres).toMatch(/FOREIGN KEY \("app_id"\) REFERENCES "apps"\("id"\) ON DELETE CASCADE/);
  });

  it('touches no audit value — crash_loop_triggered and background_owner_action already exist', () => {
    expect(statements('migrations', WORKERS)).not.toMatch(/MODIFY COLUMN/);
    expect(statements('migrations-postgresql', WORKERS)).not.toMatch(/ALTER TYPE/);
  });

  it('both schemas declare the BackgroundWorker model mapped to the table', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    for (const source of [schema, postgresSchema]) {
      const model = /model BackgroundWorker \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
      expect(model).toContain('@@map("background_workers")');
      expect(model).toContain('@@unique([appId, name])');
      expect(model).toMatch(/desiredState\s+String\s+@default\("running"\) @map\("desired_state"\)/);
      expect(model).toContain('onDelete: Cascade');
      expect(source).toMatch(/backgroundWorkers\s+BackgroundWorker\[\]/);
    }
  });
});

describe('play-vivo migration 0030_background_queues', () => {
  it('AC-pv-33 / AC-pv-35: creates the queue and item tables with consumer, pause, status, attempts and lease in both dialects', () => {
    const mysql = statements('migrations', QUEUES);
    const postgres = statements('migrations-postgresql', QUEUES);
    for (const table of ['background_queues', 'background_queue_items']) {
      expect(mysql).toContain('CREATE TABLE `' + table + '`');
      expect(postgres).toContain('CREATE TABLE "' + table + '"');
    }
    for (const column of [
      'consumer_kind',
      'consumer_target',
      'paused',
      'payload',
      'status',
      'attempts',
      'next_attempt_at',
      'lease_token',
      'lease_expires_at',
      'last_error',
      'failed_at',
    ]) {
      expect(mysql, column).toContain('`' + column + '`');
      expect(postgres, column).toContain('"' + column + '"');
    }
    // 256 KiB payloads (IF-pv-10) do not fit MySQL TEXT.
    expect(mysql).toContain('`payload` MEDIUMTEXT NOT NULL');
    expect(mysql).toContain("`status` VARCHAR(16) NOT NULL DEFAULT 'waiting'");
    expect(postgres).toContain(`"status" VARCHAR(16) NOT NULL DEFAULT 'waiting'`);
  });

  it('indexes (queue_id, status, next_attempt_at) for delivery and claim', () => {
    expect(statements('migrations', QUEUES)).toContain(
      'INDEX `background_queue_items_queue_id_status_next_attempt_at_idx`(`queue_id`, `status`, `next_attempt_at`)',
    );
    expect(statements('migrations-postgresql', QUEUES)).toContain(
      'CREATE INDEX "background_queue_items_queue_id_status_next_attempt_at_idx" ON "background_queue_items"("queue_id", "status", "next_attempt_at");',
    );
  });

  it('AC-pv-26: one queue per declared name per app; queues and items go with the app (Cascade)', () => {
    const mysql = statements('migrations', QUEUES);
    const postgres = statements('migrations-postgresql', QUEUES);
    expect(mysql).toContain('UNIQUE INDEX `background_queues_app_id_name_key`(`app_id`, `name`)');
    expect(postgres).toContain(
      'CREATE UNIQUE INDEX "background_queues_app_id_name_key" ON "background_queues"("app_id", "name");',
    );
    expect(mysql.match(/REFERENCES `apps`\(`id`\) ON DELETE CASCADE/g)).toHaveLength(2);
    expect(postgres.match(/REFERENCES "apps"\("id"\) ON DELETE CASCADE/g)).toHaveLength(2);
    expect(mysql).toMatch(/FOREIGN KEY \(`queue_id`\) REFERENCES `background_queues`\(`id`\) ON DELETE CASCADE/);
    expect(postgres).toMatch(/FOREIGN KEY \("queue_id"\) REFERENCES "background_queues"\("id"\) ON DELETE CASCADE/);
  });

  it('touches no audit value — background_owner_action already exists', () => {
    expect(statements('migrations', QUEUES)).not.toMatch(/MODIFY COLUMN/);
    expect(statements('migrations-postgresql', QUEUES)).not.toMatch(/ALTER TYPE/);
  });

  it('both schemas declare BackgroundQueue and BackgroundQueueItem mapped to the tables', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    // schema.prisma generates the Postgres schema (provider swap only), so a
    // MySQL-only type there breaks Postgres (P1012, QA r1). The 256 KiB room
    // comes from the MySQL migration's MEDIUMTEXT instead.
    expect(schema).toMatch(/payload\s+String\s+@db\.Text/);
    expect(postgresSchema).toMatch(/payload\s+String\s+@db\.Text/);
    expect(statements('migrations', QUEUES)).toContain('`payload` MEDIUMTEXT NOT NULL');
    expect(statements('migrations-postgresql', QUEUES)).toContain('"payload" TEXT NOT NULL');
    for (const source of [schema, postgresSchema]) {
      const item = /model BackgroundQueueItem \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
      expect(item).not.toMatch(/@db\.(MediumText|LongText|TinyText)/);
    }
    for (const source of [schema, postgresSchema]) {
      const queue = /model BackgroundQueue \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
      expect(queue).toContain('@@map("background_queues")');
      expect(queue).toContain('@@unique([appId, name])');
      expect(queue).toContain('onDelete: Cascade');
      const item = /model BackgroundQueueItem \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
      expect(item).toContain('@@map("background_queue_items")');
      expect(item).toContain('@@index([queueId, status, nextAttemptAt])');
      expect(source).toMatch(/backgroundQueues\s+BackgroundQueue\[\]/);
      expect(source).toMatch(/backgroundQueueItems\s+BackgroundQueueItem\[\]/);
    }
  });
});
