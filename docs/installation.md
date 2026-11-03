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
   `pm2-logrotate` with 7d/100MB retention, MariaDB or Postgres), and both
   `mariadb-client` and `postgresql-client` whichever engine the panel uses —
   the dumps run `mysqldump` and `pg_dump` (see [Dumps](#dumps)).
2. Creates the `aioson` system user.
3. Lays out two directories owned by `aioson`:
   - `/opt/aioson/play-online/` — runtime data (`.env`, `apps/<slug>/`,
     `ecosystem/`, `logs/`, `tarballs/`, `locks/`, and `dumps/` with mode
     0700).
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
10. Installs and starts the heartbeat (`aioson-play-online-heartbeat.timer` +
    `.service`): once a minute systemd runs `play-online heartbeat --source
    system`, and that beat is what makes the Play's background work run. If
    systemd cannot schedule it the installer stops with the reason and the
    repair command below — a Play without a heartbeat would sit still in
    silence.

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
| `--repair-heartbeat` | — | only reinstall the heartbeat timer and service, then exit |
| `--repair-db-helper` | — | only reinstall the database servers helper, its sockets and units, then exit (pass the original `--db`) |

Re-running the installer is safe — every step is idempotent (a host installed
before the heartbeat existed gets the timer on the next run, and a further run
does not add a second one). The existing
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
sudo install -m 0644 /opt/aioson/play-online-src/scripts/systemd/*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aioson-play-online-resurrect.service
sudo systemctl enable --now aioson-play-online.service
sudo systemctl enable --now aioson-play-online-heartbeat.timer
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

# Heartbeat: one timer, next run within a minute
systemctl list-timers aioson-play-online-heartbeat.timer
journalctl -u aioson-play-online-heartbeat.service -n 5
```

The panel shows the same under **Trabalho de fundo › Marca-passo**: "Batendo"
and the time of the last beat, moving every minute.

### Repairing the heartbeat

When the Marca-passo screen says "Atrasado" or "Parado há N min", the timer is
not firing. It shows this command with a copy button; run it on the VPS:

```bash
sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat
```

Add `--root`, `--src` or `--user` when the install used non-default values
(the screen already includes them). It reinstalls only the two heartbeat units;
when the beat comes back the screen shows how many late runs were recovered and
how many were skipped.

## Dumps

Before the Play removes data, it writes a dump of it, and a removal whose dump
fails does not happen — the message says why (disk full, server unreachable,
dump tool older than the server) and what to do. The dumps are written:

- before **Apagar** a standalone database in Dados › Visão do servidor;
- before the uninstall of an app removes its database (on the Play's server,
  in a container of the old managed-database surface, or the `app_<slug>` of
  the Repository channel);
- for **Baixar dump** on the app's database card (downloadable for 15 minutes).

They live in `/opt/aioson/play-online/dumps/`, a folder of mode 0700 owned by
`aioson`; each file has mode 0600 and is named after the database and the UTC
hour, `<database>-<YYYYMMDD>-<HHMMSS>Z.sql.gz` (MySQL/MariaDB) or
`<database>-<YYYYMMDD>-<HHMMSS>Z.dump` (PostgreSQL). The system task
`dumps_retention` (Execuções › Sistema, 04:00 UTC) deletes the ones older than
7 days. The credential never appears in a command line: `mysqldump` reads an
option file of mode 0600 removed when it ends, and `pg_dump` reads
`PGPASSWORD`.

Restoring, into a new database:

```bash
# MySQL / MariaDB — the dump holds the database's tables, not a CREATE DATABASE
sudo mysql -e 'CREATE DATABASE restored CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
sudo -u aioson gunzip -c /opt/aioson/play-online/dumps/relatorios_bi-20261013-120000Z.sql.gz | sudo mysql restored

# PostgreSQL — custom format
sudo -u postgres createdb restored
sudo -u postgres pg_restore -d restored /opt/aioson/play-online/dumps/relatorios_bi-20261013-120000Z.dump
```

## Database servers

Serviços lists the database servers of the VPS: the Play's own (MariaDB, or
PostgreSQL with `--db postgres`) and the ones the panel can install from the
distribution's packages — PostgreSQL, MySQL (MariaDB on Debian 12, which has
no `mysql-server`) and Redis in two instances, **cache** (6379, LRU, no
persistence) and **fila** (6380, never evicts, AOF every second). Every one
listens on `127.0.0.1` only, runs under systemd, and gets an administrator
credential generated on the spot and kept encrypted in the Play's database.

The core never runs as root. `install.sh` installs a root helper,
`/usr/local/lib/aioson/aioson-db-helper` (`root:root 0755`), and one socket per
operation under `/run/aioson/db-helper/` (21 of them: install, restart,
remove, purge and logs for each server, plus the panel MariaDB's logs). The
core connects to the socket of the operation it wants; nothing is read from
the connection. The panel's own server is never stopped, removed or purged
from the panel. Details in `scripts/systemd/README.md`.

```bash
sudo stat -c '%U %a' /usr/local/lib/aioson/aioson-db-helper   # root 755
systemctl list-sockets 'aioson-db-*' --no-legend | wc -l       # 21
cat /etc/aioson/play-online.conf                                # PANEL_ENGINE, SERVICE_USER
sudo ss -ltnp | grep -E ':(5432|3306|6379|6380) '               # 127.0.0.1 only
```

A VPS installed before this feature shows "rode o install.sh de novo" in
Serviços: re-running the installer adds the helper and keeps every app,
server, credential and link as it was. `--repair-db-helper` reinstalls only
the helper, its sockets and units. The release image and the hosted
instance have no systemd, so there Serviços says installing servers exists
only on the VPS.

Uninstalling a server is refused while apps use it. By default the data
stays on disk and installing again uses it; deleting the data asks for the
server's name and writes a dump of everything first (see Dumps).

## Uninstall

```bash
sudo bash /opt/aioson/play-online-src/scripts/uninstall.sh --yes
```

The heartbeat timer and service are disabled and removed first, so nothing
calls the Play from systemd once the uninstaller has started.
Use `--keep-db` to preserve the database and `--keep-user` to preserve the
`aioson` system user.

## Where to look when things go wrong

| Symptom | Look here |
|---|---|
| API never answers `/health` | `journalctl -u aioson-play-online.service` |
| Marca-passo "Atrasado" / "Parado" | `systemctl status aioson-play-online-heartbeat.timer`, `journalctl -u aioson-play-online-heartbeat.service`, then `--repair-heartbeat` |
| Boot resurrect failed | `journalctl -u aioson-play-online-resurrect.service` |
| PM2 didn't bring an app back | `sudo -u aioson pm2 status`, `pm2 logs <slug>` |
| Prisma connection refused | check `DATABASE_URL` in `/opt/aioson/play-online/.env`, then `systemctl status mariadb` |
| Port allocator says exhausted | `ls /opt/aioson/play-online/locks/`, check `app_ports` rows in the DB |
| A removal stopped with "the dump failed (disk_full)" | `df -h /opt/aioson/play-online`; free space, then try again — nothing was removed |
| "the dump failed (client_version)" | the local `mysqldump`/`pg_dump` is older than the server: `apt-get install --only-upgrade mariadb-client postgresql-client` |

The full canonical layout and design rationale live in
[`.aioson/context/architecture-aioson-play-online.md`](../.aioson/context/architecture-aioson-play-online.md).
