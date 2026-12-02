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
#   --repair-heartbeat           only (re)install the heartbeat timer and service, then exit.
#                                Pass the same --root/--src/--user as the original install.
#   --repair-db-helper           only (re)install the database servers helper, its
#                                sockets and units, then exit. Pass the same
#                                --db/--src/--user as the original install.
#   --provision-token <t>        claim this install for a customer with an aioson.com
#                                provisioning token — no browser first run. Single use.
#                                Also read from PLAY_PROVISION_TOKEN, which keeps the
#                                secret out of the process list. Never written to .env.
#   --channels <list>            active install channels: 'catalog,repository' (default)
#                                or 'catalog' alone. Writes PLAY_CHANNELS.
#   --edge-target <host>         managed edge hostname customers point a CNAME at.
#                                Writes PLAY_EDGE_TARGET; absent = public IP as today.
#   --probe-token <t>            bearer for the authenticated health probe on
#                                /api/health (>= 32 chars). Writes PLAY_PROBE_TOKEN;
#                                absent = the probe stays off and answers 401.
#   --ai-gateway-url <url>       the AI gateway of the operator that serves platform
#                                AI to installed apps, e.g. https://ia.aioson.com.
#                                https:// only. Writes PLAY_AI_GATEWAY_URL; absent =
#                                DEFAULT_AI_GATEWAY_URL when set, else no platform AI.
#   --help
#
# Idempotency: every step is safe to re-run. The script detects an existing
# install and updates it in place when the same root is reused.

set -euo pipefail

# Parse the complete installer before running a branch that exits early. The
# caller may be streaming it through curl with pipefail enabled.
{
# play-desktop-vps-bridge (CAP-pdvb-driven-install) — `--driven-by-play` runs
# the Docker engine install the Play desktop drives, and nothing below this
# block. From the tree the block is read from `scripts/vps/`; the installer a
# release publishes carries it inline, with the image digests and the measured
# lists pinned (`scripts/release/build-release.mjs`). The PM2 installer below
# also supports legacy PM2 maintenance invocations with explicit legacy flags.
# @@docker-engine:begin
if [[ " $* " == *" --driven-by-play "* || " $* " == *" --update "* ]]; then
  # shellcheck source=scripts/vps/install-docker-engine.sh
  source "$(dirname "${BASH_SOURCE[0]}")/vps/install-docker-engine.sh"
fi
case "${1:-}" in
  ''|--manual|--provision-token|--resume-from)
    # The source entry (including curl | bash) has no embedded release pins.
    bootstrap_manual() (
      set -euo pipefail
      umask 077
      [[ "$EUID" == 0 ]] || { echo 'Execute o instalador com sudo.' >&2; exit 1; }
      local work installer_url expected
      work="$(mktemp -d)"
      trap 'rm -rf -- "$work"' EXIT
      curl --proto '=https' -fsSL -o "$work/manifest.json" \
        https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json
      python3 - "$work/manifest.json" > "$work/pins" <<'PY'
import json, re, sys
with open(sys.argv[1]) as source:
    release = json.load(source)
installer = release["installer"]
url = installer["url"]
digest = installer["sha256"]
if (release["schema"] != 1
    or not re.fullmatch(r"https://github\.com/aioson/play-online-releases/releases/download/[A-Za-z0-9.+-]+/install\.sh", url)
    or not re.fullmatch(r"[0-9a-f]{64}", digest)):
    sys.exit("Manifesto de instalação inválido.")
print(url, digest)
PY
      read -r installer_url expected < "$work/pins"
      curl --proto '=https' -fsSL -o "$work/install.sh" "$installer_url"
      printf '%s  %s\n' "$expected" "$work/install.sh" | sha256sum --check --status
      bash "$work/install.sh" --manual "$@"
    )
    bootstrap_manual "$@"
    exit 0
    ;;
esac
# @@docker-engine:end

# ---------- defaults ----------
DB="mariadb"
ROOT="/opt/aioson/play-online"
SRC="/opt/aioson/play-online-src"
RELEASE="main"
REPO_URL="https://github.com/aioson/play-online.git"
USER_NAME="aioson"
PORT="5181"
SKIP_DEPS="0"
REPAIR_HEARTBEAT="0"
REPAIR_DB_HELPER="0"
CADDY_RELEASE="caddy-v2.7.6"
CADDY_BINARY=""
SKIP_CADDY="0"
CADDY_RELEASE_BASE_URL="https://github.com/aioson/play-online/releases/download"
CADDY_ADMIN_URL="unix:///run/aioson/caddy/admin.sock"
CADDY_STATE_DIR="/var/lib/caddy/.local/share/caddy"
AUTH_SRC="/opt/aioson/auth-service"
AUTH_REPO="https://github.com/aioson/auth.git"
AUTH_PORT="3001"
# Bootstrap do Auth sem credencial default (RULE-ase-01). O disco guarda só o
# hash; o token cru existe apenas nesta execução, para ser impresso uma vez no
# resumo final. Vazio quando o .env do Auth já existia.
AUTH_SETUP_TOKEN=""
AUTH_SETUP_TOKEN_HASH=""
PANEL_PORT="3003"
PORTAL_PORT="3100"
PLAY_DOMAIN=""

# play-online-cloud (IF-cloud-07). Todas vazias por padrão, e vazio é o
# comportamento de hoje: dois canais, IP público no guia de domínio, sonda
# desligada. Nada aqui liga sozinho.
#
# O token de provisionamento também é lido do ambiente porque um argumento fica
# visível em `ps` durante a execução inteira, e este é o único segredo de uso
# único que passa por aqui. A flag continua valendo e vence o ambiente.
PROVISION_TOKEN="${PLAY_PROVISION_TOKEN:-}"
CHANNELS=""
EDGE_TARGET=""
PROBE_TOKEN=""

# gateway-ia-central (OQ-3, IF-gic-09). O gateway de IA que um Play num VPS
# usa para a IA da plataforma dos apps instalados. `DEFAULT_AI_GATEWAY_URL` é o
# da edição oficial e fica vazio até o hostname oficial ser registrado — até lá,
# um VPS só recebe IA com `--ai-gateway-url`. Vazio nos dois é o comportamento
# de hoje: nenhum app recebe `PLAY_AI_*`.
DEFAULT_AI_GATEWAY_URL=""
AI_GATEWAY_URL=""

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
    --repair-heartbeat) REPAIR_HEARTBEAT="1"; shift ;;
    --repair-db-helper) REPAIR_DB_HELPER="1"; shift ;;
    --caddy-release) CADDY_RELEASE="$2"; shift 2 ;;
    --caddy-binary)  CADDY_BINARY="$2";  shift 2 ;;
    --skip-caddy)    SKIP_CADDY="1";     shift   ;;
    --domain)     PLAY_DOMAIN="$2";   shift 2 ;;
    --auth-repo)  AUTH_REPO="$2";     shift 2 ;;
    --auth-port)  AUTH_PORT="$2";     shift 2 ;;
    --panel-port) PANEL_PORT="$2";   shift 2 ;;
    --portal-port) PORTAL_PORT="$2"; shift 2 ;;
    --provision-token) PROVISION_TOKEN="$2"; shift 2 ;;
    --channels)   CHANNELS="$2";     shift 2 ;;
    --edge-target) EDGE_TARGET="$2"; shift 2 ;;
    --probe-token) PROBE_TOKEN="$2"; shift 2 ;;
    --ai-gateway-url) AI_GATEWAY_URL="$2"; shift 2 ;;
    --help|-h)    usage; exit 0 ;;
    *) echo "[install] unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

case "$DB" in
  mariadb|postgres) ;;
  *) echo "[install] --db must be 'mariadb' or 'postgres' (got: $DB)" >&2; exit 2 ;;
esac

# IF-cloud-07 é lido por um parser Zod do outro lado, mas um valor errado aqui
# só apareceria depois do install inteiro, na forma de um painel que não sobe.
# Recusar na entrada custa quatro `case` e devolve o erro a quem pode corrigi-lo.

# Um canal só nunca é o Repositório: o Catálogo é o caminho que toda instalação
# tem (RULE-cloud-04). Uma lista sem `catalog` não é uma configuração enxuta, é
# uma instalação sem jeito de instalar nada.
case "$CHANNELS" in
  ''|'catalog'|'catalog,repository') ;;
  *) echo "[install] --channels must be 'catalog' or 'catalog,repository' (got: $CHANNELS)" >&2; exit 2 ;;
esac

if [[ -n "$EDGE_TARGET" ]] && ! [[ "$EDGE_TARGET" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; then
  echo "[install] --edge-target must be a hostname (got: $EDGE_TARGET)" >&2
  exit 2
fi

# Uma sonda autenticada por um token curto é uma sonda aberta com passos extras.
if [[ -n "$PROBE_TOKEN" ]] && (( ${#PROBE_TOKEN} < 32 )); then
  echo "[install] --probe-token must have at least 32 characters" >&2
  exit 2
fi

# AC-gic-32: o endereço do gateway atravessa a internet levando a credencial
# de cada app, então só `https://` — e só a origem, sem caminho: é ela que o
# aioson.com põe na prova de posse como destinatário.
AI_GATEWAY_URL="${AI_GATEWAY_URL:-$DEFAULT_AI_GATEWAY_URL}"
if [[ -n "$AI_GATEWAY_URL" ]] && ! [[ "$AI_GATEWAY_URL" =~ ^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?/?$ ]]; then
  echo "[install] --ai-gateway-url must be an https:// origin such as https://ia.aioson.com (got: $AI_GATEWAY_URL)" >&2
  exit 2
fi
AI_GATEWAY_URL="${AI_GATEWAY_URL%/}"

# O token viaja num corpo JSON montado por concatenação mais adiante. Em vez de
# escapar, recusamos o que não é um token: os formatos que o aioson.com emite
# (base64url, base64, hex, JWT) cabem todos aqui.
if [[ -n "$PROVISION_TOKEN" ]] && ! [[ "$PROVISION_TOKEN" =~ ^[A-Za-z0-9._~:+/=-]+$ ]]; then
  echo "[install] --provision-token has characters outside the expected token alphabet" >&2
  exit 2
fi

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
  apt_install ca-certificates curl gnupg git build-essential openssl util-linux acl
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

# Major do PM2 que este release usa. Declarada no stack do projeto ("PM2 5+")
# e exercitada pelos testes do Pm2AppWrapper.
#
# O pin nao e preferencia: `npm install -g pm2` sem versao traz a 7.x num VPS
# novo, e trocar de major SUBSTITUI o daemon. O daemon novo sobe com a lista de
# processos VAZIA — observado nesta sessao: o app instalado sumiu do `pm2 list`,
# o banco seguiu dizendo `running`, o Caddy seguiu roteando, e o subdominio
# passou a devolver 502 sem ninguem ter derrubado nada.
PM2_MAJOR="5"

ensure_pm2() {
  if have pm2; then
    local installed
    installed="$(pm2 --version 2>/dev/null | tail -1)"
    if [[ "${installed%%.*}" == "$PM2_MAJOR" ]]; then
      log "pm2 already installed: $installed"
    else
      # Nao corrigimos sozinhos: trocar a major aqui derrubaria os apps que
      # estao no ar agora, que e exatamente o dano que o pin evita. Migrar e
      # ato deliberado; a restauracao usa apenas os perfis protegidos.
      warn "pm2 $installed is installed but this release targets PM2 ${PM2_MAJOR}.x"
      warn "  keeping it; switching majors replaces the daemon and empties the process list"
      warn "  after a deliberate PM2 upgrade, use the Play isolation --status/--resume commands; never replay a legacy dump"
    fi
  else
    if [[ "$SKIP_DEPS" == "1" ]]; then fail "--skip-deps set but pm2 is missing"; fi
    log "installing pm2@${PM2_MAJOR} + pm2-logrotate globally"
    npm install -g "pm2@${PM2_MAJOR}"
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
  # The server decides, not the client: `mariadb` and `psql` are client
  # binaries, and a VPS can have them without the server (ensure_db_clients
  # installs both clients; the dev-vps image ships them).
  case "$DB" in
    mariadb)
      if ! have mariadbd && ! have mysqld; then
        log "installing MariaDB 10.11 server"
        apt_install mariadb-server mariadb-client
      fi
      systemctl enable --now mariadb
      ;;
    postgres)
      if ! package_installed postgresql; then
        log "installing PostgreSQL 15"
        apt_install postgresql postgresql-client
      fi
      systemctl enable --now postgresql
      ;;
  esac
}

package_installed() {
  dpkg-query -W -f='${Status}' "$1" 2>/dev/null | grep -q 'install ok installed'
}

# bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08): the dump before a removal and
# "Baixar dump" use the engines' own tools — `mysqldump` and `pg_dump` — on
# whichever engine the panel runs, so both clients are always there.
ensure_db_clients() {
  if [[ "$SKIP_DEPS" == "1" ]]; then
    return
  fi
  local missing=()
  have mysqldump || missing+=(mariadb-client)
  have pg_dump || missing+=(postgresql-client)
  if (( ${#missing[@]} > 0 )); then
    log "installing database clients for the dumps: ${missing[*]}"
    apt_install "${missing[@]}"
  fi
}

ensure_user() {
  if id -u "$USER_NAME" >/dev/null 2>&1; then
    log "user $USER_NAME exists"
    return
  fi
  log "creating system user $USER_NAME"
  useradd --system --create-home --shell /usr/sbin/nologin --home-dir "$ROOT" "$USER_NAME"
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
  # Shutdown writes autosave. Stop before replacing either admin address.
  systemctl stop caddy.service 2>/dev/null || true
  # O stub não pode carregar chave de documentação: o parser JSON do Caddy é
  # estrito e aborta o boot inteiro com `unknown field "..."`. O que aquele
  # arquivo faz está documentado no cabeçalho de scripts/systemd/caddy.service.
  log "writing Caddy stub config + data dirs"
  node "$SRC/scripts/app-runtime/upgrade.cjs" protect-caddy --root "$ROOT" --service-user "$USER_NAME"
  if [[ -f /etc/caddy/caddy.json ]]; then
    log "/etc/caddy/caddy.json already exists — preserving"
  else
    install -m 0640 -o caddy -g "$USER_NAME" \
      "$SRC/scripts/caddy.json.stub" /etc/caddy/caddy.json
  fi
  install -d -m 0751 -o root -g root /run/aioson
  install -d -m 2750 -o caddy -g "$USER_NAME" /run/aioson/caddy
  printf 'd /run/aioson 0751 root root -\nd /run/aioson/caddy 2750 caddy %s -\n' "$USER_NAME" > /etc/tmpfiles.d/aioson-app-runtime.conf
  # --resume reads autosave before the stub. Both must retain the same boundary.
  node - /etc/caddy/caddy.json /var/lib/caddy/.config/caddy/autosave.json <<'NODE'
const fs = require('node:fs');
for (const file of process.argv.slice(2)) {
  if (!fs.existsSync(file)) continue;
  if (!fs.lstatSync(file).isFile()) throw new Error('unsafe Caddy config');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  config.admin = { ...config.admin, listen: 'unix//run/aioson/caddy/admin.sock|0660' };
  fs.writeFileSync(file, JSON.stringify(config));
}
NODE
}

install_caddy_systemd() {
  if [[ "$SKIP_CADDY" == "1" ]]; then return; fi
  log "installing caddy.service"
  local service_group
  service_group="$(id -gn -- "$USER_NAME")"
  install -m 0644 "$SRC/scripts/systemd/caddy.service" /etc/systemd/system/
  sed -i "s|^Group=aioson$|Group=$service_group|" /etc/systemd/system/caddy.service
  systemctl daemon-reload
  systemctl enable caddy.service
  systemctl restart caddy.service
}

clear_isolation_barrier() {
  local scope dropin
  sync -f "/etc/systemd/system/${1}.service"
  for scope in /run /etc; do
    dropin="$scope/systemd/system/${1}.service.d/90-aioson-isolation.conf"
    if [[ -f "$dropin" && ! -L "$dropin" && "$(stat -c %u "$dropin")" == 0 ]]; then
      rm -- "$dropin"
      sync -f "$(dirname "$dropin")"
    fi
  done
}

install_app_runtime() {
  log "installing the isolated app runtime"
  command -v setpriv >/dev/null || fail 'util-linux setpriv is required for app isolation'
  install -d -m 0755 -o root -g root /usr/local/lib/aioson/app-runtime
  install -m 0644 -o root -g root "$SRC"/scripts/app-runtime/*.cjs /usr/local/lib/aioson/app-runtime/
  node /usr/local/lib/aioson/app-runtime/broker.cjs --initialize --root "$ROOT" --source "$SRC" --service-user "$USER_NAME"
  install -m 0644 "$SRC/scripts/systemd/aioson-app-runtime.service" /etc/systemd/system/
  sed -i "s|/opt/aioson/play-online|$ROOT|g" /etc/systemd/system/aioson-app-runtime.service
  upsert_env_var CADDY_ADMIN_URL "$CADDY_ADMIN_URL"
  clear_isolation_barrier aioson-app-runtime
  clear_isolation_barrier aioson-play-online
  clear_isolation_barrier aioson-play-online-resurrect
  systemctl daemon-reload
  systemctl enable aioson-app-runtime.service
  systemctl restart aioson-app-runtime.service
}

ensure_filesystem() {
  log "creating filesystem layout at $ROOT and $SRC"
  mkdir -p "$ROOT" "$ROOT/apps" "$ROOT/ecosystem" "$ROOT/logs" "$ROOT/tarballs" "$ROOT/locks"
  mkdir -p "$SRC"
  mkdir -p /var/log/aioson-play-online
  chown -R "$USER_NAME:$USER_NAME" "$SRC" /var/log/aioson-play-online
  for directory in ecosystem logs tarballs locks; do
    install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$ROOT/$directory"
  done
  # bancos-gerenciados (RULE-bgr-08): the dumps are readable by the service user only.
  mkdir -p "$ROOT/dumps"
  chown "$USER_NAME:$USER_NAME" "$ROOT/dumps"
  chmod 0700 "$ROOT/dumps"
  # The port-allocator looks here by default — same directory used by tests.
  install -d -m 1777 /var/lock || true
}

clone_or_update_source() {
  if [[ "${ISOLATION_SOURCE_STAGED:-0}" == "1" ]]; then return; fi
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

# New code is fetched outside the legacy user's writable tree. Busy admission
# returns before filesystem ownership, dependency upgrades or service changes.
admit_legacy_upgrade() {
  [[ -f "$ROOT/.env" ]] || return
  [[ -d "$ROOT/apps" ]] || return
  command -v node >/dev/null || fail 'install Node before the first isolated upgrade'
  command -v setpriv >/dev/null || fail 'install util-linux before the first isolated upgrade'
  local parent stage backup
  parent="$(dirname "$SRC")"
  [[ "$(stat -c %u "$parent")" == 0 ]] || fail 'source parent must be root-owned for upgrade admission'
  [[ $(( 8#$(stat -c %a "$parent") & 0022 )) == 0 ]] || fail 'source parent must not be group/other writable'
  stage="$(mktemp -d "$parent/.aioson-new-source.XXXXXXXX")"
  chmod 0700 "$stage"
  env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/root GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    git -c core.hooksPath=/dev/null clone --quiet --no-hardlinks --branch "$RELEASE" "$REPO_URL" "$stage"
  if ! node "$stage/scripts/app-runtime/upgrade.cjs" native --root "$ROOT" --source "$stage" --service-user "$USER_NAME"; then
    fail "upgrade admission pending; legacy state preserved. New source: $stage; root journal: /var/lib/aioson-app-runtime"
  fi
  backup="$parent/.aioson-legacy-source.$(date +%s)"
  if [[ -e "$SRC" ]]; then mv -- "$SRC" "$backup"; chown root:root "$backup"; chmod 0700 "$backup"; fi
  mv -- "$stage" "$SRC"
  ISOLATION_SOURCE_STAGED=1
}

# `output: 'standalone'` do Next produz um server.js que serve apenas o que está
# ao lado dele. `.next/static` e `public/` continuam fora do bundle, e o Next
# documenta essa cópia como passo do deploy — não como algo que o build faça.
#
# Sem ela, painel e portal respondem 404 em todo `/_next/static/*`: o operador
# recebe a interface sem estilo nenhum e conclui que a instalação falhou.
copy_next_standalone_assets() {
  local app="$1"
  local base="$SRC/apps/$app"
  local standalone="$base/.next/standalone/apps/$app"

  if [[ ! -d "$standalone" ]]; then
    warn "$app: standalone bundle not found at $standalone — skipping asset copy"
    return
  fi

  if [[ -d "$base/.next/static" ]]; then
    rm -rf "$standalone/.next/static"
    cp -r "$base/.next/static" "$standalone/.next/static"
  fi
  if [[ -d "$base/public" ]]; then
    rm -rf "$standalone/public"
    cp -r "$base/public" "$standalone/public"
  fi
  chown -R "$USER_NAME:$USER_NAME" "$standalone"
  log "  $app: static assets copied into the standalone bundle"
}

as_platform_user() {
  install -d -m 0700 -o "$USER_NAME" -g "$USER_NAME" "$ROOT/.platform-home"
  sudo -u "$USER_NAME" env -i HOME="$ROOT/.platform-home" PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 DATABASE_URL="$DB_URL" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=1536 "$@"
}

build_source() {
  log "pnpm install + build (workspace-wide)"
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm install --frozen-lockfile --silent"
  # the client follows the panel's own engine: schema.prisma is MySQL
  local generate=prisma:generate
  [[ "$DB" == "postgres" ]] && generate=prisma:generate:postgres
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm --filter @aioson-play-online/core $generate"
  # `pnpm build` is workspace-wide and the hosting app compiles against its own
  # generated client — the same step docker/release/Dockerfile runs.
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm --filter @aioson-play-online/hosting prisma:generate"
  as_platform_user bash --noprofile --norc -c "cd '$SRC' && pnpm build"
  copy_next_standalone_assets panel
  copy_next_standalone_assets portal
}

# bancos-gerenciados (BR-bgr-21, AC-bgr-29): on a Play whose own database is
# PostgreSQL, the role the core connects with creates each app's role and
# database (CREATEDB CREATEROLE, never superuser). Every run, so a Play
# installed before this version gets it by running install.sh again.
ensure_postgres_app_privileges() {
  [[ "$DB" == "postgres" ]] || return 0
  log "granting CREATEDB CREATEROLE to the PostgreSQL role aioson (app databases)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -c "ALTER ROLE aioson CREATEDB CREATEROLE"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q -c "GRANT pg_read_all_stats TO aioson"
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
      # \gexec runs from psql's input only, never inside -c
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE aioson_play_online OWNER aioson' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aioson_play_online')\gexec
SQL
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
    # As chaves do OAuth do GitHub entram vazias para o operador ter onde
    # colar. O painel manda editar "o .env do Play Online"; sem isto ele abre o
    # arquivo e não acha nem a chave comentada.
    if ! grep -q '^GITHUB_CLIENT_ID=' "$ROOT/.env"; then
      printf '\n# Canal Repositório (GitHub) — crie um OAuth App em\n' >> "$ROOT/.env"
      printf '# https://github.com/settings/developers e cole aqui.\n' >> "$ROOT/.env"
      printf 'GITHUB_CLIENT_ID=\n' >> "$ROOT/.env"
      printf 'GITHUB_CLIENT_SECRET=\n' >> "$ROOT/.env"
      log "backfilled empty GITHUB_CLIENT_ID/SECRET into existing .env"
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

# Canal Repositório (GitHub). Não dá para gerar aqui: cada instalação precisa
# do próprio OAuth App, porque a callback URL é por domínio. Crie em
# https://github.com/settings/developers e cole abaixo; o painel mostra a
# callback pronta na tela Repositório. Depois de preencher:
#   systemctl restart aioson-panel
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
EOF
  chown "$USER_NAME:$USER_NAME" "$ROOT/.env"
  chmod 0600 "$ROOT/.env"
}

# Escreve `chave=valor` no .env da instalação: substitui a linha quando ela já
# existe, anexa quando não.
#
# Os backfills acima só anexam, e para uma chave que nunca muda isso basta.
# `PLAY_RELEASE_VERSION` muda: re-rodar o instalador é o caminho de upgrade
# documentado, e um append deixaria a versão presa na da instalação original —
# a sonda de saúde passaria a mentir sobre o que está no ar (AC-cloud-14).
upsert_env_var() {
  local key="$1" value="$2" file="$ROOT/.env" escaped
  [[ -f "$file" ]] || return 0
  if grep -q "^${key}=" "$file"; then
    escaped="$(printf '%s' "$value" | sed -e 's/[\\&|]/\\&/g')"
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
  # `sed -i` troca o arquivo por um novo; sem isto o .env volta a ser do root.
  chown "$USER_NAME:$USER_NAME" "$file"
  chmod 0600 "$file"
}

# IF-cloud-07 no .env da instalação. Roda depois de `write_env` e antes de
# qualquer serviço subir, porque painel e core leem estas variáveis pelo
# `EnvironmentFile`.
#
# Só a versão da release é escrita sempre. As outras três entram apenas quando
# a flag correspondente veio: ausência é o comportamento de hoje, e escrever
# `PLAY_CHANNELS=` vazio num re-run apagaria a configuração de quem já instalou
# com um canal só.
write_cloud_env() {
  upsert_env_var PLAY_RELEASE_VERSION "$RELEASE"
  if [[ -n "$CHANNELS" ]]; then
    upsert_env_var PLAY_CHANNELS "$CHANNELS"
    log "PLAY_CHANNELS=$CHANNELS"
  fi
  if [[ -n "$EDGE_TARGET" ]]; then
    upsert_env_var PLAY_EDGE_TARGET "$EDGE_TARGET"
    log "PLAY_EDGE_TARGET=$EDGE_TARGET"
  fi
  # O valor não vai para o log — só o fato de existir.
  if [[ -n "$PROBE_TOKEN" ]]; then
    upsert_env_var PLAY_PROBE_TOKEN "$PROBE_TOKEN"
    log "PLAY_PROBE_TOKEN written — /api/health probe enabled"
  fi
  # gateway-ia-central: o endereço sozinho, sem token de tenant, é o que põe o
  # core no modo VPS — a credencial de cada app sai de uma prova de posse que o
  # painel pede ao aioson.com com a sessão do dono.
  if [[ -n "$AI_GATEWAY_URL" ]]; then
    upsert_env_var PLAY_AI_GATEWAY_URL "$AI_GATEWAY_URL"
    log "PLAY_AI_GATEWAY_URL=$AI_GATEWAY_URL"
  fi
}

run_migrations() {
  log "applying Prisma migrations against $DB"
  local script
  case "$DB" in
    mariadb)  script="prisma:migrate:deploy:mysql"    ;;
    postgres) script="prisma:migrate:deploy:postgres" ;;
  esac
  as_platform_user bash --noprofile --norc -c \
    "cd '$SRC/apps/core' && pnpm $script"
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

# CAP-pv-heartbeat (AC-pv-01, AC-pv-02). O marca-passo é um timer do systemd que
# chama `play-online heartbeat --source system` a cada minuto; é ele que faz o
# trabalho de fundo andar. Sem o timer ativo o Play fica parado em silêncio, então
# a instalação para aqui com o comando de reparo em vez de seguir sem ele.
# `install` sobrescreve e `enable` é idempotente: re-rodar não duplica a entrada.
systemd_quote() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '"%s"' "$value"
}

heartbeat_repair_command() {
  local install_script
  printf -v install_script '%q' "$SRC/scripts/install.sh"
  local cmd="sudo bash $install_script --repair-heartbeat"
  [[ "$ROOT" == "/opt/aioson/play-online" ]]    || printf -v cmd '%s --root %q' "$cmd" "$ROOT"
  [[ "$SRC" == "/opt/aioson/play-online-src" ]] || printf -v cmd '%s --src %q' "$cmd" "$SRC"
  [[ "$USER_NAME" == "aioson" ]]               || printf -v cmd '%s --user %q' "$cmd" "$USER_NAME"
  printf '%s' "$cmd"
}

install_heartbeat_timer() {
  log "installing heartbeat timer (every minute)"
  local timer="/etc/systemd/system/aioson-play-online-heartbeat.timer"
  local service="/etc/systemd/system/aioson-play-online-heartbeat.service"
  local unit
  local systemd_root systemd_env systemd_exec
  systemd_root="$(systemd_quote "$ROOT")"
  systemd_env="$(systemd_quote "$ROOT/.env")"
  systemd_exec="$(systemd_quote "$SRC/apps/core/dist/cli/index.js")"
  for unit in aioson-play-online-heartbeat.timer aioson-play-online-heartbeat.service; do
    [[ -f "$SRC/scripts/systemd/$unit" ]]       || fail "heartbeat unit $SRC/scripts/systemd/$unit not found — update the source tree, then run: $(heartbeat_repair_command)"
  done
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.timer"   "$timer"
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.service" "$service"

  if [[ "$ROOT" != "/opt/aioson/play-online" ]] || [[ "$SRC" != "/opt/aioson/play-online-src" ]]; then
    sed -i \
      -e "s|^WorkingDirectory=/opt/aioson/play-online$|WorkingDirectory=$systemd_root|" \
      -e "s|^EnvironmentFile=/opt/aioson/play-online/\\.env$|EnvironmentFile=$systemd_env|" \
      -e "s|^ExecStart=/usr/bin/node /opt/aioson/play-online-src/apps/core/dist/cli/index\\.js heartbeat --source system$|ExecStart=/usr/bin/node $systemd_exec heartbeat --source system|" \
      "$service"
  fi
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i       -e "s|^User=aioson|User=$USER_NAME|"       -e "s|^Group=aioson|Group=$USER_NAME|"       "$service"
  fi

  clear_isolation_barrier aioson-play-online-heartbeat
  systemctl daemon-reload     || fail "systemctl daemon-reload failed — the heartbeat is not scheduled. Fix systemd, then run: $(heartbeat_repair_command)"
  systemctl enable --now aioson-play-online-heartbeat.timer     || fail "could not enable aioson-play-online-heartbeat.timer — the heartbeat is not scheduled. Run: $(heartbeat_repair_command)"
  systemctl is-active --quiet aioson-play-online-heartbeat.timer     || fail "aioson-play-online-heartbeat.timer is not active — background work will not run. Check 'systemctl status aioson-play-online-heartbeat.timer', then run: $(heartbeat_repair_command)"
  log "✔ heartbeat timer active (systemctl list-timers aioson-play-online-heartbeat.timer)"
}

# `enable --now` não reinicia um serviço que já está de pé. Re-rodar o
# instalador é o caminho de upgrade, então core, Auth, painel e portal ficavam
# no processo antigo depois do build novo — e o painel servia HTML que pede
# chunks de `/_next/static` que o build apagou. Restart também sobe o que
# estava parado, então serve à primeira instalação igual.
enable_and_restart() {
  systemctl enable "$1"
  systemctl restart "$1"
}

enable_services() {
  log "enabling + starting services"
  systemctl enable --now aioson-play-online-resurrect.service
  enable_and_restart aioson-play-online.service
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
  local parent stage backup
  [[ ! -L "$AUTH_SRC" ]] || fail 'Auth source must not be a symlink'
  AUTH_SRC="$(realpath -m -- "$AUTH_SRC")"
  [[ "$AUTH_SRC" != / && "$AUTH_SRC" != "$ROOT" && "$AUTH_SRC" != "$SRC" ]] || fail 'unsafe Auth source path'
  case "$ROOT/" in "$AUTH_SRC/"*) fail 'Auth source must not contain the runtime';; esac
  case "$SRC/" in "$AUTH_SRC/"*) fail 'Auth source must not contain the platform source';; esac
  case "$AUTH_SRC/" in "$ROOT/"*|"$SRC/"*) fail 'Auth source must be separate from runtime and platform source';; esac
  parent="$(dirname "$AUTH_SRC")"
  [[ "$(stat -c %u "$parent")" == 0 ]] || fail 'Auth source parent must be root-owned'
  [[ $(( 8#$(stat -c %a "$parent") & 0022 )) == 0 ]] || fail 'Auth source parent must not be writable by other users'
  stage="$(mktemp -d "$parent/.aioson-new-auth.XXXXXXXX")"
  env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/root GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    git -c core.hooksPath=/dev/null clone --quiet --no-hardlinks --depth 1 "$AUTH_REPO" "$stage"
  if [[ -f "$AUTH_SRC/.env" || -L "$AUTH_SRC/.env" ]]; then
    node /usr/local/lib/aioson/app-runtime/upgrade.cjs copy-platform-env "$AUTH_SRC/.env" "$stage/.env" "$USER_NAME"
  fi
  if [[ -e "$AUTH_SRC" ]]; then
    backup="$parent/.aioson-legacy-auth.$(date +%s)"
    mv -- "$AUTH_SRC" "$backup"
    chown root:root "$backup"
    chmod 0700 "$backup"
  fi
  mv -- "$stage" "$AUTH_SRC"
  chown -R "$USER_NAME:$USER_NAME" "$AUTH_SRC"
  chmod -R o-w "$AUTH_SRC"
}

build_auth() {
  log "building aioson-auth"
  as_platform_user bash --noprofile --norc -c "cd '$AUTH_SRC' && npm ci --silent && npm run build 2>/dev/null || npm run build:server 2>/dev/null || true"
}

# O aioson-auth guarda contas, sessões e permissões dos apps publicados. Isso
# é dado de servidor, não cache de desktop: num VPS ele fica no mesmo motor que
# o resto da instalação já usa (MariaDB ou Postgres), não num arquivo SQLite.
# O serviço suporta os três providers por ADR-F-01 (`DATABASE_PROVIDER` +
# `prisma/fragments/<provider>-overrides.prisma`); aqui só escolhemos o que
# combina com o VPS.
#
# As credenciais são as mesmas do banco do painel — `ensure_database_role` cria
# o usuário `aioson` com privilégio global —, e só o nome do banco muda. Um
# segundo par de credenciais não separaria nada: os dois bancos vivem no mesmo
# servidor, sob o mesmo usuário de sistema.
ensure_auth_database() {
  case "$DB" in
    mariadb)
      log "creating MariaDB database aioson_auth"
      mariadb -e "CREATE DATABASE IF NOT EXISTS aioson_auth CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
      ;;
    postgres)
      log "creating PostgreSQL database aioson_auth"
      # \gexec runs from psql's input only, never inside -c
      sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE DATABASE aioson_auth OWNER aioson' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aioson_auth')\gexec
SQL
      ;;
  esac
}

auth_database_provider() {
  case "$DB" in
    mariadb)  printf 'mysql'      ;;
    postgres) printf 'postgresql' ;;
  esac
}

# Uma instalação limpa do Auth não tem administrador nenhum (RULE-ase-01): o
# owner nasce de um token de uso único que só o dono vê, ou do primeiro Bearer
# válido dele vindo do painel. O que vai ao disco é o sha256 em hex minúsculo,
# que é exatamente o que `SetupAction.hashSetupToken` compara.
#
# Token e hash saem da mesma chamada do node de propósito: o valor cru nunca
# entra em argv nem no ambiente de um segundo processo, onde qualquer usuário
# do host poderia lê-lo enquanto o instalador roda.
generate_auth_setup_token() {
  local pair
  pair="$(node -e "
    const crypto = require('crypto');
    const token = crypto.randomBytes(32).toString('base64url');
    process.stdout.write(token + ' ' + crypto.createHash('sha256').update(token, 'utf8').digest('hex'));
  ")"
  AUTH_SETUP_TOKEN="${pair%% *}"
  AUTH_SETUP_TOKEN_HASH="${pair##* }"
}

# Upgrade de um host que já tinha o Auth: o .env é preservado, então as chaves
# do bootstrap entram uma a uma, como em `backfill_auth_env`. Sem isto o
# instalador só cumpriria RULE-ase-01 em instalação nova, e justamente os hosts
# que o upgrade precisa alcançar ficariam sem caminho de setup local.
backfill_auth_bootstrap_env() {
  if ! grep -q '^AUTH_MANAGED_BY=' "$AUTH_SRC/.env" 2>/dev/null; then
    log "backfilling AUTH_MANAGED_BY into aioson-auth .env"
    printf 'AUTH_MANAGED_BY=play\n' >> "$AUTH_SRC/.env"
  fi
  if ! grep -q '^AUTH_SETUP_TOKEN_HASH=' "$AUTH_SRC/.env" 2>/dev/null; then
    log "backfilling AUTH_SETUP_TOKEN_HASH into aioson-auth .env"
    generate_auth_setup_token
    printf 'AUTH_SETUP_TOKEN_HASH=%s\n' "$AUTH_SETUP_TOKEN_HASH" >> "$AUTH_SRC/.env"
  fi
}

write_auth_env() {
  if [[ -f "$AUTH_SRC/.env" ]] && grep -q '^JWT_SECRET=' "$AUTH_SRC/.env"; then
    log "aioson-auth .env already exists — preserving"
    backfill_auth_bootstrap_env
    return
  fi
  log "generating aioson-auth .env"
  local jwt_secret master_key
  jwt_secret="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
  # MASTER_KEY cifra segredos em repouso no aioson-auth (`lib/crypto.ts`), com
  # aes-256-gcm: a chave é lida como hex e precisa render 32 bytes exatos.
  # Sem ela o serviço nem sobe.
  master_key="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
  # ALLOWED_ORIGINS é comparado por igualdade exata
  # (`aioson-auth/src/lib/app-origin.ts:isOriginAllowedForRequest`). Um
  # `https://*.dominio` aqui nunca casa com origem nenhuma: o app instalado em
  # `slug.dominio` levava 403 `cors_origin_not_allowed` ao tentar autenticar, e
  # o padrão parecia certo lendo o arquivo.
  #
  # Origem de app não é configuração global: cada AppBinding tem
  # `allowed_origins_json`, gravado quando o vínculo do app é criado. Aqui
  # entram só as superfícies que existem antes de qualquer app: painel e portal.
  local allowed_origins=""
  if [[ -n "$PLAY_DOMAIN" ]]; then
    allowed_origins="https://play.${PLAY_DOMAIN},https://${PLAY_DOMAIN}"
  else
    allowed_origins="*"
  fi

  ensure_auth_database
  # Mesmo host, mesmo usuário, banco diferente: troca só o último segmento da
  # URL que `ensure_database_role` montou.
  local auth_db_url="${DB_URL%/*}/aioson_auth"

  # Duas chaves para o mesmo provider, de propósito: o script de build do schema
  # lê `DATABASE_PROVIDER` (`scripts/build-prisma-schema.ts`) e o registry de
  # runtime lê `AUTH_DATABASE_PROVIDER` (`services/database-provider-registry.ts`).
  # Divergir entre as duas geraria o schema de um provider e conectaria com o
  # outro.
  local auth_provider
  auth_provider="$(auth_database_provider)"

  # `AUTH_MANAGED_BY=play` diz ao Auth que quem administra é o painel: o
  # primeiro Bearer válido do dono — handoff ou criação de vínculo — completa o
  # setup sem senha local (RULE-ase-01). `local` é o outro modo, para quem roda
  # o Auth sozinho; o instalador nunca o escolhe.
  generate_auth_setup_token

  install -o "$USER_NAME" -g "$USER_NAME" -m 0600 /dev/null "$AUTH_SRC/.env"
  cat > "$AUTH_SRC/.env" <<EOF
PORT=${AUTH_PORT}
NODE_ENV=production
DATABASE_PROVIDER=${auth_provider}
AUTH_DATABASE_PROVIDER=${auth_provider}
DATABASE_URL=${auth_db_url}
JWT_SECRET=${jwt_secret}
MASTER_KEY=${master_key}
ALLOWED_ORIGINS=${allowed_origins}
AUTH_MANAGED_BY=play
AUTH_SETUP_TOKEN_HASH=${AUTH_SETUP_TOKEN_HASH}
EOF
  chown "$USER_NAME:$USER_NAME" "$AUTH_SRC/.env"
}

setup_auth_prisma() {
  log "running aioson-auth database setup"
  # `prisma/schema.prisma` do aioson-auth é gerado, não versionado: o
  # `db:build-schema` concatena o fragment do provider escolhido com o
  # template. Sem esse passo o Prisma CLI leria o schema do provider anterior
  # e apontaria para o banco errado.
  #
  # As migrations do repositório foram escritas contra SQLite, então
  # `migrate deploy` não vale num VPS MySQL/Postgres — `db push` aplica o
  # schema gerado direto, que é o caminho suportado enquanto não houver
  # migrations por provider.
  as_platform_user bash --noprofile --norc -c "
    cd '$AUTH_SRC' &&
    while IFS= read -r -d '' entry; do export \"\$entry\"; done < <(node /usr/local/lib/aioson/app-runtime/upgrade.cjs platform-env .env) &&
    npm run db:build-schema >/dev/null 2>&1 &&
    npx prisma generate >/dev/null 2>&1 &&
    { npx prisma migrate deploy >/dev/null 2>&1 || npx prisma db push --skip-generate >/dev/null 2>&1; }
  " || warn "aioson-auth database setup failed — check 'sudo -u $USER_NAME npx prisma db push' in $AUTH_SRC"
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
Environment=HOME=$ROOT/.platform-home
ExecStart=$(which node) $AUTH_SRC/dist/server/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-auth
  systemctl daemon-reload
  enable_and_restart aioson-auth.service
}

# O painel reinicia o Auth pela página de Serviços, e o core roda como
# `$USER_NAME` sob `NoNewPrivileges=true` — ali o `sudo` não eleva nunca
# (QA-ASE-401), e o endurecimento fica (RULE-ase-14). O privilégio mínimo é
# uma unit de socket (ADR-ase-04): o core conecta a
# /run/aioson/auth-restart.sock (dono `$USER_NAME`, 0600) e o systemd dispara,
# como root, a instância `aioson-auth-restart@.service`, cujo ExecStart é fixo
# em `systemctl restart aioson-auth.service` (RULE-ase-05). Nada é lido da
# conexão; ela fecha quando o restart termina, e é isso que o core espera.
#
# Idempotente: reinstala as duas units a cada execução — o caminho documentado
# de upgrade — e remove a regra sudoers que versões anteriores gravavam, que
# sob NoNewPrivileges nunca chegou a funcionar (RULE-ase-14).
install_auth_restart_units() {
  log "installing aioson-auth restart socket units"
  install -m 0644 "$SRC/scripts/systemd/aioson-auth-restart.socket"   /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/aioson-auth-restart@.service" /etc/systemd/system/
  if [[ "$USER_NAME" != "aioson" ]]; then
    sed -i \
      -e "s|^SocketUser=aioson|SocketUser=$USER_NAME|" \
      -e "s|^SocketGroup=aioson|SocketGroup=$USER_NAME|" \
      /etc/systemd/system/aioson-auth-restart.socket
  fi
  local systemctl_bin
  systemctl_bin="$(command -v systemctl || echo /usr/bin/systemctl)"
  if [[ "$systemctl_bin" != "/usr/bin/systemctl" ]]; then
    sed -i "s|^ExecStart=/usr/bin/systemctl |ExecStart=$systemctl_bin |" \
      /etc/systemd/system/aioson-auth-restart@.service
  fi
  systemctl daemon-reload
  systemctl enable aioson-auth-restart.socket >/dev/null 2>&1 || true
  # restart, não só enable --now: um socket já ativo de uma versão anterior
  # precisa reler a unit que acabou de ser reinstalada.
  systemctl restart aioson-auth-restart.socket

  if [[ -e /etc/sudoers.d/aioson-auth-restart ]]; then
    log "removing the legacy sudoers rule /etc/sudoers.d/aioson-auth-restart (RULE-ase-14)"
    rm -f /etc/sudoers.d/aioson-auth-restart
  fi
  if systemctl is-active --quiet aioson-auth-restart.socket; then
    log "✔ aioson-auth-restart.socket listening at /run/aioson/auth-restart.sock"
  else
    warn "aioson-auth-restart.socket is not active — restarting the Auth from the panel will report 'restart unavailable'"
  fi
}

# bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-12, AC-bgr-23, AC-bgr-24):
# the core never runs as root. Installing, restarting and removing database
# servers goes through one root helper copied out of the service user's tree,
# one socket per operation from the helper's own fixed list, the operation
# fixed in the unit and nothing read from the connection. Re-running the
# installer rewrites the helper and the units and touches no installed server,
# credential or data.
readonly DB_HELPER=/usr/local/lib/aioson/aioson-db-helper

db_helper_unit_socket() {
  local op="$1"
  cat <<EOF
[Unit]
Description=AIOSON Play Online — database servers helper: ${op}
Documentation=file://${SRC}/scripts/systemd/README.md

[Socket]
ListenStream=/run/aioson/db-helper/${op}.sock
SocketUser=${USER_NAME}
SocketGroup=${USER_NAME}
SocketMode=0600
DirectoryMode=0750
Accept=yes
MaxConnections=1
# a stopped socket leaves no file: the panel then asks for install.sh again
RemoveOnStop=yes

[Install]
WantedBy=sockets.target
EOF
}

db_helper_unit_service() {
  local op="$1"
  cat <<EOF
[Unit]
Description=AIOSON Play Online — database servers helper: ${op}
Documentation=file://${SRC}/scripts/systemd/README.md

[Service]
Type=oneshot
StandardInput=socket
StandardOutput=journal
StandardError=journal
ExecStart=${DB_HELPER} ${op}
TimeoutStartSec=15min
PrivateTmp=true
ProtectHome=true
EOF
}

install_db_helper() {
  log "installing the database servers helper and its sockets"
  install -d -m 0755 -o root -g root /usr/local/lib/aioson /etc/aioson
  install -m 0755 -o root -g root "$SRC/scripts/db-helper/aioson-db-helper.sh" "$DB_HELPER"
  local panel_engine=mariadb
  [[ "$DB" == "postgres" ]] && panel_engine=postgresql
  printf 'PANEL_ENGINE=%s\nSERVICE_USER=%s\n' "$panel_engine" "$USER_NAME" > /etc/aioson/play-online.conf
  chown root:root /etc/aioson/play-online.conf
  chmod 0644 /etc/aioson/play-online.conf
  printf 'd /run/aioson/db-helper 0750 root %s -\n' "$USER_NAME" > /etc/tmpfiles.d/aioson-db-helper.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/aioson-db-helper.conf >/dev/null 2>&1 || install -d -m 0750 -o root -g "$USER_NAME" /run/aioson/db-helper

  local op count=0
  while IFS= read -r op; do
    db_helper_unit_socket "$op" > "/etc/systemd/system/aioson-db-${op}.socket"
    db_helper_unit_service "$op" > "/etc/systemd/system/aioson-db-${op}@.service"
    chmod 0644 "/etc/systemd/system/aioson-db-${op}.socket" "/etc/systemd/system/aioson-db-${op}@.service"
    count=$((count + 1))
  done < <("$DB_HELPER" --list)
  systemctl daemon-reload
  while IFS= read -r op; do
    systemctl enable "aioson-db-${op}.socket" >/dev/null 2>&1 || true
    # restart, not only enable --now: a socket from an older version must re-read its unit.
    systemctl restart "aioson-db-${op}.socket" || warn "aioson-db-${op}.socket did not start"
  done < <("$DB_HELPER" --list)
  log "✔ ${count} database helper sockets under /run/aioson/db-helper (panel engine: ${panel_engine})"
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
  publish_caddy_route 'aioson-auth-route' "$route_json" 'auth'
}

# The panel decides "HTTPS is real" for auth.<domain> by reading the
# certificates Caddy persisted (CADDY_STATE_DIR). Caddy keeps that tree 0700
# under its own user, so the core's user gets a read-only ACL — and a default
# ACL, so the directories Caddy creates for new hostnames inherit it. Without
# this the Services page never sees a certificate and "Abrir gerenciador"
# stays disabled (RULE-ase-13).
grant_caddy_state_access() {
  local state="$CADDY_STATE_DIR"
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$state" ]] || [[ ! -d "$state" ]]; then return; fi
  if ! command -v setfacl >/dev/null 2>&1; then
    apt_install acl
  fi
  log "granting $USER_NAME read access to Caddy certificate state"
  setfacl -m "u:${USER_NAME}:x" "$(dirname "$(dirname "$(dirname "$state")")")" "$(dirname "$(dirname "$state")")" "$(dirname "$state")" "$state"
  mkdir -p "$state/certificates"
  chown caddy:caddy "$state/certificates" 2>/dev/null || true
  setfacl -R -m "u:${USER_NAME}:rX" "$state/certificates"
  setfacl -R -d -m "u:${USER_NAME}:rX" "$state/certificates"
}

backfill_auth_env() {
  # Add auth-related vars to the Play Online .env.
  #
  # Chave a chave, não em bloco: uma instalação anterior já tem
  # AIOSON_AUTH_URL, e um `return` no primeiro acerto deixaria as chaves novas
  # de fora justamente nos hosts que o upgrade precisa alcançar.
  local auth_url="http://127.0.0.1:${AUTH_PORT}"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    auth_url="https://auth.${PLAY_DOMAIN}"
  fi
  if ! grep -q '^AIOSON_AUTH_URL=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_URL into Play Online .env"
    printf 'AIOSON_AUTH_URL=%s\n' "$auth_url" >> "$ROOT/.env"
  fi
  # A pública passa por Caddy e TLS; a interna é onde o core lê `/health` e
  # `/ready` do Auth (CAP-ase-services-surface). Separar as duas é o que faz a
  # página de Serviços distinguir "serviço fora" de "certificado ainda não saiu".
  if ! grep -q '^AIOSON_AUTH_INTERNAL_URL=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_INTERNAL_URL into Play Online .env"
    printf 'AIOSON_AUTH_INTERNAL_URL=http://127.0.0.1:%s\n' "$AUTH_PORT" >> "$ROOT/.env"
  fi
  # O socket que `install_auth_restart_units` habilita (ADR-ase-04): é por ele
  # que o core reinicia o Auth sem elevar privilégio (RULE-ase-14).
  if ! grep -q '^AIOSON_AUTH_RESTART_SOCKET=' "$ROOT/.env" 2>/dev/null; then
    log "backfilling AIOSON_AUTH_RESTART_SOCKET into Play Online .env"
    printf 'AIOSON_AUTH_RESTART_SOCKET=/run/aioson/auth-restart.sock\n' >> "$ROOT/.env"
  fi
  if [[ -n "$PLAY_DOMAIN" ]]; then
    if ! grep -q '^PLAY_ONLINE_DOMAIN=' "$ROOT/.env" 2>/dev/null; then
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

# O token de setup aparece aqui e em lugar nenhum mais: o .env guarda só o
# hash, e nem o instalador nem o Auth sabem reconstruí-lo. Perder o token não
# tranca o dono para fora — em modo play-managed o painel completa o setup pelo
# Bearer dele —, então o texto diz isso em vez de pedir que alguém o anote.
print_auth_setup_token() {
  [[ -n "$AUTH_SETUP_TOKEN" ]] || return 0
  local setup_url="http://127.0.0.1:${AUTH_PORT}/setup"
  if [[ -n "$PLAY_DOMAIN" ]]; then
    setup_url="https://auth.${PLAY_DOMAIN}/setup"
  fi
  cat <<EOF

  Auth setup token — shown once, stored nowhere:

    $AUTH_SETUP_TOKEN

  It creates the owner account with a local password at $setup_url.
  You do not need it: in the panel, Services > Auth > "Abrir gerenciador"
  makes the same owner from your aioson.com session, and that is the path
  the product expects. No default credential exists on this install.

EOF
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
Environment=HOME=$ROOT/.platform-home
Environment=PORT=$PORTAL_PORT
ExecStart=$(which node) $SRC/apps/portal/.next/standalone/apps/portal/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-portal
  systemctl daemon-reload
  enable_and_restart aioson-portal.service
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
Environment=HOME=$ROOT/.platform-home
Environment=PORT=$PANEL_PORT
ExecStart=$(which node) $SRC/apps/panel/.next/standalone/apps/panel/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  clear_isolation_barrier aioson-panel
  systemctl daemon-reload
  enable_and_restart aioson-panel.service
}

# Publica uma rota do Caddy pelo `@id` dela, sem duplicar e sem trocá-la de
# lugar.
#
# O instalador é idempotente por contrato — re-rodar é o caminho documentado de
# upgrade —, mas um `POST` puro em `.../routes` **anexa**: cada execução
# empilhava outra cópia de auth, painel, portal e wildcard. E como o wildcard é
# `terminal`, tudo que caía atrás dele virava rota morta que só crescia.
#
# `PATCH /id/<@id>` substitui no lugar quando a rota já existe, o que preserva a
# ordem — o wildcard tem que continuar sendo o último, e as rotas de app que o
# core insere em `routes/0` continuam à frente de todas. Só quando o `@id` não
# existe é que anexamos.
publish_caddy_route() {
  local route_id="$1" payload="$2" label="$3"
  local code

  code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/id/${route_id}" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null || echo 000)"
  if [[ "$code" == "200" ]]; then
    log "  route ${label} updated in place"
    return
  fi

  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/config/apps/http/servers/srv0/routes" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null || echo 000)"
  if [[ "$code" == "200" ]]; then
    log "  route ${label} added"
  else
    warn "could not publish Caddy route ${label} (HTTP ${code})"
  fi
}

setup_caddy_full_routing() {
  if [[ "$SKIP_CADDY" == "1" ]] || [[ -z "$PLAY_DOMAIN" ]]; then
    log "skipping Caddy full routing (no domain or caddy skipped)"
    return
  fi

  log "configuring Caddy routes for ${PLAY_DOMAIN}"

  # `caddy run --resume` sobe a partir do autosave, não do caddy.json.stub: os
  # listeners que o stub declara podem simplesmente não estar na config viva.
  # Sem `:443` não há HTTPS, e sem HTTPS o cookie `Secure` do painel não é
  # aceito pelo navegador — o dono não passa da tela de login. Afirmar aqui
  # custa uma chamada e remove a dependência do que sobrou da execução anterior.
  local listen_code
  listen_code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    --unix-socket /run/aioson/caddy/admin.sock "http://127.0.0.1/config/apps/http/servers/srv0/listen" \
    -H 'Content-Type: application/json' -d '[":80",":443"]' 2>/dev/null || echo 000)"
  if [[ "$listen_code" == "200" ]]; then
    log "  listeners :80 and :443 asserted"
  else
    warn "could not assert Caddy listeners :80/:443 (HTTP ${listen_code}) — HTTPS may be unavailable"
  fi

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
  publish_caddy_route 'aioson-panel-route' "$panel_route" 'panel'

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
  publish_caddy_route 'aioson-portal-route' "$portal_route" 'portal'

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
  publish_caddy_route 'aioson-wildcard-route' "$wildcard_route" 'wildcard catch-all'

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

# CAP-cloud-headless-first-run / AC-cloud-05.
#
# O primeiro acesso normal é uma pessoa abrindo o painel e entrando com a conta
# do aioson.com. Numa entrega para cliente não há ninguém na frente da tela: o
# operador traz um token de uso único emitido em nome do cliente, e a instalação
# nasce registrada e vinculada sem browser nenhum. O cliente entra pelo /login e
# já cai em /apps.
#
# Roda por último de propósito — precisa do painel de pé — e só quando o token
# veio. Sem `--provision-token` nada aqui acontece e o primeiro acesso continua
# sendo o de hoje.
claim_provisioning_token() {
  [[ -n "$PROVISION_TOKEN" ]] || return 0

  local secret url body body_file out code reason play_id login_url i

  secret="$(sed -n 's/^INTERNAL_API_SECRET=//p' "$ROOT/.env" 2>/dev/null | head -n1 | tr -d '"')" \
    || secret=""
  [[ -n "$secret" ]] \
    || fail "--provision-token given but INTERNAL_API_SECRET is missing from $ROOT/.env"

  url="http://127.0.0.1:${PANEL_PORT}/api/provision"

  log "waiting for the panel before claiming the provisioning token"
  code="000"
  for i in $(seq 1 30); do
    # `-w '%{http_code}'` já imprime 000 quando a conexão nem acontece, e o
    # curl ainda sai diferente de zero: um `|| echo 000` concatenaria e o
    # "000000" resultante passaria pelo teste abaixo como se o painel tivesse
    # respondido. O fallback vai na atribuição, não no pipe.
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
      "http://127.0.0.1:${PANEL_PORT}/" 2>/dev/null)" || code="000"
    if [[ "$code" != "000" ]]; then break; fi
    sleep 2
  done
  [[ "$code" != "000" ]] \
    || fail "panel never answered on 127.0.0.1:${PANEL_PORT} — provisioning token not used"

  # O token vai num arquivo, não na linha de comando: `ps` é legível por
  # qualquer usuário da máquina e o instalador roda como root.
  body_file="$(mktemp)"
  out="$(mktemp)"
  chmod 0600 "$body_file"
  printf '{"token":"%s"}' "$PROVISION_TOKEN" > "$body_file"

  code="$(curl -s -o "$out" -w '%{http_code}' --max-time 60 -X POST "$url" \
    -H 'content-type: application/json' \
    -H "x-internal-auth: $secret" \
    --data-binary "@$body_file" 2>/dev/null)" || code="000"
  rm -f "$body_file"

  body="$(cat "$out" 2>/dev/null || true)"
  rm -f "$out"
  reason="$(printf '%s' "$body" | sed -n 's/.*"reason"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  play_id="$(printf '%s' "$body" | sed -n 's/.*"aioson_play_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"

  case "$code" in
    201)
      login_url="http://127.0.0.1:${PANEL_PORT}/login"
      if [[ -n "$PLAY_DOMAIN" ]]; then
        login_url="https://play.${PLAY_DOMAIN}/login"
      fi
      log "✔ install claimed for the customer — aioson.com id ${play_id:-<not returned>}"
      log "  the customer signs in at $login_url — no first-run screen"
      ;;
    409)
      # A instalação já tem dono. O token não foi gasto e não há nada a
      # reivindicar, então o install está completo: abortar aqui devolveria
      # erro para uma máquina inteiramente correta e quebraria a idempotência
      # que o instalador promete no cabeçalho.
      warn "this install already has an owner — the provisioning token was not used"
      ;;
    *)
      # 401 (segredo recusado), 403 com a razão do token, 000 (painel caiu no
      # meio) e qualquer outro: o operador pediu uma entrega headless e ela não
      # aconteceu. O código de saída tem de dizer isso.
      fail "provisioning failed (HTTP ${code}${reason:+, ${reason}}) — the customer has no access to this install"
      ;;
  esac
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

# AC-pv-04: o comando de reparo da tela Marca-passo só reinstala o timer.
if [[ "$REPAIR_HEARTBEAT" == "1" ]]; then
  log "AIOSON Play Online — repairing the heartbeat  root=$ROOT  src=$SRC  user=$USER_NAME"
  install_heartbeat_timer
  exit 0
fi

# bancos-gerenciados: the bench (vps-simulate) re-reads the helper and its
# units from the synced tree without re-running the whole installer.
if [[ "$REPAIR_DB_HELPER" == "1" ]]; then
  log "AIOSON Play Online — repairing the database servers helper  db=$DB  src=$SRC  user=$USER_NAME"
  install_db_helper
  exit 0
fi

log "AIOSON Play Online installer"
log "  db=$DB  root=$ROOT  src=$SRC  release=$RELEASE  user=$USER_NAME  port=$PORT"
log "  caddy=$([[ "$SKIP_CADDY" == 1 ]] && echo skip || echo "$CADDY_RELEASE")"
log "  domain=${PLAY_DOMAIN:-<not set>}"
log "  channels=${CHANNELS:-catalog,repository (default)}  edge-target=${EDGE_TARGET:-<none, public IP>}"
log "  health probe=$([[ -n "$PROBE_TOKEN" ]] && echo enabled || echo off)  provisioning token=$([[ -n "$PROVISION_TOKEN" ]] && echo present || echo none)"

admit_legacy_upgrade
check_port_conflicts
ensure_apt_basics
ensure_node
ensure_pnpm
ensure_pm2
ensure_database
ensure_db_clients
ensure_user
ensure_caddy_user
ensure_filesystem
clone_or_update_source
build_source
node "$SRC/scripts/app-runtime/upgrade.cjs" seal-source --source "$SRC" --service-user "$USER_NAME"
ensure_database_role
ensure_postgres_app_privileges
write_env
write_cloud_env
run_migrations
ensure_caddy_binary
ensure_caddy_config
install_caddy_systemd
install_systemd_units
install_app_runtime
enable_services
smoke
install_heartbeat_timer

# Phase 8 — aioson-auth as built-in service
clone_or_update_auth
build_auth
node "$SRC/scripts/app-runtime/upgrade.cjs" seal-source --source "$AUTH_SRC" --service-user "$USER_NAME"
write_auth_env
setup_auth_prisma
install_auth_systemd
install_auth_restart_units
install_db_helper
setup_caddy_auth_route
backfill_auth_env
grant_caddy_state_access
smoke_auth

# Portal + Panel as Next.js services
install_panel_systemd
install_portal_systemd
backfill_portal_env
setup_caddy_full_routing
smoke_portal
claim_provisioning_token

if ! as_platform_user node "$SRC/apps/core/dist/cli/index.js" isolation --status --json; then
  warn 'management services installed; app isolation is pending. Apps remain blocked. Inspect isolation --status and resume the recorded upgrade; do not restore a legacy PM2 dump.'
  exit 2
fi
log "✔ install complete; app isolation ready."
log "  core API: 127.0.0.1:$PORT"
log "  panel:    127.0.0.1:$PANEL_PORT${PLAY_DOMAIN:+ (https://play.${PLAY_DOMAIN})}"
log "  portal:   127.0.0.1:$PORTAL_PORT${PLAY_DOMAIN:+ (https://${PLAY_DOMAIN})}"
log "  auth:     127.0.0.1:$AUTH_PORT${PLAY_DOMAIN:+ (https://auth.${PLAY_DOMAIN})}"
log "  CLI:      sudo -u $USER_NAME node $SRC/apps/core/dist/cli/index.js list"
print_auth_setup_token
}
