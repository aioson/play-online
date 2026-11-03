import { describe, expect, it } from 'vitest';

import { isSystemDatabase, isSystemUser, systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (RULE-bgr-01, F6, AC-bgr-12) — the system's databases and
// users, on the VPS and on the hosted instance, never reach the tree.

describe('system objects', () => {
  it('AC-bgr-12: on a VPS, the panel database, the Auth database and the server schemas are system databases', () => {
    const vps = systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' });
    for (const name of ['aioson_play_online', 'AIOSON_AUTH', 'mysql', 'performance_schema', 'sys', 'pg_catalog', 'play_online']) {
      expect(isSystemDatabase(vps, name), name).toBe(true);
    }
    expect(isSystemDatabase(vps, 'aioson_app_crm')).toBe(false);
    expect(isSystemDatabase(vps, 'information_schema')).toBe(false);
    expect(vps.hidden).toEqual(['aioson_play_online', 'aioson_auth']);
  });

  it('AC-bgr-12: on the hosted instance, play_online and the play user are the system', () => {
    const hosted = systemObjectsFor({ playDatabaseUrl: 'mysql://play:pw@tenant-db:3306/play_online' });
    expect(isSystemDatabase(hosted, 'play_online')).toBe(true);
    expect(isSystemUser(hosted, 'play')).toBe(true);
    expect(hosted.hidden).toEqual(['play_online', 'aioson_auth']);
  });

  it('the users of the panel, of the Auth, and the superusers are system users — and the user of the URL too', () => {
    const custom = systemObjectsFor({ playDatabaseUrl: 'postgresql://panel_owner:pw@127.0.0.1:5432/aioson_play_online' });
    for (const user of ['aioson', 'play', 'aioson_auth', 'root', 'postgres', 'panel_owner']) {
      expect(isSystemUser(custom, user), user).toBe(true);
    }
    expect(isSystemUser(custom, 'aioson_crm_1a2b3c4d')).toBe(false);
  });

  it('without a URL the fixed names still hide the panel', () => {
    const none = systemObjectsFor();
    expect(isSystemDatabase(none, 'aioson_play_online')).toBe(true);
    expect(none.hidden).toEqual(['aioson_play_online', 'aioson_auth']);
  });
});
