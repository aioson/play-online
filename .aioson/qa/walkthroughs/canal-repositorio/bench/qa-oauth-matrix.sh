#!/usr/bin/env bash
# Hostile matrix of the OAuth start and return, at the real host, with and without
# the owner's session. $1 is a Netscape cookie file holding that session.
set -uo pipefail
W=/var/tmp/crp
HOST=play.127-0-0-1.sslip.io
BASE="https://$HOST"
SESSION=${1:-$W/qa-session.cookie}
JAR=$W/qa-jar.cookie
RESOLVE="--resolve $HOST:443:127.0.0.1"

exchanges() { grep -c '"oauthExchange":true' "$W/fake.log"; }
accounts() { mysql -N -B -e "select concat(github_login,'=',is_active) from aioson_play_online.github_connections order by id" | paste -sd' '; }
hit() {
  # hit <label> <url> <cookie args...>: status, raw Location, state Set-Cookie, new exchanges.
  local label=$1 url=$2; shift 2
  local before; before=$(exchanges)
  local headers; headers=$(curl -sk $RESOLVE -D - -o /dev/null "$@" "$url")
  local status; status=$(printf '%s' "$headers" | head -1 | cut -d' ' -f2)
  local location; location=$(printf '%s' "$headers" | grep -i '^location:' | tr -d '\r' | cut -d' ' -f2- | cut -c1-110)
  local cookie; cookie=$(printf '%s' "$headers" | grep -iE '^set-cookie: (__Host-)?aioson_github_oauth_state' | tr -d '\r' | sed -E 's/=[0-9a-f]{20,}/=<state>/' | cut -d' ' -f2-)
  echo "[$label] status=$status location=$location exchanges+=$(( $(exchanges) - before ))"
  [ -n "$cookie" ] && echo "    set-cookie: $cookie"
}
fresh_jar() { cp "$SESSION" "$JAR"; }
start_flow() {
  # Runs the real start and leaves the state cookie in the jar; prints the state.
  fresh_jar
  curl -sk $RESOLVE -D - -o /dev/null -b "$JAR" -c "$JAR" "$BASE/api/github/connect" | grep -i '^location:' | tr -d '\r' | grep -oE 'state=[0-9a-f]+' | cut -d= -f2
}

echo "accounts before: $(accounts)"

echo; echo "=== QA-CRP-F1: what the browser receives"
hit 'anon callback, no params' "$BASE/api/github/callback"
echo "    curl resolves it to: $(curl -sk $RESOLVE -o /dev/null -w '%{redirect_url}' "$BASE/api/github/callback")"

echo; echo "=== SF-04: no session"
hit 'anon callback with code+state' "$BASE/api/github/callback?code=attacker-3&state=abc"
hit 'anon connect' "$BASE/api/github/connect"

echo; echo "=== SF-05: with the owner's session"
fresh_jar
AUTHORIZE=$(curl -sk $RESOLVE -D - -o /dev/null -b "$JAR" -c "$JAR" "$BASE/api/github/connect" | grep -i '^location:' | tr -d '\r' | cut -d' ' -f2-)
echo "[start] authorize host+params: $(printf '%s' "$AUTHORIZE" | sed -E 's/state=[0-9a-f]+/state=<state>/; s/client_id=[^&]+/client_id=<id>/' | cut -c1-170)"
fresh_jar
hit 'start, cookie attributes' "$BASE/api/github/connect" -b "$JAR"
echo "    state length: $(start_flow | tr -d '\n' | wc -c)"

STATE=$(start_flow)
hit 'matching state, owner code' "$BASE/api/github/callback?code=owner-1&state=$STATE" -b "$JAR" -c "$JAR"
hit 'REPLAY of the same URL' "$BASE/api/github/callback?code=attacker-4&state=$STATE" -b "$JAR" -c "$JAR"

STATE=$(start_flow)
OTHER=$(printf '%s' "$STATE" | tr '0-9a-f' '1-9a-f0')
hit 'wrong state, same length' "$BASE/api/github/callback?code=attacker-5&state=$OTHER" -b "$JAR" -c "$JAR"
hit 'right state after a refusal (single use)' "$BASE/api/github/callback?code=attacker-6&state=$STATE" -b "$JAR" -c "$JAR"

STATE=$(start_flow)
hit 'cookie present, no state param' "$BASE/api/github/callback?code=attacker-7" -b "$JAR" -c "$JAR"

STATE=$(start_flow)
hit 'cookie present, short state' "$BASE/api/github/callback?code=attacker-8&state=a" -b "$JAR" -c "$JAR"

STATE=$(start_flow)
hit 'cookie present, multibyte state' "$BASE/api/github/callback?code=attacker-9&state=%C3%A9%C3%A9" -b "$JAR" -c "$JAR"

hit 'session only, no state cookie' "$BASE/api/github/callback?code=attacker-10&state=$STATE" -b "$SESSION"

STATE=$(start_flow)
hit 'owner denied at GitHub: right state, no code' "$BASE/api/github/callback?error=access_denied&state=$STATE" -b "$JAR" -c "$JAR"

echo; echo "accounts after: $(accounts)"
rm -f "$JAR"
