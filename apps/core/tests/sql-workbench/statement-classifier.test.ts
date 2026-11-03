import { describe, expect, it } from 'vitest';

import { ALWAYS_REFUSED, classifyStatement, tokenize } from '../../src/sql-workbench/statement-classifier.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (RULE-bgr-21, RULE-bgr-01, BR-bgr-10, BR-bgr-11,
// BR-bgr-24, AC-bgr-02, AC-bgr-07, AC-bgr-12, AC-bgr-46) — the classifier is
// the first of three locks: what it cannot place is refused, and a refusal
// never reaches a server.

const SYSTEM = systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' });
const my = (sql: string) => classifyStatement(sql, 'mysql', SYSTEM);
const pg = (sql: string) => classifyStatement(sql, 'postgresql', SYSTEM);

describe('reads (RULE-bgr-21, protected classes)', () => {
  it('AC-bgr-07: SELECT, WITH, SHOW, EXPLAIN and DESCRIBE are reads in both dialects', () => {
    for (const sql of ['SELECT * FROM contatos', 'with t as (select 1) select * from t', 'SHOW TABLES', 'EXPLAIN SELECT 1', 'DESCRIBE contatos', '(SELECT 1) UNION (SELECT 2)']) {
      expect(my(sql).class, sql).toBe('read');
    }
    for (const sql of ['SELECT * FROM public.notes', 'WITH t AS (SELECT 1) SELECT * FROM t', 'SHOW server_version', 'EXPLAIN SELECT 1', 'TABLE notes', 'VALUES (1)']) {
      expect(pg(sql).class, sql).toBe('read');
    }
  });

  it('a trailing semicolon, comments and whitespace do not make a second statement', () => {
    expect(my('SELECT 1;  -- done\n').class).toBe('read');
    expect(my('# note\nSELECT 1; /* trailing */').class).toBe('read');
    expect(pg('/* a /* nested */ comment */ SELECT 1;').class).toBe('read');
  });

  it('a semicolon, a keyword or a comment inside a string or identifier is data, not code', () => {
    expect(my("SELECT 'a;DROP TABLE t' AS x").class).toBe('read');
    expect(my("SELECT 'it\\'s; DELETE FROM t'").class).toBe('read');
    expect(my('SELECT `weird;name` FROM t').class).toBe('read');
    expect(pg("SELECT 'it''s; DELETE FROM t'").class).toBe('read');
    expect(pg('SELECT $$ ; DELETE FROM t $$').class).toBe('read');
    expect(pg('SELECT $body$ ; DROP TABLE t $body$').class).toBe('read');
    expect(pg("SELECT E'a\\'; DELETE FROM t'").class).toBe('read');
  });

  it('a Postgres backslash does not escape a standard string — what follows is a second statement', () => {
    expect(pg("SELECT 'a\\'; DELETE FROM t; --'").class).toBe('multiple');
  });
});

describe('writes and DDL (RULE-bgr-21, write classes)', () => {
  it('BR-bgr-10: INSERT, UPDATE, DELETE and REPLACE are writes with their target table and WHERE', () => {
    expect(my('UPDATE contatos SET nome = 1 WHERE id = 3')).toMatchObject({ class: 'write', word: 'UPDATE', table: { name: 'contatos' }, hasWhere: true });
    expect(my('DELETE FROM contatos')).toMatchObject({ class: 'write', word: 'DELETE', table: { name: 'contatos' }, hasWhere: false });
    expect(my('INSERT INTO `contatos` (nome) VALUES (1)')).toMatchObject({ class: 'write', table: { name: 'contatos' } });
    expect(my('REPLACE INTO contatos VALUES (1)').class).toBe('write');
    expect(pg('UPDATE public.notes SET done = true WHERE id IN (SELECT id FROM notes WHERE x)')).toMatchObject({
      class: 'write',
      table: { schema: 'public', name: 'notes' },
      hasWhere: true,
    });
    expect(pg('DELETE FROM notes WHERE id IN (SELECT 1)').hasWhere).toBe(true);
    expect(pg('UPDATE notes SET x = (SELECT 1 WHERE true)').hasWhere).toBe(false);
  });

  it('a WITH that modifies data is a write, not a read', () => {
    expect(pg('WITH gone AS (DELETE FROM notes RETURNING *) SELECT * FROM gone').class).toBe('write');
  });

  it('creating, altering or dropping a table, an index or a view, and TRUNCATE, are DDL', () => {
    expect(my('CREATE TABLE IF NOT EXISTS t (id int)')).toMatchObject({ class: 'ddl', word: 'CREATE TABLE', table: { name: 't' } });
    expect(my('DROP TABLE contatos')).toMatchObject({ class: 'ddl', word: 'DROP TABLE', table: { name: 'contatos' } });
    expect(my('TRUNCATE TABLE contatos')).toMatchObject({ class: 'ddl', word: 'TRUNCATE', table: { name: 'contatos' } });
    expect(my('CREATE UNIQUE INDEX i ON t (a)').class).toBe('ddl');
    expect(my('CREATE OR REPLACE ALGORITHM = MERGE DEFINER = CURRENT_USER SQL SECURITY INVOKER VIEW v AS SELECT 1').class).toBe('ddl');
    expect(pg('CREATE MATERIALIZED VIEW v AS SELECT 1').class).toBe('ddl');
    expect(my('RENAME TABLE a TO b').class).toBe('ddl');
  });
});

describe('always refused (RULE-bgr-21, BR-bgr-24, AC-bgr-46)', () => {
  it.each([
    ['CREATE DATABASE x', 'database'],
    ['DROP DATABASE aioson_app_crm', 'database'],
    ['DROP SCHEMA public CASCADE', 'database'],
    ["CREATE USER 'bi'@'%' IDENTIFIED BY 'x'", 'user'],
    ['ALTER ROLE app WITH SUPERUSER', 'user'],
    ["SET PASSWORD = 'x'", 'user'],
    ['RENAME USER a TO b', 'user'],
    ['GRANT ALL ON *.* TO app', 'privilege'],
    ['REVOKE SELECT ON t FROM app', 'privilege'],
    ['SET GLOBAL max_connections = 1', 'server'],
    ['SET @@global.read_only = 1', 'server'],
    ['KILL 42', 'server'],
    ['SHUTDOWN', 'server'],
    ["INSTALL PLUGIN x SONAME 'x.so'", 'server'],
    ['ALTER SYSTEM SET work_mem = 1', 'server'],
    ["LOAD DATA INFILE '/etc/passwd' INTO TABLE t", 'file'],
    ["SELECT * FROM t INTO OUTFILE '/tmp/x'", 'file'],
    ["SELECT * INTO DUMPFILE '/tmp/x' FROM t", 'file'],
    ["SELECT LOAD_FILE('/etc/passwd')", 'file'],
    ["COPY notes TO PROGRAM 'id'", 'file'],
    ["COPY notes FROM '/etc/passwd'", 'file'],
    ["SELECT pg_read_file('/etc/passwd')", 'file'],
    ["SELECT lo_import('/etc/passwd')", 'file'],
    ['CALL refresh()', 'procedure'],
    ["DO $$ BEGIN PERFORM 1; END $$", 'procedure'],
    ['CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql', 'procedure'],
    ['CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW SET @a = 1', 'procedure'],
    ['CREATE EXTENSION dblink', 'extension'],
    ['BEGIN', 'transaction'],
    ['START TRANSACTION', 'transaction'],
    ['COMMIT', 'transaction'],
    ['LOCK TABLES t WRITE', 'transaction'],
    ['USE other_db', 'unknown'],
    ['SET NAMES utf8', 'unknown'],
    ['VACUUM notes', 'unknown'],
    ['frobnicate the database', 'unknown'],
  ])('%s → %s', (sql, expected) => {
    const result = sql.includes('$$') || /^(ALTER SYSTEM|COPY|VACUUM|DO )/.test(sql) || /pg_read_file|lo_import/.test(sql) ? pg(sql) : my(sql);
    expect(result.class).toBe(expected);
    expect(ALWAYS_REFUSED.has(result.class)).toBe(true);
  });

  it('AC-bgr-02: two statements are refused as a whole, whatever the first one is', () => {
    expect(my('SELECT 1; SELECT 2').class).toBe('multiple');
    expect(my('SELECT 1; DROP TABLE contatos').class).toBe('multiple');
    expect(pg('SELECT 1;\nDELETE FROM notes;').class).toBe('multiple');
  });

  it('an empty text, or only comments, is nothing to send', () => {
    expect(my('   ').class).toBe('empty');
    expect(my('-- only a comment').class).toBe('empty');
  });

  it("MySQL's executable comments are refused, never guessed at", () => {
    expect(my("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */").class).toBe('unknown');
  });
});

describe('system objects (RULE-bgr-01, BR-bgr-11, AC-bgr-12)', () => {
  it.each([
    'SELECT * FROM mysql.user',
    'SELECT * FROM `mysql`.`global_priv`',
    'SELECT * FROM aioson_play_online.apps',
    'SELECT * FROM aioson_auth.users',
    'SHOW TABLES FROM mysql',
    'USE aioson_auth',
    'SELECT * FROM performance_schema.threads',
    'SELECT * FROM sys.processlist',
    "SHOW GRANTS FOR 'root'@'localhost'",
    'SELECT * FROM play_online.apps',
    'DROP DATABASE aioson_auth',
  ])('%s is a system reference in MySQL', (sql) => {
    expect(my(sql).class).toBe('system');
  });

  it.each([
    'SELECT * FROM pg_authid',
    'SELECT usename, passwd FROM pg_shadow',
    'SELECT * FROM pg_catalog.pg_roles',
    'SELECT * FROM "aioson_play_online".public.apps',
  ])('%s is a system reference in Postgres', (sql) => {
    expect(pg(sql).class).toBe('system');
  });

  it('names the object it found, so the refusal can say which', () => {
    expect(my('SELECT * FROM mysql.user')).toMatchObject({ class: 'system', systemReference: 'mysql' });
    expect(pg('SELECT * FROM pg_authid')).toMatchObject({ class: 'system', systemReference: 'pg_authid' });
  });

  it('a string that only mentions a system name is data, and an app column named like a schema is not a reference', () => {
    expect(my("SELECT 'mysql' AS engine").class).toBe('read');
    expect(my('SELECT root FROM tree').class).toBe('read');
    expect(my('SELECT * FROM information_schema.TABLES').class).toBe('read');
  });

  it('the panel database named by a hosted URL is a system database too', () => {
    const hosted = systemObjectsFor({ playDatabaseUrl: 'mysql://play:pw@db:3306/tenant_custom' });
    expect(classifyStatement('SELECT * FROM tenant_custom.apps', 'mysql', hosted).class).toBe('system');
    expect(hosted.hidden).toEqual(['tenant_custom', 'aioson_auth']);
  });
});

describe('tokenizer', () => {
  it('keeps dollar-quoted bodies and Postgres parameters apart from identifiers', () => {
    const kinds = tokenize('SELECT $1, $tag$x$tag$ FROM t', 'postgresql').map((token) => token.kind);
    expect(kinds).toEqual(['word', 'param', 'punct', 'string', 'word', 'word']);
  });

  it('treats # as a comment only in MySQL', () => {
    expect(tokenize('SELECT 1 # x', 'mysql')).toHaveLength(2);
    expect(tokenize('SELECT 1 # x', 'postgresql').map((token) => token.text)).toEqual(['SELECT', '1', '#', 'x']);
  });
});
