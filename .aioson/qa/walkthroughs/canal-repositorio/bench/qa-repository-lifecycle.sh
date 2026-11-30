#!/usr/bin/env bash
# SF-11 through the core: the things that never reached a Repository app before.
# $1 = slug. Ends with the app uninstalled.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
A=local-778d4532ca32
SLUG=${1:-crp-probe}
DIR=/opt/aioson/play-online/apps/$SLUG
REPO=$W/git/acme/crp-probe.git
q() { mysql -N -B -e "$1"; }
trpc() { node "$W/trpc.mjs" "$1" "$2" | cut -c1-170; }
port() { q "select p.port from $DB.apps a join $DB.app_ports p on p.app_id=a.id where a.slug='$SLUG' limit 1"; }
http() { curl -s -m 4 -o /dev/null -w '%{http_code}' "localhost:$1/"; }
OWNER=gho_qa_owner-1
PORT=$(port)
APP_DB=$(q "select database_name from $DB.app_databases d join $DB.apps a on a.id=d.app_id where a.slug='$SLUG'")
APP_USER=$(q "select username from $DB.app_databases d join $DB.apps a on a.id=d.app_id where a.slug='$SLUG'")
echo "app=$SLUG port=$PORT http=$(http "$PORT") database=$APP_DB user=$APP_USER"

echo "--- stop e start"
trpc apps.stop "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}"; sleep 2
echo "parado: http=$(http "$PORT")"
trpc apps.start "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}"; sleep 5
echo "religado: http=$(http "$PORT")"

echo "--- redeploy com commit novo"
git -C "$W/seed" pull -q "$REPO" main 2>/dev/null
date +%s > "$W/seed/QA_REDEPLOY"
git -C "$W/seed" add -A
git -C "$W/seed" -c user.email=qa@bench.test -c user.name=qa commit -qm redeploy
git -C "$W/seed" push -q "$REPO" main
chown -R aioson:aioson "$W/git"
NEW=$(git -C "$W/seed" rev-parse --short HEAD)
MARK=$(wc -l < "$W/fake.log")
PID_BEFORE=$(sudo -u aioson bash -lc 'pm2 pid '"$SLUG"' 2>/dev/null' | tail -1)
trpc deploy.trigger "{\"slug\":\"$SLUG\"}"
sleep 3
echo "HEAD=$(git -C "$DIR" rev-parse --short HEAD) esperado=$NEW branch=$(git -C "$DIR" status -sb | head -1 | cut -c1-30)"
echo "processo: $PID_BEFORE -> $(sudo -u aioson bash -lc 'pm2 pid '"$SLUG"' 2>/dev/null' | tail -1) http=$(http "$PORT")"
tail -n +"$((MARK+1))" "$W/fake.log" | grep '"path":"/acme/crp-probe.git/' | node -e "
  let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c={};for(const l of s.trim().split('\n').filter(Boolean)){const j=JSON.parse(l);const a=j.auth==='none'?'none':j.auth.user+':'+j.auth.secretSha;c[a]=(c[a]||0)+1}console.log('git enviou:',JSON.stringify(c),'| sha do dono:',require('crypto').createHash('sha256').update('$OWNER').digest('hex').slice(0,12))})"
echo "secrets no npm ci do core: $(node -e "const r=JSON.parse(require('fs').readFileSync('$DIR/.qa-probe-preinstall.json','utf8'));console.log(['INTERNAL_API_SECRET','GITHUB_CLIENT_SECRET','DELIVERY_WEBHOOK_SECRET','PLAY_PROBE_TOKEN','AIOSON_GIT_TOKEN'].map(k=>k+'='+r.secrets[k]).join(' '))")"

echo "--- desinstalar"
trpc apps.uninstall "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}"
sleep 2
echo "porta=$(http "$PORT") row=$(q "select count(*) from $DB.apps where slug='$SLUG'") dir=$([ -d "$DIR" ] && echo presente || echo sumiu) pm2=$(sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | grep -c "\"name\":\"$SLUG\"")"
echo "processos com cwd no app: $(ls -l /proc/*/cwd 2>/dev/null | grep -c "apps/$SLUG")"
if [ -n "$APP_DB" ]; then
  echo "banco existe: $(q "select count(*) from information_schema.SCHEMATA where SCHEMA_NAME='$APP_DB'") usuario existe: $(q "select count(*) from mysql.user where User='$APP_USER'") linha em app_databases: $(q "select count(*) from $DB.app_databases where database_name='$APP_DB'")"
fi
