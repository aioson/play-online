#!/usr/bin/env bash
# What an install left behind and who received what. $1 = slug. Tokens only by sha.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
SLUG=${1:-crp-probe}
DIR=/opt/aioson/play-online/apps/$SLUG
sha() { printf '%s' "$1" | sha256sum | cut -c1-12; }
TOKEN=gho_qa_owner-1

echo "--- SF-08: repository on disk"
git -C "$DIR" config --get remote.origin.url | sed -E 's#://[^@/]+@#://<CREDENTIAL>@#'
echo "files under .git holding the token: $(grep -rlF "$TOKEN" "$DIR/.git" 2>/dev/null | wc -l)"
echo "files in the whole app dir holding the token: $(grep -rlF "$TOKEN" "$DIR" 2>/dev/null | wc -l)"

echo "--- SF-03/SF-08: who received a credential during the clone"
echo "sha of the active token: $(sha "$TOKEN")"
grep '"path":"/acme/crp-probe.git/' "$W/fake.log" | node -e "
  let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
    const c={};
    for (const l of s.trim().split('\n').filter(Boolean)) {
      const j=JSON.parse(l);
      const a=j.auth==='none'?'none':j.auth.user+':'+j.auth.secretSha;
      const k=j.host+' '+a;
      c[k]=(c[k]||0)+1;
    }
    console.log(c);
  })"

echo "--- SF-01/SF-08: the three install stages, from the probe inside the app"
for stage in preinstall build start; do
  f="$DIR/.qa-probe-$stage.json"
  if [ -f "$f" ]; then
    node -e "
      const r=JSON.parse(require('fs').readFileSync('$f','utf8'));
      const set=Object.entries(r.secrets).filter(([,v])=>v!=='ABSENT').map(([k,v])=>k+'='+v);
      console.log('$stage:', set.join(' ')||'no listed secret', '| toolchain', JSON.stringify(r.toolchain), '| reach', JSON.stringify(r.reach));
    "
  else
    echo "$stage: no report"
  fi
done
node "$W/env-crosscheck.mjs" "$DIR/.qa-probe-preinstall.json" "$DIR/.qa-probe-build.json" "$DIR/.qa-probe-start.json" | grep -E '^/opt|^root'

echo "--- the running app"
PORT=$(mysql -N -B -e "select p.port from $DB.apps a join $DB.app_ports p on p.app_id=a.id where a.slug='$SLUG' limit 1")
PID=$(ss -ltnp "sport = :$PORT" | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)
echo "port=$PORT http=$(curl -s -o /dev/null -w '%{http_code}' "localhost:$PORT/") status=$(mysql -N -B -e "select status from $DB.apps where slug='$SLUG'")"
echo "AIOSON_GIT_TOKEN in the process: $(tr '\0' '\n' < "/proc/$PID/environ" | grep -c '^AIOSON_GIT_TOKEN=')"
echo "user=$(ps -o user= -p "$PID")"
