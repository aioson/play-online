#!/usr/bin/env bash
for s in "$@"; do for st in preinstall build start; do
  f=/opt/aioson/play-online/apps/$s/.qa-probe-$st.json
  [ -f "$f" ] && node -e "const j=JSON.parse(require('fs').readFileSync('$f'));console.log('$s','$st',JSON.stringify(j.secrets),JSON.stringify(j.toolchain),'dbUser='+j.databaseUser,JSON.stringify(j.reach))"
done; done
