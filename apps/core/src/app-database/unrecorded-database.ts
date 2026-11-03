import { engineOfUrl } from './database-requirement.js';

// banco-do-app (RULE-bda-07, AC-bda-09, AC-bda-12) — an app's database that
// has no row in `app_databases`. Two kinds, and only one of them is ever the
// Play's to drop:
//
// - the `app_<slug>` the Repository channel created, known by the record that
//   install wrote — shown on the Play's server and removed with the app;
// - any other `DATABASE_URL` in the app's `.env` — a connection the Play did
//   not create, shown by its host and never dropped, whatever database it
//   points at.

/**
 * The database the Repository channel created for the app. That channel
 * (`installFromGitHub` in `apps/panel/lib/install-actions.ts`) creates
 * `app_<slug>` on the Play's own server through the Play's own connection and
 * records the name only in the manifest snapshot of that install. Only that
 * record, on a Repository install, naming exactly what that channel names the
 * slug, counts — and never for the Play's own database.
 */
export function repositoryDatabaseOf(
  app: { slug: string; installSource: string; manifestSnapshot: unknown },
  playDatabase: string | null,
): string | null {
  if (app.installSource !== 'github') return null;
  const recorded = (app.manifestSnapshot as { database?: unknown } | null)?.database;
  const expected = `app_${app.slug.replace(/[^a-z0-9_]/g, '_').slice(0, 48)}`;
  return recorded === expected && expected !== playDatabase ? expected : null;
}

/** A `DATABASE_URL` that no record of the Play accounts for: its database name, engine and host — never the URL. */
export function unrecordedConnection(env: Record<string, string>): { name: string; engine: string; host: string } | null {
  const url = env['DATABASE_URL'];
  const engine = url ? engineOfUrl(url) : null;
  if (!url || !engine) return null;
  return { name: databaseNameOf(url), engine, host: safeUrl(url)?.hostname ?? '' };
}

/** The database a connection URL names; empty when it is not a URL. */
export function databaseNameOf(url: string): string {
  const parsed = safeUrl(url);
  return parsed ? decodeURIComponent(parsed.pathname.replace(/^\//, '')) : '';
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
