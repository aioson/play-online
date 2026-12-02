import { spawnSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The driven installer, run for real against simulated system commands.
//
// The script under test is the one a release publishes: `build-release.mjs`
// assembles it (engine block inline, pins written, CR removed) and the harness
// runs it with bash. Every command that would touch the machine — apt, docker,
// systemctl, ufw, curl, chpasswd — is a stub on PATH that records its argv and
// answers from files the case writes. All paths the installer writes are under
// a scratch tree (`DK_*`). On Windows the bash of Git keeps no POSIX modes, so
// there `chmod`/`stat` are stubbed over a registry; on Linux they are real.

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

export const SECRETS = {
  token: 'tok_Delivery-Code.4f9a1c2b7e',
  password: 'K7mQ-x9Tz-R4pW-n2Vb-H8sL-c3Fd',
  credential: '9f2c'.repeat(16),
  key: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIE1xY2bS0yQ7y3nqXfVq1kP6p4m9sH2lT8wJ5dR0cA7B aioson-play-desktop:vps-7',
};

export const BASE_PACKAGES = ['adduser', 'apt', 'base-files', 'bash', 'coreutils', 'linux-headers-6.8.0-134', 'linux-image-6.8.0-134-generic', 'openssh-server', 'python3', 'systemd'];

export const TEST_LISTS = {
  schema: 1,
  measured: true,
  systems: [
    { id: 'ubuntu', version_id: '24.04', codename: 'noble', name: 'Ubuntu 24.04 LTS', base_packages: BASE_PACKAGES },
    { id: 'debian', version_id: '12', codename: 'bookworm', name: 'Debian 12', base_packages: BASE_PACKAGES },
  ],
  architectures: ['x86_64'],
  min_memory_mb: 1900,
  min_disk_free_mb: 15000,
  swap_below_mb: 2048,
  docker_major: 28,
  hosting_agents: ['qemu-guest-agent', 'cloud-init'],
  allowed_services: ['ssh', 'cron', 'dbus', 'systemd-*', 'user@*'],
  allowed_listen_ports: [22],
  allowed_users: ['ubuntu'],
  allowed_cron_files: ['.placeholder', 'e2scrub_all'],
  forbidden: { web_servers: ['nginx'] },
};

export const IMAGES = {
  core: `localhost:5000/aioson/play-online-core@sha256:${'1'.repeat(64)}`,
  panel: `localhost:5000/aioson/play-online-panel@sha256:${'2'.repeat(64)}`,
  proxy: `localhost:5000/aioson/play-online-proxy@sha256:${'3'.repeat(64)}`,
  mariadb: `localhost:5000/aioson/mariadb@sha256:${'4'.repeat(64)}`,
  auth: `localhost:5000/aioson/play-online-auth@sha256:${'5'.repeat(64)}`,
  portal: `localhost:5000/aioson/play-online-portal@sha256:${'6'.repeat(64)}`,
};

const WINDOWS = process.platform === 'win32';

type BuildRelease = typeof import('../../../../scripts/release/build-release.mjs');

export async function loadBuildRelease(): Promise<BuildRelease> {
  return (await import('../../../../scripts/release/build-release.mjs')) as BuildRelease;
}

export async function assembledInstaller(overrides: { aptLockTimeout?: number } = {}): Promise<string> {
  const release = await loadBuildRelease();
  return release.assembleInstaller({
    installSh: readFileSync(join(REPO, 'scripts/install.sh'), 'utf8'),
    engineBlock: readFileSync(join(REPO, 'scripts/vps/install-docker-engine.sh'), 'utf8'),
    hostCli: readFileSync(join(REPO, 'scripts/vps/aioson-play-online'), 'utf8'),
    updateUnits: {
      path: readFileSync(join(REPO, 'scripts/vps/aioson-play-online-update.path'), 'utf8'),
      service: readFileSync(join(REPO, 'scripts/vps/aioson-play-online-update.service'), 'utf8'),
    },
    version: '1.5.0',
    images: IMAGES,
    lists: TEST_LISTS,
    aiosonComUrl: 'http://aioson-marketplace:4100',
    manifestUrl: 'http://releases.test/play-online-manifest.json',
    aptLockTimeout: overrides.aptLockTimeout ?? 10,
  });
}

/** Each stub logs `name<TAB>args` to calls.log and answers from the stub dir. */
const STUBS: Record<string, string> = {
  id: `[[ "\${1:-}" == "-u" ]] && echo 0 || echo "uid=0(root) gid=0(root)"`,
  uname: `[[ "\${1:-}" == "-m" ]] && cat "$S/arch" || echo Linux`,
  df: `printf 'Filesystem 1048576-blocks Used Available Capacity Mounted on\\n/dev/vda1 40000 1000 %s 3%% /\\n' "$(cat "$S/disk-free-mb")"`,
  // A line that already carries a status (`hi  docker-ce`) keeps it; the rest are `ii`.
  'dpkg-query': `sed -E '/^$/d; /^[a-z]{2}  /!s/^/ii  /' "$S/packages"`,
  ss: `cat "$S/ports"`,
  sleep: `exit 0`,
  'apt-cache': `[[ "\${1:-}" == "madison" ]] && printf ' docker-ce | 5:28.5.1-1~ubuntu.24.04~noble | https://download.docker.com/linux/ubuntu noble/stable amd64 Packages\\n'`,
  'apt-mark': `exit 0`,
  swapon: `[[ "\${1:-}" == "--show" ]] && cat "$S/swap" 2>/dev/null; exit 0`,
  fallocate: `: > "\${@: -1}"`,
  mkswap: `exit 0`,
  chpasswd: `cat > "$S/chpasswd.in"`,
  'apt-get': `
mode="$(cat "$S/apt-mode" 2>/dev/null || echo ok)"
case "$mode" in
  locked) echo "E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 4242 (unattended-upgr)"; exit 100 ;;
  network) echo "E: Failed to fetch http://archive.ubuntu.com/ubuntu/dists/noble/InRelease  Temporary failure resolving 'archive.ubuntu.com'"; exit 100 ;;
  fail) echo "E: Sub-process /usr/bin/dpkg returned an error code (1)"; exit 100 ;;
esac
take=0
for arg in "$@"; do
  [[ "$arg" == install ]] && { take=1; continue; }
  (( take == 1 )) && [[ "$arg" != -* ]] && echo "\${arg%%=*}" >> "$S/packages"
done
exit 0`,
  systemctl: `
case "\${1:-}" in
  list-units) sed '/^$/d; s/$/.service loaded active running stub/' "$S/services" ;;
  restart)
    if grep -qx "systemctl-$2" "$S/fail" 2>/dev/null; then exit 1; fi
    case "$2" in
      docker) printf 'docker\\ncontainerd\\n' >> "$S/services" ;;
      fail2ban) echo fail2ban >> "$S/services" ;;
    esac ;;
esac
exit 0`,
  ufw: `grep -qx ufw "$S/fail" 2>/dev/null && [[ "$*" == *enable* ]] && exit 1; exit 0`,
  docker: `
case "\${1:-}" in
  info) grep -qx docker-info "$S/fail" 2>/dev/null && exit 1; exit 0 ;;
  pull) grep -qx docker-pull "$S/fail" 2>/dev/null && exit 1; exit 0 ;;
  inspect)
    name="\${@: -1}"
    case "$3" in
      '{{.Config.Image}}') cat "$S/$name.image" 2>/dev/null ;;
      '{{.State.Running}}') [[ -f "$S/$name.image" ]] && echo true ;;
      *reuse-port*) echo 1 ;;
    esac ;;
  exec)
    if [[ "$*" == *mariadb-dump* ]]; then
      printf '%s\\n' '-- both platform databases'
    elif [[ "$*" == *INFORMATION_SCHEMA.SCHEMATA* ]]; then
      echo aioson_auth
    fi ;;
  rename)
    mv "$S/$2.image" "$S/$3.image" ;;
  rm)
    rm -f "$S/\${@: -1}.image" ;;
  run)
    if [[ "$*" == *" migrate"* ]] && grep -qx migrate "$S/fail" 2>/dev/null; then exit 1; fi
    if [[ "$*" == *"--name aioson-proxy"* ]]; then echo 80 >> "$S/ports-open"; fi
    if [[ "$*" == *"--name aioson-panel"* ]] && [[ -f "$S/env-file-snapshot" ]]; then :; fi
    if [[ "$*" == *"--name aioson-panel"* ]]; then
      for ((i=1; i<=$#; i++)); do [[ "\${!i}" == --env-file ]] && { j=$((i+1)); cp "\${!j}" "$S/panel-env"; }; done
    fi
    if [[ "$*" == *"--name aioson-panel"* ]] && grep -qx new-panel "$S/fail" 2>/dev/null; then
      rm -f "$S/fail"
      exit 1
    fi
    for ((i=1; i<=$#; i++)); do
      if [[ "\${!i}" == --name ]]; then
        j=$((i+1))
        for arg in "$@"; do
          if [[ "$arg" == *@sha256:* ]]; then printf '%s\\n' "$arg" > "$S/\${!j}.image"; fi
        done
      fi
    done
    echo "c0ffee" ;;
esac
exit 0`,
  curl: `
url=""; out=""; config=""
args=("$@")
for ((i=0; i<\${#args[@]}; i++)); do
  case "\${args[$i]}" in
    -o) out="\${args[$((i+1))]}" ;;
    -K) [[ "\${args[$((i+1))]}" == "-" ]] && config="$(cat)" ;;
    http*) url="\${args[$i]}" ;;
  esac
done
printf '%s\\n' "$config" >> "$S/curl-config.log"
case "$url" in
  *download.docker.com*) grep -qx docker-gpg "$S/fail" 2>/dev/null && exit 22; echo gpg > "$out"; exit 0 ;;
  *127.0.0.1:5181/health*) grep -qx core-health "$S/fail" 2>/dev/null && exit 22; exit 0 ;;
  *127.0.0.1:3003/api/health*|*127.0.0.1:3003/login*) exit 0 ;;
  */api/provision)
    cat "$S/provision-body" > "$out"; cat "$S/provision-code"; exit 0 ;;
  */api/play-desktop/v1/status)
    if [[ "$config" != *"Authorization: Bearer $(cat "$S/expected-credential")"* ]]; then echo '{"schema":1,"code":"credential_invalid","detail":""}' > "$out"; printf 401; exit 0; fi
    cat "$S/status-body" > "$out"; cat "$S/status-code"; exit 0 ;;
esac
exit 0`,
};

// No fork in these: the bash of Git forks slowly and the installer calls them often.
const ABS = 'abs() { if [[ "$1" == /* ]]; then REPLY="$1"; else REPLY="$PWD/$1"; fi; }';
const WINDOWS_MODE_STUBS: Record<string, string> = {
  // Windows has `python`, not `python3` (the update mode edits the operation file with it).
  python3: `exec python "$@"`,
  install: `${ABS}
mode=""; dir=0; args=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -m) mode="$2"; shift 2 ;;
    -d) dir=1; shift ;;
    -o|-g) shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done
if (( dir == 1 )); then
  /usr/bin/mkdir -p "\${args[@]}"
  targets=("\${args[@]}")
else
  /usr/bin/cp -f "\${args[0]}" "\${args[1]}" 2>/dev/null || : > "\${args[1]}"
  targets=("\${args[1]}")
fi
if [[ -n "$mode" ]]; then
  for f in "\${targets[@]}"; do abs "$f"; printf '%s\t%s\n' "$REPLY" "\${mode#0}" >> "$S/modes"; done
fi
exit 0`,
  chmod: `${ABS}
mode="$1"; shift
[[ "$mode" == a+r ]] && mode=644
for f in "$@"; do
  [[ "$f" == -* ]] && continue
  abs "$f"; printf '%s\t%s\n' "$REPLY" "\${mode#0}" >> "$S/modes"
done
exit 0`,
  stat: `${ABS}
abs "\${@: -1}"; want="$REPLY"; m=""
while IFS=$'\t' read -r path mode; do [[ "$path" == "$want" ]] && m="$mode"; done < "$S/modes"
echo "\${m:-644}"`,
};

export interface Machine {
  dir: string;
  stub: string;
  paths: {
    etc: string;
    root: string;
    state: string;
    progress: string;
    status: string;
    log: string;
    secrets: string;
    ssh: string;
    hostCli: string;
    sysroot: string;
  };
  installer: string;
  /** Writes a stub answer file. */
  set(name: string, content: string): void;
  read(name: string): string;
  run(args?: string[]): Promise<{ status: number | null; stdout: string; stderr: string }>;
  /** Calls one function of the sourced installer (`AIOSON_INSTALL_LIB=1`). */
  call(script: string): Promise<{ status: number | null; stdout: string; stderr: string }>;
  writeSecrets(lines?: string[]): void;
  status(): Record<string, unknown> & { state: string; steps: { id: string; name: string; state: string; reason_code: string | null }[] };
  calls(): string;
  modeOf(path: string): string;
  launchArgs(extra?: string[]): string[];
}

export function bashPath(path: string): string {
  if (!WINDOWS) return path;
  return path.replace(/^([A-Za-z]):\\/, (_m, drive: string) => `/${drive.toLowerCase()}/`).replace(/\\/g, '/');
}

export async function newMachine(opts: { aptLockTimeout?: number } = {}): Promise<Machine> {
  const dir = mkdtempSync(join(tmpdir(), 'pdvb-vps-'));
  const stub = join(dir, 'stub');
  const bin = join(dir, 'bin');
  mkdirSync(stub);
  mkdirSync(bin);
  const shellEnv = join(dir, 'bash-env');
  if (WINDOWS) writeFileSync(shellEnv, "export PATH='" + bashPath(bin) + "':\"$PATH\"\n");
  const p = {
    etc: join(dir, 'etc/aioson-play-online'),
    root: join(dir, 'opt/aioson/play-online'),
    state: join(dir, 'var/lib/aioson-play-online'),
    progress: join(dir, 'var/lib/aioson-play-install/progress'),
    status: join(dir, 'var/lib/aioson-play-install/status.json'),
    log: join(dir, 'var/log/aioson-play-install.log'),
    secrets: join(dir, 'root/.aioson-play-install/secrets.env'),
    ssh: join(dir, 'root/.ssh'),
    hostCli: join(dir, 'usr/local/sbin/aioson-play-online'),
    sysroot: join(dir, 'sysroot'),
  };
  for (const folder of [dirname(p.secrets), dirname(p.hostCli), join(p.sysroot, 'etc'), join(p.sysroot, 'etc/systemd/system'), join(dir, 'etc/cron.d')]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(dir, 'os-release'), 'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nID=ubuntu\nVERSION_ID="24.04"\nVERSION_CODENAME=noble\n');
  writeFileSync(join(dir, 'meminfo'), 'MemTotal:        4012112 kB\nMemAvailable:    3500000 kB\n');
  writeFileSync(join(dir, 'passwd'), 'root:x:0:0:root:/root:/bin/bash\nubuntu:x:1000:1000::/home/ubuntu:/bin/bash\nnobody:x:65534:65534::/nonexistent:/usr/sbin/nologin\n');
  writeFileSync(join(dir, 'etc/cron.d/e2scrub_all'), '');

  const installer = join(dir, 'install.sh');
  writeFileSync(installer, await assembledInstaller(opts));

  const machine: Machine = {
    dir,
    stub,
    paths: p,
    installer,
    set: (name, content) => writeFileSync(join(stub, name), content),
    read: (name) => (existsSync(join(stub, name)) ? readFileSync(join(stub, name), 'utf8') : ''),
    run: (args = machine.launchArgs()) => run(['bash', bashPath(installer), ...args]),
    call: (script) => run(['bash', '-c', `AIOSON_INSTALL_LIB=1 source ${bashPath(installer)}; ${script}`]),
    writeSecrets: (lines) => {
      writeFileSync(p.secrets, `${(lines ?? [
        `PROVISION_TOKEN=${SECRETS.token}`,
        `PLAY_RESERVE_PASSWORD=${SECRETS.password}`,
        `PLAY_API_CREDENTIAL=${SECRETS.credential}`,
        `PLAY_PUBLIC_KEY=${SECRETS.key}`,
      ]).join('\n')}\n`);
      if (WINDOWS) {
        writeFileSync(join(stub, 'modes'), `${machine.read('modes')}${bashPath(p.secrets)}\t600\n`);
      } else {
        chmodSync(p.secrets, 0o600);
      }
    },
    status: () => JSON.parse(readFileSync(p.status, 'utf8')),
    calls: () => machine.read('calls.log'),
    modeOf: (path) => {
      if (!WINDOWS) {
        const out = spawnSync('stat', ['-c', '%a', path], { encoding: 'utf8' });
        return out.stdout.trim();
      }
      const rows = machine.read('modes').split('\n').filter(Boolean).map((row) => row.split('\t'));
      const target = bashPath(path);
      return rows.filter(([file]) => file === target || file!.startsWith(target + '.')).at(-1)?.[1] ?? '644';
    },
    launchArgs: (extra = []) => [
      '--driven-by-play',
      '--secrets-file', bashPath(p.secrets),
      '--status-file', bashPath(p.status),
      '--log-file', bashPath(p.log),
      ...extra,
    ],
  };

  const stubs = { ...STUBS, ...(WINDOWS ? WINDOWS_MODE_STUBS : {}) };
  for (const [name, body] of Object.entries(stubs)) {
    const file = join(bin, name);
    writeFileSync(file, `#!/usr/bin/env bash\nS='${bashPath(stub)}'\nprintf '%s\\t%s\\n' '${name}' "$*" >> "$S/calls.log"\n${body}\n`);
    chmodSync(file, 0o755);
  }

  machine.set('arch', 'x86_64\n');
  machine.set('disk-free-mb', '30000');
  machine.set('packages', `${BASE_PACKAGES.join('\n')}\n`);
  // The installer runs inside the unit systemd-run created, so it is always listed.
  machine.set('services', 'aioson-play-install\nssh\ncron\ndbus\nsystemd-journald\nsystemd-logind\nuser@0\n');
  machine.set('ports', 'tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\ntcp LISTEN 0 128 [::]:22 [::]:*\ntcp LISTEN 0 4096 127.0.0.53%lo:53 0.0.0.0:*\n');
  machine.set('provision-code', '201');
  machine.set('provision-body', '{"ok":true,"aioson_play_id":"play-1","owner_email":"dono@example.com"}');
  machine.set('status-code', '200');
  machine.set('status-body', '{"schema":1,"version":"1.5.0","update":null,"owner_user_id":"usr_42","disk":{"used_mb":1,"total_mb":2,"change_7d_mb":0},"memory":{"used_mb":1,"total_mb":2,"avg_7d_mb":1},"apps_running":0,"apps_total":0}');
  machine.set('expected-credential', SECRETS.credential);
  machine.writeSecrets();

  function run(command: string[]) {
    const env = {
      ...process.env,
      ...(WINDOWS ? { BASH_ENV: bashPath(shellEnv) } : {}),
      PATH: `${bin}${WINDOWS ? ';' : ':'}${process.env.PATH ?? ''}`,
      DK_ETC_DIR: bashPath(p.etc),
      DK_ROOT: bashPath(p.root),
      DK_STATE_DIR: bashPath(p.state),
      DK_PROGRESS_DIR: bashPath(p.progress),
      DK_OS_RELEASE: bashPath(join(dir, 'os-release')),
      DK_MEMINFO: bashPath(join(dir, 'meminfo')),
      DK_CRON_DIR: bashPath(join(dir, 'etc/cron.d')),
      DK_PASSWD_FILE: bashPath(join(dir, 'passwd')),
      DK_HOST_CLI: bashPath(p.hostCli),
      DK_SYSTEMD_DIR: bashPath(join(p.sysroot, 'etc/systemd/system')),
      DK_CADDY_RUN_DIR: bashPath(join(dir, 'run/aioson/caddy')),
      DK_SYSROOT: bashPath(p.sysroot),
      DK_HEALTH_TIMEOUT: '6',
      AIOSON_SSH_DIR: bashPath(p.ssh),
      AIOSON_ETC_DIR: bashPath(p.etc),
    };
    // Asynchronous on purpose: a run takes a minute on Windows, and a worker
    // blocked that long misses vitest's RPC ("Timeout calling onTaskUpdate").
    const [cmd, ...args] = command;
    return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(cmd!, args, { env });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), 180_000);
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
      child.on('close', (status) => {
        clearTimeout(timer);
        resolve({ status, stdout, stderr });
      });
    });
  }

  return machine;
}

export function stepStates(status: { steps: { id: string; state: string; reason_code: string | null }[] }) {
  return Object.fromEntries(status.steps.map((step) => [step.id, step.reason_code ? `${step.state}:${step.reason_code}` : step.state]));
}
