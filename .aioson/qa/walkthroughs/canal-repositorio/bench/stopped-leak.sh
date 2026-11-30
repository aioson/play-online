#!/usr/bin/env bash
# App parado durante o upgrade: o processo antigo carrega uma chave do Play, o boot
# do core não reinicia app parado, e o dono religa depois. O valor é sintético.
#
#   stopped-leak.sh [slug]    (padrão: db-probe; bg-probe cobre um app com worker)
#
# Esperado no fim: todo processo do app com INTERNAL_API_SECRET=EMPTY e http=200.
set -uo pipefail
W=/var/tmp/crp
SLUG=${1:-db-probe}
ROOT=/opt/aioson/play-online
ACTOR=local-778d4532ca32
OLD_CONFIG="$W/old-$SLUG.config.js"

core_restart() {
  systemctl restart aioson-play-online
  for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:5181/health && break; sleep 1; done
  sleep 6
}
pm2_status() {
  sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      for (const p of JSON.parse(s)) {
        if (p.name!=='$SLUG' && !p.name.startsWith('$SLUG.')) continue;
        console.log('pm2:', p.name, p.pm2_env.status, 'pid='+p.pid, 'pm2_env.INTERNAL_API_SECRET='+(p.pm2_env.INTERNAL_API_SECRET?'SET':'EMPTY'));
      }
    })"
}
leak_state() {
  node "$W/envprobe.mjs" | grep -E "^pm2:$SLUG[ .]" | while read -r line; do
    echo "env: $(echo "$line" | cut -d' ' -f1) $(echo "$line" | grep -oE 'INTERNAL_API_SECRET=[A-Z_]+')"
  done
}

echo "--- 1. processo antigo: ecosystem sem as chaves vazias, chave herdada do chamador"
node -e "
  const eco=require('$ROOT/ecosystem/$SLUG.config.js');
  for (const app of eco.apps) for (const [k,v] of Object.entries(app.env)) if (v==='') delete app.env[k];
  require('fs').writeFileSync('$OLD_CONFIG','module.exports = '+JSON.stringify(eco));
"
chown aioson "$OLD_CONFIG"
sudo -u aioson bash -lc "pm2 jlist 2>/dev/null" | node -e "
  let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
    console.log(JSON.parse(s).map(p=>p.name).filter(n=>n==='$SLUG'||n.startsWith('$SLUG.')).join(' '));
  })" > "$W/old-names.txt"
# Por arquivo: na linha de comando, o marcador ficaria em SUDO_COMMAND, no ambiente do app.
printf '%s\n' "pm2 delete $(cat "$W/old-names.txt") >/dev/null 2>&1" "INTERNAL_API_SECRET=synthetic-leak-marker pm2 start $OLD_CONFIG >/dev/null 2>&1" > "$W/plant.sh"
sudo -u aioson bash -l "$W/plant.sh"
rm -f "$W/plant.sh" "$W/old-names.txt"
sleep 4
pm2_status
leak_state

echo "--- 2. o dono para o app"
node "$W/trpc.mjs" apps.stop "{\"slug\":\"$SLUG\",\"actorUserId\":\"$ACTOR\"}" | cut -c1-160
pm2_status

echo "--- 3. upgrade: reinicia o core e deixa o reparo do boot rodar"
core_restart
journalctl -u aioson-play-online --no-pager -n 40 | grep -E 'apps repaired|app repair' | tail -2
pm2_status

echo "--- 4. o dono religa o app pelo painel"
node "$W/trpc.mjs" apps.start "{\"slug\":\"$SLUG\",\"actorUserId\":\"$ACTOR\"}" | cut -c1-160
sleep 5
pm2_status
leak_state
PORT=$(mysql -N -B -e "select p.port from aioson_play_online.apps a join aioson_play_online.app_ports p on p.app_id=a.id where a.slug='$SLUG' limit 1")
echo "http=$(curl -s -o /dev/null -w '%{http_code}' "localhost:$PORT/") status_no_banco=$(mysql -N -B -e "select status from aioson_play_online.apps where slug='$SLUG'")"

echo "--- 5. um segundo boot não mexe em nada"
BEFORE=$(pm2_status | grep -oE 'pid=[0-9]+' | tr '\n' ' ')
core_restart
AFTER=$(pm2_status | grep -oE 'pid=[0-9]+' | tr '\n' ' ')
echo "pids antes: $BEFORE| depois: $AFTER"
