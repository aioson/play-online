# E2E smoke — Phase 1

Two complementary checks prove Phase 1 works end-to-end:

| Layer | Where it runs | Covers |
|---|---|---|
| **CLI install lifecycle (C2)** | GHA `e2e-smoke` job on every PR | full orchestrator — install → start → HTTP `/api/health` → stop → uninstall + audit preservation |
| **install.sh in a real VPS (C15)** | operator-run, in Multipass / Docker w/ systemd / Vagrant | curl-pipe installer + systemd boot + resurrect across reboot |

C2 is automated. C15 is operator-verified before each tagged release; this
doc is the reproducible recipe.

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

## When it fails

| Symptom | First check |
|---|---|
| install.sh stops at "installing pm2-logrotate" | `pm2 install pm2-logrotate` is non-idempotent on stale installs — `pm2 uninstall pm2-logrotate` then re-run install.sh |
| `/health` never answers | `journalctl -u aioson-play-online.service -b -n 50` |
| resurrect unit failed | `journalctl -u aioson-play-online-resurrect.service -b` — typically a DATABASE_URL typo in `.env` |
| Port-allocator exhausted | `mysql -e "select * from aioson_play_online.app_ports" -u aioson -p` — orphan rows from a botched install_dir wipe |
| CLI install hangs at `npm ci` | mostly network — `curl -I https://registry.npmjs.org/` from the VM |
