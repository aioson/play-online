# Custom Caddy build

Phase 2 (`caddy-proxy`) needs a Caddy binary with DNS provider plugins built
in — stock Caddy v2.7+ ships without them. The build is reproducible via
`scripts/caddy-build/build.sh` and runs in CI on release.

## What the build produces

| File                              | Purpose                                       |
|-----------------------------------|-----------------------------------------------|
| `dist/caddy-linux-amd64`          | The Caddy binary itself (single static-ish)   |
| `dist/caddy-linux-amd64.sha256`   | Integrity check                               |
| `dist/caddy.version`              | One-line stamp: Caddy + plugin tags + Go ver  |

Plugins included by default (matches D2-2 DNS matrix):

- `github.com/caddy-dns/cloudflare`
- `github.com/caddy-dns/route53`
- `github.com/caddy-dns/hetzner`

Tags are pinned in [`scripts/caddy-build/VERSIONS.txt`](../scripts/caddy-build/VERSIONS.txt).
Bumping any of them requires a coordinated PR (the plugins occasionally
break against newer Caddy cores — verify locally before committing).

## Building locally

```bash
# defaults from VERSIONS.txt
bash scripts/caddy-build/build.sh

# override Caddy version
bash scripts/caddy-build/build.sh --version v2.8.0

# custom output directory
bash scripts/caddy-build/build.sh --output /tmp/caddy

# Go already installed — skip the toolchain bootstrap
bash scripts/caddy-build/build.sh --skip-go-install
```

Requires:

- Go (auto-installed if absent; `--skip-go-install` bypasses)
- `curl`, `tar`, `sudo` (for the Go install path only)
- Linux/amd64 host (cross-compile to other arches is out of scope v1)

## Release process

1. Bump versions in `scripts/caddy-build/VERSIONS.txt` if needed.
2. Push a tag matching `caddy-v*`:
   ```bash
   git tag caddy-v2.7.6
   git push origin caddy-v2.7.6
   ```
3. The `.github/workflows/caddy-release.yml` workflow runs:
   - Sets up Go from the pinned `GO_VERSION`.
   - Runs `build.sh --skip-go-install` (Go is already there).
   - Uploads `caddy-linux-amd64` + sha256 + version stamp.
   - Attaches them to the GitHub Release named after the tag.
4. The operator install.sh (slice 23) curls the binary by tag.

You can also trigger the workflow manually via the Actions tab
(`workflow_dispatch`) and override the Caddy version via input — useful for
dry runs before a release.

## Verifying a release artifact

```bash
curl -fsSL https://github.com/aioson/play-online/releases/download/caddy-v2.7.6/caddy-linux-amd64 -o /usr/local/bin/caddy
curl -fsSL https://github.com/aioson/play-online/releases/download/caddy-v2.7.6/caddy-linux-amd64.sha256 -o /tmp/caddy.sha256
( cd /usr/local/bin && sha256sum -c /tmp/caddy.sha256 )
caddy version       # → v2.7.6
caddy list-modules | grep dns.providers
# → dns.providers.cloudflare
# → dns.providers.route53
# → dns.providers.hetzner
```

## Out of scope (Phase 2 v1)

- arm64 / arm32 builds — Phase 7 (Hostinger ARM hosts) reopens this.
- Wider DNS provider matrix — operators with tail providers run `xcaddy build`
  themselves and replace the binary in `/usr/local/bin/caddy`.
- Reproducible builds via Bazel/Nix — out of scope; we rely on pinned tags +
  Go toolchain version for determinism.
