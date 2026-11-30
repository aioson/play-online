#!/usr/bin/env bash
# SF-04, SF-05 and SF-06 with a real session cookie the database already expired.
# Restores the row at the end, so the signed-in browser keeps working.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
HOST=play.127-0-0-1.sslip.io
SESSION=$W/qa-session.cookie
RESOLVE="--resolve $HOST:443:127.0.0.1"
q() { mysql -N -B -e "$1"; }
accounts() { q "select concat(github_login,'=',is_active) from $DB.github_connections order by id" | paste -sd' '; }
exchanges() { grep -c '"oauthExchange":true' "$W/fake.log"; }
action_id() { node "$W/action-ids.mjs" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).$1.id))"; }

q "drop table if exists $DB.qa_session_backup; create table $DB.qa_session_backup as select id, expires_at from $DB.owner_sessions where revoked_at is null and expires_at > now()"
echo "sessions expired for this test: $(q "select count(*) from $DB.qa_session_backup")"
q "update $DB.owner_sessions set expires_at = now() - interval 1 day where id in (select id from $DB.qa_session_backup)"

echo "accounts before: $(accounts) | exchanges: $(exchanges)"
echo "connect:    $(curl -sk $RESOLVE -b "$SESSION" -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' "https://$HOST/api/github/connect")"
echo "callback:   $(curl -sk $RESOLVE -b "$SESSION" -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' "https://$HOST/api/github/callback?code=attacker-11&state=abc")"
echo "switch:     $(curl -sk $RESOLVE -b "$SESSION" -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' -F "\$ACTION_ID_$(action_id switchGitHubAccountAction)=" -F 'login=qa-owner' "https://$HOST/repository")"
echo "disconnect: $(curl -sk $RESOLVE -b "$SESSION" -o /dev/null -w 'status=%{http_code} location=%{redirect_url}' -F "\$ACTION_ID_$(action_id disconnectGitHubAction)=" -F 'login=qa-owner' "https://$HOST/repository")"
echo "accounts after:  $(accounts) | exchanges: $(exchanges)"

q "update $DB.owner_sessions s join $DB.qa_session_backup b on b.id = s.id set s.expires_at = b.expires_at; drop table $DB.qa_session_backup"
echo "restored; panel with the session: $(curl -sk $RESOLVE -b "$SESSION" -o /dev/null -w 'status=%{http_code}' "https://$HOST/repository")"
