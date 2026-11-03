import { describe, expect, it } from 'vitest';

import { afterUninstallHref, uninstallNotice } from '../../lib/uninstall-notice.js';

// bancos-gerenciados (CAP-bgr-dump, AC-bgr-17) — the end of an uninstall names
// the dump written before the database was removed; the list only shows plain
// dump names from its query.

describe('the uninstall notice', () => {
  it('goes to the list with the slug and the files, or plainly to the list', () => {
    expect(afterUninstallHref('crm', ['aioson_app_crm-20261013-120000Z.sql.gz'])).toBe('/apps?uninstalled=crm&dump=aioson_app_crm-20261013-120000Z.sql.gz');
    expect(afterUninstallHref('crm', [])).toBe('/apps');
    expect(afterUninstallHref('crm', undefined)).toBe('/apps');
  });

  it('shows only plain dump names for a valid slug', () => {
    expect(uninstallNotice({ uninstalled: 'crm', dump: 'a-20261013-120000Z.sql.gz,b.dump' })).toEqual({ slug: 'crm', files: ['a-20261013-120000Z.sql.gz', 'b.dump'] });
    expect(uninstallNotice({ uninstalled: 'crm', dump: '<script>,../x' })).toBeNull();
    expect(uninstallNotice({ uninstalled: 'Not A Slug', dump: 'a.sql.gz' })).toBeNull();
    expect(uninstallNotice({})).toBeNull();
  });
});
