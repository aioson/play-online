#!/usr/bin/env bash
# SF-02, as an upgrade finds it: apps whose ecosystem and process were produced by the
# old code. Each process inherits the WHOLE root .env, and the file shadows only the
# two keys the old code shadowed. One app is stopped before the upgrade. Names only.
#
#   qa-old-process.sh plant <slug>...   make these apps old
#   qa-old-process.sh upgrade           the full sequence on flow-deck, bg-probe, db-probe
set -uo pipefail
W=/var/tmp/crp
DB=aioson_play_online
ROOT=/opt/aioson/play-online
ACTOR=local-778d4532ca32
q() { mysql -N -B -e "$1"; }
trpc() { node "$W/trpc.mjs" "$1" "{\"slug\":\"$2\",\"actorUserId\":\"$ACTOR\"}" | cut -c1-110; }
core_restart() { systemctl restart aioson-play-online; for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:5181/health && break; sleep 1; done; sleep 8; }
names_of() {
  sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      console.log(JSON.parse(s).map(p=>p.name).filter(n=>n==='$1'||n.startsWith('$1.')).join(' '));
    })"
}
table() {
  # One line per PM2 process: status, pid, and every secret-shaped root key by state.
  node "$W/envprobe.mjs" | grep -E '^pm2:' | while read -r line; do
    echo "  $(echo "$line" | cut -d' ' -f1) $(echo "$line" | cut -d' ' -f2 | cut -d'-' -f1) $(echo "$line" | grep -oE '(INTERNAL_API_SECRET|GITHUB_CLIENT_SECRET|DELIVERY_WEBHOOK_SECRET|PLAY_PROBE_TOKEN|DATABASE_URL)=[A-Z_]+' | sed -E 's/INTERNAL_API_SECRET/INTERNAL/; s/GITHUB_CLIENT_SECRET/GH_SECRET/; s/DELIVERY_WEBHOOK_SECRET/WEBHOOK/; s/PLAY_PROBE_TOKEN/PROBE/; s/DATABASE_URL/DB/; s/SAME_AS_ROOT/ROOT!/' | tr '\n' ' ')"
  done
  sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      const stopped=JSON.parse(s).filter(p=>p.pm2_env.status!=='online').map(p=>p.name+'='+p.pm2_env.status);
      console.log('  not online:', stopped.join(' ')||'none');
    })"
}
plant() {
  local slug=$1
  node -e "
    const { readFileSync, writeFileSync } = require('fs');
    const path='$ROOT/ecosystem/$slug.config.js';
    const raw=readFileSync(path,'utf8');
    const start=raw.indexOf('module.exports =');
    const eco=JSON.parse(raw.slice(start+'module.exports ='.length).trim().replace(/;\s*\$/,''));
    const newKeys=['INTERNAL_API_SECRET','GITHUB_CLIENT_SECRET','DELIVERY_WEBHOOK_SECRET','PLAY_TENANT_SERVICE_TOKEN','PLAY_PROBE_TOKEN','PLAY_PROVISION_TOKEN','HOSTING_API_KEY'];
    for (const app of eco.apps) for (const k of newKeys) delete app.env[k];
    writeFileSync(path, raw.slice(0,start)+'module.exports = '+JSON.stringify(eco,null,2)+';\n');
  "
  local names; names=$(names_of "$slug")
  # From a file: on a sudo command line the values would land in SUDO_COMMAND.
  printf '%s\n' 'set -a' ". $ROOT/.env" 'set +a' "pm2 delete $names >/dev/null 2>&1" "pm2 start $ROOT/ecosystem/$slug.config.js >/dev/null 2>&1" > "$W/plant.sh"
  sudo -u aioson bash -l "$W/plant.sh"
  rm -f "$W/plant.sh"
}
audit_count() { q "select count(*) from $DB.install_audit_log where metadata like '%boot_repair%'"; }

case "${1:-upgrade}" in
plant) shift; for s in "$@"; do plant "$s"; done; sleep 4; table ;;
upgrade)
  echo "--- 1. old apps"
  for s in flow-deck bg-probe db-probe; do plant "$s"; done
  sleep 5; table

  echo "--- 2. the owner stops db-probe before the upgrade"
  trpc apps.stop db-probe; sleep 1; table
  A0=$(audit_count)

  echo "--- 3. upgrade: the core restarts"
  core_restart
  journalctl -u aioson-play-online --no-pager -n 30 | grep -E 'apps repaired|app repair' | tail -1 | sed -E 's/.*\[server-boot\]/  [server-boot]/' | cut -c1-120
  table
  A1=$(audit_count)
  echo "  new audit rows: $((A1-A0))"
  q "select concat('  ',a.slug,' ',l.action,' ',l.result,' ',l.metadata) from $DB.install_audit_log l left join $DB.apps a on a.id=l.app_id where l.metadata like '%boot_repair%' order by l.id desc limit $((A1-A0))" | cut -c1-210

  echo "--- 4. second boot: nothing to do"
  core_restart; table
  echo "  new audit rows: $(( $(audit_count) - A1 ))"

  echo "--- 5. apps.restart keeps it clean"
  trpc apps.restart flow-deck; trpc apps.restart bg-probe; sleep 5; table

  echo "--- 6. the owner starts db-probe"
  trpc apps.start db-probe; sleep 5; table

  echo "--- 7. health, and every root key that still reaches a process with the same value"
  q "select a.slug, a.status, p.port from $DB.apps a join $DB.app_ports p on p.app_id=a.id where p.process_name='default'" | while read -r s st port; do echo "  $s banco=$st http=$(curl -s -m 5 -o /dev/null -w '%{http_code}' "localhost:$port/")"; done
  node "$W/env-crosscheck.mjs" | sed 's/^/  /'
  ;;
esac
