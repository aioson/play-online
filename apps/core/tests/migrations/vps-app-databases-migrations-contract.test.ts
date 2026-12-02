import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

function migration(tree: string) {
  return readFileSync(new URL(`../../prisma/${tree}/0037_vps_app_databases/migration.sql`, import.meta.url), 'utf8');
}

it('AC-vad-07 AC-vad-13 AC-vad-33: preserves existing rows and adds nullable admin secrets and audit actions on both engines', () => {
  const mysql = migration('migrations');
  expect(migration('migrations-mysql')).toBe(mysql);
  for (const sql of [mysql, migration('migrations-postgresql')]) {
    for (const column of ['admin_username', 'admin_secret_encrypted', 'admin_secret_iv', 'admin_secret_auth_tag']) {
      expect(sql).toMatch(new RegExp(`ADD COLUMN ${column} [^,;]+ NULL`));
    }
    for (const action of ['db_access_grant', 'db_credential_reveal', 'db_workbench_password_rotate', 'db_copy_download', 'db_restore', 'db_removed_copy_delete']) {
      expect(sql).toContain(`'${action}'`);
    }
    expect(sql.replace(/^--.*$/gm, '').replace(/'[^']*'/g, "''")).not.toMatch(/\b(?:UPDATE|DROP|DELETE|TRUNCATE)\b/i);
  }
  const previous = readFileSync(new URL('../../prisma/migrations/0031_sql_workbench/migration.sql', import.meta.url), 'utf8');
  const oldEnum = previous.split('MODIFY COLUMN `action` ENUM(')[1]!.split(') NOT NULL')[0]!;
  for (const value of oldEnum.match(/'[a-z_]+'/g)!) expect(mysql).toContain(value);
});
