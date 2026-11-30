#!/usr/bin/env bash
# SF-17 and SF-18, against the real core: eight registrations at the same instant get
# eight different ports, the same slug twice is refused once, and the second install
# route is gone. Everything it registers is undone.
set -uo pipefail
W=/var/tmp/crp
A=local-778d4532ca32
REPO=https://github.com/acme/crp-probe.git
pids=()
for i in 1 2 3 4 5 6 7 8; do
  node "$W/trpc.mjs" repositoryInstall.register "{\"slug\":\"crp-race-$i\",\"repoUrl\":\"$REPO\",\"branch\":\"main\",\"actorUserId\":\"$A\"}" > "$W/race-$i.out" &
  pids+=($!)
done
node "$W/trpc.mjs" repositoryInstall.register "{\"slug\":\"crp-race-1\",\"repoUrl\":\"$REPO\",\"branch\":\"main\",\"actorUserId\":\"$A\"}" > "$W/race-dup.out" &
pids+=($!)
wait "${pids[@]}"
echo "ports: $(cat "$W"/race-[0-9].out | grep -oE '"port":[0-9]+' | cut -d: -f2 | sort -n | paste -sd' ')"
echo "distinct: $(cat "$W"/race-[0-9].out | grep -oE '"port":[0-9]+' | sort -u | wc -l) of $(cat "$W"/race-[0-9].out | grep -c '"port"')"
echo "same slug at the same time: $(cat "$W/race-dup.out" "$W/race-1.out" | cut -c1-90 | paste -sd'|')"
for i in 1 2 3 4 5 6 7 8; do
  node "$W/trpc.mjs" repositoryInstall.abort "{\"slug\":\"crp-race-$i\",\"actorUserId\":\"$A\"}" | cut -c1-60 | grep -v '"ok":true'
done
rm -f "$W"/race-*.out
echo "left: rows=$(mysql -N -B -e "select count(*) from aioson_play_online.apps where slug like 'crp-race-%'") ports=$(mysql -N -B -e "select count(*) from aioson_play_online.app_ports p left join aioson_play_online.apps a on a.id=p.app_id where a.id is null")"
echo "--- a running app cannot be aborted"
node "$W/trpc.mjs" repositoryInstall.abort "{\"slug\":\"flow-deck\",\"actorUserId\":\"$A\"}" | cut -c1-120
echo "--- a URL off github.com is refused by the core too"
node "$W/trpc.mjs" repositoryInstall.register "{\"slug\":\"crp-race-x\",\"repoUrl\":\"https://evil.test/a/b.git\",\"branch\":\"main\",\"actorUserId\":\"$A\"}" | cut -c1-110
echo "--- SF-18: the second install route"
node "$W/trpc.mjs" apps.installFromGitHub "{\"slug\":\"crp-race-y\",\"repoUrl\":\"$REPO\",\"branch\":\"main\",\"actorUserId\":\"$A\"}" | cut -c1-110
echo "--- caddy admin from the app's user (SF-10)"
sudo -u aioson curl -s -m 3 -o /dev/null -w 'status=%{http_code}\n' http://127.0.0.1:2019/config/
