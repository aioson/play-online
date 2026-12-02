# shellcheck shell=bash
# ===========================================================================
# Docker engine — the install the Play desktop drives (play-desktop-vps-bridge)
# ===========================================================================
#
# Contract: researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md
# (§1 manifest, §2 mark, §3 secrets/launch/status, §6 codes, §7 never logged).
#
# The Play launches this file detached from its SSH session:
#
#   systemd-run --unit=aioson-play-install --collect --property=Type=exec \
#     /bin/bash /root/.aioson-play-install/install.sh --driven-by-play \
#     --secrets-file /root/.aioson-play-install/secrets.env \
#     --status-file /var/lib/aioson-play-install/status.json \
#     --log-file /var/log/aioson-play-install.log [--resume-from <step>]
#
# Six named steps, rewritten whole into the status file at every change. The
# installer's own progress and the incomplete-install mark live outside it,
# because the Play deletes the status file before every launch (F14). Every
# step can run again without undoing what it did.
#
# This block is spliced into `scripts/install.sh` ahead of the PM2 installer
# by `scripts/release/build-release.mjs`, which also replaces the pins between
# the two `@@release-pins` markers with the digests and lists of the release.

# @@release-pins:begin
# Unassembled tree: no version and no image, so a driven run refuses to start.
DK_PLAY_VERSION=""
DK_IMAGE_CORE=""
DK_IMAGE_PANEL=""
DK_IMAGE_PROXY=""
DK_IMAGE_MARIADB=""
DK_IMAGE_AUTH=""
DK_IMAGE_PORTAL=""
DK_AIOSON_COM_URL="https://aioson.com"
DK_RELEASE_MANIFEST_URL="https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json"
DK_SYSTEMS="ubuntu:22.04 ubuntu:24.04 ubuntu:26.04 debian:12"
DK_ARCHITECTURES="x86_64"
DK_MIN_MEMORY_MB=1900
DK_MIN_DISK_FREE_MB=15000
DK_SWAP_BELOW_MB=2048
DK_DOCKER_MAJOR=28
DK_APT_LOCK_TIMEOUT=300
DK_HOSTING_AGENTS=""
DK_ALLOWED_SERVICES=""
DK_ALLOWED_LISTEN_PORTS="22"
DK_ALLOWED_USERS=""
DK_ALLOWED_CRON_FILES=""
dk_base_packages() { return 1; }
dk_write_host_cli() {
  install -m 0755 "$(dirname "${BASH_SOURCE[0]}")/aioson-play-online" "$1"
}
dk_write_update_units() {
  install -m 0644 "$(dirname "${BASH_SOURCE[0]}")/aioson-play-online-update.path" "$1/aioson-play-online-update.path"
  install -m 0644 "$(dirname "${BASH_SOURCE[0]}")/aioson-play-online-update.service" "$1/aioson-play-online-update.service"
}
dk_write_uninstaller() {
  install -m 0700 "$(dirname "${BASH_SOURCE[0]}")/../uninstall.sh" "$1"
}
# @@release-pins:end

# Paths. Overridable only so the unit tests can point them at a scratch tree;
# `systemd-run` starts this with a clean environment, so on a VPS they are the
# defaults below.
: "${DK_ETC_DIR:=/etc/aioson-play-online}"
: "${DK_ROOT:=/opt/aioson/play-online}"
: "${DK_STATE_DIR:=/var/lib/aioson-play-online}"
: "${DK_SYSTEMD_DIR:=/etc/systemd/system}"
: "${DK_PROGRESS_DIR:=/var/lib/aioson-play-install/progress}"
: "${DK_OS_RELEASE:=/etc/os-release}"
: "${DK_MEMINFO:=/proc/meminfo}"
: "${DK_CRON_DIR:=/etc/cron.d}"
: "${DK_PASSWD_FILE:=/etc/passwd}"
: "${DK_HOST_CLI:=/usr/local/sbin/aioson-play-online}"
: "${DK_CADDY_RUN_DIR:=/run/aioson/caddy}"
: "${DK_HEALTH_TIMEOUT:=180}"
: "${DK_SYSROOT:=}"
: "${DK_SWAPFILE:=${DK_SYSROOT}/swapfile}"

DK_STEP_IDS=(prepare docker download protect account verify)
DK_STEP_NAMES=("Preparando o sistema" "Instalando o Docker" "Baixando o Play Online" "Protegendo o servidor" "Ligando à sua conta" "Conferindo")
DK_STEP_STATES=(pending pending pending pending pending pending)
DK_STEP_REASONS=("" "" "" "" "" "")
DK_CURRENT=-1
DK_RUN_ID=""
DK_STARTED_AT=""
DK_STATUS_FILE=""
DK_LOG_FILE=""
DK_SECRETS_FILE=""
DK_RESUME_FROM=""
DK_INSTALLED_BY="play-desktop"
DK_FIRSTRUN=off

# Held in memory only (§7): never echoed, never an argument of another process.
DK_PROVISION_TOKEN=""
DK_API_CREDENTIAL=""

DK_OS_ID=""
DK_OS_VERSION_ID=""
DK_OS_CODENAME=""

dk_now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
dk_log() { printf '[install] %s %s\n' "$(dk_now)" "$*"; }

dk_uuid() {
  if [[ -r /proc/sys/kernel/random/uuid ]]; then cat /proc/sys/kernel/random/uuid; return; fi
  od -An -N16 -tx1 /dev/urandom | tr -d ' \n' \
    | sed -E 's/^(.{8})(.{4}).(.{3})(.{4})(.{12})$/\1-\2-4\3-\4-\5/'
}

dk_random_hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

# ---------------------------------------------------------------------------
# Status file (§3 item 5) and the installer's own progress
# ---------------------------------------------------------------------------

dk_status_write() {
  local state="$1" i reason json tmp
  json="{\"schema\":1,\"run_id\":\"${DK_RUN_ID}\",\"state\":\"${state}\",\"version\":\"${DK_PLAY_VERSION}\",\"started_at\":\"${DK_STARTED_AT}\",\"updated_at\":\"$(dk_now)\",\"steps\":["
  for i in "${!DK_STEP_IDS[@]}"; do
    (( i > 0 )) && json+=","
    reason="null"
    [[ -n "${DK_STEP_REASONS[$i]}" ]] && reason="\"${DK_STEP_REASONS[$i]}\""
    json+="{\"id\":\"${DK_STEP_IDS[$i]}\",\"name\":\"${DK_STEP_NAMES[$i]}\",\"state\":\"${DK_STEP_STATES[$i]}\",\"reason_code\":${reason}}"
  done
  json+="]}"
  mkdir -p "$(dirname "$DK_STATUS_FILE")"
  tmp="$(mktemp "${DK_STATUS_FILE}.XXXXXX")"
  printf '%s\n' "$json" > "$tmp"
  chmod 0644 "$tmp"
  mv -f "$tmp" "$DK_STATUS_FILE"
}

dk_step_index() {
  local i
  for i in "${!DK_STEP_IDS[@]}"; do
    [[ "${DK_STEP_IDS[$i]}" == "$1" ]] && { printf '%s' "$i"; return 0; }
  done
  return 1
}

dk_step_done() { [[ -f "$DK_PROGRESS_DIR/done-$1" ]]; }

# ---------------------------------------------------------------------------
# Failure: the step that failed carries the §6 code, the mark records what
# the attempt added, and the status file says `failed`.
# ---------------------------------------------------------------------------

dk_fail() {
  local code="$1" detail="${2:-}"
  trap - ERR
  dk_log "ERROR [$code] ${detail}"
  local index="$DK_CURRENT"
  (( index < 0 )) && index=0
  DK_STEP_STATES[index]="failed"
  DK_STEP_REASONS[index]="$code"
  if [[ -d "$DK_PROGRESS_DIR" && -f "$DK_PROGRESS_DIR/baseline-packages" ]]; then
    dk_record_added || true
    dk_write_incomplete_mark || true
  fi
  [[ -n "$DK_STATUS_FILE" ]] && dk_status_write failed
  dk_drop_secrets_file
  exit 1
}

dk_on_unexpected() {
  dk_fail unknown "command failed (exit $1) at line $2"
}

dk_drop_secrets_file() {
  if [[ -n "$DK_SECRETS_FILE" && -e "$DK_SECRETS_FILE" ]]; then
    rm -f -- "$DK_SECRETS_FILE"
  fi
}

# ---------------------------------------------------------------------------
# Arguments and secrets
# ---------------------------------------------------------------------------

dk_parse_args() {
  if [[ "$DK_INSTALLED_BY" == manual ]]; then
    DK_STATUS_FILE="$(dirname "$DK_PROGRESS_DIR")/status.json"
    DK_PROVISION_TOKEN="${PLAY_PROVISION_TOKEN:-}"
    unset PLAY_PROVISION_TOKEN
  fi
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --driven-by-play|--manual) shift ;;
      --provision-token)
        [[ "$DK_INSTALLED_BY" == manual && -n "${2:-}" ]] || return 2
        DK_PROVISION_TOKEN="$2"; shift 2 ;;
      --secrets-file) DK_SECRETS_FILE="${2:-}"; shift 2 ;;
      --status-file) DK_STATUS_FILE="${2:-}"; shift 2 ;;
      --log-file) DK_LOG_FILE="${2:-}"; shift 2 ;;
      --resume-from) DK_RESUME_FROM="${2:-}"; shift 2 ;;
      *) printf '[install] unknown argument for a driven install: %s\n' "$1" >&2; return 2 ;;
    esac
  done
  if [[ "$DK_INSTALLED_BY" == manual && -n "$DK_SECRETS_FILE" ]]; then return 2; fi
  [[ "$DK_INSTALLED_BY" == manual || ( -n "$DK_SECRETS_FILE" && -n "$DK_STATUS_FILE" && -n "$DK_LOG_FILE" ) ]] || {
    printf '[install] a driven install needs --secrets-file, --status-file and --log-file\n' >&2
    return 2
  }
  if [[ -n "$DK_RESUME_FROM" ]] && ! dk_step_index "$DK_RESUME_FROM" >/dev/null; then
    printf '[install] --resume-from must be one of: %s\n' "${DK_STEP_IDS[*]}" >&2
    return 2
  fi
}

dk_open_log() {
  mkdir -p "$(dirname "$DK_LOG_FILE")"
  touch "$DK_LOG_FILE"
  chmod 0600 "$DK_LOG_FILE"
  exec >>"$DK_LOG_FILE" 2>&1
}

# Reads the four lines of §3 item 2. Only the token and the credential stay in
# memory; the password and the key are applied by the host CLI from the file.
dk_read_secrets() {
  [[ -f "$DK_SECRETS_FILE" ]] || dk_fail unknown "secrets file $DK_SECRETS_FILE is missing"
  local mode line key value
  mode="$(stat -c '%a' "$DK_SECRETS_FILE" 2>/dev/null || echo unknown)"
  [[ "$mode" == "600" ]] || dk_fail unknown "secrets file must have mode 600 (has $mode)"
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    key="${line%%=*}"
    value="${line#*=}"
    case "$key" in
      PROVISION_TOKEN) DK_PROVISION_TOKEN="$value" ;;
      PLAY_API_CREDENTIAL) DK_API_CREDENTIAL="$value" ;;
      PLAY_RESERVE_PASSWORD|PLAY_PUBLIC_KEY) ;;
      *) dk_fail unknown "secrets file has an unexpected line ($key)" ;;
    esac
  done < "$DK_SECRETS_FILE"
  dk_validate_provision_token
  [[ "$DK_API_CREDENTIAL" =~ ^[0-9a-f]{64}$ ]] || dk_fail unknown "PLAY_API_CREDENTIAL is not 64 hex characters"
}

dk_validate_provision_token() {
  if (( ${#DK_PROVISION_TOKEN} > 512 )) || ! [[ "$DK_PROVISION_TOKEN" =~ ^[A-Za-z0-9._~:+/=-]+$ ]]; then
    dk_fail provision_token_invalid "the delivery code is missing or malformed"
  fi
}

dk_apply_install_secrets() {
  if [[ "$DK_INSTALLED_BY" == manual ]]; then
    local dir="$DK_ETC_DIR/play-api" tmp
    install -d -m 0700 "$dir"
    tmp="$(mktemp "$dir/credential.sha256.XXXXXX")"
    printf '%s' "$DK_API_CREDENTIAL" | sha256sum | awk '{print $1}' > "$tmp"
    mv -f "$tmp" "$dir/credential.sha256"
  else
    "$DK_HOST_CLI" apply-secrets --secrets-file "$DK_SECRETS_FILE" \
      || dk_fail unknown "applying the secrets failed"
    dk_drop_secrets_file
  fi
}

# ---------------------------------------------------------------------------
# System facts and the clean-server check (§1)
# ---------------------------------------------------------------------------

dk_read_os() {
  [[ -r "$DK_OS_RELEASE" ]] || dk_fail os_unsupported "$DK_OS_RELEASE is missing"
  DK_OS_ID="$(sed -n 's/^ID=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
  DK_OS_VERSION_ID="$(sed -n 's/^VERSION_ID=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
  DK_OS_CODENAME="$(sed -n 's/^VERSION_CODENAME=//p' "$DK_OS_RELEASE" | tr -d '"' | head -n1)"
}

dk_check_system() {
  dk_read_os
  local system found=0 arch
  for system in $DK_SYSTEMS; do
    [[ "$system" == "${DK_OS_ID}:${DK_OS_VERSION_ID}" ]] && found=1
  done
  (( found == 1 )) || dk_fail os_unsupported "${DK_OS_ID:-?} ${DK_OS_VERSION_ID:-?} is not in the list"
  arch="$(uname -m)"
  [[ " $DK_ARCHITECTURES " == *" $arch "* ]] || dk_fail arch_unsupported "architecture $arch"

  local mem_kb mem_mb disk_mb
  mem_kb="$(sed -n 's/^MemTotal:[[:space:]]*\([0-9]*\) kB/\1/p' "$DK_MEMINFO" | head -n1)"
  mem_mb=$(( ${mem_kb:-0} / 1024 ))
  (( mem_mb >= DK_MIN_MEMORY_MB )) || dk_fail memory_low "memory ${mem_mb} MB, need ${DK_MIN_MEMORY_MB} MB"
  disk_mb="$(df -Pm / | awk 'NR==2 {print $4}')"
  (( ${disk_mb:-0} >= DK_MIN_DISK_FREE_MB )) || dk_fail disk_low "free disk ${disk_mb:-0} MB, need ${DK_MIN_DISK_FREE_MB} MB"
}

# Installed packages: `ii`, and `hi` — the Docker packages this installer holds
# on the pinned major are installed too, and the incomplete mark must list them.
dk_current_packages() {
  dpkg-query -W -f='${db:Status-Abbrev} ${Package}\n' 2>/dev/null \
    | awk '$1 ~ /^[ih]i/ {print $2}' | sed 's/:.*$//' | LC_ALL=C sort -u
}

# The unit this installer runs in (`systemd-run --unit=aioson-play-install`)
# is running while it checks; it is the install itself, not something the
# server had.
dk_current_services() {
  systemctl list-units --type=service --state=running --no-legend --plain 2>/dev/null \
    | awk '{print $1}' | sed 's/\.service$//' | grep -vx 'aioson-play-install' | LC_ALL=C sort -u || true
}

# Ports listening outside 127.0.0.0/8 and ::1 (§1: allowed_listen_ports).
dk_current_ports() {
  ss -H -ltnu 2>/dev/null | awk '{print $5}' \
    | grep -Ev '^(127\.|\[::1\]:|::1:)' \
    | sed -E 's/.*:([0-9]+)$/\1/' | grep -E '^[0-9]+$' | LC_ALL=C sort -un
}

dk_current_users() {
  awk -F: '$3 >= 1000 && $3 < 65534 {print $1}' "$DK_PASSWD_FILE" | LC_ALL=C sort -u
}

dk_current_cron() {
  if [[ -d "$DK_CRON_DIR" ]]; then
    find "$DK_CRON_DIR" -mindepth 1 -maxdepth 1 -printf '%f\n' 2>/dev/null | LC_ALL=C sort -u
  fi
}

dk_matches_any() {
  local value="$1" pattern
  shift
  for pattern in "$@"; do
    # shellcheck disable=SC2053
    [[ "$value" == $pattern ]] && return 0
  done
  return 1
}

dk_added() {
  cat "$DK_PROGRESS_DIR/added-$1" 2>/dev/null || true
  if [[ "$1" != ports ]]; then
    cat "$(dirname "$DK_PROGRESS_DIR")/retained/added-$1" 2>/dev/null || true
  fi
}

# The system's own kernel updates (unattended-upgrades installs a new ABI a
# few days after the VPS is created) carry the version in the package name:
# `linux-image-6.8.0-151-generic` is the family `linux-image-#-generic`. A
# newer kernel of a family the measured base has is the base, not a program
# someone installed.
dk_kernel_family() {
  sed -E -n 's/^(linux-[a-z-]+)-[0-9]+\.[0-9]+\.[0-9]+-[0-9]+(-[a-z0-9]+)?$/\1-#\2/p'
}

# Drops from a list of extra packages the kernel updates of a base family.
dk_drop_kernel_updates() {
  local base_families="$1" name family
  for name in $2; do
    family="$(printf '%s\n' "$name" | dk_kernel_family)"
    if [[ -n "$family" ]] && grep -qxF -- "$family" <<< "$base_families"; then continue; fi
    printf '%s ' "$name"
  done
}

# Allow-list check: what does not match the base of this system, the hosting
# agents, the allowed lists or what the incomplete mark registered refuses.
dk_check_clean() {
  local key="${DK_OS_ID}-${DK_OS_VERSION_ID}" base allowed extra_packages="" extra_services="" extra_ports="" extra_users="" extra_cron=""
  base="$(dk_base_packages "$key")" || dk_fail unknown "no measured package list for $key"
  allowed="$( { printf '%s\n' "$base"; printf '%s\n' $DK_HOSTING_AGENTS; dk_added packages; } | sed '/^$/d' | LC_ALL=C sort -u)"
  # `comm` needs both sides in the same (byte) order, or it fails the step.
  extra_packages="$(LC_ALL=C comm -23 <(dk_current_packages | LC_ALL=C sort -u) <(printf '%s\n' "$allowed") | tr '\n' ' ')"
  extra_packages="$(dk_drop_kernel_updates "$(printf '%s\n' "$base" | dk_kernel_family | LC_ALL=C sort -u)" "$extra_packages")"

  local name
  local -a service_patterns port_list user_list cron_list
  read -r -a service_patterns <<< "$DK_ALLOWED_SERVICES $(dk_added services | tr '\n' ' ')"
  read -r -a port_list <<< "$DK_ALLOWED_LISTEN_PORTS $(dk_added ports | tr '\n' ' ')"
  read -r -a user_list <<< "$DK_ALLOWED_USERS $(dk_added users | tr '\n' ' ')"
  read -r -a cron_list <<< "$DK_ALLOWED_CRON_FILES $(dk_added cron | tr '\n' ' ')"
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    dk_matches_any "$name" "${service_patterns[@]}" || extra_services+="$name "
  done < <(dk_current_services)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${port_list[*]} " == *" $name "* ]] || extra_ports+="$name "
  done < <(dk_current_ports)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${user_list[*]} " == *" $name "* ]] || extra_users+="$name "
  done < <(dk_current_users)
  while IFS= read -r name; do
    [[ -z "$name" ]] && continue
    [[ " ${cron_list[*]} " == *" $name "* ]] || extra_cron+="$name "
  done < <(dk_current_cron)

  if [[ -n "$extra_packages$extra_services$extra_ports$extra_users$extra_cron" ]]; then
    dk_fail unknown "server not clean: packages=[${extra_packages% }] services=[${extra_services% }] ports=[${extra_ports% }] users=[${extra_users% }] cron=[${extra_cron% }]"
  fi
  if [[ -d "$(dirname "$DK_PROGRESS_DIR")/retained" && ! -f "$DK_PROGRESS_DIR/baseline-packages" ]]; then
    local containers volumes networks
    containers="$(docker ps -aq)"
    volumes="$(docker volume ls -q)"
    networks="$(docker network ls --filter type=custom -q)"
    [[ -z "$containers$volumes$networks" ]] || dk_fail unknown "server not clean: Docker has containers, volumes or custom networks"
  fi
}

# What the server looked like when the first attempt passed the check; the
# incomplete mark is everything that appeared since.
dk_snapshot_baseline() {
  [[ -f "$DK_PROGRESS_DIR/baseline-packages" ]] && return 0
  dk_current_packages > "$DK_PROGRESS_DIR/baseline-packages"
  dk_current_services > "$DK_PROGRESS_DIR/baseline-services"
  dk_current_ports > "$DK_PROGRESS_DIR/baseline-ports"
  dk_current_users > "$DK_PROGRESS_DIR/baseline-users"
  dk_current_cron > "$DK_PROGRESS_DIR/baseline-cron"
}

dk_record_added() {
  local kind
  for kind in packages services ports users cron; do
    {
      dk_added "$kind"
      LC_ALL=C comm -13 <(LC_ALL=C sort -u "$DK_PROGRESS_DIR/baseline-$kind") <("dk_current_$kind" | LC_ALL=C sort -u)
    } | sed '/^$/d' | LC_ALL=C sort -u > "$DK_PROGRESS_DIR/added-$kind.tmp"
    mv -f "$DK_PROGRESS_DIR/added-$kind.tmp" "$DK_PROGRESS_DIR/added-$kind"
  done
}

dk_json_array() {
  local first=1 item out="["
  while IFS= read -r item; do
    [[ -z "$item" ]] && continue
    (( first == 1 )) || out+=","
    first=0
    if [[ "$item" =~ ^[0-9]+$ ]]; then out+="$item"; else out+="\"${item//\"/}\""; fi
  done
  printf '%s]' "$out"
}

# Contract change 6: the incomplete-install mark the Play's own clean-server
# check accepts (root, 0600, schema 1, no secret).
dk_write_incomplete_mark() {
  local tmp
  mkdir -p "$DK_ETC_DIR"
  chmod 0755 "$DK_ETC_DIR"
  tmp="$(mktemp "$DK_ETC_DIR/install-incomplete.json.XXXXXX")"
  {
    printf '{"schema":1,"run_id":"%s","version":"%s","started_at":"%s","updated_at":"%s","added":{' \
      "$DK_RUN_ID" "$DK_PLAY_VERSION" "$DK_STARTED_AT" "$(dk_now)"
    printf '"packages":%s,' "$(dk_added packages | dk_json_array)"
    printf '"services":%s,' "$(dk_added services | dk_json_array)"
    printf '"listen_ports":%s,' "$(dk_added ports | dk_json_array)"
    printf '"users":%s,' "$(dk_added users | dk_json_array)"
    printf '"cron_files":%s}}\n' "$(dk_added cron | dk_json_array)"
  } > "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ETC_DIR/install-incomplete.json"
}

# ---------------------------------------------------------------------------
# apt with a bounded wait for an apt that is busy updating itself (AC-pdvb-46)
# ---------------------------------------------------------------------------

dk_apt() {
  local waited=0 out status
  while true; do
    status=0
    out="$(DEBIAN_FRONTEND=noninteractive apt-get -y -q -o DPkg::Lock::Timeout=0 "$@" 2>&1)" || status=$?
    printf '%s\n' "$out"
    (( status == 0 )) && return 0
    if grep -qE 'Could not get lock|Unable to acquire the dpkg frontend lock|Unable to lock directory|is held by process' <<< "$out"; then
      if (( waited >= DK_APT_LOCK_TIMEOUT )); then
        dk_fail apt_locked "apt stayed locked for ${waited}s"
      fi
      sleep 5
      waited=$(( waited + 5 ))
      continue
    fi
    if grep -qE 'Temporary failure resolving|Could not resolve|Failed to fetch|Network is unreachable|Connection timed out|Could not connect' <<< "$out"; then
      dk_fail network_unreachable "apt-get $1 could not reach the mirrors"
    fi
    dk_fail apt_failed "apt-get $* exited $status"
  done
}

# ---------------------------------------------------------------------------
# Steps
# ---------------------------------------------------------------------------

dk_step_prepare() {
  dk_check_system
  dk_check_clean
  dk_snapshot_baseline
  dk_write_host_cli "$DK_HOST_CLI" || dk_fail unknown "could not install $DK_HOST_CLI"
  # §3 item 4: the password, the marked key and the credential hash are
  # applied, and the file is deleted as soon as nothing else needs it.
  dk_apply_install_secrets
  dk_apt update
  dk_apt install --no-install-recommends ca-certificates curl gnupg
}

dk_step_docker() {
  local version
  install -m 0755 -d "$DK_SYSROOT/etc/apt/keyrings" "$DK_SYSROOT/etc/apt/sources.list.d"
  curl -fsSL --retry 3 "https://download.docker.com/linux/${DK_OS_ID}/gpg" -o "$DK_SYSROOT/etc/apt/keyrings/docker.asc" \
    || dk_fail network_unreachable "download.docker.com did not answer"
  chmod a+r "$DK_SYSROOT/etc/apt/keyrings/docker.asc"
  printf 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "$DK_OS_ID" "$DK_OS_CODENAME" > "$DK_SYSROOT/etc/apt/sources.list.d/docker.list"
  dk_apt update
  # The Engine's major is fixed from 28 on: older ones publish 127.0.0.1 ports
  # with the hole Docker closed only in 28.
  version="$(apt-cache madison docker-ce | awk '{print $3}' | grep -E "^5:${DK_DOCKER_MAJOR}\." | head -n1)" || true
  [[ -n "$version" ]] || dk_fail docker_failed "no docker-ce ${DK_DOCKER_MAJOR}.x for ${DK_OS_ID} ${DK_OS_CODENAME}"
  dk_apt install --no-install-recommends "docker-ce=$version" "docker-ce-cli=$version" containerd.io
  apt-mark hold docker-ce docker-ce-cli >/dev/null || true

  # RULE-pdvb-13: every container logs to journald, kept 7 days or 100 MB.
  install -d -m 0755 "$DK_SYSROOT/etc/docker" "$DK_SYSROOT/etc/systemd/journald.conf.d"
  dk_docker_daemon_json > "$DK_SYSROOT/etc/docker/daemon.json"
  dk_journald_dropin > "$DK_SYSROOT/etc/systemd/journald.conf.d/aioson-play-online.conf"
  systemctl restart systemd-journald || true
  systemctl enable docker >/dev/null 2>&1 || true
  systemctl restart docker || dk_fail docker_failed "docker.service did not start"
  docker info >/dev/null 2>&1 || dk_fail docker_failed "the Docker daemon does not answer"
}

dk_docker_daemon_json() { printf '{\n  "log-driver": "journald",\n  "live-restore": true\n}\n'; }
dk_journald_dropin() { printf '[Journal]\nMaxRetentionSec=7day\nSystemMaxFileSize=100M\n'; }

dk_env_value() { sed -n "s/^$1=//p" "$DK_ROOT/.env" 2>/dev/null | head -n1; }

# The installation's .env (root, 0600). Generated once: a resume keeps the
# secrets the containers and the database already use.
dk_write_env() {
  install -d -m 0755 "$DK_ROOT"
  if [[ -f "$DK_ROOT/.env" ]] && grep -q '^INTERNAL_API_SECRET=' "$DK_ROOT/.env"; then
    return 0
  fi
  local secret db_password db_root webhook tmp
  secret="$(dk_random_hex 32)"
  db_password="$(dk_random_hex 24)"
  db_root="$(dk_random_hex 24)"
  webhook="$(dk_random_hex 32)"
  tmp="$(mktemp "$DK_ROOT/.env.XXXXXX")"
  chmod 0600 "$tmp"
  cat > "$tmp" <<EOF
# Written by install.sh (Docker engine, play-desktop-vps-bridge). Root only.
INTERNAL_API_SECRET=${secret}
DATABASE_URL=mysql://aioson:${db_password}@127.0.0.1:3306/aioson_play_online
DATABASE_PROVIDER=mysql
AIOSON_RUNTIME_ENGINE=docker
AIOSON_PLAY_ONLINE_ROOT=${DK_ROOT}
AIOSON_PLAY_STATE_DIR=${DK_STATE_DIR}
INTERNAL_API_PORT=5181
CADDY_ADMIN_URL=unix://${DK_CADDY_RUN_DIR}/admin.sock
CADDY_STATE_DIR=/data/caddy
PLAY_RELEASE_VERSION=${DK_PLAY_VERSION}
PLAY_RELEASE_MANIFEST_URL=${DK_RELEASE_MANIFEST_URL}
AIOSON_COM_URL=${DK_AIOSON_COM_URL}
PLAY_INSTALLED_BY=${DK_INSTALLED_BY}
PLAY_FIRSTRUN=${DK_FIRSTRUN}
DELIVERY_WEBHOOK_SECRET=${webhook}
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
LOG_LEVEL=info
EOF
  mv -f "$tmp" "$DK_ROOT/.env"
  tmp="$(mktemp "$DK_ROOT/db.env.XXXXXX")"
  chmod 0600 "$tmp"
  printf 'MARIADB_ROOT_PASSWORD=%s\nMARIADB_DATABASE=aioson_play_online\nMARIADB_USER=aioson\nMARIADB_PASSWORD=%s\n' \
    "$db_root" "$db_password" > "$tmp"
  mv -f "$tmp" "$DK_ROOT/db.env"
}

# AC-pdvb-37 (RULE-pdvb-15): the Auth and the portal are not pulled nor
# started here. The core starts each one only when the person chooses its
# address, from the image this release pins; the Auth's loopback is where the
# panel and the core reach it. Rewritten at every install, resume and update,
# so the next address chosen gets this release's image.
dk_pin_platform_addresses() {
  dk_set_env_value PLAY_IMAGE_AUTH "$DK_IMAGE_AUTH"
  dk_set_env_value PLAY_IMAGE_PORTAL "$DK_IMAGE_PORTAL"
  dk_set_env_value AIOSON_AUTH_INTERNAL_URL "http://127.0.0.1:3001"
}

dk_pull() {
  local ref="$1" attempt
  for attempt in 1 2 3; do
    docker pull -q "$ref" >/dev/null 2>&1 && return 0
    sleep $(( attempt * 5 ))
  done
  dk_fail image_pull_failed "could not pull ${ref%%@*}"
}

# A platform container: recreated from the pinned image, loopback-bound
# through the host network, restarted by the daemon, logged to journald.
dk_run_platform() {
  local name="$1"
  shift
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" --network host --restart unless-stopped \
    --log-driver journald --label org.aioson.platform=1 "$@" >/dev/null
}

dk_wait_http() {
  local url="$1" waited=0
  while (( waited < DK_HEALTH_TIMEOUT )); do
    curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null && return 0
    sleep 3
    waited=$(( waited + 3 ))
  done
  return 1
}

# Any HTTP answer counts: the panel's pages redirect and its probe needs a token.
dk_wait_answer() {
  local url="$1" waited=0 code
  while (( waited < DK_HEALTH_TIMEOUT )); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url" 2>/dev/null)" || code="000"
    [[ "$code" != "000" ]] && return 0
    sleep 3
    waited=$(( waited + 3 ))
  done
  return 1
}

dk_step_download() {
  local ref
  for ref in "$DK_IMAGE_MARIADB" "$DK_IMAGE_CORE" "$DK_IMAGE_PANEL" "$DK_IMAGE_PROXY"; do
    dk_pull "$ref"
  done
  install -d -m 0755 "$DK_STATE_DIR" "$DK_STATE_DIR/metrics" "$DK_STATE_DIR/operations" "$DK_CADDY_RUN_DIR"
  # The Play API writes the packages of "Do Play" here and the core opens them.
  install -d -m 0750 "$DK_STATE_DIR/uploads"
  install -d -m 0700 "$DK_ETC_DIR/play-api"
  dk_write_env
  dk_pin_platform_addresses
  dk_write_uninstaller "$DK_ROOT/uninstall.sh"

  dk_run_platform aioson-db --env-file "$DK_ROOT/db.env" \
    -v aioson-platform-db:/var/lib/mysql "$DK_IMAGE_MARIADB" \
    --bind-address=127.0.0.1 --port=3306 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci \
    || dk_fail unknown "the platform database container did not start"
  local waited=0
  until docker exec aioson-db healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; do
    (( waited >= DK_HEALTH_TIMEOUT )) && dk_fail health_failed "the platform database did not come up"
    sleep 3
    waited=$(( waited + 3 ))
  done

  docker run --rm --network host --log-driver journald --env-file "$DK_ROOT/.env" "$DK_IMAGE_CORE" migrate \
    || dk_fail unknown "the platform migrations failed"

  dk_platform_proxy "$DK_IMAGE_PROXY" || dk_fail unknown "the proxy container did not start"
  dk_platform_core "$DK_IMAGE_CORE" || dk_fail unknown "the core container did not start"
  dk_platform_play_api "$DK_IMAGE_CORE" || dk_fail unknown "the Play API container did not start"
  dk_wait_http "http://127.0.0.1:5181/health" || dk_fail health_failed "the core did not answer on 127.0.0.1:5181"
  # Phase 6: POST /update writes a request; this unit runs it on the host.
  install -d -m 0750 "$DK_STATE_DIR/update"
  dk_write_update_units "$DK_SYSTEMD_DIR"
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl enable --now aioson-play-online-update.path >/dev/null 2>&1 || dk_fail unknown "the update unit did not start"
}

# The platform containers, one function each: the install and the update
# (`--update`) start them the same way, with the image they are given.
dk_platform_proxy() {
  dk_run_platform aioson-proxy -v aioson-caddy-data:/data -v "$DK_CADDY_RUN_DIR:$DK_CADDY_RUN_DIR" "$1"
}

# Only the core gets the Docker socket (option A): no app, worker, database or
# build container ever mounts it.
dk_platform_core() {
  dk_run_platform aioson-core --env-file "$DK_ROOT/.env" \
    -v "$DK_ROOT:$DK_ROOT" -v "$DK_STATE_DIR:$DK_STATE_DIR" \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$DK_CADDY_RUN_DIR:$DK_CADDY_RUN_DIR" -v aioson-caddy-data:/data:ro \
    "$1" serve
}

# The Play API reads the operations straight from their files (it answers
# while the core is swapped) and writes the uploads; nothing else of the state
# is its business.
dk_platform_play_api() {
  local image="$1" name="${2:-aioson-play-api}" port="${3:-3004}"
  dk_run_platform "$name" --env-file "$DK_ROOT/.env" \
    --label org.aioson.play-api.reuse-port=1 \
    -e "PLAY_API_PORT=$port" \
    -e PLAY_API_READY_FILE=/run/play-api-ready \
    -e PLAY_API_CREDENTIAL_FILE=/run/aioson-play-api/credential.sha256 \
    -v "$DK_ETC_DIR/play-api:/run/aioson-play-api:ro" \
    -v "$DK_STATE_DIR/operations:$DK_STATE_DIR/operations:ro" \
    -v "$DK_STATE_DIR/uploads:$DK_STATE_DIR/uploads" \
    "$image" play-api
}

dk_platform_panel() {
  dk_run_platform aioson-panel --env-file "$DK_ROOT/.env" -e HOSTNAME=127.0.0.1 -e PORT=3003 "$1"
}

dk_step_protect() {
  dk_apt install --no-install-recommends ufw fail2ban python3-systemd unattended-upgrades
  # The firewall lets in SSH, HTTP and HTTPS only. The platform containers use
  # the host network and bind the loopback, and the proxy is the one listener
  # on 80 and 443, so no container port goes around these rules.
  {
    ufw --force reset >/dev/null &&
    ufw default deny incoming >/dev/null &&
    ufw default allow outgoing >/dev/null &&
    ufw allow 22/tcp >/dev/null &&
    ufw allow 80/tcp >/dev/null &&
    ufw allow 443/tcp >/dev/null &&
    ufw --force enable >/dev/null
  } || dk_fail firewall_failed "ufw could not be enabled"

  # Failed passwords ban the source for a limited time. Key logins, tunnels and
  # a right password never fail, so the Play's normal use never counts.
  install -d -m 0755 "$DK_SYSROOT/etc/fail2ban/jail.d" "$DK_SYSROOT/etc/apt/apt.conf.d"
  dk_fail2ban_jail > "$DK_SYSROOT/etc/fail2ban/jail.d/aioson-play-online.conf"
  systemctl enable fail2ban >/dev/null 2>&1 || true
  systemctl restart fail2ban || dk_fail firewall_failed "fail2ban did not start"

  dk_unattended_upgrades > "$DK_SYSROOT/etc/apt/apt.conf.d/20auto-upgrades"
  systemctl enable unattended-upgrades >/dev/null 2>&1 || true

  dk_ensure_swap
}

dk_fail2ban_jail() {
  printf '[sshd]\nenabled = true\nbackend = systemd\nmode = normal\nmaxretry = 5\nfindtime = 10m\nbantime = 15m\n'
}

dk_unattended_upgrades() {
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n'
}

# A VPS below the measured threshold gets a swap file; one that has swap keeps it.
dk_ensure_swap() {
  local mem_kb mem_mb
  mem_kb="$(sed -n 's/^MemTotal:[[:space:]]*\([0-9]*\) kB/\1/p' "$DK_MEMINFO" | head -n1)"
  mem_mb=$(( ${mem_kb:-0} / 1024 ))
  (( mem_mb < DK_SWAP_BELOW_MB )) || return 0
  if [[ -n "$(swapon --show --noheadings 2>/dev/null)" ]]; then return 0; fi
  {
    { [[ -f "$DK_SWAPFILE" ]] || fallocate -l 2G "$DK_SWAPFILE"; } &&
    chmod 0600 "$DK_SWAPFILE" &&
    mkswap "$DK_SWAPFILE" >/dev/null &&
    swapon "$DK_SWAPFILE"
  } || dk_fail firewall_failed "the swap file could not be enabled"
  grep -qs "^$DK_SWAPFILE " "$DK_SYSROOT/etc/fstab" || printf '%s none swap sw 0 0\n' "$DK_SWAPFILE" >> "$DK_SYSROOT/etc/fstab"
}

# The delivery code binds the install to the account. The panel starts on the
# loopback with the first run off, so the claim is the only way in.
dk_step_account() {
  dk_set_env_value PLAY_INSTALLED_BY "$DK_INSTALLED_BY"
  dk_set_env_value PLAY_FIRSTRUN "$DK_FIRSTRUN"
  dk_platform_panel "$DK_IMAGE_PANEL" || dk_fail unknown "the panel container did not start"
  dk_wait_answer "http://127.0.0.1:3003/login" || dk_fail health_failed "the panel did not answer on 127.0.0.1:3003"
  if [[ "$DK_FIRSTRUN" == off ]]; then dk_claim_provision_token; fi
}

# Maps the panel's /api/provision answer to the §6 codes.
dk_claim_provision_token() {
  local secret body_file out code reason
  secret="$(dk_env_value INTERNAL_API_SECRET)"
  body_file="$(mktemp)"
  out="$(mktemp)"
  chmod 0600 "$body_file" "$out"
  printf '{"token":"%s"}' "$DK_PROVISION_TOKEN" > "$body_file"
  code="$(printf 'header = "x-internal-auth: %s"\n' "$secret" | curl -s -K - -o "$out" -w '%{http_code}' --max-time 60 \
    -X POST "http://127.0.0.1:3003/api/provision" -H 'content-type: application/json' --data-binary "@$body_file" 2>/dev/null)" || code="000"
  rm -f "$body_file"
  reason="$(sed -n 's/.*"reason"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$out")"
  rm -f "$out"
  case "$code:$reason" in
    201:*) dk_log "the install is bound to the account" ;;
    409:*) dk_log "the install already has an owner (a previous attempt claimed it)" ;;
    410:token_expired) dk_fail provision_token_expired "the delivery code expired" ;;
    404:*|410:*) dk_fail provision_token_invalid "the delivery code was refused ($code${reason:+ $reason})" ;;
    502:*|000:*) dk_fail network_unreachable "aioson.com did not answer the claim ($code)" ;;
    *) dk_fail unknown "the claim answered $code${reason:+ ($reason)}" ;;
  esac
}

# The Play API answers through its credential, the panel answers, and the
# final mark (§2) carries the owner the API reports.
dk_step_verify() {
  local out code owner kind
  dk_wait_http "http://127.0.0.1:5181/health" || dk_fail health_failed "the core does not answer"
  out="$(mktemp)"
  chmod 0600 "$out"
  code="000"
  local waited=0
  while (( waited < DK_HEALTH_TIMEOUT )); do
    code="$(printf 'header = "Authorization: Bearer %s"\n' "$DK_API_CREDENTIAL" | curl -s -K - -o "$out" -w '%{http_code}' --max-time 10 \
      "http://127.0.0.1:3004/api/play-desktop/v1/status" 2>/dev/null)" || code="000"
    [[ "$code" == "200" ]] && break
    sleep 3
    waited=$(( waited + 3 ))
  done
  owner="$(sed -n 's/.*"owner_user_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$out")"
  rm -f "$out"
  [[ "$code" == "200" ]] || dk_fail health_failed "the Play API answered $code to GET /status"
  [[ -n "$owner" || "$DK_FIRSTRUN" == on ]] || dk_fail health_failed "the Play API reports no owner"
  dk_record_added
  install -d -m 0700 "$DK_STATE_DIR/host-footprint"
  for kind in packages services users cron; do
    install -m 0600 "$DK_PROGRESS_DIR/added-$kind" "$DK_STATE_DIR/host-footprint/added-$kind"
  done
  dk_write_final_mark "$owner"
}

dk_write_final_mark() {
  local owner="$1" tmp owner_json=null
  if [[ -n "$owner" ]]; then owner_json="\"${owner//\"/}\""; fi
  mkdir -p "$DK_ETC_DIR"
  chmod 0755 "$DK_ETC_DIR"
  tmp="$(mktemp "$DK_ETC_DIR/install.json.XXXXXX")"
  printf '{"schema":1,"installation_id":"%s","owner_user_id":%s,"version":"%s","installed_at":"%s","installed_by":"%s"}\n' \
    "$(dk_uuid)" "$owner_json" "$DK_PLAY_VERSION" "$(dk_now)" "$DK_INSTALLED_BY" > "$tmp"
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ETC_DIR/install.json"
  rm -f "$DK_ETC_DIR/install-incomplete.json"
}

# ---------------------------------------------------------------------------
# Driver
# ---------------------------------------------------------------------------

dk_run_step() {
  local index="$1" id="${DK_STEP_IDS[$1]}"
  DK_CURRENT="$index"
  DK_STEP_STATES[index]="running"
  dk_status_write running
  dk_log "step $id: ${DK_STEP_NAMES[$index]}"
  "dk_step_$id"
  DK_STEP_STATES[index]="done"
  mkdir -p "$DK_PROGRESS_DIR"
  touch "$DK_PROGRESS_DIR/done-$id"
  if [[ -f "$DK_PROGRESS_DIR/baseline-packages" ]]; then
    dk_record_added
    [[ "$id" == "verify" ]] || dk_write_incomplete_mark
  fi
  dk_status_write running
}

dk_main() {
  dk_parse_args "$@" || exit 2
  if [[ -n "$DK_LOG_FILE" ]]; then dk_open_log; fi
  DK_RUN_ID="$(dk_uuid)"
  DK_STARTED_AT="$(dk_now)"
  set -E
  trap 'dk_on_unexpected $? $LINENO' ERR
  umask 077
  dk_log "install ${DK_INSTALLED_BY}: ${DK_PLAY_VERSION:-<unassembled>} (run ${DK_RUN_ID})"

  [[ -n "$DK_PLAY_VERSION" && -n "$DK_IMAGE_CORE" ]] \
    || dk_fail unknown "this installer was not assembled by build-release (no version, no image)"
  [[ "$(id -u)" == "0" ]] || dk_fail unknown "the installer must run as root"

  # §2, RULE-pdvb-12: a VPS that already carries the mark is refused before
  # anything is applied; only the secrets file the Play wrote goes away.
  if [[ -f "$DK_ETC_DIR/install.json" ]]; then
    DK_CURRENT=0
    dk_fail installed_for_another_account "this VPS already has a Play Online installation"
  fi

  mkdir -p "$DK_PROGRESS_DIR"
  chmod 0700 "$DK_PROGRESS_DIR"

  # Resume: the steps before --resume-from are done only if the progress says
  # so; the first one that is not becomes the starting point.
  local start=0 i
  if [[ -n "$DK_RESUME_FROM" ]]; then
    start="$(dk_step_index "$DK_RESUME_FROM")"
    for (( i = 0; i < start; i++ )); do
      if ! dk_step_done "${DK_STEP_IDS[$i]}"; then start="$i"; break; fi
    done
  fi
  for (( i = 0; i < start; i++ )); do DK_STEP_STATES[i]="done"; done
  dk_status_write running

  DK_CURRENT="$start"
  if [[ "$DK_INSTALLED_BY" == manual ]]; then
    if [[ -n "$DK_PROVISION_TOKEN" ]]; then dk_validate_provision_token; else DK_FIRSTRUN=on; fi
    DK_API_CREDENTIAL="$(dk_random_hex 32)"
  else
    dk_read_secrets
  fi
  if (( start > 0 )); then
    # A resume applies the secrets again: the Play wrote them again (F14).
    dk_read_os
    dk_apply_install_secrets
  fi

  for (( i = start; i < ${#DK_STEP_IDS[@]}; i++ )); do
    dk_run_step "$i"
  done

  rm -rf "$DK_PROGRESS_DIR" "$(dirname "$DK_PROGRESS_DIR")/retained"
  trap - ERR
  dk_status_write succeeded
  dk_log "install succeeded"
  if [[ "$DK_INSTALLED_BY" == manual ]]; then dk_print_manual_access; fi
}

dk_print_manual_access() {
  local server path=login
  read -r _ _ server _ <<< "${SSH_CONNECTION:-}"
  if [[ -z "$server" ]]; then server="$(hostname -I | awk '{print $1}')"; fi
  if [[ "$DK_FIRSTRUN" == on ]]; then path=firstrun; fi
  printf '\nNo seu computador, abra o túnel SSH:\n'
  printf '  ssh -N -L 127.0.0.1:3003:127.0.0.1:3003 %q\n' "${SUDO_USER:-root}@${server:-$(hostname)}"
  printf 'Abra http://localhost:3003/%s no navegador.\n' "$path"
  printf 'Para desinstalar, execute sudo bash %q.\n' "$DK_ROOT/uninstall.sh"
}

# ---------------------------------------------------------------------------
# Update mode (play-desktop-vps-bridge Phase 6, CAP-pdvb-self-update,
# AC-pdvb-27, AC-pdvb-28, BR-pdvb-11). `aioson-play-online self-update` runs
# the installer of the new version, already checked against the manifest's
# sha256, with `--update --operation <id>`. The apps are never touched: only
# the platform containers change. The operation file the Play follows through
# `GET /operations/{id}` is written here step by step; a failure after the
# platform database was copied puts back the copy and the previous images and
# answers `result: {rolled_back: true, version}`.
# ---------------------------------------------------------------------------

DK_OPERATIONS_DIR="${DK_OPERATIONS_DIR:-$DK_STATE_DIR/operations}"

# One change to the operation file, whole and renamed into place, in the format
# of the core's OperationStore. `finish` also releases the VPS lock it holds.
dk_op() {
  python3 - "$DK_OPERATIONS_DIR" "$@" <<'PY'
import json, os, sys, tempfile, datetime
folder, action, op_id = sys.argv[1], sys.argv[2], sys.argv[3]
path = os.path.join(folder, op_id + ".json")
with open(path) as handle:
    record = json.load(handle)
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
if action == "step":
    step_id, state = sys.argv[4], sys.argv[5]
    code = sys.argv[6] if len(sys.argv) > 6 else None
    for step in record["steps"]:
        if step["id"] == step_id:
            step["state"] = state
            step["reason_code"] = (code or "unknown") if state == "failed" else None
elif action == "finish":
    state, code, result = sys.argv[4], sys.argv[5], json.loads(sys.argv[6])
    record["state"] = state
    if state == "failed":
        result["code"] = code
        running = [s for s in record["steps"] if s["state"] == "running"]
        for step in running:
            step["state"] = "failed"
            step["reason_code"] = code
        for step in record["steps"]:
            if step["state"] == "pending":
                step["state"] = "skipped"
    record["result"] = result
record["updated_at"] = now
fd, temp = tempfile.mkstemp(dir=folder, prefix="." + op_id + ".", suffix=".tmp")
with os.fdopen(fd, "w") as handle:
    json.dump(record, handle, indent=2)
    handle.write("\n")
os.chmod(temp, 0o640)
os.replace(temp, path)
if action == "finish":
    lock = os.path.join(folder, "lock.json")
    try:
        with open(lock) as handle:
            holder = json.load(handle).get("operation_id")
        if holder == op_id:
            os.remove(lock)
    except (OSError, ValueError):
        pass
PY
}

dk_env_value() { sed -n "s/^$1=//p" "$DK_ROOT/.env" | head -n 1; }

dk_set_env_value() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp "$DK_ROOT/.env.XXXXXX")"
  if grep -q "^$key=" "$DK_ROOT/.env"; then
    sed "s|^$key=.*|$key=$value|" "$DK_ROOT/.env" > "$tmp"
  else
    { cat "$DK_ROOT/.env"; printf '%s=%s\n' "$key" "$value"; } > "$tmp"
  fi
  chmod 0600 "$tmp"
  mv -f "$tmp" "$DK_ROOT/.env"
}

dk_image_of() { docker inspect --format '{{.Config.Image}}' "$1" 2>/dev/null || true; }

DK_UPDATE_OP=""
DK_UPDATE_FROM_VERSION=""
DK_UPDATE_FROM_CORE=""
DK_UPDATE_FROM_PANEL=""
DK_UPDATE_FROM_PROXY=""
DK_UPDATE_FROM_AUTH_IMAGE=""
DK_UPDATE_FROM_PORTAL_IMAGE=""
DK_UPDATE_WORK=""
DK_UPDATE_QUIESCED=0
DK_UPDATE_MIGRATED=0
DK_UPDATE_STEP=download
DK_UPDATE_COMMITTED=0
DK_UPDATE_HOST_CHANGED=0
DK_UPDATE_API_REDIRECT=0

dk_update_host_files() {
  printf '%s\n' "$DK_HOST_CLI" "$DK_SYSTEMD_DIR/aioson-play-online-update.path" \
    "$DK_SYSTEMD_DIR/aioson-play-online-update.service" "$DK_ETC_DIR/install.json" \
    "$DK_ROOT/uninstall.sh" \
    "$DK_SYSROOT/etc/fail2ban/jail.d/aioson-play-online.conf" "$DK_SYSROOT/etc/apt/apt.conf.d/20auto-upgrades"
}

dk_update_save_host() {
  local file index=0
  mkdir "$DK_UPDATE_WORK/host" || return 1
  while IFS= read -r file; do
    if [[ -f "$file" ]]; then cp -p "$file" "$DK_UPDATE_WORK/host/$index" || return 1; fi
    index=$((index + 1))
  done < <(dk_update_host_files)
}

dk_update_restore_host() {
  local file index=0 restart=0
  while IFS= read -r file; do
    if [[ -f "$DK_UPDATE_WORK/host/$index" ]]; then
      if [[ "$file" == */fail2ban/* ]] && ! cmp -s "$file" "$DK_UPDATE_WORK/host/$index"; then restart=1; fi
      cp -p "$DK_UPDATE_WORK/host/$index" "$file" || return 1
    else
      rm -f -- "$file" || return 1
    fi
    index=$((index + 1))
  done < <(dk_update_host_files)
  systemctl daemon-reload || return 1
  if (( restart )); then systemctl restart fail2ban || return 1; fi
}

dk_update_write_host() {
  dk_write_host_cli "$DK_HOST_CLI.next"
  mv -f "$DK_HOST_CLI.next" "$DK_HOST_CLI"
  dk_write_uninstaller "$DK_ROOT/uninstall.sh.next"
  mv -f "$DK_ROOT/uninstall.sh.next" "$DK_ROOT/uninstall.sh"
  dk_write_update_units "$DK_SYSTEMD_DIR"
  systemctl daemon-reload
  local jail="$DK_SYSROOT/etc/fail2ban/jail.d/aioson-play-online.conf"
  local unattended="$DK_SYSROOT/etc/apt/apt.conf.d/20auto-upgrades"
  if [[ -f "$jail" ]] && ! cmp -s "$jail" <(dk_fail2ban_jail); then
    dk_fail2ban_jail > "$jail"
    systemctl restart fail2ban
  fi
  if [[ -f "$unattended" ]]; then dk_unattended_upgrades > "$unattended"; fi
  local mark="$DK_ETC_DIR/install.json"
  if [[ -f "$mark" ]]; then
    python3 - "$mark" "$DK_PLAY_VERSION" <<'PY'
import json, os, sys, tempfile
path, version = sys.argv[1:]
with open(path) as handle:
    mark = json.load(handle)
mark["version"] = version
fd, temporary = tempfile.mkstemp(dir=os.path.dirname(path))
with os.fdopen(fd, "w") as handle:
    json.dump(mark, handle)
    handle.write("\n")
os.replace(temporary, path)
PY
  fi
}

dk_update_db() {
  local password
  password="$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' "$DK_ROOT/db.env")"
  [[ -n "$password" ]] || return 1
  MYSQL_PWD="$password" docker exec -i -e MYSQL_PWD aioson-db "$@"
}

dk_update_capture_service() {
  local service="$1" fields="$2" name="aioson-$1"
  [[ "$(docker inspect --format '{{.State.Running}}' "$name" 2>/dev/null)" == true ]] || return 0
  docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$name" |
    awk -F= -v fields="$fields" '$1 ~ ("^(" fields ")$")' > "$DK_UPDATE_WORK/$service.env"
  touch "$DK_UPDATE_WORK/$service.running"
}

dk_update_optional_service() {
  local service="$1" image="$2"
  [[ -f "$DK_UPDATE_WORK/$service.running" ]] || return 0
  dk_run_platform "aioson-$service" --env-file "$DK_UPDATE_WORK/$service.env" "$image"
}

dk_update_wait_api() {
  local container="$1" attempt
  for ((attempt=0; attempt<DK_HEALTH_TIMEOUT; attempt++)); do
    docker exec "$container" test -f /run/play-api-ready >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

dk_update_api_redirect() {
  iptables -t nat "$1" OUTPUT -o lo -d 127.0.0.1/32 -p tcp --dport 3004 \
    -m comment --comment aioson-play-api-upgrade -j REDIRECT --to-ports 3005
}

dk_update_play_api() {
  local image="$1" candidate=aioson-play-api-next outgoing=aioson-play-api-previous
  if [[ "$(dk_image_of aioson-play-api)" == "$image" ]]; then return 0; fi
  if [[ "$(docker inspect --format '{{index .Config.Labels "org.aioson.play-api.reuse-port"}}' aioson-play-api)" != 1 ]]; then
    # Releases installed before the shared listener cannot join a reusePort
    # group. Bridge just that upgrade using another loopback listener.
    dk_platform_play_api "$image" aioson-play-api-bridge 3005 || return 1
    dk_update_wait_api aioson-play-api-bridge || return 1
    dk_update_api_redirect -I || return 1
    DK_UPDATE_API_REDIRECT=1
    docker stop -t 15 aioson-play-api >/dev/null || return 1
  fi
  dk_platform_play_api "$image" "$candidate" || return 1
  dk_update_wait_api "$candidate" || return 1
  docker rename aioson-play-api "$outgoing" || return 1
  if ! docker rename "$candidate" aioson-play-api; then
    docker rename "$outgoing" aioson-play-api || true
    return 1
  fi
  if (( DK_UPDATE_API_REDIRECT )); then
    dk_update_api_redirect -D || return 1
    DK_UPDATE_API_REDIRECT=0
  fi
}

dk_update_drop_api_bridge() {
  if (( DK_UPDATE_API_REDIRECT )); then
    dk_update_api_redirect -D || return 1
    DK_UPDATE_API_REDIRECT=0
  fi
  docker rm -f aioson-play-api-bridge >/dev/null 2>&1 || true
}

dk_update_restore_play_api() {
  if [[ -n "$(dk_image_of aioson-play-api-bridge)" ]] && (( ! DK_UPDATE_API_REDIRECT )); then
    if [[ -n "$(dk_image_of aioson-play-api-previous)" ]]; then
      dk_update_api_redirect -I || return 1
      DK_UPDATE_API_REDIRECT=1
    fi
  fi
  if [[ -n "$(dk_image_of aioson-play-api-previous)" ]]; then
    docker rename aioson-play-api aioson-play-api-next || return 1
    docker rename aioson-play-api-previous aioson-play-api || return 1
  fi
  if (( DK_UPDATE_API_REDIRECT )); then docker stop -t 15 aioson-play-api-next >/dev/null 2>&1 || true; fi
  docker start aioson-play-api >/dev/null || return 1
  if (( DK_UPDATE_API_REDIRECT )); then
    local attempt
    for ((attempt=0; attempt<DK_HEALTH_TIMEOUT; attempt++)); do
      if [[ -n "$(ss -H -ltn 'sport = :3004')" ]]; then break; fi
      sleep 1
    done
    if (( attempt == DK_HEALTH_TIMEOUT )); then return 1; fi
  fi
  dk_update_drop_api_bridge || return 1
  docker rm -f aioson-play-api-next >/dev/null 2>&1 || true
}

dk_update_stop_services() {
  local name
  for name in aioson-panel aioson-core aioson-auth aioson-portal; do
    if [[ "$(docker inspect --format '{{.State.Running}}' "$name" 2>/dev/null)" == true ]]; then
      docker stop -t 15 "$name" >/dev/null || return 1
    fi
  done
}

dk_update_restore_service() {
  local service="$1" image="$2" name="aioson-$1"
  [[ -n "$image" ]] || return 0
  if [[ "$service" == auth || "$service" == portal ]] && [[ ! -f "$DK_UPDATE_WORK/$service.running" ]]; then return 0; fi
  if [[ "$(dk_image_of "$name")" == "$image" ]]; then
    docker start "$name" >/dev/null
  elif [[ "$service" == auth || "$service" == portal ]]; then
    dk_update_optional_service "$service" "$image"
  else
    "dk_platform_$service" "$image"
  fi
}

dk_update_check_services() {
  dk_wait_http "http://127.0.0.1:5181/health" &&
    dk_wait_http "http://127.0.0.1:3003/login" &&
    dk_wait_answer "http://127.0.0.1:3004/api/play-desktop/v1/status" &&
    curl -fsS --unix-socket "$DK_CADDY_RUN_DIR/admin.sock" --max-time 5 http://127.0.0.1/config/ -o /dev/null || return 1
  if [[ -f "$DK_UPDATE_WORK/auth.running" ]]; then dk_wait_http "http://127.0.0.1:3001/health" || return 1; fi
  if [[ -f "$DK_UPDATE_WORK/portal.running" ]]; then dk_wait_http "http://127.0.0.1:3100/" || return 1; fi
}

# BR-pdvb-11: restore both databases before bringing back their writers.
dk_update_exit() {
  local status="$1" restored=true code=update_failed_rolled_back
  trap - EXIT INT TERM
  if (( DK_UPDATE_COMMITTED )); then
    rm -rf -- "$DK_UPDATE_WORK"
    return
  fi
  set +e
  dk_log "update failed at $DK_UPDATE_STEP (exit $status)"
  if (( DK_UPDATE_MIGRATED )); then
    dk_update_stop_services || restored=false
    dk_update_db mariadb -uroot < "$DK_UPDATE_WORK/platform.sql" || restored=false
  fi
  if (( DK_UPDATE_QUIESCED )); then
    cp -p "$DK_UPDATE_WORK/platform.env" "$DK_ROOT/.env" || restored=false
    if [[ "$(dk_image_of aioson-proxy)" != "$DK_UPDATE_FROM_PROXY" ]]; then
      dk_platform_proxy "$DK_UPDATE_FROM_PROXY" || restored=false
    fi
    dk_update_restore_service core "$DK_UPDATE_FROM_CORE" || restored=false
    dk_update_restore_service panel "$DK_UPDATE_FROM_PANEL" || restored=false
    dk_update_restore_service auth "$DK_UPDATE_FROM_AUTH_IMAGE" || restored=false
    dk_update_restore_service portal "$DK_UPDATE_FROM_PORTAL_IMAGE" || restored=false
    dk_update_restore_play_api || restored=false
    dk_update_check_services || restored=false
  fi
  if (( DK_UPDATE_HOST_CHANGED )); then dk_update_restore_host || restored=false; fi
  if (( DK_UPDATE_HOST_CHANGED )); then dk_update_restore_host || restored=false; fi
  if [[ "$restored" == true ]]; then
    [[ -z "$DK_UPDATE_WORK" ]] || rm -rf -- "$DK_UPDATE_WORK"
  else
    code=unknown
    dk_log "rollback incomplete; backups retained at $DK_UPDATE_WORK"
  fi
  dk_op step "$DK_UPDATE_OP" "$DK_UPDATE_STEP" failed "$code"
  dk_op finish "$DK_UPDATE_OP" failed "$code" \
    "{\"rolled_back\": $restored, \"version\": \"$DK_UPDATE_FROM_VERSION\"}"
  exit 1
}

dk_update_main() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --operation) DK_UPDATE_OP="${2:-}"; shift 2 ;;
      *) shift ;;
    esac
  done
  [[ "$DK_UPDATE_OP" =~ ^[a-z0-9-]{8,64}$ ]] || { printf '[update] --operation <id> is required\n' >&2; exit 2; }
  DK_LOG_FILE="${DK_LOG_FILE:-/var/log/aioson-play-update.log}"
  install -m 0600 /dev/null "$DK_LOG_FILE" 2>/dev/null || true
  exec >>"$DK_LOG_FILE" 2>&1
  DK_UPDATE_FROM_VERSION="$(dk_env_value PLAY_RELEASE_VERSION)"
  trap 'dk_update_exit "$?"' EXIT
  trap 'exit 1' INT TERM
  DK_UPDATE_FROM_CORE="$(dk_image_of aioson-core)"
  DK_UPDATE_FROM_PANEL="$(dk_image_of aioson-panel)"
  DK_UPDATE_FROM_PROXY="$(dk_image_of aioson-proxy)"
  DK_UPDATE_FROM_AUTH_IMAGE="$(dk_image_of aioson-auth)"
  DK_UPDATE_FROM_PORTAL_IMAGE="$(dk_image_of aioson-portal)"
  dk_log "update from $DK_UPDATE_FROM_VERSION to $DK_PLAY_VERSION (operation $DK_UPDATE_OP)"

  dk_op step "$DK_UPDATE_OP" download running
  local image
  for image in "$DK_IMAGE_CORE" "$DK_IMAGE_PANEL" "$DK_IMAGE_PROXY"; do
    docker pull -q "$image" >/dev/null
  done
  if [[ -n "$DK_UPDATE_FROM_AUTH_IMAGE" || -f "$DK_ROOT/auth.env" ]]; then docker pull -q "$DK_IMAGE_AUTH" >/dev/null; fi
  if [[ -n "$DK_UPDATE_FROM_PORTAL_IMAGE" ]]; then docker pull -q "$DK_IMAGE_PORTAL" >/dev/null; fi
  dk_op step "$DK_UPDATE_OP" download done

  DK_UPDATE_STEP=backup
  dk_op step "$DK_UPDATE_OP" backup running
  mkdir -p "$DK_STATE_DIR/backups"
  DK_UPDATE_WORK="$(mktemp -d "$DK_STATE_DIR/backups/update-$DK_UPDATE_OP.XXXXXX")"
  cp -p "$DK_ROOT/.env" "$DK_UPDATE_WORK/platform.env"
  dk_update_save_host
  dk_update_capture_service auth 'NODE_ENV|DATABASE_PROVIDER|AUTH_DATABASE_PROVIDER|DATABASE_URL|JWT_SECRET|MASTER_KEY|AUTH_MANAGED_BY|AUTH_SETUP_TOKEN_HASH|PORT|LISTEN_HOST|ALLOWED_ORIGINS|AIOSON_PLAY_ID|AIOSON_OWNER_ID'
  dk_update_capture_service portal 'DATABASE_URL|PORT|HOSTNAME|PLAY_ONLINE_DOMAIN|PORTAL_BINDING_ID|AIOSON_AUTH_URL'
  DK_UPDATE_QUIESCED=1
  dk_update_stop_services
  local databases=(aioson_play_online) auth_database
  auth_database="$(dk_update_db mariadb -uroot -Nse "SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME='aioson_auth'")"
  if [[ "$auth_database" == aioson_auth ]]; then databases+=(aioson_auth); fi
  dk_update_db mariadb-dump -uroot --single-transaction --routines --events --add-drop-database \
    --databases "${databases[@]}" > "$DK_UPDATE_WORK/platform.sql"
  [[ -s "$DK_UPDATE_WORK/platform.sql" ]] || exit 1
  dk_op step "$DK_UPDATE_OP" backup done

  DK_UPDATE_STEP=migrate
  dk_op step "$DK_UPDATE_OP" migrate running
  DK_UPDATE_MIGRATED=1
  docker run --rm --network host --log-driver journald --env-file "$DK_ROOT/.env" "$DK_IMAGE_CORE" migrate \
    || exit 1
  if [[ "$auth_database" == aioson_auth && -f "$DK_ROOT/auth.env" ]]; then
    docker run --rm --network host --log-driver journald --env-file "$DK_ROOT/auth.env" "$DK_IMAGE_AUTH" \
      sh -ec 'npm run db:build-schema >/dev/null && (npx prisma migrate deploy || npx prisma db push --skip-generate)'
  fi
  dk_op step "$DK_UPDATE_OP" migrate done

  DK_UPDATE_STEP=swap
  dk_op step "$DK_UPDATE_OP" swap running
  dk_set_env_value PLAY_RELEASE_VERSION "$DK_PLAY_VERSION"
  dk_set_env_value PLAY_RELEASE_MANIFEST_URL "$DK_RELEASE_MANIFEST_URL"
  dk_pin_platform_addresses
  # The proxy only when its image changed: its swap is the one moment the sites blink.
  if [[ "${DK_IMAGE_PROXY##*@}" != "${DK_UPDATE_FROM_PROXY##*@}" ]]; then dk_platform_proxy "$DK_IMAGE_PROXY"; fi
  dk_platform_core "$DK_IMAGE_CORE"
  dk_platform_panel "$DK_IMAGE_PANEL"
  dk_update_optional_service auth "$DK_IMAGE_AUTH"
  dk_update_optional_service portal "$DK_IMAGE_PORTAL"
  # The Play API last: it answered GET /operations through the whole swap.
  dk_update_play_api "$DK_IMAGE_CORE"
  dk_op step "$DK_UPDATE_OP" swap done

  DK_UPDATE_STEP=verify
  dk_op step "$DK_UPDATE_OP" verify running
  dk_update_check_services
  DK_UPDATE_HOST_CHANGED=1
  dk_update_write_host
  if [[ -n "$(dk_image_of aioson-play-api-previous)" ]]; then docker stop -t 15 aioson-play-api-previous >/dev/null; fi
  dk_op step "$DK_UPDATE_OP" verify done
  dk_op finish "$DK_UPDATE_OP" succeeded - "{\"version\": \"$DK_PLAY_VERSION\", \"rolled_back\": false}"
  DK_UPDATE_COMMITTED=1
  dk_log "update to $DK_PLAY_VERSION succeeded"
  docker rm aioson-play-api-previous >/dev/null 2>&1 || true
  dk_update_drop_api_bridge
}

if [[ " $* " == *" --update "* ]]; then
  dk_update_main "$@"
  exit 0
fi

if [[ " $* " == *" --driven-by-play "* ]]; then
  dk_main "$@"
  exit 0
fi
# Unit tests source this file to call one function at a time.
if [[ "${AIOSON_INSTALL_LIB:-}" == "1" ]]; then
  return 0 2>/dev/null || exit 0
fi
DK_INSTALLED_BY=manual
dk_main "$@"
exit 0
