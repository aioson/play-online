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
#   --caddy-release <tag>        Caddy release to download (default: caddy-v2.7.6)
#   --caddy-binary <path>        skip download and copy a pre-built binary from here
#   --skip-caddy                 do not install Caddy (panel-only mode; Phase 2 features disabled)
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
CADDY_RELEASE="caddy-v2.7.6"
CADDY_BINARY=""
SKIP_CADDY="0"
CADDY_RELEASE_BASE_URL="https://github.com/aioson/play-online/releases/download"
CADDY_ADMIN_URL="http://127.0.0.1:2019"
CADDY_STATE_DIR="/var/lib/caddy/.local/share/caddy"
AUTH_SRC="/opt/aioson/auth-service"
AUTH_REPO="https://github.com/aioson/auth.git"
AUTH_PORT="3001"
PANEL_PORT="3003"
PORTAL_PORT="3100"
PLAY_DOMAIN=""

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
    --caddy-release) CADDY_RELEASE="$2"; shift 2 ;;
    --caddy-binary)  CADDY_BINARY="$2";  shift 2 ;;
    --skip-caddy)    SKIP_CADDY="1";     shift   ;;
    --domain)     PLAY_DOMAIN="$2";   shift 2 ;;
    --auth-repo)  AUTH_REPO="$2";     shift 2 ;;
    --auth-port)  AUTH_PORT="$2";     shift 2 ;;
    --panel-port) PANEL_PORT="$2";   shift 2 ;;
    --portal-port) PORTAL_PORT="$2"; shift 2 ;;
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

ensure_caddy_user() {
  if id -u caddy >/dev/null 2>&1; then
    log "user caddy exists"
    return
  fi
  log "creating system user caddy"
  useradd --system --no-create-home --shell /usr/sbin/nologin caddy
}

# AC-CP-13: detect listeners on 80/443 BEFORE installing Caddy so the
# operator gets an actionable message instead of Caddy failing to bind
# mid-install. Uses `ss` (iproute2) which Ubuntu/Debian ship by default.
check_port_conflicts() {
  if [[ "$SKIP_CADDY" == "1" ]]; then
    log "--skip-caddy: skipping port 80/443 conflict check"
    return
  fi
  if ! have ss; then
    warn "ss(1) not available — cannot check port 80/443 conflicts; proceeding"
    return
  fi
  log "checking for processes already bound to :80 / :443"
  local conflicts
  conflicts="$(ss -tlnpH 'sport = :80 or sport = :443' 2>/dev/null || true)"

  # Reinstalar por cima de uma instalacao que ja funciona e caminho suportado
  # (upgrade, ou retomada apos falha parcial). Nesse caso quem ocupa :80/:443
  # e o Caddy que este mesmo script subiu, e ele nao e conflito de terceiro.
  # Filtramos pelo MainPID da unit em vez do nome do processo para nao
  # engolir por acaso um outro caddy que o operador tenha de pe.
  local own_pid=''
  if systemctl is-active --quiet caddy.service 2>/dev/null; then
    own_pid="$(systemctl show -p MainPID --value caddy.service 2>/dev/null || true)"
  fi
  if [[ -n "$own_pid" && "$own_pid" != "0" ]]; then
    conflicts="$(printf '%s\n' "$conflicts" | grep -v "pid=${own_pid}," || true)"
    conflicts="$(printf '%s\n' "$conflicts" | sed '/^[[:space:]]*$/d')"
  fi

  if [[ -n "$conflicts" ]]; then
    printf '[install] ERROR: another process is listening on :80 and/or :443\n' >&2
    printf '%s\n' "$conflicts" >&2
    printf '\n' >&2
    printf '[install]   Stop the conflicting service before re-running:\n' >&2
    printf '[install]     systemctl stop apache2     # if it is Apache\n' >&2
    printf '[install]     systemctl stop nginx       # if it is nginx\n' >&2
    printf '[install]   Or rerun with --skip-caddy if you intend to front Play Online\n' >&2
    printf '[install]   with a custom reverse proxy (panel-only mode; HTTPS bind features disabled).\n' >&2
    exit 1
  fi
  log "✔ ports 80/443 are free"
}

ensure_caddy_binary() {
  if [[ "$SKIP_CADDY" == "1" ]]; then
    log "--skip-caddy: skipping Caddy binary install"
    return
  fi
  if [[ -x /usr/local/bin/caddy ]]; then
    local existing
    existing="$(/usr/local/bin/caddy version 2>/dev/null | head -1 || true)"
    log "Caddy already present: ${existing:-unknown}"
    return
  fi

  if [[ -n "$CADDY_BINARY" ]]; then
    if [[ ! -f "$CADDY_BINARY" ]]; then
      fail "--caddy-binary path does not exist: $CADDY_BINARY"
    fi
    log "installing Caddy from local path: $CADDY_BINARY"
    install -m 0755 "$CADDY_BINARY" /usr/local/bin/caddy
    return
  fi

  local url="${CADDY_RELEASE_BASE_URL}/${CADDY_RELEASE}/caddy-linux-amd64"
  local sha_url="${url}.sha256"
  local tmp
  tmp="$(mktemp -d)"
  log "downloading Caddy from $url"
  if ! curl -fsSL "$url" -o "$tmp/caddy"; then
    rm -rf "$tmp"
    fail "could not download Caddy from $url — verify the release tag exists, or pass --caddy-binary <path> (see scripts/caddy-build/build.sh + docs/caddy-build.md)"
  fi
  if curl -fsSL "$sha_url" -o "$tmp/caddy.sha256"; then
    log "verifying sha256"
    ( cd "$tmp" && sha256sum -c caddy.sha256 ) || {
      rm -rf "$tmp"
      fail "Caddy sha256 mismatch — refusing to install"
    }
  else
    warn "sha256 checksum not found at $sha_url — proceeding without integrity verification"
  fi
  install -m 0755 "$tmp/caddy" /usr/local/bin/caddy
  rm -rf "$tmp"
  log "✔ Caddy installed: $(/usr/local/bin/caddy version | head -1)"
}

ensure_caddy_config() {
  if [[ "$SKIP_CADDY" == "1" ]]; then return; fi
  # O stub não pode carregar chave de documentação: o parser JSON do Caddy é
  # estrito e aborta o boot inteiro com `unknown field "..."`. O que aquele
  # arquivo faz está documentado no cabeçalho de scripts/systemd/caddy.service.
  log "writing Caddy stub config + data dirs"
  install -d -m 0755 -o caddy -g caddy /etc/caddy /var/lib/caddy /var/log/caddy
  if [[ -f /etc/caddy/caddy.json ]]; then
    log "/etc/caddy/caddy.json already exists — preserving"
    return
  fi
  install -m 0644 -o caddy -g caddy \
    "$SRC/scripts/caddy.json.stub" /etc/caddy/caddy.json
}

install_caddy_systemd() {
  if [[ "$SKIP_CADDY" == "1" ]]; then return; fi
  log "installing caddy.service"
  install -m 0644 "$SRC/scripts/systemd/caddy.service" /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --now caddy.service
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
GRANT ALL PRIVILEGES ON *.* TO 'aioson'@'localhost' WITH GRANT OPTION;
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
  local caddy_url="$CADDY_ADMIN_URL"
  local caddy_state="$CADDY_STATE_DIR"
  if [[ "$SKIP_CADDY" == "1" ]]; then
    caddy_url=""
    caddy_state=""
  fi
  if [[ -f "$ROOT/.env" ]] && grep -q '^INTERNAL_API_SECRET=' "$ROOT/.env"; then
    log "preserving existing INTERNAL_API_SECRET in $ROOT/.env"
    # Backfill CADDY_ADMIN_URL if older .env lacks it (slice 23 upgrade path).
    if ! grep -q '^CADDY_ADMIN_URL=' "$ROOT/.env"; then
      printf 'CADDY_ADMIN_URL=%s\n' "$caddy_url" >> "$ROOT/.env"
      log "backfilled CADDY_ADMIN_URL=$caddy_url into existing .env"
    fi
    # Backfill CADDY_STATE_DIR (C-02 slice 26 upgrade path).
    if ! grep -q '^CADDY_STATE_DIR=' "$ROOT/.env"; then
      printf 'CADDY_STATE_DIR=%s\n' "$caddy_state" >> "$ROOT/.env"
      log "backfilled CADDY_STATE_DIR=$caddy_state into existing .env"
    fi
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
CADDY_ADMIN_URL=${caddy_url}
CADDY_STATE_DIR=${caddy_state}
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

# ---------- aioson-auth (Phase 8 — built-in auth service) ----------

clone_or_update_auth() {
  if [[ -d "$AUTH_SRC/.git" ]]; then
    log "updating aioson-auth source at $AUTH_SRC"
    sudo -u "$USER_NAME" git -C "$AUTH_SRC" pull --ff-only --quiet 2>/dev/null || true
  else
    log "cloning aioson-auth into $AUTH_SRC"
    mkdir -p "$AUTH_SRC"
    chown "$USER_NAME:$USER_NAME" "$AUTH_SRC"
    sudo -u "$USER_NAME" git clone --quiet --depth 1 "$AUTH_REPO" "$AUTH_SRC"
  fi
}

build_auth() {
  log "building aioson-auth"
  sudo -u "$USER_NAME" bash -lc "cd '$AUTH_SRC' && npm ci --silent && npm run build 2>/dev/null || npm run build:server 2>/dev/null || true"
}

write_auth_env() {
  if [[ -f "$AUTH_SRC/.env" ]] && grep -q '^JWT_SECRET=' "$AUTH_SRC/.env"; then
    log "aioson-auth .env already exists — preserving"
    return
  fi
  log "generating aioson-auth .env"
  local jwt_secret
  jwt_secret="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
  local auth_db_path="$ROOT/auth.db"
  local allowed_origins=""
  if [[ -n "$PLAY_DOMAIN" ]]; then
    allowed_origins="https://play.${PLAY_DOMAIN},https://*.${PLAY_DOMAIN}"
  else
    allowed_origins="*"
  fi

  install -o "$USER_NAME" -g "$USER_NAME" -m 0600 /dev/null "$AUTH_SRC/.env"
  cat > "$AUTH_SRC/.env" <<EOF
PORT=${AUTH_PORT}
DATABASE_URL=file:${auth_db_path}
JWT_SECRET=${jwt_secret}
ALLOWED_ORIGINS=${allowed_origins}
NODE_ENV=production
EOF
  chown "$USER_NAME:$USER_NAME" "$AUTH_SRC/.env"
}

setup_auth_prisma() {
  log "running aioson-auth database setup"
  sudo -u "$USER_NAME" bash -lc "cd '$AUTH_SRC' && npx prisma generate 2>/dev/null && npx prisma migrate deploy 2>/dev/null || npx prisma db push 2>/dev/null || true"
}

install_auth_systemd() {
  log "installing aioson-auth systemd unit"
  cat > /etc/systemd/system/aioson-auth.service <<EOF
[Unit]
Description=AIOSON Auth — centralized auth service
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$AUTH_SRC
EnvironmentFile=$AUTH_SRC/.env
ExecStart=$(which node) $AUTH_SRC/dist/server/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now aioson-auth.service
}

setup_caddy_auth_route() {
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$PLAY_DOMAIN" ]]; then
    log "skipping Caddy auth route (no domain or caddy skipped)"
    return
  fi
  log "adding Caddy route for auth.${PLAY_DOMAIN}"
  # Add auth subdomain route via Caddy admin API
  local route_json
  route_json=$(cat <<ROUTEJSON
{
  "@id": "aioson-auth-route",
  "match": [{"host": ["auth.${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${AUTH_PORT}"}]
  }]
}
ROUTEJSON
)
  curl -s -X POST "http://127.0.0.1:2019/config/apps/http/servers/srv0/routes" \
    -H "Content-Type: application/json" \
    -d "$route_json" >/dev/null 2>&1 || warn "could not add Caddy auth route — add manually"
}

backfill_auth_env() {
  # Add auth-related vars to the Play Online .env
  if [[ -f "$ROOT/.env" ]] && grep -q '^AIOSON_AUTH_URL=' "$ROOT/.env"; then
    return
  fi
  local auth_url="http://127.0.0.1:${AUTH_PORT}"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    auth_url="https://auth.${PLAY_DOMAIN}"
  fi
  log "backfilling AIOSON_AUTH_URL into Play Online .env"
  printf 'AIOSON_AUTH_URL=%s\n' "$auth_url" >> "$ROOT/.env"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    if ! grep -q '^PLAY_ONLINE_DOMAIN=' "$ROOT/.env"; then
      printf 'PLAY_ONLINE_DOMAIN=%s\n' "$PLAY_DOMAIN" >> "$ROOT/.env"
    fi
  fi
}

smoke_auth() {
  log "smoke check aioson-auth (127.0.0.1:$AUTH_PORT/health)"
  local i
  for i in 1 2 3 4 5 6; do
    if curl -fsSL "http://127.0.0.1:$AUTH_PORT/health" >/dev/null 2>&1; then
      log "✔ aioson-auth responded"
      return
    fi
    sleep 1
  done
  warn "aioson-auth did not answer /health — check 'journalctl -u aioson-auth.service'"
}

# ---------- portal (apps/portal — user-facing dashboard) ----------

install_portal_systemd() {
  log "installing portal systemd unit (port $PORTAL_PORT)"
  cat > /etc/systemd/system/aioson-portal.service <<EOF
[Unit]
Description=AIOSON Portal — user-facing dashboard
After=network-online.target aioson-play-online.service
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$SRC/apps/portal
EnvironmentFile=$ROOT/.env
Environment=PORT=$PORTAL_PORT
ExecStart=$(which node) $SRC/apps/portal/.next/standalone/apps/portal/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now aioson-portal.service
}

install_panel_systemd() {
  log "installing panel systemd unit (port $PANEL_PORT)"
  cat > /etc/systemd/system/aioson-panel.service <<EOF
[Unit]
Description=AIOSON Panel — admin dashboard
After=network-online.target aioson-play-online.service
Wants=network-online.target

[Service]
Type=simple
User=$USER_NAME
Group=$USER_NAME
WorkingDirectory=$SRC/apps/panel
EnvironmentFile=$ROOT/.env
Environment=PORT=$PANEL_PORT
ExecStart=$(which node) $SRC/apps/panel/.next/standalone/apps/panel/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now aioson-panel.service
}

setup_caddy_full_routing() {
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$PLAY_DOMAIN" ]]; then
    log "skipping Caddy full routing (no domain or caddy skipped)"
    return
  fi

  log "configuring Caddy routes for ${PLAY_DOMAIN}"

  # play.domain → panel admin
  local panel_route
  panel_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-panel-route",
  "match": [{"host": ["play.${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PANEL_PORT}"}]
  }]
}
ROUTEJSON
)
  curl -s -X POST "http://127.0.0.1:2019/config/apps/http/servers/srv0/routes" \
    -H "Content-Type: application/json" \
    -d "$panel_route" >/dev/null 2>&1 || warn "could not add Caddy panel route"

  # domain.com → portal dashboard
  local portal_route
  portal_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-portal-route",
  "match": [{"host": ["${PLAY_DOMAIN}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PORTAL_PORT}"}]
  }]
}
ROUTEJSON
)
  curl -s -X POST "http://127.0.0.1:2019/config/apps/http/servers/srv0/routes" \
    -H "Content-Type: application/json" \
    -d "$portal_route" >/dev/null 2>&1 || warn "could not add Caddy portal route"

  # *.domain.com → catch-all for subdomains no app has bound.
  #
  # It must not reverse-proxy. The previous version dialled an A-record lookup
  # of apps.${PLAY_DOMAIN}, which resolves to this very host, so every app
  # subdomain looped back into Caddy and timed out; its static fallback pointed
  # at 127.0.0.1:${PORT}, the internal control-plane API, which is never public.
  # Apps get their own exact-host route, inserted ahead of this one by the core
  # API (Caddy admin PUT .../routes/0). QA-FINDING-08.
  local wildcard_route
  wildcard_route=$(cat <<ROUTEJSON
{
  "@id": "aioson-wildcard-route",
  "match": [{"host": ["*.${PLAY_DOMAIN}"]}],
  "handle": [
    {
      "handler": "static_response",
      "status_code": 404,
      "headers": {"Content-Type": ["text/plain; charset=utf-8"]},
      "body": "No app is bound to this subdomain.\n"
    }
  ],
  "terminal": true
}
ROUTEJSON
)
  curl -s -X POST "http://127.0.0.1:2019/config/apps/http/servers/srv0/routes" \
    -H "Content-Type: application/json" \
    -d "$wildcard_route" >/dev/null 2>&1 || warn "could not add Caddy wildcard catch-all — unbound subdomains will fall through to Caddy's default"

  log "✔ Caddy routes configured"
}

backfill_portal_env() {
  if [[ -f "$ROOT/.env" ]] && grep -q '^PORTAL_PORT=' "$ROOT/.env"; then
    return
  fi
  log "backfilling portal env vars into Play Online .env"
  printf 'PORTAL_PORT=%s\n' "$PORTAL_PORT" >> "$ROOT/.env"
  printf 'PANEL_PORT=%s\n' "$PANEL_PORT" >> "$ROOT/.env"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    if ! grep -q '^PORTAL_BINDING_ID=' "$ROOT/.env"; then
      printf 'PORTAL_BINDING_ID=portal\n' >> "$ROOT/.env"
    fi
  fi
}

smoke_portal() {
  log "smoke check portal (127.0.0.1:$PORTAL_PORT)"
  local i
  for i in 1 2 3 4 5 6 7 8; do
    if curl -fsSL "http://127.0.0.1:$PORTAL_PORT/" >/dev/null 2>&1; then
      log "✔ portal responded"
      return
    fi
    sleep 1
  done
  warn "portal did not answer within 8s — check 'journalctl -u aioson-portal.service'"
}

# ---------- run ----------
need_root "$@"
log "AIOSON Play Online installer"
log "  db=$DB  root=$ROOT  src=$SRC  release=$RELEASE  user=$USER_NAME  port=$PORT"
log "  caddy=$([[ "$SKIP_CADDY" == 1 ]] && echo skip || echo "$CADDY_RELEASE")"
log "  domain=${PLAY_DOMAIN:-<not set>}"

check_port_conflicts
ensure_apt_basics
ensure_node
ensure_pnpm
ensure_pm2
ensure_database
ensure_user
ensure_caddy_user
ensure_filesystem
clone_or_update_source
build_source
ensure_database_role
write_env
run_migrations
ensure_caddy_binary
ensure_caddy_config
install_caddy_systemd
install_systemd_units
configure_pm2_startup
enable_services
smoke

# Phase 8 — aioson-auth as built-in service
clone_or_update_auth
build_auth
write_auth_env
setup_auth_prisma
install_auth_systemd
setup_caddy_auth_route
backfill_auth_env
smoke_auth

# Portal + Panel as Next.js services
install_panel_systemd
install_portal_systemd
backfill_portal_env
setup_caddy_full_routing
smoke_portal

log "✔ install complete."
log "  core API: 127.0.0.1:$PORT"
log "  panel:    127.0.0.1:$PANEL_PORT${PLAY_DOMAIN:+ (https://play.${PLAY_DOMAIN})}"
log "  portal:   127.0.0.1:$PORTAL_PORT${PLAY_DOMAIN:+ (https://${PLAY_DOMAIN})}"
log "  auth:     127.0.0.1:$AUTH_PORT${PLAY_DOMAIN:+ (https://auth.${PLAY_DOMAIN})}"
log "  CLI:      sudo -u $USER_NAME node $SRC/apps/core/dist/cli/index.js list"
