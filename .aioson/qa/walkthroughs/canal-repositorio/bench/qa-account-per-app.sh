#!/usr/bin/env bash
# The redeploy of a private repository keeps using the account that installed it,
# whichever account is active by then. Without this, removing the token from the remote
# (SF-08) would have broken the redeploy for an owner with two accounts. Needs crp-probe
# installed through the panel by qa-owner.
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
SLUG=crp-probe
REPO=$W/git/acme/crp-probe.git
q() { mysql -N -B -e "$1"; }
sha() { printf '%s' "$1" | sha256sum | cut -c1-12; }
sent() {
  tail -n +"$(( $1 + 1 ))" "$W/fake.log" | grep '"path":"/acme/crp-probe.git/' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c={};for(const l of s.trim().split('\n').filter(Boolean)){const j=JSON.parse(l);const a=j.auth==='none'?'none':j.auth.user+':'+j.auth.secretSha;c[a]=(c[a]||0)+1}console.log(JSON.stringify(c))})"
}
redeploy() {
  git -C "$W/seed" pull -q "$REPO" main 2>/dev/null
  date +%s%N > "$W/seed/QA_REDEPLOY"
  git -C "$W/seed" add -A
  git -C "$W/seed" -c user.email=qa@bench.test -c user.name=qa commit -qm redeploy
  git -C "$W/seed" push -q "$REPO" main
  chown -R aioson:aioson "$W/git"
  node "$W/trpc.mjs" deploy.trigger "{\"slug\":\"$SLUG\"}" | cut -c1-130
}

echo "recorded on the app: $(q "select json_extract(manifest_snapshot,'\$.githubLogin') from $DB.apps where slug='$SLUG'")"
echo "installer (qa-owner) sha: $(sha gho_qa_owner-1) | other (qa-other) sha: $(sha gho_qa_other-1)"

echo "--- another account connected and active"
q "update $DB.github_connections set is_active=0"
q "insert into $DB.github_connections (github_login, access_token, avatar_url, is_active, connected_at, updated_at) values ('qa-other', 'gho_qa_other-1', null, 1, now(), now())"
q "select concat(github_login,' active=',is_active) from $DB.github_connections order by id"
MARK=$(wc -l < "$W/fake.log")
redeploy
echo "git sent: $(sent "$MARK")"

echo "--- the installing account disconnected: falls back to the active one"
q "delete from $DB.github_connections where github_login='qa-owner'"
MARK=$(wc -l < "$W/fake.log")
redeploy
echo "git sent: $(sent "$MARK")"

q "delete from $DB.github_connections where github_login='qa-other'"
