# Installing AIOSON Play Online

A single bash script installs everything onto a fresh Linux VPS.

## Supported targets (Phase 1)

- Ubuntu 22.04 LTS (primary target)
- Ubuntu 24.04 LTS
- Debian 12

The script uses `apt-get` and `systemctl`. Other distros work if you pass
`--skip-deps` and pre-install Node 22, pnpm 9, PM2 5+, and MariaDB 10.11
(or Postgres 15) yourself.

## One-liner install

```bash
curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
  | sudo bash
```

This runs against the `main` branch with the default `mariadb` database. To
customize:

```bash
curl -fsSL https://raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh \
  | sudo bash -s -- --db postgres --release v1.0.0
```

## What the script does

1. Installs the system dependencies (Node 22 via NodeSource, pnpm 9, PM2,
   `pm2-logrotate` with 7d/100MB retention, MariaDB or Postgres).
2. Creates the `aioson` system user.
3. Lays out two directories owned by `aioson`:
   - `/opt/aioson/play-online/` — runtime data (`.env`, `apps/<slug>/`,
     `ecosystem/`, `logs/`, `tarballs/`, `locks/`).
   - `/opt/aioson/play-online-src/` — checked-out source tree built once
     at install time.
4. Clones the requested release into the source tree, runs
   `pnpm install --frozen-lockfile` + `prisma:generate` + `pnpm build`.
5. Creates `aioson_play_online` database + `aioson` role with a freshly
   generated random password.
6. Writes `/opt/aioson/play-online/.env` with the new `INTERNAL_API_SECRET`
   (32-byte base64url), connection string, and provider.
7. Applies the Prisma migrations against the chosen DB.
8. Installs the two systemd units (`aioson-play-online.service` for the
   Fastify+tRPC internal API, `aioson-play-online-resurrect.service` for
   the boot recovery) and `pm2 startup` so the PM2 daemon comes back after
   reboots.
9. Smoke-tests `http://127.0.0.1:5181/health`.

## Flags

| Flag | Default | Purpose |
|---|---|---|
| `--db` | `mariadb` | `mariadb` or `postgres` |
| `--root` | `/opt/aioson/play-online` | runtime data root |
| `--src` | `/opt/aioson/play-online-src` | source tree |
| `--release` | `main` | git ref to check out (branch / tag / sha) |
| `--repo` | `https://github.com/aioson/play-online.git` | git remote |
| `--user` | `aioson` | system user that owns + runs everything |
| `--port` | `5181` | internal API port |
| `--skip-deps` | — | skip apt installs (assume deps already present) |

Re-running the installer is safe — every step is idempotent. The existing
`INTERNAL_API_SECRET` and `DATABASE_URL` are preserved across re-runs.

## Manual install (without the script)

You can do everything by hand if you'd rather not pipe a script:

```bash
# 1. system deps (Ubuntu 22.04 commands shown)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt-get install -y nodejs git mariadb-server
sudo npm install -g pnpm@9 pm2
pm2 install pm2-logrotate

# 2. user + filesystem
sudo useradd --system --create-home --shell /bin/bash --home-dir /opt/aioson/play-online aioson
sudo mkdir -p /opt/aioson/play-online/{apps,ecosystem,logs,tarballs,locks}
sudo mkdir -p /opt/aioson/play-online-src
sudo chown -R aioson:aioson /opt/aioson/play-online /opt/aioson/play-online-src

# 3. source + build
sudo -u aioson git clone https://github.com/aioson/play-online.git /opt/aioson/play-online-src
cd /opt/aioson/play-online-src
sudo -u aioson pnpm install --frozen-lockfile
sudo -u aioson pnpm --filter @aioson-play-online/core prisma:generate
sudo -u aioson pnpm build

# 4. database (MariaDB example)
sudo mariadb <<'SQL'
CREATE DATABASE aioson_play_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'aioson'@'localhost' IDENTIFIED BY 'GENERATED_PASSWORD';
GRANT ALL ON aioson_play_online.* TO 'aioson'@'localhost';
FLUSH PRIVILEGES;
SQL

# 5. .env (copy from scripts/.env.example and fill in)
sudo install -o aioson -g aioson -m 0600 scripts/.env.example /opt/aioson/play-online/.env
sudo nano /opt/aioson/play-online/.env

# 6. migrations
cd /opt/aioson/play-online-src/apps/core
sudo -u aioson pnpm prisma:migrate:deploy:mysql

# 7. systemd
sudo install -m 0644 /opt/aioson/play-online-src/scripts/systemd/*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aioson-play-online-resurrect.service
sudo systemctl enable --now aioson-play-online.service
sudo -u aioson pm2 startup systemd -u aioson --hp /opt/aioson/play-online
# (eval the sudo command pm2 prints)
```

## Verifying the install

```bash
# API health (no auth)
curl -fsSL http://127.0.0.1:5181/health
# → {"ok":true}

# CLI smoke
sudo -u aioson node /opt/aioson/play-online-src/apps/core/dist/cli/index.js list
# → "(no apps installed)"
```

## Uninstall

```bash
sudo bash /opt/aioson/play-online-src/scripts/uninstall.sh --yes
```

Use `--keep-db` to preserve the database and `--keep-user` to preserve the
`aioson` system user.

## Where to look when things go wrong

| Symptom | Look here |
|---|---|
| API never answers `/health` | `journalctl -u aioson-play-online.service` |
| Boot resurrect failed | `journalctl -u aioson-play-online-resurrect.service` |
| PM2 didn't bring an app back | `sudo -u aioson pm2 status`, `pm2 logs <slug>` |
| Prisma connection refused | check `DATABASE_URL` in `/opt/aioson/play-online/.env`, then `systemctl status mariadb` |
| Port allocator says exhausted | `ls /opt/aioson/play-online/locks/`, check `app_ports` rows in the DB |

The full canonical layout and design rationale live in
[`.aioson/context/architecture-aioson-play-online.md`](../.aioson/context/architecture-aioson-play-online.md).
