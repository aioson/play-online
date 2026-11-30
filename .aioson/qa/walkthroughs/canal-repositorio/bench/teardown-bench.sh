#!/usr/bin/env bash
# Undoes setup-bench.sh and every probe app. Runs inside aioson-vps as root.
W=/var/tmp/crp
for row in $(mysql -N -B -e "select concat(a.slug,':',p.port) from aioson_play_online.apps a join aioson_play_online.app_ports p on p.app_id=a.id where a.slug like 'crp-%'"); do
  bash $W/uninstall-probe.sh "${row%%:*}" "${row##*:}" | tail -1 | cut -c1-120
done
rm -rf /opt/aioson/play-online/apps/crp-*
mysql -N -B -e "delete from aioson_play_online.github_connections" 
for db in $(mysql -N -B -e "select schema_name from information_schema.schemata where schema_name like 'app\_crp\_%'"); do mysql -e "drop database \`$db\`"; done
curl -sf -X DELETE localhost:2019/id/qa-fake-github >/dev/null && echo "caddy route removed"
systemctl stop qa-fake-github 2>/dev/null; systemctl reset-failed qa-fake-github 2>/dev/null
sed -i '/qa-crp/d' /etc/hosts 2>/dev/null || { grep -v qa-crp /etc/hosts > $W/hosts.new; cat $W/hosts.new > /etc/hosts; }
rm -f /usr/local/share/ca-certificates/qa-crp-caddy.crt; update-ca-certificates --fresh >/dev/null 2>&1
[ -f $W/env.bak ] && cp -p $W/env.bak /opt/aioson/play-online/.env && chown aioson:aioson /opt/aioson/play-online/.env && chmod 600 /opt/aioson/play-online/.env
systemctl restart aioson-play-online aioson-panel
for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:3003/login && break; sleep 2; done
sleep 3
# db-probe was fresh-started with the synthetic values; leave it on the real env.
if ! grep -q '^PORT=' /opt/aioson/play-online/apps/db-probe/.env; then
  PORT=$(mysql -N -B -e "select p.port from aioson_play_online.apps a join aioson_play_online.app_ports p on p.app_id=a.id where a.slug='db-probe' limit 1")
  printf 'PORT=%s\n' "$PORT" >> /opt/aioson/play-online/apps/db-probe/.env
fi
sudo -u aioson bash -lc 'pm2 delete db-probe >/dev/null 2>&1; pm2 save --force >/dev/null 2>&1'
ENVJSON=$(node -e "const f=require('fs').readFileSync('/opt/aioson/play-online/apps/db-probe/.env','utf8');const o={};for(const l of f.split('\n')){if(!l||l.startsWith('#')||!l.includes('='))continue;const i=l.indexOf('=');if(l.slice(0,i)==='PORT')continue;o[l.slice(0,i)]=l.slice(i+1).replace(/^\"|\"\$/g,'')}console.log(JSON.stringify({slug:'db-probe',values:o,restart:true,actorUserId:'local-778d4532ca32'}))")
node $W/trpc.mjs apps.env.set "$ENVJSON" | cut -c1-120
sleep 5
node $W/envprobe.mjs | grep -E '^pm2:db-probe' | cut -c1-300
echo "hosts: $(grep -c qa-crp /etc/hosts) ca: $(ls /usr/local/share/ca-certificates | grep -c qa-crp) synthetic-in-env: $(grep -c 'qa-synthetic' /opt/aioson/play-online/.env)"
systemctl is-active aioson-play-online aioson-panel aioson-auth caddy | paste -sd' '

rm -rf "$W/env.bak" "$W/git" "$W/seed" "$W/hosts.new"
