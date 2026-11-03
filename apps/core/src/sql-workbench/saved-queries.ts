import type { PrismaClient } from '@prisma/client';

import { sqlWithinLimit } from './result-limits.js';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13) — the workbench's
// library: the queries the owner runs every week, kept in the Play's own
// database for this installation. A name is required, at most 60 characters
// and unique without regard to case; the SQL stays within the 1 MB command
// limit. Opening a saved query never runs it — that is the panel's choice of
// what to do with it, and the workbench still classifies whatever runs.

export const SAVED_QUERY_NAME_MAX = 60;

export interface SavedQueryView {
  id: string;
  name: string;
  databaseKey: string;
  sql: string;
  updatedAt: string;
}

export class SavedQueryError extends Error {
  constructor(
    readonly reason: 'name_required' | 'name_too_long' | 'name_taken' | 'sql_required' | 'sql_too_large' | 'not_found',
    message: string,
  ) {
    super(message);
    this.name = 'SavedQueryError';
  }
}

export class SavedQueries {
  constructor(private readonly prisma: Pick<PrismaClient, 'savedQuery'>) {}

  async list(): Promise<SavedQueryView[]> {
    const rows = await this.prisma.savedQuery.findMany({ orderBy: { nameKey: 'asc' } });
    return rows.map(view);
  }

  async create(input: { name: string; databaseKey: string; sql: string; actorUserId: string }): Promise<SavedQueryView> {
    const name = validName(input.name);
    validSql(input.sql);
    try {
      return view(
        await this.prisma.savedQuery.create({
          data: { name, nameKey: name.toLowerCase(), databaseKey: input.databaseKey, sql: input.sql, createdBy: input.actorUserId },
        }),
      );
    } catch (err) {
      throw taken(err, name);
    }
  }

  /** "Atualizar <nome>": the SQL and the database a saved query keeps. */
  async update(input: { id: bigint; databaseKey: string; sql: string }): Promise<SavedQueryView> {
    validSql(input.sql);
    return this.change(input.id, { databaseKey: input.databaseKey, sql: input.sql });
  }

  async rename(input: { id: bigint; name: string }): Promise<SavedQueryView> {
    const name = validName(input.name);
    try {
      return await this.change(input.id, { name, nameKey: name.toLowerCase() });
    } catch (err) {
      throw taken(err, name);
    }
  }

  async remove(id: bigint): Promise<void> {
    const removed = await this.prisma.savedQuery.deleteMany({ where: { id } });
    if (removed.count === 0) throw new SavedQueryError('not_found', 'no saved query with that id');
  }

  private async change(id: bigint, data: { databaseKey?: string; sql?: string; name?: string; nameKey?: string }): Promise<SavedQueryView> {
    const exists = await this.prisma.savedQuery.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new SavedQueryError('not_found', 'no saved query with that id');
    return view(await this.prisma.savedQuery.update({ where: { id }, data }));
  }
}

function validName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new SavedQueryError('name_required', 'a saved query needs a name');
  if (name.length > SAVED_QUERY_NAME_MAX) throw new SavedQueryError('name_too_long', `the name has more than ${SAVED_QUERY_NAME_MAX} characters`);
  return name;
}

function validSql(sql: string): void {
  if (!sql.trim()) throw new SavedQueryError('sql_required', 'there is no SQL to save');
  if (!sqlWithinLimit(sql)) throw new SavedQueryError('sql_too_large', 'the SQL is larger than 1 MB');
}

function taken(err: unknown, name: string): unknown {
  return (err as { code?: unknown }).code === 'P2002' ? new SavedQueryError('name_taken', `a saved query named '${name}' already exists`) : err;
}

function view(row: { id: bigint; name: string; databaseKey: string; sql: string; updatedAt: Date }): SavedQueryView {
  return { id: row.id.toString(), name: row.name, databaseKey: row.databaseKey, sql: row.sql, updatedAt: row.updatedAt.toISOString() };
}
