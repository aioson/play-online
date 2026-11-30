#!/usr/bin/env bash
# LifecycleRestart.start now goes through the ecosystem: a worker the owner keeps
# stopped must stay stopped across a stop + start of the app, and come back clean.
set -uo pipefail
W=/var/tmp/crp
A=local-778d4532ca32
SLUG=bg-probe
WORKER=probe-worker
call() { node "$W/trpc.mjs" "$1" "$2" | cut -c1-110; }
state() {
  sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null' | node -e "
    let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
      for (const p of JSON.parse(s)) if (p.name.startsWith('$SLUG')) console.log('  '+p.name, p.pm2_env.status, 'INTERNAL='+(p.pm2_env.INTERNAL_API_SECRET?'SET':'EMPTY'));
    })"
  mysql -N -B -e "select concat('  row ',name,' desired=',desired_state,' state=',state) from aioson_play_online.background_workers w join aioson_play_online.apps a on a.id=w.app_id where a.slug='$SLUG'"
}
echo "--- the owner keeps the worker stopped"
call appWorkers.keepStopped "{\"slug\":\"$SLUG\",\"name\":\"$WORKER\",\"actorUserId\":\"$A\"}"; sleep 2; state
echo "--- stop + start of the app"
call apps.stop "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}"; sleep 2
call apps.start "{\"slug\":\"$SLUG\",\"actorUserId\":\"$A\"}"; sleep 5; state
echo "--- the owner starts the worker again"
call appWorkers.start "{\"slug\":\"$SLUG\",\"name\":\"$WORKER\",\"actorUserId\":\"$A\"}"; sleep 4; state
node "$W/envprobe.mjs" | grep -E "^pm2:$SLUG" | while read -r l; do echo "  $(echo "$l" | cut -d' ' -f1) $(echo "$l" | grep -oE 'INTERNAL_API_SECRET=[A-Z_]+')"; done
