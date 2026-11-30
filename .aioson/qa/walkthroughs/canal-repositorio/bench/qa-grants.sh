#!/usr/bin/env bash
# The `_` wildcard in database grants, on the real server. `setup` plants a user with the
# old unescaped grant on a real app's row and a neighbour database its name matches;
# `check` reads what that user reaches after the core booted. The data of a planted
# neighbour is synthetic and removed at the end of `check`.
set -uo pipefail
DB=aioson_play_online
SLUG=db-probe
q() { mysql -N -B -e "$1"; }
field() { node -e "const u=new URL(process.argv[1]);console.log(({user:u.username,password:u.password,db:u.pathname.slice(1)})[process.argv[2]])" "$1" "$2"; }
URL=$(sed -n 's/^DATABASE_URL=//p' "/opt/aioson/play-online/apps/$SLUG/.env" | head -1 | tr -d '"')
U=$(field "$URL" user); P=$(field "$URL" password); D=$(field "$URL" db)
# The neighbour: one `_` of the name swapped for a letter.
N=$(printf '%s' "$D" | sed 's/_\([^_]*\)$/x\1/')

case "${1:-check}" in
setup)
  echo "app user=$U database=$D neighbour=$N"
  for host in $(q "select Host from mysql.db where User='$U'"); do
    mysql -e "revoke all privileges on \`${D//_/\\_}\`.* from '$U'@'$host'" 2>/dev/null
    mysql -e "grant all privileges on \`$D\`.* to '$U'@'$host'"
  done
  mysql -e "flush privileges; create database if not exists \`$N\`; create table if not exists \`$N\`.secret (n int); insert into \`$N\`.secret values (42);"
  echo "mysql.db: $(q "select concat(Db,'@',Host) from mysql.db where User='$U'" | paste -sd' ')"
  echo "old grant, read the neighbour: $(mysql -h127.0.0.1 -u"$U" -p"$P" -N -B -e "select n from \`$N\`.secret" 2>&1 | tail -1 | cut -c1-70)"
  ;;
check)
  echo "mysql.db: $(q "select concat(Db,'@',Host) from mysql.db where User='$U'" | paste -sd' ')"
  echo "read the neighbour: $(mysql -h127.0.0.1 -u"$U" -p"$P" -N -B -e "select n from \`$N\`.secret" 2>&1 | tail -1 | cut -c1-80)"
  echo "own database: $(mysql -h127.0.0.1 -u"$U" -p"$P" -N -B "$D" -e 'create table qa_t (n int); insert into qa_t values (1); select count(*) from qa_t; drop table qa_t' 2>&1 | tail -1 | cut -c1-70)"
  echo "show databases: $(mysql -h127.0.0.1 -u"$U" -p"$P" -N -B -e 'show databases' 2>&1 | grep -v information_schema | paste -sd' ')"
  mysql -e "drop database if exists \`$N\`"
  ;;
esac
