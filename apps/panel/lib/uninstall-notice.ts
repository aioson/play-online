// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17) — the uninstall
// writes a dump of the app's database before removing it, and the message at
// the end names the file. The uninstall action redirects to the apps list with
// the slug and the file names in the query; the list shows them — only plain
// dump names, never anything else the query might carry.

const SLUG = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;
const DUMP_FILE = /^[A-Za-z0-9_$][A-Za-z0-9_$.-]{0,254}$/;

/** Where the uninstall goes when it is done. */
export function afterUninstallHref(slug: string, dumpFiles: readonly string[] | undefined): string {
  if (!dumpFiles?.length) return '/apps';
  return `/apps?uninstalled=${encodeURIComponent(slug)}&dump=${encodeURIComponent(dumpFiles.join(','))}`;
}

/** The notice of the apps list, from its query. */
export function uninstallNotice(params: { uninstalled?: string; dump?: string }): { slug: string; files: string[] } | null {
  const slug = params.uninstalled ?? '';
  const files = (params.dump ?? '').split(',').filter((file) => DUMP_FILE.test(file));
  return SLUG.test(slug) && files.length > 0 ? { slug, files } : null;
}
