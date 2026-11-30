#!/usr/bin/env bash
# Real uninstall through the core, then checks whether the detached process survived.
slug="$1"; port="$2"
echo "before: port $port -> $(curl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)"
node /var/tmp/crp/trpc.mjs apps.uninstall "{\"slug\":\"$slug\",\"actorUserId\":\"local-778d4532ca32\"}" | cut -c1-200
sleep 2
echo "after:  port $port -> $(curl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/) row=$(mysql -N -B -e "select count(*) from aioson_play_online.apps where slug='$slug'") dir=$([ -d /opt/aioson/play-online/apps/$slug ] && echo present || echo gone)"
pid=$(ss -ltnp "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
if [ -n "$pid" ]; then
  pgid=$(ps -o pgid= -p "$pid" | tr -d ' ')
  echo "orphan pid=$pid pgid=$pgid user=$(ps -o user= -p "$pid") cwd=$(readlink /proc/$pid/cwd)"
  kill -TERM -- "-$pgid" 2>/dev/null; sleep 1
  echo "orphan killed by QA -> port $(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/)"
fi
