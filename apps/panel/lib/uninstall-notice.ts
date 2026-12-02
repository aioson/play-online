// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17) — the uninstall
// writes a dump of the app's database before removing it, and the message at
// the end names the file. The uninstall action redirects to the apps list with
// the slug and the file names in the query; the list shows them — only plain
// dump names, never anything else the query might carry.

const SLUG = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;
const DUMP_FILE = /^[A-Za-z0-9_$][A-Za-z0-9_$.-]{0,254}$/;

function isBackupPath(path: string): boolean {
  return path.length <= 1024 && path.startsWith('/') &&
    path.slice(1).split('/').every((part) => DUMP_FILE.test(part));
}

/** Where the uninstall goes when it is done. */
export function afterUninstallHref(slug: string, dumpFiles: readonly string[] | undefined, backupPath?: string | null): string {
  if (backupPath && isBackupPath(backupPath)) {
    return `/apps?uninstalled=${encodeURIComponent(slug)}&backup=${encodeURIComponent(backupPath)}`;
  }
  if (!dumpFiles?.length) return '/apps';
  return `/apps?uninstalled=${encodeURIComponent(slug)}&dump=${encodeURIComponent(dumpFiles.join(','))}`;
}

/** The notice of the apps list, from its query. */
export interface UninstallNoticeParams {
  uninstalled?: string;
  dump?: string;
  backup?: string;
}

export function uninstallNotice(params: UninstallNoticeParams): { slug: string; files: string[] } | { slug: string; backupPath: string } | null {
  const slug = params.uninstalled ?? '';
  if (!SLUG.test(slug)) return null;
  if (typeof params.backup === 'string' && isBackupPath(params.backup)) return { slug, backupPath: params.backup };
  const files = typeof params.dump === 'string' ? params.dump.split(',').filter((file) => DUMP_FILE.test(file)) : [];
  return files.length > 0 ? { slug, files } : null;
}
