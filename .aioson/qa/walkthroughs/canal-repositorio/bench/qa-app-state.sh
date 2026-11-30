#!/usr/bin/env bash
# What a Repository app really has: its database user, what that user can read, who
# runs its process and whether the Play's password or the token are anywhere near it.
# Names and booleans only. $1 = slug.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
SLUG=${1:-crp-probe}
DIR=/opt/aioson/play-online/apps/$SLUG
ROOT_ENV=/opt/aioson/play-online/.env
q() { mysql -N -B -e "$1"; }
field() { node -e "const u=new URL(process.argv[1]);console.log(({user:u.username,password:u.password,host:u.hostname,port:u.port,db:u.pathname.slice(1)})[process.argv[2]])" "$1" "$2"; }

PLAY_URL=$(sed -n 's/^DATABASE_URL=//p' "$ROOT_ENV" | head -1 | tr -d '"')
APP_URL=$(sed -n 's/^DATABASE_URL=//p' "$DIR/.env" | head -1 | tr -d '"')

echo "--- banco"
if [ -z "$APP_URL" ]; then
  echo "app has no DATABASE_URL"
else
  APP_USER=$(field "$APP_URL" user); APP_PASS=$(field "$APP_URL" password); APP_DB=$(field "$APP_URL" db)
  echo "database=$APP_DB user=$APP_USER sameUserAsPlay=$([ "$APP_USER" = "$(field "$PLAY_URL" user)" ] && echo YES || echo no) samePasswordAsPlay=$([ "$APP_PASS" = "$(field "$PLAY_URL" password)" ] && echo YES || echo no)"
  echo "row in app_databases: $(q "select concat(d.kind,' ',d.database_name,' ',d.username) from $DB.app_databases d join $DB.apps a on a.id=d.app_id where a.slug='$SLUG'")"
  MY="mysql -h127.0.0.1 -u$APP_USER -p$APP_PASS -N -B"
  echo "own database, create+read: $($MY "$APP_DB" -e 'create table if not exists qa_probe (n int); select count(*) from qa_probe; drop table qa_probe;' 2>&1 | tail -1 | cut -c1-80)"
  for t in github_connections owner_sessions; do
    echo "read $DB.$t with the app's credential: $($MY -e "select count(*) from $DB.$t" 2>&1 | tail -1 | cut -c1-90)"
  done
  echo "show databases: $($MY -e 'show databases' 2>&1 | grep -v information_schema | paste -sd' ' | cut -c1-100)"
fi

echo "--- processo"
sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "
  let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
    const p=JSON.parse(s).find(x=>x.name==='$SLUG');
    console.log(p ? 'pm2: '+p.pm2_env.status+' pid='+p.pid+' script='+p.pm2_env.pm_exec_path.split('/').pop()+' out='+p.pm2_env.pm_out_log_path : 'pm2: unknown');
  })"
PORT=$(q "select p.port from $DB.apps a join $DB.app_ports p on p.app_id=a.id where a.slug='$SLUG' limit 1")
echo "banco: status=$(q "select status from $DB.apps where slug='$SLUG'") version=$(q "select version from $DB.apps where slug='$SLUG'") port=$PORT http=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "localhost:$PORT/")"
echo "--- segredos"
node "$W/envprobe.mjs" | grep -E "^pm2:$SLUG " | grep -oE '(INTERNAL_API_SECRET|GITHUB_CLIENT_SECRET|PLAY_PROBE_TOKEN)=[A-Z_]+' | paste -sd' '
echo "remote: $(git -C "$DIR" config --get remote.origin.url | sed -E 's#://[^@/]+@#://<CREDENTIAL>@#')"
echo "--- token no banco"
q "select concat(github_login,' active=',is_active,' prefix=',left(access_token,3),' clear=',access_token like 'gho_%') from $DB.github_connections order by id"
