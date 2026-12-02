import { describe, expect, it } from 'vitest';

import { SavedQueries } from '../../src/sql-workbench/saved-queries.js';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13) — the library: a
// required name of at most 60 characters, unique without regard to case;
// update keeps the name and replaces SQL and database; rename and remove.

interface Row {
  id: bigint;
  name: string;
  nameKey: string;
  databaseKey: string;
  sql: string;
  createdBy: string;
  updatedAt: Date;
}

function fakePrisma() {
  const rows: Row[] = [];
  let next = 1n;
  const unique = (nameKey: string, except?: bigint) => {
    if (rows.some((row) => row.nameKey === nameKey && row.id !== except)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  };
  return {
    rows,
    savedQuery: {
      findMany: async () => [...rows].sort((a, b) => a.nameKey.localeCompare(b.nameKey)),
      findUnique: async ({ where }: { where: { id: bigint } }) => rows.find((row) => row.id === where.id) ?? null,
      create: async ({ data }: { data: Omit<Row, 'id' | 'updatedAt'> }) => {
        unique(data.nameKey);
        const row = { id: next++, updatedAt: new Date(), ...data };
        rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<Row> }) => {
        if (data.nameKey) unique(data.nameKey, where.id);
        const row = rows.find((item) => item.id === where.id)!;
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      deleteMany: async ({ where }: { where: { id: bigint } }) => {
        const index = rows.findIndex((row) => row.id === where.id);
        if (index === -1) return { count: 0 };
        rows.splice(index, 1);
        return { count: 1 };
      },
    },
  };
}

const ACTOR = 'session:owner-1';

describe('saved queries (AC-bgr-13)', () => {
  it('AC-vad-09: saves and reopens a query against an app container key', async () => {
    const library = new SavedQueries(fakePrisma() as never);
    await library.create({ name: 'Shop orders', databaseKey: 'app:shop', sql: 'SELECT * FROM orders', actorUserId: ACTOR });
    expect(await library.list()).toEqual([expect.objectContaining({ databaseKey: 'app:shop', sql: 'SELECT * FROM orders' })]);
  });
  it('creates, lists, updates, renames and removes a specific query', async () => {
    const prisma = fakePrisma();
    const library = new SavedQueries(prisma as never);
    const contatos = await library.create({ name: '  Contatos sem telefone ', databaseKey: 'app:crm', sql: 'SELECT * FROM contatos WHERE telefone IS NULL', actorUserId: ACTOR });
    const vendas = await library.create({ name: 'Vendas do mês', databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR });
    expect(contatos.name).toBe('Contatos sem telefone');

    const updated = await library.update({ id: BigInt(vendas.id), databaseKey: 'container:71', sql: 'SELECT 2' });
    expect(updated).toMatchObject({ name: 'Vendas do mês', databaseKey: 'container:71', sql: 'SELECT 2' });
    expect(prisma.rows.find((row) => row.id === BigInt(contatos.id))!.sql).toBe('SELECT * FROM contatos WHERE telefone IS NULL');

    await library.rename({ id: BigInt(contatos.id), name: 'Sem telefone' });
    expect((await library.list()).map((item) => item.name)).toEqual(['Sem telefone', 'Vendas do mês']);

    await library.remove(BigInt(vendas.id));
    expect((await library.list()).map((item) => item.name)).toEqual(['Sem telefone']);
  });

  it('a name is required, at most 60 characters, and unique without regard to case', async () => {
    const library = new SavedQueries(fakePrisma() as never);
    await library.create({ name: 'Contatos', databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR });
    await expect(library.create({ name: '   ', databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR })).rejects.toMatchObject({ reason: 'name_required' });
    await expect(library.create({ name: 'x'.repeat(61), databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR })).rejects.toMatchObject({ reason: 'name_too_long' });
    await expect(library.create({ name: 'CONTATOS', databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR })).rejects.toMatchObject({ reason: 'name_taken' });
    const other = await library.create({ name: 'Outra', databaseKey: 'app:crm', sql: 'SELECT 1', actorUserId: ACTOR });
    await expect(library.rename({ id: BigInt(other.id), name: 'contatos' })).rejects.toMatchObject({ reason: 'name_taken' });
  });

  it('the SQL is required and within 1 MB; a missing query is not found', async () => {
    const library = new SavedQueries(fakePrisma() as never);
    await expect(library.create({ name: 'Vazia', databaseKey: 'app:crm', sql: '  ', actorUserId: ACTOR })).rejects.toMatchObject({ reason: 'sql_required' });
    await expect(library.create({ name: 'Grande', databaseKey: 'app:crm', sql: 'x'.repeat(1024 * 1024 + 1), actorUserId: ACTOR })).rejects.toMatchObject({ reason: 'sql_too_large' });
    await expect(library.remove(99n)).rejects.toMatchObject({ reason: 'not_found' });
    await expect(library.update({ id: 99n, databaseKey: 'app:crm', sql: 'SELECT 1' })).rejects.toMatchObject({ reason: 'not_found' });
  });

  it('an empty library is an empty list', async () => {
    expect(await new SavedQueries(fakePrisma() as never).list()).toEqual([]);
  });
});
