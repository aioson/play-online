#!/usr/bin/env bash
# AIOSON Play Online — standalone installer.
#
# Target: a fresh Ubuntu 22.04 LTS VPS (or Debian 12 / Ubuntu 24.04). Other
# distros work if their package manager is apt-compatible.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
#     | sudo bash
#
#   # or, locally:
#   sudo bash scripts/install.sh --db mariadb --release main
#
# Flags:
#   --db <mariadb|postgres>      operational DB (default: mariadb)
#   --root <path>                runtime data root (default: /opt/aioson/play-online)
#   --src  <path>                source clone path (default: /opt/aioson/play-online-src)
#   --release <ref>              git ref to check out (branch / tag / sha; default: main)
#   --repo <url>                 git remote (default: https://github.com/aioson/play-online.git)
#   --user <name>                system user (default: aioson)
#   --port <n>                   internal API port (default: 5181)
#   --skip-deps                  skip apt installs (assume Node/pnpm/PM2/DB already present)
#   --help
#
# Idempotency: every step is safe to re-run. The script detects an existing
# install and updates it in place when the same root is reused.

set -euo pipefail

# ---------- defaults ----------
DB="mariadb"
ROOT="/opt/aioson/play-online"
SRC="/opt/aioson/play-online-src"
RELEASE="main"
REPO_URL="https://github.com/aioson/play-online.git"
USER_NAME="aioson"
PORT="5181"
SKIP_DEPS="0"

# ---------- arg parsing ----------
usage() {
  sed -n 's/^# \{0,1\}//p' "$0" | sed -n '/^AIOSON Play Online/,/^Idempotency/p'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --db)         DB="$2";        shift 2 ;;
    --root)       ROOT="$2";      shift 2 ;;
    --src)        SRC="$2";       shift 2 ;;
    --release)    RELEASE="$2";   shift 2 ;;
    --repo)       REPO_URL="$2";  shift 2 ;;
    --user)       USER_NAME="$2"; shift 2 ;;
    --port)       PORT="$2";      shift 2 ;;
    --skip-deps)  SKIP_DEPS="1";  shift   ;;
    --help|-h)    usage; exit 0 ;;
    *) echo "[install] unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

case "$DB" in
  mariadb|postgres) ;;
  *) echo "[install] --db must be 'mariadb' or 'postgres' (got: $DB)" >&2; exit 2 ;;
esac

# ---------- helpers ----------
log()  { printf '[install] %s\n' "$*"; }
warn() { printf '[install] WARN: %s\n' "$*" >&2; }
fail() { printf '[install] ERROR: %s\n' "$*" >&2; exit 1; }

need_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    fail "must run as root: sudo bash $0 $*"
  fi
}

have() { command -v "$1" >/dev/null 2>&1; }

apt_install() {
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "$@"
}

# ---------- steps ----------

ensure_apt_basics() {
  if [[ "$SKIP_DEPS" == "1" ]]; then return; fi
  log "apt-get update + base packages"
  apt-get update -qq
  apt_install ca-certificates curl gnupg git build-essential openssl
}

ensure_node() {
  if have node; then
    log "node already installed: $(node --version)"
    return
  fi
  if [[ "$SKIP_DEPS" == "1" ]]; then
    fail "--skip-deps set but node is missing"
  fi
  log "installing Node 22 LTS via NodeSource"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt_install nodejs
}

ensure_pnpm() {
  if have pnpm; then
    log "pnpm already installed: $(pnpm --version)"
    return
  fi
  log "installing pnpm@9 globally via npm"
  npm install -g pnpm@9
}

ensure_pm2() {
  if have pm2; then
    log "pm2 already installed: $(pm2 --version)"
  else
    if [[ "$SKIP_DEPS" == "1" ]]; then fail "--skip-deps set but pm2 is missing"; fi
    log "installing pm2 + pm2-logrotate globally"
    npm install -g pm2
  fi
  # pm2-logrotate is a PM2 module (per-install, not npm-global). Idempotent.
  pm2 install pm2-logrotate >/dev/null 2>&1 || true
  pm2 set pm2-logrotate:max_size 100M       >/dev/null
  pm2 set pm2-logrotate:retain 7            >/dev/null
  pm2 set pm2-logrotate:compress true       >/dev/null
}

ensure_database() {
  if [[ "$SKIP_DEPS" == "1" ]]; then
    log "--skip-deps: assuming $DB server already running"
    return
  fi
  case "$DB" in
    mariadb)
      if ! have mariadb; then
        log "installing MariaDB 10.11 server"
        apt_install mariadb-server mariadb-client
      fi
      systemctl enable --now mariadb
      ;;
    postgres)
      if ! have psql; then
        log "installing PostgreSQL 15"
        apt_install postgresql postgresql-client
      fi
      systemctl enable --now postgresql
      ;;
  esac
}

ensure_user() {
  if id -u "$USER_NAME" >/dev/null 2>&1; then
    log "user $USER_NAME exists"
    return
  fi
  log "creating system user $USER_NAME"
  useradd --system --create-home --shell /bin/bash --home-dir "$ROOT" "$USER_NAME"
}

ensure_filesystem() {
  log "creating filesystem layout at $ROOT and $SRC"
  mkdir -p "$ROOT" "$ROOT/apps" "$ROOT/ecosystem" "$ROOT/logs" "$ROOT/tarballs" "$ROOT/locks"
  mkdir -p "$SRC"
  mkdir -p /var/log/aioson-play-online
  chown -R "$USER_NAME:$USER_NAME" "$ROOT" "$SRC" /var/log/aioson-play-online
  # The port-allocator looks here by default — same directory used by tests.
  install -d -m 1777 /var/lock || true
}

clone_or_update_source() {
  if [[ -d "$SRC/.git" ]]; then
    log "updating existing source tree at $SRC (ref=$RELEASE)"
    sudo -u "$USER_NAME" git -C "$SRC" fetch --all --tags --quiet
    sudo -u "$USER_NAME" git -C "$SRC" checkout --quiet "$RELEASE"
    # On a branch: pull. On a detached tag/sha: skip.
    if sudo -u "$USER_NAME" git -C "$SRC" symbolic-ref --quiet HEAD >/dev/null; then
      sudo -u "$USER_NAME" git -C "$SRC" pull --ff-only --quiet
    fi
  else
    log "cloning $REPO_URL@$RELEASE into $SRC"
    sudo -u "$USER_NAME" git clone --quiet --branch "$RELEASE" "$REPO_URL" "$SRC"
  fi
}

build_source() {
  log "pnpm install + build (workspace-wide)"
  sudo -u "$USER_NAME" bash -lc "cd '$SRC' && pnpm install --frozen-lockfile --silent"
  sudo -u "$USER_NAME" bash -lc "cd '$SRC' && pnpm --filter @aioson-play-online/core prisma:generate"
  sudo -u "$USER_NAME" bash -lc "cd '$SRC' && pnpm build"
}

ensure_database_role() {
  # Generate a random password ONCE and persist it in the .env (so re-runs
  # against an existing user can re-use the value). When .env already has a
  # DATABASE_URL we trust it.
  if [[ -f "$ROOT/.env" ]] && grep -q '^DATABASE_URL=' "$ROOT/.env"; then
    log ".env already has DATABASE_URL — skipping DB user creation"
    DB_URL="$(awk -F= '/^DATABASE_URL=/{print substr($0, index($0,$2))}' "$ROOT/.env" | tr -d '"')"
    return
  fi
  local pwd
  pwd="$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)"
  case "$DB" in
    mariadb)
      log "creating MariaDB database + user (aioson_play_online / aioson)"
      mariadb <<SQL
CREATE DATABASE IF NOT EXISTS aioson_play_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'aioson'@'localhost' IDENTIFIED BY '${pwd}';
ALTER USER 'aioson'@'localhost' IDENTIFIED BY '${pwd}';
GRANT ALL PRIVILEGES ON aioson_play_online.* TO 'aioson'@'localhost';
FLUSH PRIVILEGES;
SQL
      DB_URL="mysql://aioson:${pwd}@127.0.0.1:3306/aioson_play_online"
      ;;
    postgres)
      log "creating PostgreSQL database + user (aioson_play_online / aioson)"
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aioson') THEN
    CREATE ROLE aioson WITH LOGIN PASSWORD '${pwd}';
  ELSE
    ALTER ROLE aioson WITH PASSWORD '${pwd}';
  END IF;
END
\$\$;
SQL
      sudo -u postgres psql -v ON_ERROR_STOP=1 \
        -c "SELECT 'CREATE DATABASE aioson_play_online OWNER aioson' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aioson_play_online')\gexec"
      DB_URL="postgresql://aioson:${pwd}@127.0.0.1:5432/aioson_play_online"
      ;;
  esac
}

write_env() {
  local secret
  if [[ -f "$ROOT/.env" ]] && grep -q '^INTERNAL_API_SECRET=' "$ROOT/.env"; then
    log "preserving existing INTERNAL_API_SECRET in $ROOT/.env"
    return
  fi
  log "generating INTERNAL_API_SECRET + writing $ROOT/.env"
  secret="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))")"
  # Write with mode 0600 owned by the aioson user.
  install -o "$USER_NAME" -g "$USER_NAME" -m 0600 /dev/null "$ROOT/.env"
  cat > "$ROOT/.env" <<EOF
# Generated by install.sh — see scripts/.env.example for the schema.
INTERNAL_API_SECRET=${secret}
DATABASE_URL=${DB_URL}
DATABASE_PROVIDER=${DB}
AIOSON_PLAY_ONLINE_ROOT=${ROOT}
INTERNAL_API_PORT=${PORT}
LOG_LEVEL=info
EOF
  chown "$USER_NAME:$USER_NAME" "$ROOT/.env"
  chmod 0600 "$ROOT/.env"
}

run_migrations() {
  log "applying Prisma migrations against $DB"
  local script
  case "$DB" in
    mariadb)  script="prisma:migrate:deploy:mysql"    ;;
    postgres) script="prisma:migrate:deploy:postgres" ;;
  esac
  sudo -u "$USER_NAME" bash -lc \
    "cd '$SRC/apps/core' && DATABASE_URL='$DB_URL' pnpm $script"
}

install_systemd_units() {
  log "installing systemd units"
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online.service"           /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-resurrect.service" /etc/systemd/system/

  # Re-point default paths if operator overrode --root / --src.
  if [[ "$ROOT" != "/opt/aioson/play-online" ]] || [[ "$SRC" != "/opt/aioson/play-online-src" ]]; then
    sed -i \
      -e "s|/opt/aioson/play-online-src|$SRC|g" \
      -e "s|/opt/aioson/play-online|$ROOT|g" \
      /etc/systemd/system/aioson-play-online.service \
      /etc/systemd/system/aioson-play-online-resurrect.service
  fi
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i \
      -e "s|^User=aioson|User=$USER_NAME|" \
      -e "s|^Group=aioson|Group=$USER_NAME|" \
      /etc/systemd/system/aioson-play-online.service \
      /etc/systemd/system/aioson-play-online-resurrect.service
  fi

  systemctl daemon-reload
}

configure_pm2_startup() {
  log "registering pm2 systemd startup unit"
  # pm2 startup prints the privileged command that wires PM2 into systemd
  # for the target user; we capture and execute it.
  local cmd
  cmd="$(pm2 startup systemd -u "$USER_NAME" --hp "$ROOT" | grep -E '^sudo ' || true)"
  if [[ -n "$cmd" ]]; then
    log "running: $cmd"
    eval "$cmd"
  else
    warn "pm2 startup produced no install command — check 'pm2 startup' manually"
  fi
}

enable_services() {
  log "enabling + starting services"
  systemctl enable --now aioson-play-online-resurrect.service
  systemctl enable --now aioson-play-online.service
}

smoke() {
  log "smoke check (/health on 127.0.0.1:$PORT)"
  local i
  for i in 1 2 3 4 5 6 7 8; do
    if curl -fsSL "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
      log "✔ API responded"
      return
    fi
    sleep 1
  done
  warn "API did not answer /health within 8s — check 'journalctl -u aioson-play-online.service'"
}

# ---------- run ----------
need_root "$@"
log "AIOSON Play Online installer"
log "  db=$DB  root=$ROOT  src=$SRC  release=$RELEASE  user=$USER_NAME  port=$PORT"

ensure_apt_basics
ensure_node
ensure_pnpm
ensure_pm2
ensure_database
ensure_user
ensure_filesystem
clone_or_update_source
build_source
ensure_database_role
write_env
run_migrations
install_systemd_units
configure_pm2_startup
enable_services
smoke

log "✔ install complete."
log "  panel will live at the host you proxy to 127.0.0.1:$PORT (Phase 2 wires Caddy)"
log "  CLI: sudo -u $USER_NAME node $SRC/apps/core/dist/cli/index.js list"
