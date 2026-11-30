#!/usr/bin/env bash
# Two claims of the independent review, against the real PM2 and the real MariaDB.
set -uo pipefail

echo "--- PM2: what 'stop' does with a name that is not a process"
PM2_ROOT=$(dirname "$(dirname "$(readlink -f /usr/bin/pm2)")")
grep -n "process_name == 'all'\|process_name === 'all'\|getProcessIdsByNamespace\|getProcessIdByName\|namespace" "$PM2_ROOT/lib/API.js" | sed -n '1,14p' | cut -c1-110
cat > /var/tmp/crp/qa-pm2-names.sh <<'SH'
for n in qa-a qa-b; do pm2 start --name "$n" --namespace default /usr/bin/sleep -- 300 >/dev/null 2>&1; done
pm2 jlist 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const l=JSON.parse(s);console.log('before:',l.map(p=>p.name+'='+p.pm2_env.status+'/ns:'+p.pm2_env.namespace).join(' '))})"
pm2 stop default >/dev/null 2>&1
pm2 jlist 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const l=JSON.parse(s);console.log('after stop default:',l.map(p=>p.name+'='+p.pm2_env.status).join(' '))})"
pm2 delete qa-a qa-b >/dev/null 2>&1
SH
chown aioson /var/tmp/crp/qa-pm2-names.sh
sudo -u aioson bash -l /var/tmp/crp/qa-pm2-names.sh
sudo -u aioson bash -lc 'pm2 restart default >/dev/null 2>&1; sleep 2; pm2 jlist 2>/dev/null' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log('restored:',JSON.parse(s).map(p=>p.name+'='+p.pm2_env.status).join(' '))})"
rm -f /var/tmp/crp/qa-pm2-names.sh

echo "--- MariaDB: does a grant on a name with _ reach another database?"
mysql -e "create database qa_foo_bar; create database qa_fooxbar; create table qa_fooxbar.secret (n int); insert into qa_fooxbar.secret values (42); create user 'qa_wild'@'localhost' identified by 'qa-wild-pw'; grant all privileges on \`qa_foo_bar\`.* to 'qa_wild'@'localhost';"
echo "unescaped grant, read qa_fooxbar: $(mysql -uqa_wild -pqa-wild-pw -N -B -e 'select n from qa_fooxbar.secret' 2>&1 | tail -1 | cut -c1-70)"
echo "unescaped grant, show databases: $(mysql -uqa_wild -pqa-wild-pw -N -B -e 'show databases' 2>&1 | grep -v information_schema | paste -sd' ')"
echo "mysql.db: $(mysql -N -B -e "select Db from mysql.db where User='qa_wild'")"
mysql -e "revoke all privileges on \`qa_foo_bar\`.* from 'qa_wild'@'localhost'; grant all privileges on \`qa\\_foo\\_bar\`.* to 'qa_wild'@'localhost'; flush privileges;"
echo "escaped grant, read qa_fooxbar: $(mysql -uqa_wild -pqa-wild-pw -N -B -e 'select n from qa_fooxbar.secret' 2>&1 | tail -1 | cut -c1-70)"
echo "escaped grant, own database: $(mysql -uqa_wild -pqa-wild-pw -N -B qa_foo_bar -e 'create table t (n int); select count(*) from t; drop table t' 2>&1 | tail -1 | cut -c1-70)"
echo "mysql.db: $(mysql -N -B -e "select Db from mysql.db where User='qa_wild'")"
echo "partial_revokes: $(mysql -N -B -e 'select @@global.partial_revokes' 2>&1 | tail -1 | cut -c1-70)"
mysql -e "drop user 'qa_wild'@'localhost'; drop database qa_foo_bar; drop database qa_fooxbar;"
