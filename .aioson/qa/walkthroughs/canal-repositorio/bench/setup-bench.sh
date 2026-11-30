#!/usr/bin/env bash
# QA scaffolding for the canal-repositorio review. Everything here is undone by
# teardown-bench.sh. Runs inside aioson-vps as root.
set -euo pipefail
W=/var/tmp/crp
ENV_FILE=/opt/aioson/play-online/.env
CA_SRC=/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt

# Root .env: keep a copy, then give the channel synthetic secrets to look for.
[ -f "$W/env.bak" ] || cp -p "$ENV_FILE" "$W/env.bak"
cp "$CA_SRC" "$W/caddy-root.crt"; chmod 644 "$W/caddy-root.crt"
set_var() {
  if grep -q "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
}
set_var GITHUB_CLIENT_ID qa-synthetic-client-id
set_var GITHUB_CLIENT_SECRET qa-synthetic-client-secret-0123456789
set_var DELIVERY_WEBHOOK_SECRET qa-synthetic-webhook-secret-0123456789
set_var PLAY_PROBE_TOKEN qa-synthetic-probe-token-0123456789abcdef
set_var NODE_EXTRA_CA_CERTS "$W/caddy-root.crt"
chown aioson:aioson "$ENV_FILE"; chmod 600 "$ENV_FILE"

# Names resolve to the bench Caddy; the system store trusts its internal CA.
grep -q 'qa-crp' /etc/hosts || printf '127.0.0.1 github.com api.github.com evil.test # qa-crp\n' >> /etc/hosts
cp "$CA_SRC" /usr/local/share/ca-certificates/qa-crp-caddy.crt
update-ca-certificates >/dev/null 2>&1 || true

# Repository: real package with scripts that run during the install.
REPO="$W/git/acme/crp-probe.git"
if [ ! -d "$REPO" ]; then
  mkdir -p "$W/git/acme" "$W/seed"
  git init -q --bare -b main "$REPO"
  cd "$W/seed"
  git init -q -b main .
  cp "$W/probe.js" probe.js
  cat > package.json <<'JSON'
{"name":"crp-probe","version":"1.0.0","private":true,"scripts":{"preinstall":"node probe.js preinstall","build":"node probe.js build","start":"node probe.js start && node server.js"}}
JSON
  cat > server.js <<'JS'
require('node:http').createServer((_q, s) => s.end('crp-probe')).listen(process.env.PORT);
JS
  git add -A
  git -c user.email=qa@bench.test -c user.name=qa commit -qm seed
  git push -q "$REPO" main
fi
chown -R aioson:aioson "$W"
chmod 755 "$W"

# Fake GitHub behind the bench Caddy, first route so it wins.
systemctl stop qa-fake-github 2>/dev/null || true
systemctl reset-failed qa-fake-github 2>/dev/null || true
: > "$W/fake.log"; chown aioson:aioson "$W/fake.log"
systemd-run --quiet --unit=qa-fake-github --uid=aioson --setenv=PATH="$PATH" --setenv=HOME=/home/aioson /usr/bin/env node "$W/fake-github.mjs"
curl -sf -X DELETE localhost:2019/id/qa-fake-github >/dev/null 2>&1 || true
curl -sf -X PUT -H 'content-type: application/json' localhost:2019/config/apps/http/servers/srv0/routes/0 \
  -d '{"@id":"qa-fake-github","match":[{"host":["github.com","api.github.com","evil.test","qa-sibling.127-0-0-1.sslip.io"]}],"handle":[{"handler":"reverse_proxy","upstreams":[{"dial":"127.0.0.1:18080"}]}],"terminal":true}'

systemctl restart aioson-play-online aioson-panel
for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:3003/login && break; sleep 2; done
sleep 3
echo "git-ls-remote-github: $(git -c credential.helper= ls-remote https://x:y@github.com/acme/crp-probe.git 2>&1 | head -1 | cut -c1-60)"
echo "git-ls-remote-evil-noauth: $(GIT_TERMINAL_PROMPT=0 git ls-remote https://evil.test/acme/crp-probe.git 2>&1 | head -1 | cut -c1-90)"
echo "node-fetch-github: $(sudo -u aioson NODE_EXTRA_CA_CERTS=$W/caddy-root.crt node -e "fetch('https://api.github.com/user',{headers:{authorization:'Bearer gho_qa_x'}}).then(r=>r.json()).then(j=>console.log(JSON.stringify(j))).catch(e=>console.log('ERR',e.cause&&e.cause.code||e.message))")"
systemctl is-active qa-fake-github aioson-play-online aioson-panel | paste -sd' '
