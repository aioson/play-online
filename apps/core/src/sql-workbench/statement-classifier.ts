import { systemReferenceIn, type SystemObjects } from './system-objects.js';

// bancos-gerenciados (RULE-bgr-21, RULE-bgr-01, RULE-bgr-06, BR-bgr-10,
// BR-bgr-11, BR-bgr-24, AC-bgr-02, AC-bgr-07, AC-bgr-12, AC-bgr-46) — what a
// statement typed in the workbench is, before it goes anywhere.
//
// No SQL parser: the desktop refuses what it cannot protect (`protection.rs`),
// and so does this. The tokenizer knows the dialect's strings, identifiers and
// comments, splits on `;`, and classifies by the leading keyword. Anything it
// cannot place is `unknown`, and `unknown` is refused. It is one of three
// locks: the driver never accepts more than one statement per round trip, and
// a read always runs inside a read-only transaction that is rolled back.
//
// Fail-closed choices worth naming:
// - MySQL `/*! ... */` comments are executed by the server; a statement with
//   one is refused rather than guessed at.
// - Double-quoted text counts as an identifier in both dialects, so a system
//   name inside it is caught even on a MySQL server with ANSI_QUOTES.
// - A `WITH` that carries INSERT, UPDATE, DELETE or MERGE is a write.

export type SqlDialect = 'mysql' | 'postgresql';

export type TokenKind = 'word' | 'quoted_ident' | 'string' | 'number' | 'punct' | 'semicolon' | 'param';

export interface Token {
  kind: TokenKind;
  /** The source text of the token. */
  text: string;
  /** Lowercased identifier or string content, for comparisons. */
  value: string;
  /** Uppercased text of a word, for keyword checks. */
  upper: string;
}

/** The classes a statement can fall into. The first three may run; every other is always refused. */
export type StatementClass =
  | 'read'
  | 'write'
  | 'ddl'
  | 'database'
  | 'user'
  | 'privilege'
  | 'server'
  | 'file'
  | 'procedure'
  | 'extension'
  | 'transaction'
  | 'system'
  | 'multiple'
  | 'empty'
  | 'unknown';

export interface Classification {
  class: StatementClass;
  /** The leading keyword as typed (`UPDATE`, `DROP TABLE`); empty for `multiple` and `empty`. */
  word: string;
  /** The table a write or DDL statement targets, when it names one. */
  table?: { schema?: string; name: string };
  /** Whether an UPDATE or DELETE has a WHERE at its own level (RULE-bgr-22). */
  hasWhere?: boolean;
  /** The system object the statement names (`system`). */
  systemReference?: string;
}

/** Classes that never reach a server, unlocked or not (RULE-bgr-21). */
export const ALWAYS_REFUSED: ReadonlySet<StatementClass> = new Set([
  'database',
  'user',
  'privilege',
  'server',
  'file',
  'procedure',
  'extension',
  'transaction',
  'system',
  'multiple',
  'empty',
  'unknown',
]);

const READ_WORDS = new Set(['SELECT', 'WITH', 'SHOW', 'EXPLAIN', 'DESCRIBE', 'DESC', 'TABLE', 'VALUES']);
const WRITE_WORDS = new Set(['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE']);
const WRITE_IN_CTE = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE']);
const TRANSACTION_WORDS = new Set(['BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'END', 'ABORT', 'XA', 'LOCK', 'UNLOCK']);
const SERVER_WORDS = new Set([
  'KILL',
  'SHUTDOWN',
  'RESTART',
  'INSTALL',
  'UNINSTALL',
  'FLUSH',
  'RESET',
  'PURGE',
  'CHANGE',
  'STOP',
  'CHECKPOINT',
  'CACHE',
  'BINLOG',
]);
const PROCEDURE_WORDS = new Set(['CALL', 'DO', 'EXECUTE', 'EXEC', 'PREPARE', 'DEALLOCATE', 'HANDLER']);
const FILE_FUNCTIONS = new Set([
  'LOAD_FILE',
  'LO_IMPORT',
  'LO_EXPORT',
  'PG_READ_FILE',
  'PG_READ_BINARY_FILE',
  'PG_LS_DIR',
  'PG_STAT_FILE',
  'PG_FILE_WRITE',
]);
/** Words between CREATE/ALTER/DROP and the kind of object. */
const OBJECT_MODIFIERS = new Set([
  'OR',
  'REPLACE',
  'TEMPORARY',
  'TEMP',
  'UNIQUE',
  'GLOBAL',
  'LOCAL',
  'UNLOGGED',
  'MATERIALIZED',
  'RECURSIVE',
  'ONLINE',
  'OFFLINE',
  'FULLTEXT',
  'SPATIAL',
  'IF',
  'NOT',
  'EXISTS',
]);
const OBJECT_CLASSES: Record<string, StatementClass> = {
  TABLE: 'ddl',
  INDEX: 'ddl',
  VIEW: 'ddl',
  DATABASE: 'database',
  SCHEMA: 'database',
  USER: 'user',
  ROLE: 'user',
  GROUP: 'user',
  PROCEDURE: 'procedure',
  FUNCTION: 'procedure',
  TRIGGER: 'procedure',
  EVENT: 'procedure',
  AGGREGATE: 'procedure',
  LANGUAGE: 'procedure',
  RULE: 'procedure',
  OPERATOR: 'procedure',
  EXTENSION: 'extension',
  SERVER: 'server',
  SYSTEM: 'server',
  TABLESPACE: 'server',
  LOGFILE: 'server',
  PUBLICATION: 'server',
  SUBSCRIPTION: 'server',
};

/** A statement the tokenizer refuses to read (an executable MySQL comment). */
class UnreadableStatement extends Error {}

/**
 * Splits text into tokens in the dialect's rules. Comments are dropped;
 * strings, quoted identifiers and dollar-quoted bodies stay one token each.
 */
export function tokenize(sql: string, dialect: SqlDialect): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const scan = skipTrivia(sql, i, dialect) ?? readQuoted(sql, i, dialect) ?? readDollar(sql, i, dialect) ?? readWord(sql, i, dialect) ?? readOther(sql, i);
    if (scan.token) tokens.push(scan.token);
    i = scan.next;
  }
  return tokens;
}

/** Where the scanner goes next, and the token it read, if any. */
interface Scan {
  next: number;
  token?: Token;
}

function token(kind: TokenKind, text: string, value = text.toLowerCase()): Token {
  return { kind, text, value, upper: kind === 'word' ? text.toUpperCase() : '' };
}

/** Whitespace and comments. A MySQL `/*!` comment is code the server runs: refused. */
function skipTrivia(sql: string, i: number, dialect: SqlDialect): Scan | null {
  const ch = sql[i]!;
  const next = sql[i + 1];
  if (/\s/.test(ch)) return { next: i + 1 };
  if ((ch === '-' && next === '-') || (ch === '#' && dialect === 'mysql')) return { next: endOfLine(sql, i) };
  if (ch === '/' && next === '*') {
    if (dialect === 'mysql' && sql[i + 2] === '!') throw new UnreadableStatement('executable comment');
    return { next: endOfBlockComment(sql, i, dialect === 'postgresql') };
  }
  return null;
}

/** A single-quoted string, or a double-quoted (both dialects) or backtick (MySQL) identifier. */
function readQuoted(sql: string, i: number, dialect: SqlDialect): Scan | null {
  const ch = sql[i]!;
  if (ch === "'") {
    const end = endOfQuoted(sql, i, "'", dialect === 'mysql');
    return { next: end, token: token('string', sql.slice(i, end), unquote(sql.slice(i + 1, end - 1), "'")) };
  }
  if (ch !== '"' && !(ch === '`' && dialect === 'mysql')) return null;
  const end = endOfQuoted(sql, i, ch, ch === '"' && dialect === 'mysql');
  return { next: end, token: token('quoted_ident', sql.slice(i, end), unquote(sql.slice(i + 1, end - 1), ch).toLowerCase()) };
}

/** Postgres: a `$tag$…$tag$` body is one string; `$1` is a parameter. */
function readDollar(sql: string, i: number, dialect: SqlDialect): Scan | null {
  if (sql[i] !== '$' || dialect !== 'postgresql') return null;
  const rest = sql.slice(i);
  const tag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
  if (tag) {
    const close = sql.indexOf(tag[0], i + tag[0].length);
    const end = close === -1 ? sql.length : close + tag[0].length;
    const body = sql.slice(i + tag[0].length, close === -1 ? sql.length : close);
    return { next: end, token: token('string', sql.slice(i, end), body.toLowerCase()) };
  }
  const param = /^\$\d+/.exec(rest);
  return param ? { next: i + param[0].length, token: token('param', param[0]) } : null;
}

/** A number, a word, or a prefixed string (E'…', N'…', X'…', B'…'). */
function readWord(sql: string, i: number, dialect: SqlDialect): Scan | null {
  const ch = sql[i]!;
  if (/[0-9]/.test(ch)) {
    const number = /^[0-9][0-9A-Za-z_.$]*/.exec(sql.slice(i))![0];
    return { next: i + number.length, token: token('number', number) };
  }
  if (!/[A-Za-z_]/.test(ch) && !(dialect === 'mysql' && ch === '$')) return null;
  const word = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(sql.slice(i))![0];
  if (sql[i + word.length] === "'" && /^(e|n|x|b)$/i.test(word)) {
    const escapes = dialect === 'mysql' || /^e$/i.test(word);
    const end = endOfQuoted(sql, i + word.length, "'", escapes);
    return { next: end, token: token('string', sql.slice(i, end), unquote(sql.slice(i + word.length + 1, end - 1), "'")) };
  }
  return { next: i + word.length, token: token('word', word) };
}

function readOther(sql: string, i: number): Scan {
  const ch = sql[i]!;
  return { next: i + 1, token: token(ch === ';' ? 'semicolon' : 'punct', ch) };
}

/** The statements of a text: token lists between `;`, empty ones dropped. */
export function splitStatements(tokens: readonly Token[]): Token[][] {
  const statements: Token[][] = [];
  let current: Token[] = [];
  for (const token of tokens) {
    if (token.kind === 'semicolon') {
      if (current.length > 0) statements.push(current);
      current = [];
    } else {
      current.push(token);
    }
  }
  if (current.length > 0) statements.push(current);
  return statements;
}

/**
 * The class of the one statement in `sql`. Two statements, an empty text, a
 * system object, a forbidden class or a keyword it does not know all come
 * back as a class that is never sent.
 */
export function classifyStatement(sql: string, dialect: SqlDialect, system: SystemObjects): Classification {
  let tokens: Token[];
  try {
    tokens = tokenize(sql, dialect);
  } catch (err) {
    if (err instanceof UnreadableStatement) return { class: 'unknown', word: '/*!' };
    throw err;
  }
  const statements = splitStatements(tokens);
  if (statements.length === 0) return { class: 'empty', word: '' };
  if (statements.length > 1) return { class: 'multiple', word: '' };
  const statement = statements[0]!;

  const reference = systemReferenceIn(statement, system);
  const leading = statement.find((token) => token.kind === 'word');
  const word = leading?.upper ?? '';
  if (reference) return { class: 'system', word: wordOf(statement), systemReference: reference };
  if (touchesFiles(statement)) return { class: 'file', word: wordOf(statement) };
  if (!leading || statement[0]!.kind !== 'word' && !(statement[0]!.kind === 'punct' && statement[0]!.text === '(')) {
    return { class: 'unknown', word: statement[0]?.text ?? '' };
  }

  if (READ_WORDS.has(word)) {
    if (word === 'WITH' && statement.some((token) => token.kind === 'word' && WRITE_IN_CTE.has(token.upper))) {
      return { class: 'write', word };
    }
    return { class: 'read', word };
  }
  if (WRITE_WORDS.has(word)) {
    return { class: 'write', word, ...targetOf(statement, word), hasWhere: hasTopLevelWhere(statement) };
  }
  if (word === 'TRUNCATE') return { class: 'ddl', word, ...targetOf(statement, word) };
  if (word === 'RENAME') {
    const object = nextWord(statement, leading);
    if (object === 'TABLE') return { class: 'ddl', word: 'RENAME TABLE' };
    if (object === 'USER') return { class: 'user', word: 'RENAME USER' };
    return { class: 'unknown', word };
  }
  if (word === 'CREATE' || word === 'ALTER' || word === 'DROP') return classifyObjectStatement(statement, word);
  if (word === 'GRANT' || word === 'REVOKE') return { class: 'privilege', word };
  if (word === 'SET') return classifySet(statement);
  if (word === 'START') {
    const object = nextWord(statement, leading);
    return object === 'TRANSACTION' ? { class: 'transaction', word: 'START TRANSACTION' } : { class: 'server', word: `START ${object}`.trim() };
  }
  if (word === 'LOAD') return nextWord(statement, leading) === 'INDEX' ? { class: 'server', word: 'LOAD INDEX' } : { class: 'file', word: 'LOAD DATA' };
  if (word === 'COPY') return { class: 'file', word };
  if (word === 'REASSIGN') return { class: 'user', word };
  if (TRANSACTION_WORDS.has(word)) return { class: 'transaction', word };
  if (SERVER_WORDS.has(word)) return { class: 'server', word };
  if (PROCEDURE_WORDS.has(word)) return { class: 'procedure', word };
  return { class: 'unknown', word };
}

function classifyObjectStatement(statement: Token[], verb: string): Classification {
  let index = statement.findIndex((token) => token.kind === 'word') + 1;
  while (index < statement.length) {
    const token = statement[index]!;
    if (token.kind === 'word' && token.upper === 'ALGORITHM') {
      index += 3; // ALGORITHM = value
      continue;
    }
    if (token.kind === 'word' && token.upper === 'DEFINER') {
      index = skipDefiner(statement, index + 2);
      continue;
    }
    if (token.kind === 'word' && token.upper === 'SQL' && statement[index + 1]?.upper === 'SECURITY') {
      index += 3; // SQL SECURITY DEFINER|INVOKER
      continue;
    }
    if (token.kind === 'word' && OBJECT_MODIFIERS.has(token.upper)) {
      index++;
      continue;
    }
    break;
  }
  const object = statement[index]?.kind === 'word' ? statement[index]!.upper : '';
  if (verb === 'DROP' && object === 'OWNED') return { class: 'user', word: 'DROP OWNED' };
  const objectClass = OBJECT_CLASSES[object] ?? 'unknown';
  const word = `${verb} ${object}`.trim();
  if (objectClass === 'ddl' && object === 'TABLE') return { class: 'ddl', word, ...targetAfter(statement, index + 1) };
  if (objectClass === 'ddl') return { class: 'ddl', word };
  return { class: objectClass, word };
}

/** `SET GLOBAL`, `SET PERSIST`, `SET @@global.x` touch the server; `SET PASSWORD` and `SET ROLE` the users; any other SET is not ours to run. */
function classifySet(statement: Token[]): Classification {
  const words = statement.filter((token) => token.kind === 'word').map((token) => token.upper);
  const second = words[1] ?? '';
  if (['GLOBAL', 'PERSIST', 'PERSIST_ONLY'].includes(second)) return { class: 'server', word: `SET ${second}` };
  if (statement.some((token, i) => token.text === '@' && statement[i + 1]?.text === '@' && /^(GLOBAL|PERSIST)$/i.test(statement[i + 2]?.text ?? ''))) {
    return { class: 'server', word: 'SET GLOBAL' };
  }
  if (['PASSWORD', 'ROLE', 'DEFAULT'].includes(second)) return { class: 'user', word: `SET ${second}` };
  if (second === 'TRANSACTION' || second === 'AUTOCOMMIT') return { class: 'transaction', word: `SET ${second}` };
  return { class: 'unknown', word: 'SET' };
}

/** `SELECT … INTO OUTFILE|DUMPFILE`, and the file functions of either engine. */
function touchesFiles(statement: Token[]): boolean {
  for (let i = 0; i < statement.length; i++) {
    const token = statement[i]!;
    if (token.kind !== 'word') continue;
    if (token.upper === 'INTO') {
      const next = statement[i + 1];
      if (next?.kind === 'word' && (next.upper === 'OUTFILE' || next.upper === 'DUMPFILE')) return true;
    }
    if (FILE_FUNCTIONS.has(token.upper)) return true;
  }
  return false;
}

function targetOf(statement: Token[], word: string): Pick<Classification, 'table'> {
  const start = statement.findIndex((token) => token.kind === 'word') + 1;
  const skip = new Set(['LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY', 'QUICK', 'IGNORE', 'ONLY', 'TABLE']);
  let index = start;
  if (word === 'INSERT' || word === 'REPLACE' || word === 'DELETE' || word === 'MERGE') {
    const into = statement.findIndex((token, i) => i >= start && token.kind === 'word' && (token.upper === 'INTO' || token.upper === 'FROM'));
    if (into === -1) return {};
    index = into + 1;
  }
  while (statement[index]?.kind === 'word' && skip.has(statement[index]!.upper)) index++;
  return targetAfter(statement, index);
}

function targetAfter(statement: Token[], index: number): Pick<Classification, 'table'> {
  let at = index;
  while (statement[at]?.kind === 'word' && ['IF', 'NOT', 'EXISTS', 'ONLY'].includes(statement[at]!.upper)) at++;
  const first = statement[at];
  if (!first || (first.kind !== 'word' && first.kind !== 'quoted_ident')) return {};
  const dot = statement[at + 1];
  const second = statement[at + 2];
  if (dot?.kind === 'punct' && dot.text === '.' && second && (second.kind === 'word' || second.kind === 'quoted_ident')) {
    return { table: { schema: identifierOf(first), name: identifierOf(second) } };
  }
  return { table: { name: identifierOf(first) } };
}

function identifierOf(token: Token): string {
  return token.kind === 'quoted_ident' ? unquote(token.text.slice(1, -1), token.text[0]!) : token.text;
}

function hasTopLevelWhere(statement: Token[]): boolean {
  let depth = 0;
  for (const token of statement) {
    if (token.kind === 'punct' && token.text === '(') depth++;
    else if (token.kind === 'punct' && token.text === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && token.kind === 'word' && token.upper === 'WHERE') return true;
  }
  return false;
}

function nextWord(statement: Token[], after: Token): string {
  const index = statement.indexOf(after);
  const next = statement.slice(index + 1).find((token) => token.kind === 'word');
  return next?.upper ?? '';
}

/** The first keyword or two, as the refusal names the command. */
function wordOf(statement: Token[]): string {
  const words = statement.filter((token) => token.kind === 'word');
  const first = words[0]?.upper ?? '';
  if ((first === 'CREATE' || first === 'ALTER' || first === 'DROP') && words[1]) return `${first} ${words[1].upper}`;
  return first;
}

function skipDefiner(statement: Token[], index: number): number {
  let at = index;
  // user, 'user'@'host', CURRENT_USER or CURRENT_USER()
  at++;
  if (statement[at]?.text === '@') at += 2;
  if (statement[at]?.text === '(') at += 2;
  return at;
}

function endOfLine(sql: string, from: number): number {
  const newline = sql.indexOf('\n', from);
  return newline === -1 ? sql.length : newline + 1;
}

/** A block comment's end; Postgres nests them, MySQL does not. */
function endOfBlockComment(sql: string, from: number, nests: boolean): number {
  let depth = 0;
  let i = from;
  while (i < sql.length) {
    if (sql[i] === '/' && sql[i + 1] === '*') {
      depth = nests ? depth + 1 : 1;
      i += 2;
      continue;
    }
    if (sql[i] === '*' && sql[i + 1] === '/') {
      depth--;
      i += 2;
      if (depth <= 0) return i;
      continue;
    }
    i++;
  }
  return sql.length;
}

/** The index just past a quoted run starting at `from`; doubled quotes and, where the dialect has them, backslash escapes stay inside. */
function endOfQuoted(sql: string, from: number, quote: string, backslashEscapes: boolean): number {
  let i = from + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (backslashEscapes && ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quote) {
      if (sql[i + 1] === quote) {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }
  return sql.length;
}

function unquote(body: string, quote: string): string {
  return body.split(quote + quote).join(quote);
}
