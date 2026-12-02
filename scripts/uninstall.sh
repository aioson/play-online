#!/usr/bin/env bash
# AIOSON Play Online — full teardown.
#
# Reverses install.sh: stops + disables systemd units, removes the source
# tree and the runtime root, optionally drops the database role/db.
#
# Usage:
#   sudo bash /opt/aioson/play-online/uninstall.sh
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

docker_release_images() {
  local core="$1" registry image repo tag digest
  case "$core" in
    */play-online-core@*|*/play-online-core:*) registry="${core%/*}" ;;
    *) return 0 ;;
  esac
  for image in play-online-core play-online-panel play-online-proxy play-online-auth play-online-portal mariadb; do
    docker image ls --filter "reference=$registry/$image" --digests --format '{{.Repository}} {{.Tag}} {{.Digest}}' |
      while read -r repo tag digest; do
        if [[ "$tag" != '<none>' ]]; then printf '%s:%s\n' "$repo" "$tag"; fi
        if [[ "$digest" != '<none>' ]]; then printf '%s@%s\n' "$repo" "$digest"; fi
      done
  done
}

retain_docker_host_footprint() {
  local state="$1" install_state="$2" kind
  local retained="$install_state/retained" footprint="$state/host-footprint"
  if [[ ! -f "$footprint/added-packages" ]]; then footprint="$install_state/progress"; fi
  install -d -m 0700 "$retained"
  if [[ -f "$footprint/added-packages" ]]; then
    for kind in packages services users cron; do
      if [[ -f "$footprint/added-$kind" ]]; then install -m 0600 "$footprint/added-$kind" "$retained/added-$kind"; fi
    done
  else
    # Older releases did not record the host footprint. Accept only the
    # installer packages and their installed dependencies on a later run.
    apt-cache depends --recurse --installed --no-recommends --no-suggests \
      --no-conflicts --no-breaks --no-replaces --no-enhances \
      ca-certificates curl gnupg docker-ce docker-ce-cli containerd.io ufw fail2ban python3-systemd unattended-upgrades |
      awk '/^[a-z0-9][a-z0-9.+-]*$/' | sort -u > "$retained/added-packages"
    printf '%s\n' containerd docker fail2ban unattended-upgrades > "$retained/added-services"
  fi
}

uninstall_docker() (
  set -euo pipefail
  umask 077
  local state=/var/lib/aioson-play-online install_state=/var/lib/aioson-play-install
  local etc=/etc/aioson-play-online confirmed="" unit id images="" app_images resources core
  local keys=/root/.ssh/authorized_keys tmp
  [[ "$ROOT" == /opt/aioson/play-online ]] || fail 'Use o caminho de instalação padrão do motor Docker.'
  [[ "$KEEP_DB$KEEP_CADDY" == 00 ]] || fail 'A desinstalação Docker remove os dados e o proxy do Play Online.'
  if [[ "$YES" != 1 ]]; then
    printf 'Apagar o Play Online e todos os dados dos seus apps? [s/N] '
    read -r confirmed 2>/dev/null </dev/tty || true
    [[ "$confirmed" == [sS] ]] || exit 2
  fi

  for unit in aioson-play-online-update.path aioson-play-online-update.service aioson-play-install.service; do
    if [[ "$(systemctl show --property=LoadState --value "$unit")" == loaded ]]; then
      systemctl stop "$unit"
    fi
  done
  if [[ -f /etc/systemd/system/aioson-play-online-update.path ]]; then
    systemctl disable aioson-play-online-update.path
  fi

  if command -v docker >/dev/null; then
    docker info >/dev/null || systemctl start docker
    local containers
    containers="$( { docker ps -aq --filter label=aioson.app && docker ps -aq --filter label=org.aioson.platform=1 &&
      docker ps -aq --filter name='^/aioson-(core|panel|proxy|db|play-api|auth|portal)$'; } | sort -u)"
    if [[ -n "$containers" ]]; then
      while IFS= read -r id; do
        images+="$(docker inspect --format '{{.Config.Image}}' "$id")"$'\n'
      done <<< "$containers"
      # The build and backing images are pinned by the same core release.
      if docker inspect aioson-core >/dev/null 2>&1; then
        core="$(docker inspect --format '{{.Config.Image}}' aioson-core)"
        images+="$(docker_release_images "$core")"$'\n'
        images+="$(docker cp aioson-core:/opt/aioson/image-lock.json - 2>/dev/null |
          tar -xO 2>/dev/null | python3 -c 'import json, sys; print(*json.load(sys.stdin)["images"].values(), sep="\n")' 2>/dev/null || true)"$'\n'
      fi
      while IFS= read -r id; do docker rm -f -v "$id" >/dev/null; done <<< "$containers"
    fi

    resources="$(docker network ls -q --filter label=aioson.app)"
    while IFS= read -r id; do
      if [[ -n "$id" ]]; then docker network rm "$id" >/dev/null; fi
    done <<< "$resources"
    resources="$( { docker volume ls -q --filter label=aioson.app &&
      docker volume ls -q --filter name='^aioson-(platform-db|caddy-data)$'; } | sort -u)"
    while IFS= read -r id; do
      if [[ -n "$id" ]]; then docker volume rm "$id" >/dev/null; fi
    done <<< "$resources"

    app_images="$(docker image ls --no-trunc --filter label=aioson.app -q)"
    while IFS= read -r id; do
      if [[ -n "$id" ]] && docker image inspect -- "$id" >/dev/null 2>&1; then
        if [[ -z "$(docker ps -aq --filter "ancestor=$id")" ]]; then
          docker image rm -- "$id" >/dev/null
        fi
      fi
    done < <(printf '%s\n%s\n' "$images" "$app_images" | sort -u)
  fi

  if [[ -f "$keys" ]]; then
    tmp="$(mktemp "$keys.XXXXXX")"
    awk '$0 !~ /^ssh-ed25519 [^[:space:]]+ aioson-play-desktop:[^[:space:]]+$/ { print }' "$keys" > "$tmp"
    mv -f -- "$tmp" "$keys"
  fi
  rm -f /etc/systemd/system/aioson-play-online-update.{path,service} /usr/local/sbin/aioson-play-online
  systemctl daemon-reload
  rm -f /etc/fail2ban/jail.d/aioson-play-online.conf /etc/systemd/journald.conf.d/aioson-play-online.conf
  if systemctl is-active --quiet fail2ban; then systemctl restart fail2ban; fi

  # The host can keep its Docker tools and OS security packages. On a later
  # install the clean-server check accepts only the recorded host additions
  # and still requires an empty Docker engine.
  retain_docker_host_footprint "$state" "$install_state"
  rm -rf -- "$ROOT" "$state" "$etc" "$install_state/progress" /root/.aioson-play-install /run/aioson/caddy
  rm -f -- "$install_state/status.json" /var/log/aioson-play-install.log
  log 'Play Online desinstalado.'
)

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  fail "must run as root: sudo bash $0 $*"
fi

if [[ -f /etc/aioson-play-online/install.json || -f /etc/aioson-play-online/install-incomplete.json ]] ||
  grep -qx 'AIOSON_RUNTIME_ENGINE=docker' "$ROOT/.env" 2>/dev/null; then
  uninstall_docker
  exit 0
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
