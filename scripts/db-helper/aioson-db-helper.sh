#!/usr/bin/env bash
# AIOSON Play Online — root helper for the database servers (bancos-gerenciados,
# CAP-bgr-servidores, RULE-bgr-09, RULE-bgr-10, RULE-bgr-12, IF-bgr-08).
#
# The core never runs as root. It asks for one of the operations below by
# connecting to /run/aioson/db-helper/<op>.sock; systemd starts
# aioson-db-<op>@.service, whose ExecStart passes <op> as this script's only
# argument — fixed in the unit, never read from the connection. The script
# writes only under /run/aioson/db-helper (root:<service user> 0750):
#
#   <op>.status       progress, one JSON line per step:
#                     {"at","run","step","detail"} with step in
#                     requested | apt_wait | package | starting | securing | done | failed
#                     (a `package` line names only the package — empty when a
#                     Redis instance stops and the package stays for the other)
#   <server>.admin    the administrator credential it generated (0640), which
#                     the core encrypts into its own database. Only root and
#                     the service user (who holds that key anyway) read it,
#                     and /run is a tmpfs: the file is gone at the next boot
#   <server>.log      a snapshot of the server's recent log (0640)
#
# Installed servers listen on 127.0.0.1 only; Redis runs two instances of the
# package's template unit (cache 6379, queue 6380) with `user default off`.
# The panel's own engine (/etc/aioson/play-online.conf) is never stopped,
# removed or purged here.

set -Eeuo pipefail
umask 027

readonly OPS=(
  postgresql-install postgresql-restart postgresql-remove postgresql-purge postgresql-logs
  mysql-install mysql-restart mysql-remove mysql-purge mysql-logs
  redis-cache-install redis-cache-restart redis-cache-remove redis-cache-purge redis-cache-logs
  redis-queue-install redis-queue-restart redis-queue-remove redis-queue-purge redis-queue-logs
  mariadb-logs
)

readonly CONF=/etc/aioson/play-online.conf
readonly STATE_DIR=/run/aioson/db-helper
readonly APT_LOCK_TIMEOUT=300
readonly ADMIN_USER=aioson_admin

OP="${1:-}"
PANEL_ENGINE=""
SERVICE_USER=aioson
RUN="$(date +%s%N)-$$"
STATUS=""

# ─── plumbing ────────────────────────────────────────────────────────────────

json_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/ }"
  value="${value//$'\r'/ }"
  value="${value//$'\t'/ }"
  printf '%s' "$value"
}

emit() {
  local step="$1" detail="${2:-}"
  printf '{"at":"%s","run":"%s","step":"%s","detail":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$RUN" "$step" "$(json_escape "$detail")" >> "$STATUS"
}

fail() {
  emit failed "$1"
  exit 1
}

on_error() {
  local line="$1"
  emit failed "the helper stopped at line ${line} of ${OP}"
}

prepare_state() {
  install -d -m 0750 -o root -g "$SERVICE_USER" "$STATE_DIR"
  STATUS="$STATE_DIR/${OP}.status"
  : > "$STATUS"
  chgrp "$SERVICE_USER" "$STATUS"
  chmod 0640 "$STATUS"
}

read_conf() {
  if [[ -r "$CONF" ]]; then
    PANEL_ENGINE="$(sed -n 's/^PANEL_ENGINE=//p' "$CONF" | tail -1)"
    local user
    user="$(sed -n 's/^SERVICE_USER=//p' "$CONF" | tail -1)"
    [[ -n "$user" ]] && SERVICE_USER="$user"
  fi
  return 0
}

distro_id() {
  # shellcheck disable=SC1091
  (. /etc/os-release && printf '%s' "${ID:-unknown}")
}

new_password() {
  head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32
}

write_admin() {
  local server="$1" port="$2" password="$3" unit="$4" data_dir="$5"
  local file="$STATE_DIR/${server}.admin"
  printf 'user=%s\npassword=%s\nport=%s\nunit=%s\ndata_dir=%s\n' "$ADMIN_USER" "$password" "$port" "$unit" "$data_dir" > "$file"
  chgrp "$SERVICE_USER" "$file"
  chmod 0640 "$file"
}

write_log() {
  local server="$1"; shift
  local file="$STATE_DIR/${server}.log"
  "$@" > "$file" 2>&1 || true
  chgrp "$SERVICE_USER" "$file"
  chmod 0640 "$file"
}

# `apt` with the 300 s lock (BR-bgr-04): while another install holds the
# lock, apt says so on stderr and the progress says the helper waits.
apt_run() {
  local out
  out="$(mktemp)"
  DEBIAN_FRONTEND=noninteractive apt-get -o "DPkg::Lock::Timeout=${APT_LOCK_TIMEOUT}" -o Dpkg::Options::=--force-confold "$@" > "$out" 2>&1 &
  local pid=$! waiting=0
  while kill -0 "$pid" 2>/dev/null; do
    if [[ "$waiting" == 0 ]] && grep -q 'Waiting for cache lock\|Could not get lock' "$out" 2>/dev/null; then
      emit apt_wait "another installation holds the package manager; waiting up to ${APT_LOCK_TIMEOUT} s"
      waiting=1
    fi
    sleep 1
  done
  local code=0
  wait "$pid" || code=$?
  if [[ "$code" != 0 ]]; then
    local reason
    if grep -q 'Could not get lock' "$out"; then
      reason="the package manager stayed busy for more than ${APT_LOCK_TIMEOUT} s"
    else
      reason="apt-get $1 failed: $(grep -E '^(E:|dpkg:)' "$out" | tail -1)"
    fi
    rm -f "$out"
    fail "$reason"
  fi
  rm -f "$out"
}

apt_install() {
  dpkg --configure -a >/dev/null 2>&1 || true
  apt_run update -qq
  apt_run install -y --no-install-recommends "$@"
}

# Empties a data folder, then removes it when it is not a mount point.
purge_dir() {
  local dir="$1"
  [[ -d "$dir" ]] || return 0
  find "$dir" -mindepth 1 -delete
  rmdir "$dir" 2>/dev/null || true
}

refuse_panel_engine() {
  local engine="$1"
  if [[ "$PANEL_ENGINE" == "$engine" ]]; then
    fail "panel_engine: the ${engine} server holds the panel's own database and is never stopped, removed or purged from the panel"
  fi
}

# ─── PostgreSQL ──────────────────────────────────────────────────────────────

pg_version() {
  ls /etc/postgresql 2>/dev/null | sort -V | tail -1
}

pg_unit() {
  local version
  version="$(pg_version)"
  [[ -n "$version" ]] && printf 'postgresql@%s-main' "$version"
}

postgresql_install() {
  refuse_panel_engine postgresql
  emit package "postgresql"
  apt_install postgresql
  local unit version
  unit="$(pg_unit)"
  version="$(pg_version)"
  [[ -n "$unit" ]] || fail "postgresql installed but no cluster exists under /etc/postgresql"
  # The package listens on localhost (127.0.0.1 and ::1); the Play's servers
  # listen on 127.0.0.1 alone (AC-bgr-23). conf.d survives a remove.
  install -d -m 0755 -o postgres -g postgres "/etc/postgresql/${version}/main/conf.d"
  printf "# AIOSON Play Online — written by aioson-db-helper\nlisten_addresses = '127.0.0.1'\n" > "/etc/postgresql/${version}/main/conf.d/aioson.conf"
  chown postgres:postgres "/etc/postgresql/${version}/main/conf.d/aioson.conf"
  emit starting "$unit"
  systemctl enable "$unit" >/dev/null 2>&1 || true
  systemctl restart "$unit"
  local tries=0
  until pg_isready -h 127.0.0.1 -q; do
    tries=$((tries + 1))
    [[ "$tries" -lt 30 ]] || fail "postgresql did not accept connections on 127.0.0.1 within 30 s"
    sleep 1
  done
  emit securing "role ${ADMIN_USER} with CREATEDB CREATEROLE"
  local password
  password="$(new_password)"
  runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 -v pw="$password" <<'SQL' >/dev/null
SELECT format('CREATE ROLE aioson_admin LOGIN CREATEDB CREATEROLE PASSWORD %L', :'pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aioson_admin')\gexec
SELECT format('ALTER ROLE aioson_admin LOGIN CREATEDB CREATEROLE PASSWORD %L', :'pw')\gexec
SQL
  write_admin postgresql 5432 "$password" "$unit" "/var/lib/postgresql/${version}/main"
  emit "done" "postgresql ${version} on 127.0.0.1:5432"
}

postgresql_restart() {
  refuse_panel_engine postgresql
  local unit
  unit="$(pg_unit)"
  [[ -n "$unit" ]] || fail "postgresql is not installed"
  emit starting "$unit"
  systemctl restart "$unit"
  emit "done" "$unit restarted"
}

postgresql_stop_and_remove() {
  refuse_panel_engine postgresql
  local unit version
  unit="$(pg_unit)"
  version="$(pg_version)"
  if [[ -n "$unit" ]]; then systemctl disable --now "$unit" >/dev/null 2>&1 || true; fi
  emit package "postgresql-${version:-?}"
  apt_run remove -y postgresql "postgresql-${version}"
}

postgresql_remove() {
  postgresql_stop_and_remove
  emit "done" "postgresql removed; its data stays in /var/lib/postgresql"
}

postgresql_purge() {
  refuse_panel_engine postgresql
  local version
  version="$(pg_version)"
  postgresql_stop_and_remove
  apt_run purge -y "postgresql-${version}" || true
  purge_dir "/var/lib/postgresql/${version}"
  rm -rf "/etc/postgresql/${version}"
  emit "done" "postgresql and its data purged"
}

postgresql_logs() {
  local unit
  unit="$(pg_unit)"
  write_log postgresql journalctl -u "${unit:-postgresql}" -n 200 --no-pager
  emit "done" "log snapshot written"
}

# ─── MySQL (MariaDB on Debian 12) ────────────────────────────────────────────

mysql_package() {
  if [[ "$(distro_id)" == "debian" ]]; then printf 'mariadb-server'; else printf 'mysql-server'; fi
}

mysql_unit() {
  if [[ "$(distro_id)" == "debian" ]]; then printf 'mariadb'; else printf 'mysql'; fi
}

refuse_mysql_beside_panel() {
  if [[ "$PANEL_ENGINE" == "mariadb" || "$PANEL_ENGINE" == "mysql" ]]; then
    fail "not_applicable: the panel's ${PANEL_ENGINE} already holds port 3306; its databases are the MySQL of this Play"
  fi
}

mysql_install() {
  refuse_mysql_beside_panel
  local package unit
  package="$(mysql_package)"
  unit="$(mysql_unit)"
  emit package "$package"
  apt_install "$package"
  emit starting "$unit"
  systemctl enable --now "$unit" >/dev/null 2>&1 || systemctl start "$unit"
  local tries=0
  until mysqladmin ping --silent >/dev/null 2>&1; do
    tries=$((tries + 1))
    [[ "$tries" -lt 30 ]] || fail "$unit did not answer within 30 s"
    sleep 1
  done
  emit securing "user ${ADMIN_USER} on localhost and 127.0.0.1"
  local password host
  password="$(new_password)"
  for host in localhost 127.0.0.1; do
    mysql --protocol=socket -uroot -e "CREATE USER IF NOT EXISTS '${ADMIN_USER}'@'${host}' IDENTIFIED BY '${password}'; ALTER USER '${ADMIN_USER}'@'${host}' IDENTIFIED BY '${password}'; GRANT ALL PRIVILEGES ON *.* TO '${ADMIN_USER}'@'${host}' WITH GRANT OPTION;"
  done
  mysql --protocol=socket -uroot -e 'FLUSH PRIVILEGES;'
  write_admin mysql 3306 "$password" "$unit" /var/lib/mysql
  emit "done" "${package} on 127.0.0.1:3306"
}

mysql_restart() {
  refuse_mysql_beside_panel
  emit starting "$(mysql_unit)"
  systemctl restart "$(mysql_unit)"
  emit "done" "$(mysql_unit) restarted"
}

mysql_stop_and_remove() {
  refuse_mysql_beside_panel
  systemctl disable --now "$(mysql_unit)" >/dev/null 2>&1 || true
  emit package "$(mysql_package)"
  apt_run remove -y "$(mysql_package)"
}

mysql_remove() {
  mysql_stop_and_remove
  emit "done" "$(mysql_package) removed; its data stays in /var/lib/mysql"
}

mysql_purge() {
  mysql_stop_and_remove
  apt_run purge -y "$(mysql_package)" || true
  purge_dir /var/lib/mysql
  emit "done" "$(mysql_package) and its data purged"
}

mysql_logs() {
  write_log mysql journalctl -u "$(mysql_unit)" -n 200 --no-pager
  emit "done" "log snapshot written"
}

# ─── Redis: two instances of the package's template unit ─────────────────────

redis_port() {
  if [[ "$1" == "cache" ]]; then printf '6379'; else printf '6380'; fi
}

redis_acl_rule() {
  # `&*` (channels) exists from Redis 6.2; Ubuntu 22.04 ships 6.0.
  local version
  version="$(redis-server --version 2>/dev/null | sed -n 's/.*v=\([0-9]*\.[0-9]*\).*/\1/p')"
  if [[ "$(printf '%s\n6.2\n' "$version" | sort -V | head -1)" == "6.2" ]]; then printf '~* &* +@all'; else printf '~* +@all'; fi
}

redis_write_config() {
  local inst="$1" password="$2"
  local port conf acl dir
  port="$(redis_port "$inst")"
  conf="/etc/redis/redis-${inst}.conf"
  acl="/etc/redis/users-${inst}.acl"
  dir="/var/lib/redis/${inst}"
  install -d -m 0750 -o redis -g redis "$dir"
  if [[ ! -f "$conf" ]]; then
    {
      printf 'bind 127.0.0.1\nprotected-mode yes\nport %s\n' "$port"
      printf 'supervised systemd\ndaemonize no\n'
      printf 'pidfile /run/redis-%s/redis-server.pid\n' "$inst"
      printf 'logfile /var/log/redis/redis-server-%s.log\n' "$inst"
      printf 'dir %s\ndatabases 1\nmaxmemory 256mb\n' "$dir"
      if [[ "$inst" == "cache" ]]; then
        printf 'maxmemory-policy allkeys-lru\nsave ""\nappendonly no\n'
      else
        printf 'maxmemory-policy noeviction\nsave ""\nappendonly yes\nappendfsync everysec\n'
      fi
      printf 'aclfile %s\n' "$acl"
    } > "$conf"
  fi
  # The admin password is (re)set on every install; app users already in the
  # ACL file (Phase 6) are kept.
  local others=""
  [[ -f "$acl" ]] && others="$(grep -v -E '^user (default|aioson_admin) ' "$acl" || true)"
  {
    printf 'user default off\n'
    printf 'user %s on >%s %s\n' "$ADMIN_USER" "$password" "$(redis_acl_rule)"
    [[ -n "$others" ]] && printf '%s\n' "$others"
  } > "$acl"
  chown redis:redis "$conf" "$acl"
  chmod 0640 "$conf" "$acl"
}

redis_install() {
  local inst="$1"
  local unit="redis-server@${inst}"
  emit package "redis-server"
  apt_install redis-server
  if ! systemctl cat redis-server@.service >/dev/null 2>&1; then
    fail "the redis-server package of this distribution brings no redis-server@.service template unit"
  fi
  systemctl disable --now redis-server.service >/dev/null 2>&1 || true
  emit securing "user default off, ${ADMIN_USER} with a generated password"
  local password
  password="$(new_password)"
  redis_write_config "$inst" "$password"
  emit starting "$unit"
  systemctl enable "$unit" >/dev/null 2>&1 || true
  systemctl restart "$unit"
  local port tries=0
  port="$(redis_port "$inst")"
  until REDISCLI_AUTH="$password" redis-cli -h 127.0.0.1 -p "$port" --user "$ADMIN_USER" --no-auth-warning ping 2>/dev/null | grep -q PONG; do
    tries=$((tries + 1))
    [[ "$tries" -lt 30 ]] || fail "$unit did not answer on 127.0.0.1:${port} within 30 s"
    sleep 1
  done
  write_admin "redis-${inst}" "$port" "$password" "$unit" "/var/lib/redis/${inst}"
  emit "done" "redis ${inst} on 127.0.0.1:${port}"
}

redis_other_enabled() {
  local inst="$1" other
  if [[ "$inst" == "cache" ]]; then other=queue; else other=cache; fi
  systemctl is-enabled --quiet "redis-server@${other}" 2>/dev/null
}

redis_restart() {
  local unit="redis-server@$1"
  emit starting "$unit"
  systemctl restart "$unit"
  emit "done" "$unit restarted"
}

# Stops the instance; removes the package only when the other instance is gone too.
redis_stop_and_remove() {
  local inst="$1"
  systemctl disable --now "redis-server@${inst}" >/dev/null 2>&1 || true
  if redis_other_enabled "$inst"; then
    # an empty package: the instance stopped, the package stays for the other one
    emit package ""
    return
  fi
  emit package "redis-server"
  apt_run remove -y redis-server
}

redis_remove() {
  local inst="$1"
  redis_stop_and_remove "$inst"
  emit "done" "redis ${inst} removed; its data stays in /var/lib/redis/${inst}"
}

redis_purge() {
  local inst="$1"
  redis_stop_and_remove "$inst"
  purge_dir "/var/lib/redis/${inst}"
  rm -f "/etc/redis/redis-${inst}.conf" "/etc/redis/users-${inst}.acl"
  emit "done" "redis ${inst} and its data purged"
}

redis_logs() {
  local inst="$1"
  write_log "redis-${inst}" journalctl -u "redis-server@${inst}" -n 200 --no-pager
  emit "done" "log snapshot written"
}

# ─── dispatch ────────────────────────────────────────────────────────────────

main() {
  local known=0 op
  for op in "${OPS[@]}"; do [[ "$op" == "$OP" ]] && known=1; done
  if [[ "$known" != 1 ]]; then
    echo "aioson-db-helper: unknown operation '${OP}'" >&2
    exit 2
  fi
  read_conf
  prepare_state
  trap 'on_error $LINENO' ERR
  emit requested "$OP"
  case "$OP" in
    postgresql-install) postgresql_install ;;
    postgresql-restart) postgresql_restart ;;
    postgresql-remove) postgresql_remove ;;
    postgresql-purge) postgresql_purge ;;
    postgresql-logs) postgresql_logs ;;
    mysql-install) mysql_install ;;
    mysql-restart) mysql_restart ;;
    mysql-remove) mysql_remove ;;
    mysql-purge) mysql_purge ;;
    mysql-logs) mysql_logs ;;
    redis-cache-install) redis_install cache ;;
    redis-cache-restart) redis_restart cache ;;
    redis-cache-remove) redis_remove cache ;;
    redis-cache-purge) redis_purge cache ;;
    redis-cache-logs) redis_logs cache ;;
    redis-queue-install) redis_install queue ;;
    redis-queue-restart) redis_restart queue ;;
    redis-queue-remove) redis_remove queue ;;
    redis-queue-purge) redis_purge queue ;;
    redis-queue-logs) redis_logs queue ;;
    mariadb-logs)
      write_log mariadb journalctl -u mariadb -n 200 --no-pager
      emit "done" "log snapshot written"
      ;;
  esac
}

# `--list` prints the fixed operations (the installer and the tests read it).
if [[ "$OP" == "--list" ]]; then
  printf '%s\n' "${OPS[@]}"
  exit 0
fi

main
