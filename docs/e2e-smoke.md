# E2E smoke — Phase 1 + 2

| Layer | Where it runs | Covers |
|---|---|---|
| **CLI install lifecycle (C2)** | GHA `e2e-smoke` job on every PR | full orchestrator — install → start → HTTP `/api/health` → stop → uninstall + audit preservation |
| **Caddy fallback + CertJob retry (C4)** | GHA `e2e-smoke` job on every PR | mock-admin lifecycle: bind → retry on cert absence → promote to issued when cert appears |
| **install.sh in a real VPS (C15)** | operator-run, in Multipass / Docker w/ systemd / Vagrant | curl-pipe installer + systemd boot + resurrect across reboot |
| **Caddy bind round-trip (C3)** | operator-run, against a real `caddy` process | HttpCaddyAdminClient → CaddyProxy.bind → admin.getRoute → unbind |

C2 + C4 are automated. C3 + C15 are operator-verified before each tagged
release; this doc is the reproducible recipe.

## C15 — operator smoke for install.sh

### Option A: Multipass (recommended on macOS)

```bash
brew install multipass
multipass launch --name play-test --memory 2G --disk 10G 22.04
multipass shell play-test
# inside the VM:
curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
  | sudo bash
# after install:
curl -fsSL http://127.0.0.1:5181/health
# {"ok":true}

# reboot smoke — covers AC-RC-15
sudo reboot
multipass shell play-test
# wait for boot, then:
curl -fsSL http://127.0.0.1:5181/health   # still 200
sudo systemctl status aioson-play-online aioson-play-online-resurrect
sudo journalctl -u aioson-play-online-resurrect.service -b
```

Expected: both units active, the resurrect unit shows "Succeeded".

### Option B: Docker with systemd

```bash
docker run -d --name play-test --privileged \
  -v /sys/fs/cgroup:/sys/fs/cgroup:rw \
  --tmpfs /tmp --tmpfs /run \
  jrei/systemd-ubuntu:22.04
docker exec -it play-test bash
# inside:
apt-get update && apt-get install -y curl ca-certificates
curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
  | bash
```

### Option C: Vagrant

```ruby
# Vagrantfile
Vagrant.configure("2") do |config|
  config.vm.box = "ubuntu/jammy64"
  config.vm.network "forwarded_port", guest: 5181, host: 15181
  config.vm.provision "shell", inline: <<-SHELL
    curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh | bash
  SHELL
end
```

```bash
vagrant up
curl http://127.0.0.1:15181/health
```

## After install — exercise the CLI

Build the fixture tarball + install:

```bash
sudo -u aioson bash -lc '
  cd /opt/aioson/play-online-src
  node apps/core/tests/fixtures/build-fixture.mjs /tmp/demo.tgz
  node apps/core/dist/cli/index.js install /tmp/demo.tgz \
    --manifest apps/core/tests/fixtures/demo-app/manifest.json \
    --actor smoke-operator
'

# Lookup the assigned port
sudo -u aioson node /opt/aioson/play-online-src/apps/core/dist/cli/index.js status demo

# Verify the app responds
curl http://127.0.0.1:<port>/api/health   # {"ok":true,"slug":"demo"}

# Tear down
sudo -u aioson node /opt/aioson/play-online-src/apps/core/dist/cli/index.js uninstall demo --actor smoke-operator
```

## What to check before tagging a release

- [ ] `install.sh` runs idempotently a second time on the same VM with no errors.
- [ ] `/health` answers within ~5s of `systemctl start aioson-play-online`.
- [ ] After `reboot`, both units come up and the resurrect unit succeeded.
- [ ] CLI install of the fixture finishes < 30s, app answers `/api/health`.
- [ ] `play-online uninstall demo --actor smoke-operator` removes `apps/demo/`
      and leaves `install_audit_log` rows with `app_id IS NULL` and
      `app_slug = 'demo'` intact.
- [ ] `play-online rotate-secret --yes` produces a new value, panel re-login
      required (validates BR-RC-15 + AC-RC-12).
- [ ] `bash uninstall.sh --yes` removes everything cleanly (run on a
      throwaway VM only).

## C3 — operator smoke for Caddy bind round-trip

Exercises the real Caddy admin API against a deterministic test hostname.
Cert issuance is NOT covered here (DNS-01 + Let's Encrypt staging is
out-of-scope for CI; verify manually with `play-online domain-add` against
a domain you control + watch `play-online cert-refresh`).

```bash
# Terminal 1 — boot Caddy with the stub config Play Online ships.
sudo caddy run --config scripts/caddy.json.stub
# Caddy logs: "admin endpoint started" at 127.0.0.1:2019

# Terminal 2 — apply migrations (assumes MariaDB running locally).
cd apps/core
DATABASE_URL='mysql://aioson:CHANGE_ME@127.0.0.1:3306/aioson_play_online' \
  pnpm prisma:migrate:deploy:mysql

# Terminal 2 — run the E2E test gate.
E2E_DB=1 E2E_CADDY=1 \
  CADDY_ADMIN_URL='http://127.0.0.1:2019' \
  DATABASE_URL='mysql://aioson:CHANGE_ME@127.0.0.1:3306/aioson_play_online' \
  pnpm vitest run tests/e2e/caddy-bind.test.ts
```

Expected: 2 tests pass. The first verifies `proxy.bind` posts the route and
persists the `app_domains` row; the second verifies `proxy.unbind` removes
the route from Caddy AND soft-removes the row.

If `bind` fails with `caddy_unreachable`, double-check the admin URL: a
fresh `caddy` from apt may bind admin to a different socket if `/etc/caddy/
Caddyfile` is present — make sure you booted with `--config scripts/
caddy.json.stub` so admin lands on 127.0.0.1:2019.

## When it fails

| Symptom | First check |
|---|---|
| install.sh stops at "installing pm2-logrotate" | `pm2 install pm2-logrotate` is non-idempotent on stale installs — `pm2 uninstall pm2-logrotate` then re-run install.sh |
| `/health` never answers | `journalctl -u aioson-play-online.service -b -n 50` |
| resurrect unit failed | `journalctl -u aioson-play-online-resurrect.service -b` — typically a DATABASE_URL typo in `.env` |
| Port-allocator exhausted | `mysql -e "select * from aioson_play_online.app_ports" -u aioson -p` — orphan rows from a botched install_dir wipe |
| CLI install hangs at `npm ci` | mostly network — `curl -I https://registry.npmjs.org/` from the VM |
