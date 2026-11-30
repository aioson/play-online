#!/usr/bin/env bash
# SF-08 and the SF-12 caveat through the real deploy.trigger, plus a remote written
# the way the old code wrote it. Tokens only by sha. $1 = slug.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
SLUG=${1:-crp-probe}
DIR=/opt/aioson/play-online/apps/$SLUG
REPO=$W/git/acme/crp-probe.git
sha() { printf '%s' "$1" | sha256sum | cut -c1-12; }
q() { mysql -N -B -e "$1"; }
core_restart() { systemctl restart aioson-play-online; for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:5181/health && break; sleep 1; done; sleep 6; }
delta() {
  tail -n +"$(( $1 + 1 ))" "$W/fake.log" | grep '"path":"/acme/crp-probe.git/' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      const c={};
      for (const l of s.trim().split('\n').filter(Boolean)) {
        const j=JSON.parse(l);
        const a=j.auth==='none'?'none':j.auth.user+':'+j.auth.secretSha;
        const k=j.host+' '+a; c[k]=(c[k]||0)+1;
      }
      console.log(JSON.stringify(c));
    })"
}
remote_state() { git -C "$DIR" config --get remote.origin.url | sed -E 's#://[^@/]+@#://<CREDENTIAL>@#'; }

OWNER=$(q "select access_token from $DB.github_connections where github_login='qa-owner'")
echo "active (qa-owner) sha: $(sha "$OWNER") | inactive (qa-attacker) sha: $(sha gho_qa_attacker-1)"

echo; echo "--- 1. a new commit on the remote, and an inactive account with a lower id (what the old findFirst returned)"
git -C "$W/seed" pull -q "$REPO" main 2>/dev/null
date +%s > "$W/seed/QA_REDEPLOY"
git -C "$W/seed" add -A
git -C "$W/seed" -c user.email=qa@bench.test -c user.name=qa commit -qm redeploy
git -C "$W/seed" push -q "$REPO" main
chown -R aioson:aioson "$W/git"
NEW=$(git -C "$W/seed" rev-parse --short HEAD)
BEFORE=$(git -C "$DIR" rev-parse --short HEAD)
OWNER_ID=$(q "select id from $DB.github_connections where github_login='qa-owner'")
q "insert into $DB.github_connections (id, github_login, access_token, avatar_url, is_active, connected_at, updated_at) values ($((OWNER_ID-1)), 'qa-attacker', 'gho_qa_attacker-1', null, 0, now() + interval 1 day, now())"
q "select concat(id,' ',github_login,' active=',is_active) from $DB.github_connections order by id"

echo; echo "--- 2. deploy.trigger"
MARK=$(wc -l < "$W/fake.log")
rm -f "$DIR/.qa-probe-preinstall.json"
node "$W/trpc.mjs" deploy.trigger "{\"slug\":\"$SLUG\"}" | cut -c1-260
echo "commit: $BEFORE -> $(git -C "$DIR" rev-parse --short HEAD) (remote head $NEW)"
echo "git sent: $(delta "$MARK")"
echo "remote: $(remote_state)"
echo "token files under .git: $(grep -rlF "$OWNER" "$DIR/.git" 2>/dev/null | wc -l)"
echo "--- F2b, in the runner of the core: root .env keys the npm ci child received"
node "$W/env-crosscheck.mjs" "$DIR/.qa-probe-preinstall.json" | grep -E '^/opt'
node -e "const r=JSON.parse(require('fs').readFileSync('$DIR/.qa-probe-preinstall.json','utf8'));console.log('listed secrets not absent:',Object.entries(r.secrets).filter(([,v])=>v!=='ABSENT').map(([k,v])=>k+'='+v).join(' ')||'none')"

q "delete from $DB.github_connections where github_login='qa-attacker'"

echo; echo "--- 3. no active account: must fail cleanly, without hanging on a prompt"
q "update $DB.github_connections set is_active=0"
START=$(date +%s)
node "$W/trpc.mjs" deploy.trigger "{\"slug\":\"$SLUG\"}" | sed -E 's/x-access-token:[^@]+@/<CREDENTIAL>@/' | cut -c1-260
echo "took $(( $(date +%s) - START ))s"
q "update $DB.github_connections set is_active=1 where github_login='qa-owner'"

echo; echo "--- 4. a remote written by the old code: the boot removes the credential"
sudo -u aioson git -C "$DIR" remote set-url origin "https://x-access-token:$OWNER@github.com/acme/crp-probe.git"
echo "planted: $(remote_state)"
core_restart
echo "after boot: $(remote_state)"
echo "token files under .git: $(grep -rlF "$OWNER" "$DIR/.git" 2>/dev/null | wc -l)"
echo "boot log: $(journalctl -u aioson-play-online --no-pager -n 40 | grep -E 'apps repaired|app repair' | tail -1 | sed -E 's/.*\[server-boot\]/[server-boot]/' | cut -c1-120)"
TABLE=$(q "show tables from $DB like '%audit%'" | grep -v install | head -1)
ROW=$(q "select count(*) from $DB.$TABLE where metadata like '%git_remote_credential_removed%'")
echo "audit table=$TABLE repair rows=$ROW rows holding the token=$(q "select count(*) from $DB.$TABLE where metadata like '%$OWNER%'")"
core_restart
echo "second boot, repair rows=$(q "select count(*) from $DB.$TABLE where metadata like '%git_remote_credential_removed%'")"
