// bancos-gerenciados (CAP-bgr-redis-app, RULE-bgr-13) — the ACL rules of an
// app's Redis user, the same as the desktop's (`managed_redis_config.rs`): keys
// and channels under `{slug}:*` only, every command but the administrative and
// the dangerous ones, no SCAN nor RANDOMKEY (they would list other apps'
// keys), and INFO back (the queue libraries read the server version).
//
// Redis 6.0 (Ubuntu 22.04) has no channel rules: `resetchannels` and `&...`
// arrived in 6.2; there, channels stay as the server's default. And before 7
// CLIENT is one `@admin` command, so `-@admin` also takes CLIENT SETNAME, which
// ioredis and BullMQ send to name their connections: on 6.x that subcommand and
// GETNAME come back alone (CLIENT LIST and KILL stay denied).

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

function versionOf(version: string | null): [number, number] {
  const [major = 0, minor = 0] = (version ?? '').split('.').map((part) => Number(part) || 0);
  return [major, minor];
}

/** Whether this Redis version understands channel rules (6.2 and later). */
export function supportsChannelRules(version: string | null): boolean {
  const [major, minor] = versionOf(version);
  return major > 6 || (major === 6 && minor >= 2);
}

/** Whether CLIENT's subcommands have their own categories (7 and later). */
function clientHasSubcommandCategories(version: string | null): boolean {
  return versionOf(version)[0] >= 7;
}

/** The rules for the app's user — never anything built from outside input but the slug. */
export function appAclRules(slug: string, version: string | null): string[] {
  if (!SLUG.test(slug)) throw new Error(`refusing an unsafe Redis user '${slug}'`);
  const channels = supportsChannelRules(version) ? ['resetchannels', `&${slug}:*`] : [];
  const naming = clientHasSubcommandCategories(version) ? [] : ['+client|setname', '+client|getname'];
  return [`~${slug}:*`, ...channels, '+@all', '-@admin', '-@dangerous', '-scan', '-randomkey', '+info', ...naming];
}
