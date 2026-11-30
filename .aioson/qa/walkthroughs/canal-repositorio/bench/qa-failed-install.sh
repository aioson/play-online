#!/usr/bin/env bash
# A build that fails: nothing half-installed stays, and "tente de novo" really works.
# This was only an observation in the first QA pass: the directory stayed behind and
# the retry died on `already exists`. Needs qa-session.cookie.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
HOST=play.127-0-0-1.sslip.io
SLUG=crp-broken
REPO=$W/git/acme/$SLUG.git
SEED=$W/seed-broken
APPS=/opt/aioson/play-online/apps
ACTION=$(node "$W/action-ids.mjs" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).installFromGitHub.id))")
q() { mysql -N -B -e "$1"; }
install() {
  curl -sk --resolve "$HOST:443:127.0.0.1" -b "$W/qa-session.cookie" -H "Next-Action: $ACTION" -H 'Content-Type: text/plain;charset=UTF-8' -H 'Accept: text/x-component' \
    --data-binary "[{\"repoUrl\":\"https://github.com/acme/$SLUG.git\",\"branch\":\"main\",\"slug\":\"$SLUG\"}]" "https://$HOST/repository" \
    | grep -oE '"ok":(true|false)|"errorMessage":"[^"]{0,70}|"step":"[^"]*"' | tr '\n' ' '
  echo
}
state() {
  echo "  row=$(q "select count(*) from $DB.apps where slug='$SLUG'") dir=$([ -d "$APPS/$SLUG" ] && echo presente || echo sumiu) porta=$(q "select count(*) from $DB.app_ports p join $DB.apps a on a.id=p.app_id where a.slug='$SLUG'") banco=$(q "select count(*) from information_schema.SCHEMATA where SCHEMA_NAME like '%crp_broken%'") usuario=$(q "select count(*) from mysql.user where User like '%crp_broken%'") pm2=$(sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | grep -c "\"name\":\"$SLUG\"")"
}

rm -rf "$REPO" "$SEED"
git init -q --bare -b main "$REPO"
git init -q -b main "$SEED"
printf '{"name":"crp-broken","version":"1.0.0","private":true,"scripts":{"build":"exit 7","start":"node server.js"}}\n' > "$SEED/package.json"
printf "require('node:http').createServer((_q, s) => s.end('fixed')).listen(process.env.PORT);\n" > "$SEED/server.js"
git -C "$SEED" add -A
git -C "$SEED" -c user.email=qa@bench.test -c user.name=qa commit -qm broken
git -C "$SEED" push -q "$REPO" main
chown -R aioson:aioson "$W/git"

echo "--- build quebrado"
install
state
echo "--- de novo, ainda quebrado: precisa falhar no build, nao em 'already exists'"
install
state
echo "--- repositorio corrigido: o mesmo clique instala"
printf '{"name":"crp-broken","version":"1.0.1","private":true,"scripts":{"build":"exit 0","start":"node server.js"}}\n' > "$SEED/package.json"
git -C "$SEED" add -A
git -C "$SEED" -c user.email=qa@bench.test -c user.name=qa commit -qm fixed
git -C "$SEED" push -q "$REPO" main
chown -R aioson:aioson "$W/git"
install
state
PORT=$(q "select p.port from $DB.apps a join $DB.app_ports p on p.app_id=a.id where a.slug='$SLUG' limit 1")
echo "  http=$(curl -s -m 5 "localhost:$PORT/") status=$(q "select status from $DB.apps where slug='$SLUG'")"
echo "--- slug ja instalado: recusa, e o app segue vivo"
install
echo "  http=$(curl -s -m 5 "localhost:$PORT/") status=$(q "select status from $DB.apps where slug='$SLUG'")"
node "$W/trpc.mjs" apps.uninstall "{\"slug\":\"$SLUG\",\"actorUserId\":\"local-778d4532ca32\"}" | cut -c1-70
state
rm -rf "$REPO" "$SEED"
