#!/usr/bin/env bash
# AIOSON Play Online — full teardown.
#
# Reverses install.sh: stops + disables systemd units, removes the source
# tree and the runtime root, optionally drops the database role/db.
#
# Usage:
#   sudo bash scripts/uninstall.sh --yes
#
# Flags:
#   --yes           skip the interactive confirmation
#   --keep-db       leave the database role + data intact
#   --keep-user     leave the aioson system user (and $HOME)
#   --keep-caddy    leave Caddy installed and running (no /etc/caddy /var/lib/caddy wipe)
#   --root <path>   runtime root (default: /opt/aioson/play-online)
#   --src  <path>   source tree (default: /opt/aioson/play-online-src)
#   --user <name>   system user (default: aioson)
#   --db <mariadb|postgres>  which DB to drop from (default: mariadb)
#
# CAUTION: this is destructive. It removes installed apps, the audit log,
# and (unless --keep-db) drops the database.

set -euo pipefail

ROOT="/opt/aioson/play-online"
SRC="/opt/aioson/play-online-src"
USER_NAME="aioson"
DB="mariadb"
YES="0"
KEEP_DB="0"
KEEP_USER="0"
KEEP_CADDY="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --yes)        YES="1";       shift ;;
    --keep-db)    KEEP_DB="1";   shift ;;
    --keep-user)  KEEP_USER="1"; shift ;;
    --keep-caddy) KEEP_CADDY="1"; shift ;;
    --root)       ROOT="$2";     shift 2 ;;
    --src)        SRC="$2";      shift 2 ;;
    --user)       USER_NAME="$2"; shift 2 ;;
    --db)         DB="$2";       shift 2 ;;
    --help|-h)    sed -n 's/^# \{0,1\}//p' "$0" | sed -n '/^AIOSON Play Online/,/^CAUTION/p'; exit 0 ;;
    *) echo "[uninstall] unknown argument: $1" >&2; exit 2 ;;
  esac
done

log()  { printf '[uninstall] %s\n' "$*"; }
warn() { printf '[uninstall] WARN: %s\n' "$*" >&2; }
fail() { printf '[uninstall] ERROR: %s\n' "$*" >&2; exit 1; }

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  fail "must run as root: sudo bash $0 $*"
fi

if [[ "$YES" != "1" ]]; then
  echo
  echo "This will REMOVE:"
  echo "  - heartbeat: aioson-play-online-heartbeat.timer + aioson-play-online-heartbeat.service"
  echo "  - systemd units: aioson-play-online.service + aioson-play-online-resurrect.service"
  echo "  - Auth restart units: aioson-auth-restart.socket + aioson-auth-restart@.service"
  echo "  - PM2 startup unit (pm2-${USER_NAME}.service)"
  echo "  - $ROOT (all runtime data, installed apps, audit log)"
  echo "  - $SRC (source tree)"
  [[ "$KEEP_DB" == "1" ]]    || echo "  - database 'aioson_play_online' and user 'aioson' from $DB"
  [[ "$KEEP_USER" == "1" ]]  || echo "  - system user '$USER_NAME' and its home directory"
  [[ "$KEEP_CADDY" == "1" ]] || echo "  - Caddy: caddy.service unit, /usr/local/bin/caddy, /etc/caddy, /var/lib/caddy"
  echo
  echo "Re-run with --yes to proceed."
  exit 2
fi

# 0. Heartbeat first (AC-pv-48): once the timer is gone nothing calls the Play
# every minute, so no beat lands while the rest is being torn down.
for unit in aioson-play-online-heartbeat.timer aioson-play-online-heartbeat.service; do
  if systemctl list-unit-files | grep -q "^$unit"; then
    log "disabling $unit"
    systemctl disable --now "$unit" || true
  fi
  rm -f "/etc/systemd/system/$unit"
done
systemctl daemon-reload || true

# 1. Stop + disable services.
for unit in aioson-play-online.service aioson-play-online-resurrect.service aioson-auth-restart.socket; do
  if systemctl list-unit-files | grep -q "^$unit"; then
    log "disabling $unit"
    systemctl disable --now "$unit" || true
    rm -f "/etc/systemd/system/$unit"
  fi
done
# The template behind the socket has no instance of its own to stop; the file
# goes with the socket. The sudoers rule older installers wrote goes too.
rm -f /etc/systemd/system/aioson-auth-restart@.service /etc/sudoers.d/aioson-auth-restart

# bancos-gerenciados (CAP-bgr-servidores): the database servers helper — its
# sockets, units, script and configuration. The servers the panel installed
# (PostgreSQL, MySQL, Redis) and their data stay: they are packages of the
# system now, and removing them is the owner's call.
for socket in /etc/systemd/system/aioson-db-*.socket; do
  [[ -e "$socket" ]] || continue
  unit="$(basename "$socket")"
  systemctl disable --now "$unit" >/dev/null 2>&1 || true
  rm -f "$socket" "/etc/systemd/system/${unit%.socket}@.service"
done
rm -f /usr/local/lib/aioson/aioson-db-helper /etc/aioson/play-online.conf /etc/tmpfiles.d/aioson-db-helper.conf
rm -rf /run/aioson/db-helper
rmdir /usr/local/lib/aioson /etc/aioson 2>/dev/null || true
log "kept: database servers installed from the panel and their data (remove them with apt if you no longer want them)"

# 1.5 Caddy teardown (skipped with --keep-caddy).
if [[ "$KEEP_CADDY" != "1" ]]; then
  if systemctl list-unit-files | grep -q "^caddy.service"; then
    log "disabling caddy.service"
    systemctl disable --now caddy.service || true
    rm -f /etc/systemd/system/caddy.service
  fi
  if [[ -x /usr/local/bin/caddy ]]; then
    log "removing /usr/local/bin/caddy"
    rm -f /usr/local/bin/caddy
  fi
  log "wiping /etc/caddy /var/lib/caddy /var/log/caddy"
  rm -rf /etc/caddy /var/lib/caddy /var/log/caddy
  if id -u caddy >/dev/null 2>&1; then
    log "removing system user caddy"
    userdel caddy 2>/dev/null || true
  fi
fi

# 2. Stop PM2 + remove its systemd unit.
if id -u "$USER_NAME" >/dev/null 2>&1 && command -v pm2 >/dev/null 2>&1; then
  log "killing pm2 daemon for user $USER_NAME"
  sudo -u "$USER_NAME" pm2 kill || true
fi
for unit in "pm2-${USER_NAME}.service" "pm2-${USER_NAME}.service.d"; do
  if [[ -e "/etc/systemd/system/$unit" ]]; then
    log "removing pm2 systemd hook $unit"
    rm -rf "/etc/systemd/system/$unit"
  fi
done
systemctl daemon-reload

# 3. Drop the database (optional).
if [[ "$KEEP_DB" != "1" ]]; then
  case "$DB" in
    mariadb)
      if command -v mariadb >/dev/null 2>&1; then
        log "dropping MariaDB database + user"
        mariadb <<SQL || true
DROP DATABASE IF EXISTS aioson_play_online;
DROP USER IF EXISTS 'aioson'@'localhost';
FLUSH PRIVILEGES;
SQL
      fi
      ;;
    postgres)
      if command -v psql >/dev/null 2>&1; then
        log "dropping PostgreSQL database + role"
        sudo -u postgres psql -v ON_ERROR_STOP=0 <<SQL || true
DROP DATABASE IF EXISTS aioson_play_online;
DROP ROLE IF EXISTS aioson;
SQL
      fi
      ;;
    *) warn "unknown --db value: $DB — skipping DB drop" ;;
  esac
fi

# 4. Wipe the filesystem.
log "removing $ROOT and $SRC"
rm -rf "$ROOT" "$SRC" /var/log/aioson-play-online

# 5. Remove the system user.
if [[ "$KEEP_USER" != "1" ]]; then
  if id -u "$USER_NAME" >/dev/null 2>&1; then
    log "removing system user $USER_NAME"
    userdel -r "$USER_NAME" 2>/dev/null || userdel "$USER_NAME" || true
  fi
fi

log "✔ uninstall complete"
