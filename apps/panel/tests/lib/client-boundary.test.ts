import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

// QA-PDC-01 — the defect this file exists to prevent.
//
// `resolveAppChannelCards` was a pure function exported from
// `components/features/DeployChannelCard.tsx`, a module whose first line is
// `'use client'`. The app detail page — a Server Component — imported it and
// called it during the server render. Every export of a `'use client'` module
// is a client reference, so at runtime the built server threw:
//
//   Attempted to call resolveAppChannelCards() from the server but
//   resolveAppChannelCards is on the client.
//
// The whole `/apps/[slug]` route answered HTTP 500, for every app, including
// Catalog apps that never touch the deploy channel.
//
// Nothing caught it. `tsc --noEmit` is clean, `next build` succeeds, and 787
// unit tests pass, because every one of them imports the function directly in
// a Node context where the boundary does not exist. The boundary is a runtime
// construct of the built server, so only the built server — or this file —
// can see the violation.
//
// The rule enforced here: a server module under `app/` may import PascalCase
// bindings from a `'use client'` module (those are components, which the RSC
// protocol serializes as references and is exactly what the directive is for),
// and it may import types (erased before runtime). It may not import a
// camelCase binding — a helper or a hook — because the only reason to import
// one is to call it, and calling it on the server is the bug above.

const PANEL_ROOT = resolve(__dirname, '../..');
const APP_ROOT = join(PANEL_ROOT, 'app');

const SOURCE_EXTENSIONS = ['.ts', '.tsx'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
      continue;
    }
    if (SOURCE_EXTENSIONS.some((ext) => full.endsWith(ext))) out.push(full);
  }
  return out;
}

function hasUseClient(source: string): boolean {
  // The directive is only a directive as the first statement of the module.
  const firstCode = source
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*'));
  return firstCode === "'use client';" || firstCode === '"use client";';
}

/** Resolve a relative `./x.js` specifier back to the `.ts`/`.tsx` on disk. */
function resolveLocalImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier).replace(/\.js$/, '');
  for (const ext of SOURCE_EXTENSIONS) {
    const candidate = `${base}${ext}`;
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // not this extension
    }
  }
  return null;
}

interface ImportedBinding {
  name: string;
  typeOnly: boolean;
}

interface ParsedImport {
  specifier: string;
  bindings: ImportedBinding[];
}

const IMPORT_RE = /import\s+(type\s+)?(\{[\s\S]*?\}|[A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]/g;

function parseImports(source: string): ParsedImport[] {
  const found: ParsedImport[] = [];
  for (const match of source.matchAll(IMPORT_RE)) {
    const statementIsTypeOnly = Boolean(match[1]);
    const clause = match[2] ?? '';
    const specifier = match[3] ?? '';

    if (!clause.startsWith('{')) {
      // Default import: `import X from '...'` — always a value binding.
      found.push({
        specifier,
        bindings: [{ name: clause, typeOnly: statementIsTypeOnly }],
      });
      continue;
    }

    const bindings = clause
      .slice(1, -1)
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => {
        const typeOnly = statementIsTypeOnly || part.startsWith('type ');
        const withoutType = part.replace(/^type\s+/, '');
        // `a as b` — the local name is what the module body can call.
        const local = withoutType.split(/\s+as\s+/).pop() ?? withoutType;
        return { name: local.trim(), typeOnly };
      });

    found.push({ specifier, bindings });
  }
  return found;
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

describe('client/server boundary (QA-PDC-01)', () => {
  const serverModules = walk(APP_ROOT).filter((file) => !hasUseClient(readFileSync(file, 'utf8')));

  it('finds server modules to check', () => {
    // A refactor that moves every page behind `'use client'`, or a broken walk,
    // would make the guard below vacuously green. Fail loudly instead.
    expect(serverModules.length).toBeGreaterThan(5);
  });

  it('no server module calls a helper exported from a "use client" module', () => {
    const violations: string[] = [];

    for (const file of serverModules) {
      const source = readFileSync(file, 'utf8');

      for (const { specifier, bindings } of parseImports(source)) {
        const target = resolveLocalImport(file, specifier);
        if (!target) continue;
        if (!hasUseClient(readFileSync(target, 'utf8'))) continue;

        for (const binding of bindings) {
          if (binding.typeOnly) continue;
          if (isComponentName(binding.name)) continue;
          violations.push(
            `${relative(PANEL_ROOT, file)} imports '${binding.name}' from ` +
              `${relative(PANEL_ROOT, target)} ('use client') — calling it during the ` +
              `server render throws at runtime; move it to a directive-free module`,
          );
        }
      }
    }

    expect(violations, violations.join('\n')).toEqual([]);
  });
});
