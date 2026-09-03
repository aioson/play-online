#!/usr/bin/env bash
# C1 — estrutura e sintaxe: o inventário exato de arquivos que a refundação
# promete existe, o que ela retirou não existe, e tudo que é parseável parseia.
#
# É o critério barato que pega o erro caro: uma superfície PaaS que volta, uma
# migration que entra só no conjunto default, ou um locale com JSON quebrado.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "$0")/../../../../.." && pwd)"
cd "$REPO_ROOT" || exit 1

FAILURES=0
note() { printf '  %-64s %s\n' "$1" "$2"; }

must_exist() {
  if [ -e "$1" ]; then note "$1" "OK"; else note "$1" "MISSING"; FAILURES=$((FAILURES + 1)); fi
}
must_not_exist() {
  if [ -e "$1" ]; then note "$1" "STILL PRESENT"; FAILURES=$((FAILURES + 1)); else note "$1" "retired OK"; fi
}

echo "[C1] arquivos criados pela refundação"
for f in \
  "apps/panel/lib/nav-items.ts" \
  "apps/panel/app/(panel)/repository/page.tsx" \
  "apps/panel/app/(panel)/install/wizard/page.tsx" \
  "apps/panel/components/features/CatalogAppCard.tsx" \
  "apps/panel/components/features/UpdateAppButton.tsx" \
  "apps/panel/components/features/wizard/InstallWizardFlow.tsx" \
  "apps/core/src/install-wizard/install-runner.ts" \
  "apps/core/src/install-wizard/public-ip.ts" \
  "apps/panel/lib/domain-actions.ts" \
  "apps/panel/components/features/DomainConnectFlow.tsx" \
  "apps/panel/app/(panel)/domains/connect/page.tsx" \
  "apps/panel/lib/rate-limit.ts" \
  "apps/panel/lib/totp.ts" \
  "apps/panel/lib/totp-actions.ts" \
  "apps/panel/components/features/TwoFactorCard.tsx" \
  "apps/panel/lib/database-actions.ts" \
  "apps/panel/lib/database-confirmation.ts" \
  "apps/panel/components/features/ManagedDatabaseCard.tsx" \
  "apps/panel/lib/owner-bearer.ts" \
  "apps/panel/lib/update-availability.ts" \
  "apps/panel/tests/lib/owner-bearer.test.ts" \
  "apps/panel/tests/lib/catalog-states.test.ts" \
  ; do must_exist "$f"; done

echo
echo "[C1] AC-refound-01 — superfícies PaaS genéricas retiradas"
for f in \
  "apps/panel/app/(panel)/projects" \
  "apps/panel/lib/paas-actions.ts" \
  "apps/panel/lib/paas-data.ts" \
  "apps/panel/tests/lib/paas-actions.test.ts" \
  ; do must_not_exist "$f"; done

echo
echo "[C1] migrations presentes nos três conjuntos"
for name in 0014_app_display_columns 0015_panel_security 0016_managed_db_app_link; do
  for set_dir in migrations migrations-mysql migrations-postgresql; do
    must_exist "apps/core/prisma/$set_dir/$name/migration.sql"
  done
done

echo
echo "[C1] locales parseiam e mantêm paridade de chaves"
node -e "
const fs = require('fs');
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === 'object' && !Array.isArray(v) ? flat(v, p + k + '.') : [p + k]);
const pt = JSON.parse(fs.readFileSync('apps/panel/i18n/messages/pt-BR.json', 'utf8'));
const en = JSON.parse(fs.readFileSync('apps/panel/i18n/messages/en.json', 'utf8'));
const a = new Set(flat(pt)), b = new Set(flat(en));
const onlyPt = [...a].filter(k => !b.has(k));
const onlyEn = [...b].filter(k => !a.has(k));
if (onlyPt.length || onlyEn.length) {
  console.error('  locale key parity broken. only pt-BR:', onlyPt, 'only en:', onlyEn);
  process.exit(1);
}
if (pt.projects || en.projects) {
  console.error('  retired projects.* namespace is still in the locales');
  process.exit(1);
}
console.log('  ' + a.size + ' keys, parity OK, no retired projects.* namespace');
"

echo
echo "[C1] contrato do harness parseia"
node -e "
const c = JSON.parse(require('fs').readFileSync('.aioson/plans/play-online-refoundation/harness-contract.json', 'utf8'));
const missing = c.criteria.filter(x => x.binary && !x.verification).map(x => x.id);
if (missing.length) { console.error('  binary criteria without verification:', missing); process.exit(1); }
console.log('  ' + c.criteria.length + ' criteria, all binary ones carry a verification command');
"

echo
if [ "$FAILURES" -gt 0 ]; then
  echo "[C1] FAILED — $FAILURES file check(s) did not pass"
  exit 1
fi
echo "[C1] OK"
