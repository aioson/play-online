#!/usr/bin/env bash
# AIOSON Play Online — custom Caddy build via xcaddy.
#
# Produces a single static-ish Caddy binary with the DNS provider plugins
# required by the Phase 2 DNS matrix (D2-2): Cloudflare + Route53 + Hetzner.
# Operators wanting a different mix override the plugin list via flags or
# rebuild from source (see docs/caddy-build.md).
#
# Usage:
#   bash scripts/caddy-build/build.sh                          # uses VERSIONS.txt defaults
#   bash scripts/caddy-build/build.sh --version v2.7.6
#   bash scripts/caddy-build/build.sh --output /tmp/caddy
#   bash scripts/caddy-build/build.sh --skip-go-install        # assume Go is present
#
# Outputs:
#   <output>/caddy-linux-amd64   (default <repo>/dist/caddy-linux-amd64)
#   <output>/caddy.version       (one-line version stamp: caddy + plugin tags)
#
# Idempotent: re-running with the same version reuses the xcaddy cache.

set -euo pipefail

# ---------- defaults (overrideable via flags) ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
VERSIONS_FILE="$SCRIPT_DIR/VERSIONS.txt"
OUTPUT_DIR="$REPO_ROOT/dist"
SKIP_GO_INSTALL="0"
XCADDY_VERSION="v0.4.2"

CADDY_VERSION=""
CADDY_DNS_CLOUDFLARE_VERSION=""
CADDY_DNS_ROUTE53_VERSION=""
CADDY_DNS_HETZNER_VERSION=""
GO_VERSION=""

usage() {
  cat <<'EOF'
build.sh — custom Caddy build via xcaddy.

Flags:
  --version <tag>          Caddy version tag (overrides VERSIONS.txt)
  --output  <dir>          Output directory (default: <repo>/dist)
  --skip-go-install        Assume Go is already installed
  --versions-file <path>   Override path to VERSIONS.txt
  --help                   Show this help

Plugins are pinned in VERSIONS.txt — to add or swap plugins, edit that file
or fork the script. See docs/caddy-build.md for the release process.
EOF
}

# ---------- arg parsing ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)
      CADDY_VERSION="$2"; shift 2 ;;
    --output)
      OUTPUT_DIR="$2"; shift 2 ;;
    --skip-go-install)
      SKIP_GO_INSTALL="1"; shift ;;
    --versions-file)
      VERSIONS_FILE="$2"; shift 2 ;;
    --help|-h)
      usage; exit 0 ;;
    *)
      echo "[build.sh] unknown flag: $1" >&2
      usage >&2
      exit 1 ;;
  esac
done

# ---------- load pinned versions ----------
if [[ ! -f "$VERSIONS_FILE" ]]; then
  echo "[build.sh] VERSIONS.txt not found at $VERSIONS_FILE" >&2
  exit 1
fi

while IFS='=' read -r key value; do
  # skip comments + empty lines
  case "$key" in
    \#*|'') continue ;;
  esac
  key="${key%% *}"  # strip trailing whitespace
  value="${value%% *}"
  case "$key" in
    CADDY_VERSION)
      [[ -z "$CADDY_VERSION" ]] && CADDY_VERSION="$value" ;;
    CADDY_DNS_CLOUDFLARE_VERSION)
      CADDY_DNS_CLOUDFLARE_VERSION="$value" ;;
    CADDY_DNS_ROUTE53_VERSION)
      CADDY_DNS_ROUTE53_VERSION="$value" ;;
    CADDY_DNS_HETZNER_VERSION)
      CADDY_DNS_HETZNER_VERSION="$value" ;;
    GO_VERSION)
      GO_VERSION="$value" ;;
  esac
done < "$VERSIONS_FILE"

require_var() {
  local name="$1"
  local value="$2"
  if [[ -z "$value" ]]; then
    echo "[build.sh] missing required version: $name" >&2
    exit 1
  fi
}

require_var CADDY_VERSION "$CADDY_VERSION"
require_var CADDY_DNS_CLOUDFLARE_VERSION "$CADDY_DNS_CLOUDFLARE_VERSION"
require_var CADDY_DNS_ROUTE53_VERSION "$CADDY_DNS_ROUTE53_VERSION"
require_var CADDY_DNS_HETZNER_VERSION "$CADDY_DNS_HETZNER_VERSION"
require_var GO_VERSION "$GO_VERSION"

# ---------- toolchain ----------
ensure_go() {
  if [[ "$SKIP_GO_INSTALL" == "1" ]]; then
    if ! command -v go >/dev/null 2>&1; then
      echo "[build.sh] --skip-go-install set but 'go' is not on PATH" >&2
      exit 1
    fi
    echo "[build.sh] using existing Go: $(go version)"
    return
  fi

  if command -v go >/dev/null 2>&1; then
    local current
    current="$(go version | awk '{print $3}' | sed 's/^go//')"
    if [[ "$current" == "$GO_VERSION" ]]; then
      echo "[build.sh] Go $current already installed"
      return
    fi
    echo "[build.sh] found Go $current — upgrading to $GO_VERSION"
  fi

  local archive="go${GO_VERSION}.linux-amd64.tar.gz"
  local url="https://go.dev/dl/${archive}"
  local install_dir="/usr/local"
  local tmp
  tmp="$(mktemp -d)"
  echo "[build.sh] downloading $url"
  curl -fsSL "$url" -o "$tmp/$archive"
  sudo rm -rf "$install_dir/go"
  sudo tar -C "$install_dir" -xzf "$tmp/$archive"
  rm -rf "$tmp"
  export PATH="$install_dir/go/bin:$PATH"
  echo "[build.sh] Go installed: $(go version)"
}

ensure_xcaddy() {
  if command -v xcaddy >/dev/null 2>&1; then
    echo "[build.sh] xcaddy already on PATH"
    return
  fi
  echo "[build.sh] installing xcaddy@$XCADDY_VERSION"
  go install "github.com/caddyserver/xcaddy/cmd/xcaddy@${XCADDY_VERSION}"
  local gobin
  gobin="$(go env GOPATH)/bin"
  if [[ ":$PATH:" != *":$gobin:"* ]]; then
    export PATH="$gobin:$PATH"
  fi
}

# ---------- build ----------
mkdir -p "$OUTPUT_DIR"
binary="$OUTPUT_DIR/caddy-linux-amd64"
stamp="$OUTPUT_DIR/caddy.version"

ensure_go
ensure_xcaddy

echo "[build.sh] building Caddy $CADDY_VERSION with DNS plugins (cloudflare/route53/hetzner)"
xcaddy build "$CADDY_VERSION" \
  --output "$binary" \
  --with "github.com/caddy-dns/cloudflare@${CADDY_DNS_CLOUDFLARE_VERSION}" \
  --with "github.com/caddy-dns/route53@${CADDY_DNS_ROUTE53_VERSION}" \
  --with "github.com/caddy-dns/hetzner@${CADDY_DNS_HETZNER_VERSION}"

chmod 0755 "$binary"

# ---------- post-build: smoke + version stamp ----------
"$binary" version | head -1 >/dev/null

cat >"$stamp" <<EOF
caddy=${CADDY_VERSION}
plugin:cloudflare=${CADDY_DNS_CLOUDFLARE_VERSION}
plugin:route53=${CADDY_DNS_ROUTE53_VERSION}
plugin:hetzner=${CADDY_DNS_HETZNER_VERSION}
go=$(go version | awk '{print $3}')
built_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

echo "[build.sh] done — $binary"
echo "[build.sh] version stamp written to $stamp"
echo "[build.sh] sha256:"
sha256sum "$binary"
