#!/usr/bin/env bash
# SF-06: the account actions with no session, in both shapes Next accepts, and with
# a session the database already expired. $1 = setup | anon | restore-expiry
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
HOST=play.127-0-0-1.sslip.io
RESOLVE="--resolve $HOST:443:127.0.0.1"
accounts() { mysql -N -B -e "select concat(github_login,'=',is_active) from $DB.github_connections order by id" | paste -sd' '; }
action_id() { node "$W/action-ids.mjs" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).$1.id))"; }
form_shape() { curl -sk $RESOLVE -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' "${@:3}" -F "\$ACTION_ID_$1=" -F "login=$2" "https://$HOST/repository"; }
header_shape() { curl -sk $RESOLVE -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' "${@:3}" -H "Next-Action: $1" -F '0=["$K1"]' -F "1_login=$2" "https://$HOST/repository"; }

case "${1:-anon}" in
setup)
  OWNER_ID=$(mysql -N -B -e "select id from $DB.github_connections where github_login='qa-owner'")
  mysql -N -B -e "insert into $DB.github_connections (id, github_login, access_token, avatar_url, is_active, connected_at, updated_at) values ($((OWNER_ID-1)), 'qa-attacker', 'gho_qa_attacker-1', null, 0, now(), now())"
  echo "accounts: $(accounts)"
  ;;
anon)
  SWITCH=$(action_id switchGitHubAccountAction)
  DISCONNECT=$(action_id disconnectGitHubAction)
  echo "accounts before: $(accounts)"
  echo "anon switch, form shape:      $(form_shape "$SWITCH" qa-attacker)"
  echo "anon switch, header shape:    $(header_shape "$SWITCH" qa-attacker)"
  echo "anon disconnect, form shape:  $(form_shape "$DISCONNECT" qa-owner)"
  echo "anon disconnect, header shape:$(header_shape "$DISCONNECT" qa-owner)"
  echo "forged cookie, disconnect:    $(form_shape "$DISCONNECT" qa-owner -b 'aioson_session=forged-value')"
  echo "accounts after:  $(accounts)"
  ;;
esac
