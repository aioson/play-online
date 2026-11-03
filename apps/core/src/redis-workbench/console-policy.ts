// bancos-gerenciados (CAP-bgr-bancada-redis, RULE-bgr-15, RULE-bgr-17,
// AC-bgr-34) — the Redis console's policy. The line splits like redis-cli
// (spaces, double quotes with \" \\ \n \t, single quotes). It runs with the
// app's own user and an allow-list:
//
// - refused, as the desktop's and more: CONFIG, ACL, SHUTDOWN, AUTH, HELLO,
//   KEYS (with "use SCAN"), MONITOR, SUBSCRIBE, PSUBSCRIBE, SSUBSCRIBE, DEBUG,
//   SCRIPT, EVAL/EVALSHA/FCALL/FUNCTION, MODULE, MIGRATE, REPLICAOF/SLAVEOF,
//   SYNC/PSYNC;
// - FLUSHDB and FLUSHALL never run as the app: they open the confirmation of
//   emptying the whole server, an administrator's action;
// - keys are relative to the prefix the prompt shows (`queue-probe:›`), or
//   written in full with it; a key under another app's prefix is refused;
// - a write command needs the seal open; anything off the list is refused.
//
// SCAN and DBSIZE are the app's view: the app user has no SCAN, so the service
// runs them with the administrator, held to the prefix. Nothing here opens a
// system shell (RULE-bgr-17).

export const MAX_COMMAND = 500;

const REFUSED = new Set([
  'CONFIG', 'ACL', 'SHUTDOWN', 'AUTH', 'HELLO', 'KEYS', 'MONITOR', 'SUBSCRIBE', 'PSUBSCRIBE', 'SSUBSCRIBE', 'DEBUG',
  'SCRIPT', 'EVAL', 'EVALSHA', 'EVAL_RO', 'EVALSHA_RO', 'FCALL', 'FCALL_RO', 'FUNCTION', 'MODULE', 'MIGRATE',
  'REPLICAOF', 'SLAVEOF', 'SYNC', 'PSYNC',
]);
const FLUSH = new Set(['FLUSHDB', 'FLUSHALL']);

/** Which arguments are keys: the first, or every one. */
type KeySpec = 'none' | 'first' | 'all';

const READ: Record<string, KeySpec> = {
  PING: 'none', GET: 'first', MGET: 'all', GETRANGE: 'first', STRLEN: 'first', TTL: 'first', PTTL: 'first', TYPE: 'first',
  EXISTS: 'all', HGET: 'first', HMGET: 'first', HGETALL: 'first', HLEN: 'first', HKEYS: 'first', HVALS: 'first',
  HEXISTS: 'first', LRANGE: 'first', LLEN: 'first', LINDEX: 'first', SMEMBERS: 'first', SCARD: 'first',
  SISMEMBER: 'first', ZRANGE: 'first', ZREVRANGE: 'first', ZRANGEBYSCORE: 'first', ZCARD: 'first', ZSCORE: 'first',
  XLEN: 'first', XRANGE: 'first', XREVRANGE: 'first',
};
const WRITE: Record<string, KeySpec> = {
  SET: 'first', SETEX: 'first', APPEND: 'first', INCR: 'first', INCRBY: 'first', DECR: 'first', DECRBY: 'first',
  DEL: 'all', UNLINK: 'all', EXPIRE: 'first', PEXPIRE: 'first', PERSIST: 'first', HSET: 'first', HDEL: 'first',
  LPUSH: 'first', RPUSH: 'first', LPOP: 'first', RPOP: 'first', LREM: 'first', LSET: 'first', SADD: 'first',
  SREM: 'first', ZADD: 'first', ZREM: 'first',
};
/** Replies that are status lines in redis-cli (shown without quotes). */
const STATUS = new Set(['PING', 'TYPE', 'SET', 'SETEX', 'LSET']);

export type ConsoleRefusal =
  | 'empty'
  | 'too_long'
  | 'unbalanced_quotes'
  | 'reserved'
  | 'keys'
  | 'not_allowed'
  | 'outside_prefix'
  | 'write_locked'
  | 'arguments';

export type ConsolePlan =
  | { kind: 'run'; command: string; args: string[]; write: boolean }
  /** SCAN and DBSIZE, answered by the administrator inside the prefix. */
  | { kind: 'scan'; pattern: string }
  | { kind: 'dbsize' }
  | { kind: 'confirm_flush' }
  | { kind: 'refused'; code: ConsoleRefusal; command?: string; hint?: 'scan' };

/** Splits like redis-cli; `null` for unbalanced quotes. */
export function splitCommand(line: string): string[] | null {
  const args: string[] = [];
  let i = 0;
  while (i < line.length) {
    while (i < line.length && /\s/.test(line[i]!)) i += 1;
    if (i >= line.length) break;
    const first = line[i]!;
    let current = '';
    if (first === '"' || first === "'") {
      i += 1;
      let closed = false;
      while (i < line.length) {
        const c = line[i]!;
        i += 1;
        if (c === first) {
          closed = true;
          break;
        }
        if (c === '\\' && first === '"') {
          const next = line[i];
          if (next === undefined) return null;
          i += 1;
          current += next === 'n' ? '\n' : next === 't' ? '\t' : next;
        } else {
          current += c;
        }
      }
      if (!closed || (i < line.length && !/\s/.test(line[i]!))) return null;
    } else {
      while (i < line.length && !/\s/.test(line[i]!)) {
        current += line[i];
        i += 1;
      }
    }
    args.push(current);
  }
  return args;
}

export interface ConsoleContext {
  /** The app's prefix, `queue-probe:`. */
  prefix: string;
  /** The other apps' prefixes on this Play. */
  otherPrefixes: readonly string[];
  /** Whether the seal is open for this prefix and server. */
  writeOpen: boolean;
}

/** A key as typed → the key it means, or `null` when it is under another app's prefix. */
export function resolveKey(typed: string, context: Pick<ConsoleContext, 'prefix' | 'otherPrefixes'>): string | null {
  if (typed.startsWith(context.prefix)) return typed;
  if (context.otherPrefixes.some((other) => other !== context.prefix && typed.startsWith(other))) return null;
  return `${context.prefix}${typed}`;
}

export function planConsole(line: string, context: ConsoleContext): ConsolePlan {
  if ([...line].length > MAX_COMMAND) return { kind: 'refused', code: 'too_long' };
  const args = splitCommand(line);
  if (args === null) return { kind: 'refused', code: 'unbalanced_quotes' };
  if (args.length === 0) return { kind: 'refused', code: 'empty' };
  const command = args[0]!.toUpperCase();
  const rest = args.slice(1);
  if (FLUSH.has(command)) return { kind: 'confirm_flush' };
  if (command === 'KEYS') return { kind: 'refused', code: 'keys', command, hint: 'scan' };
  if (REFUSED.has(command)) return { kind: 'refused', code: 'reserved', command };
  if (command === 'DBSIZE') return { kind: 'dbsize' };
  if (command === 'SCAN') {
    // SCAN <cursor> [MATCH <pattern>] — the pattern is always inside the prefix.
    const at = rest.findIndex((arg) => arg.toUpperCase() === 'MATCH');
    const typed = at >= 0 ? rest[at + 1] : undefined;
    if (at >= 0 && typed === undefined) return { kind: 'refused', code: 'arguments', command };
    const pattern = typed === undefined ? `${context.prefix}*` : resolveKey(typed, context);
    if (pattern === null) return { kind: 'refused', code: 'outside_prefix', command };
    return { kind: 'scan', pattern };
  }
  const spec = READ[command] ?? WRITE[command];
  if (!spec) return { kind: 'refused', code: 'not_allowed', command };
  const write = command in WRITE;
  if (write && !context.writeOpen) return { kind: 'refused', code: 'write_locked', command };
  if (spec !== 'none' && rest.length === 0) return { kind: 'refused', code: 'arguments', command };
  const keyCount = spec === 'all' ? rest.length : spec === 'first' ? 1 : 0;
  const resolved: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    if (i < keyCount) {
      const key = resolveKey(rest[i]!, context);
      if (key === null) return { kind: 'refused', code: 'outside_prefix', command };
      resolved.push(key);
    } else {
      resolved.push(rest[i]!);
    }
  }
  return { kind: 'run', command, args: resolved, write };
}

const MAX_OUTPUT = 64 * 1024;

function quote(text: string): string {
  let out = '"';
  for (const c of text) {
    if (c === '"') out += '\\"';
    else if (c === '\\') out += '\\\\';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (/[\u0000-\u001f\u007f]/.test(c)) out += `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`;
    else out += c;
  }
  return `${out}"`;
}

function formatInto(value: unknown, indent: number, status: boolean): string {
  if (value === null || value === undefined) return '(nil)';
  if (typeof value === 'number') return `(integer) ${value}`;
  if (Buffer.isBuffer(value)) return quote(value.toString('utf8'));
  if (typeof value === 'string') return status ? value : quote(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '(empty array)';
    const pad = ' '.repeat(indent);
    return value
      .map((item, index) => {
        const label = `${index + 1}) `;
        return `${index > 0 ? pad : ''}${label}${formatInto(item, indent + label.length, false)}`;
      })
      .join('\n');
  }
  return String(value);
}

/** A reply the way redis-cli prints it, cut at 64 KB. */
export function formatReply(value: unknown, command: string): string {
  const text = formatInto(value, 0, STATUS.has(command.toUpperCase()));
  return text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT)}\n…` : text;
}

/** A server error the way redis-cli prints it. */
export function formatError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return `(error) ${message}`.slice(0, MAX_OUTPUT);
}
