#!/usr/bin/env bash
# The other points of the independent review, on the real core. Needs qa-session.cookie.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
A=local-778d4532ca32
HOST=play.127-0-0-1.sslip.io
APPS=/opt/aioson/play-online/apps
REPO=https://github.com/acme/crp-probe.git
q() { mysql -N -B -e "$1"; }
ACTION=$(node "$W/action-ids.mjs" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).installFromGitHub.id))")
pm2_names() { sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log(JSON.parse(s).map(p=>p.name+'='+p.pm2_env.status).join(' '))})"; }
install() {
  curl -sk --resolve "$HOST:443:127.0.0.1" -b "$W/qa-session.cookie" -H "Next-Action: $ACTION" -H 'Content-Type: text/plain;charset=UTF-8' -H 'Accept: text/x-component' \
    --data-binary "[{\"repoUrl\":\"https://github.com/acme/$1.git\",\"branch\":\"main\",\"slug\":\"$1\"}]" "https://$HOST/repository" \
    | grep -oE '"ok":(true|false)|"errorMessage":"[^"]{0,90}' | tr '\n' ' '
  echo
}
core_restart() { systemctl restart aioson-play-online; for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:5181/health && break; sleep 1; done; sleep 8; }

echo "--- 1 e 2: nomes que o PM2 le como todos os processos, e os do proprio Play"
BEFORE=$(pm2_names)
for slug in all default panel portal caddy core-api; do
  printf '%-10s ' "$slug"; install "$slug"
done
echo "linhas criadas: $(q "select count(*) from $DB.apps where slug in ('all','default','panel','portal','caddy','core-api')")"
[ "$BEFORE" = "$(pm2_names)" ] && echo "pm2 intacto: $(pm2_names)" || echo "PM2 MUDOU: $BEFORE -> $(pm2_names)"
echo "core direto: $(node "$W/trpc.mjs" repositoryInstall.register "{\"slug\":\"all\",\"repoUrl\":\"$REPO\",\"branch\":\"main\",\"actorUserId\":\"$A\"}" | cut -c1-110)"
echo "stop all pela API: $(node "$W/trpc.mjs" apps.stop "{\"slug\":\"all\",\"actorUserId\":\"$A\"}" | cut -c1-100)"
[ "$BEFORE" = "$(pm2_names)" ] && echo "pm2 intacto" || echo "PM2 MUDOU"

echo; echo "--- 3: um app antigo 'stopped' com processo vivo segue servindo; um install em andamento nao e tocado"
SLUG=crp-legacy
DIR=$APPS/$SLUG
rm -rf "$DIR"; mkdir -p "$DIR"
printf '{"name":"crp-legacy","version":"1.0.0","private":true,"scripts":{"start":"node server.js"}}\n' > "$DIR/package.json"
printf "require('node:http').createServer((_q, s) => s.end('legacy-alive')).listen(process.env.PORT);\n" > "$DIR/server.js"
printf 'PORT=3390\n' > "$DIR/.env"
chown -R aioson:aioson "$DIR"
q "insert into $DB.apps (slug, version, manifest_schema_version, install_dir, manifest_snapshot, status, install_source, git_repo_url, git_branch, updated_at) values ('$SLUG', 'abc1234', '2.0', '$DIR', json_object('slug','$SLUG','git',true), 'stopped', 'github', '$REPO', 'main', now())"
ID=$(q "select id from $DB.apps where slug='$SLUG'")
q "insert into $DB.app_ports (app_id, process_name, port, kind) values ($ID, 'default', 3390, 'marketplace')"
sudo -u aioson bash -c "cd '$DIR' && PORT=3390 nohup setsid node server.js >/dev/null 2>&1 &"
sleep 1
IN=crp-midway
mkdir -p "$APPS/$IN"; printf '{"name":"crp-midway","scripts":{"start":"sleep 300"}}\n' > "$APPS/$IN/package.json"; chown -R aioson:aioson "$APPS/$IN"
q "insert into $DB.apps (slug, version, manifest_schema_version, install_dir, manifest_snapshot, status, install_source, updated_at) values ('$IN', 'pending', '2.0', '$APPS/$IN', json_object('slug','$IN','git',true), 'installing', 'github', now())"
sudo -u aioson bash -c "cd '$APPS/$IN' && nohup setsid sleep 300 >/dev/null 2>&1 &"
sleep 1
PID_MID=$(pgrep -u aioson -f '^sleep 300$' | head -1)
echo "antes: crp-legacy http=$(curl -s -m 3 localhost:3390/) banco=$(q "select status from $DB.apps where slug='$SLUG'") | midway pid=$PID_MID"
core_restart
echo "depois: crp-legacy http=$(curl -s -m 3 localhost:3390/) banco=$(q "select status from $DB.apps where slug='$SLUG'") pm2=$(pm2_names | grep -o "$SLUG=[a-z]*")"
echo "midway: processo vivo=$([ -d "/proc/$PID_MID" ] && echo sim || echo NAO) banco=$(q "select status from $DB.apps where slug='$IN'") ecosystem=$([ -f "/opt/aioson/play-online/ecosystem/$IN.config.js" ] && echo SIM || echo nao)"
kill "$PID_MID" 2>/dev/null
q "update $DB.apps set status='stopped' where slug='$IN'"
node "$W/trpc.mjs" apps.uninstall "{\"slug\":\"$IN\",\"actorUserId\":\"$A\"}" | cut -c1-60
node "$W/trpc.mjs" apps.uninstall "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}" | cut -c1-60
echo "sobrou: linhas=$(q "select count(*) from $DB.apps where slug in ('$SLUG','$IN')") porta=$(curl -s -m 2 -o /dev/null -w '%{http_code}' localhost:3390/)"

echo; echo "--- 4: mesmo nome de banco em outro servidor nao e tocado"
SLUG=crp-external
DIR=$APPS/$SLUG
mkdir -p "$DIR"
printf '{"name":"crp-external","scripts":{"start":"node -e \\"setInterval(()=>{},1e6)\\""}}\n' > "$DIR/package.json"
EXT="mysql://aioson:outra-senha@db.example.test:3306/app_crp_external"
printf 'PORT=3391\nDATABASE_URL=%s\n' "$EXT" > "$DIR/.env"
chown -R aioson:aioson "$DIR"
q "insert into $DB.apps (slug, version, manifest_schema_version, install_dir, manifest_snapshot, status, install_source, updated_at) values ('$SLUG', 'abc1234', '2.0', '$DIR', json_object('slug','$SLUG','git',true,'database','app_crp_external'), 'stopped', 'github', now())"
ID=$(q "select id from $DB.apps where slug='$SLUG'")
q "insert into $DB.app_ports (app_id, process_name, port, kind) values ($ID, 'default', 3391, 'marketplace')"
core_restart
echo ".env intacto: $(grep -c "$EXT" "$DIR/.env") | linha em app_databases: $(q "select count(*) from $DB.app_databases where app_id=$ID") | usuario criado: $(q "select count(*) from mysql.user where User like 'aioson_crp_external%'")"
q "update $DB.apps set manifest_snapshot=json_object('slug','$SLUG','git',true) where slug='$SLUG'"
printf 'PORT=3391\n' > "$DIR/.env"
node "$W/trpc.mjs" apps.uninstall "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}" | cut -c1-60

echo; echo "--- 7: um boot que morreu no meio da adocao"
SLUG=crp-halfway
DIR=$APPS/$SLUG
LEGACY=app_crp_halfway
mkdir -p "$DIR"
printf '{"name":"crp-halfway","scripts":{"start":"node server.js"}}\n' > "$DIR/package.json"
printf "require('node:http').createServer((_q, s) => s.end('ok')).listen(process.env.PORT);\n" > "$DIR/server.js"
PLAY=$(sed -n 's/^DATABASE_URL=//p' /opt/aioson/play-online/.env | head -1 | tr -d '"')
printf 'PORT=3392\nDATABASE_URL=%s/%s\n' "${PLAY%/*}" "$LEGACY" > "$DIR/.env"
chown -R aioson:aioson "$DIR"
q "create database if not exists $LEGACY; create table if not exists $LEGACY.owner_data (n int); insert into $LEGACY.owner_data values (7)"
q "insert into $DB.apps (slug, version, manifest_schema_version, install_dir, manifest_snapshot, status, install_source, updated_at) values ('$SLUG', 'abc1234', '2.0', '$DIR', json_object('slug','$SLUG','git',true,'database','$LEGACY'), 'running', 'github', now())"
ID=$(q "select id from $DB.apps where slug='$SLUG'")
q "insert into $DB.app_ports (app_id, process_name, port, kind) values ($ID, 'default', 3392, 'marketplace')"
USER=$(node -e "
  const {createHash}=require('crypto');const slug='$SLUG';const ident=slug.replace(/-/g,'_');
  console.log('aioson_'+ident.slice(0,15)+'_'+createHash('sha256').update(slug).digest('hex').slice(0,8));")
q "create user '$USER'@'localhost' identified by 'senha-de-um-boot-que-morreu'"
echo "sobra do boot anterior: usuario=$USER, .env ainda com a senha do Play: $(grep -c "${PLAY%/*}" "$DIR/.env")"
core_restart
URLNOW=$(sed -n 's/^DATABASE_URL=//p' "$DIR/.env" | head -1)
NEWU=$(node -e "console.log(new URL(process.argv[1]).username)" "$URLNOW"); NEWP=$(node -e "console.log(new URL(process.argv[1]).password)" "$URLNOW")
echo "depois: usuario no .env=$NEWU igual ao do Play=$([ "$NEWU" = "$(node -e "console.log(new URL(process.argv[1]).username)" "$PLAY")" ] && echo SIM || echo nao) http=$(curl -s -m 5 localhost:3392/) status=$(q "select status from $DB.apps where slug='$SLUG'")"
echo "dado do dono: $(mysql -h127.0.0.1 -u"$NEWU" -p"$NEWP" -N -B -e "select n from $LEGACY.owner_data" 2>&1 | tail -1 | cut -c1-70)"
node "$W/trpc.mjs" apps.uninstall "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}" | cut -c1-60
echo "sobrou: banco=$(q "select count(*) from information_schema.SCHEMATA where SCHEMA_NAME='$LEGACY'") usuario=$(q "select count(*) from mysql.user where User='$USER'")"
