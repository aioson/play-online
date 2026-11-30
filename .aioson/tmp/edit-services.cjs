const fs = require('fs');
const p = process.argv[2];
let raw = fs.readFileSync(p, 'utf8');
const crlf = raw.includes('\r\n');
let s = raw.replace(/\r\n/g, '\n');
const rep = (a, b) => { if (!s.includes(a)) { console.error('MISSING:', a.slice(0, 80)); process.exitCode = 1; return; } s = s.replace(a, b); };
rep(`function buildPlayDesktopServices(opts: BuildServicesOptions): PlayDesktopServices {
  const stateDir = opts.playStateDir ?? process.env['AIOSON_PLAY_STATE_DIR'] ?? '/var/lib/aioson-play-online';
  const manifestUrl = opts.releaseManifestUrl ?? process.env['PLAY_RELEASE_MANIFEST_URL'];
  return {
    metrics: new MetricsHistory({ file: join(stateDir, 'metrics', 'history.json') }),
    host: opts.hostMetrics ?? new ProcHostMetricsReader({ diskPath: opts.installRoot }),`,
`function buildPlayDesktopServices(
  opts: BuildServicesOptions,
  shared: { audit: AuditLogger; portAllocator: PortAllocator; dockerRunner: DockerCommandRunner },
): PlayDesktopServices {
  const stateDir = opts.playStateDir ?? process.env['AIOSON_PLAY_STATE_DIR'] ?? '/var/lib/aioson-play-online';
  const manifestUrl = opts.releaseManifestUrl ?? process.env['PLAY_RELEASE_MANIFEST_URL'];
  const host = opts.hostMetrics ?? new ProcHostMetricsReader({ diskPath: opts.installRoot });
  return {
    stateDir,
    docker: opts.runtimeEngine === 'docker' ? buildPlayDockerServices(opts, shared, stateDir, host) : null,
    metrics: new MetricsHistory({ file: join(stateDir, 'metrics', 'history.json') }),
    host,`);
rep(`/**
 * bancos-gerenciados (CAP-bgr-visao-servidor) — the server view over the`,
`/**
 * play-desktop-vps-bridge (CAP-pdvb-engine, CAP-pdvb-do-play-channel) — the
 * Docker engine of a VPS installed by the Play desktop: the apps' containers,
 * the reconciler of their crashes, the operation store and the "Do Play" channel.
 */
function buildPlayDockerServices(
  opts: BuildServicesOptions,
  shared: { audit: AuditLogger; portAllocator: PortAllocator; dockerRunner: DockerCommandRunner },
  stateDir: string,
  host: HostMetricsReader,
): PlayDockerServices {
  const reconciler = new DockerStateReconciler({ docker: shared.dockerRunner, prisma: opts.prisma, audit: shared.audit });
  const engine = new DockerAppEngine(shared.dockerRunner, { isCrashed: (slug) => reconciler.isCrashed(slug) });
  const operations = new OperationStore(join(stateDir, 'operations'));
  const channel = new PlayChannel({
    prisma: opts.prisma,
    audit: shared.audit,
    operations,
    engine,
    images: new AppImageBuilder(shared.dockerRunner),
    backing: new DockerBackingServices(shared.dockerRunner),
    scripts: new ContainerScriptRunner(shared.dockerRunner),
    ports: shared.portAllocator,
    host,
    installRoot: opts.installRoot,
    stateDir,
    clearCrash: (slug) => reconciler.clear(slug),
    // The port answering is the health; a status from /api/health is the app's call.
    probeHealth: async (port) => (await probeHealth(port, { timeoutMs: 30_000 })).lastStatus !== undefined,
  });
  const apps = new AppsView({ prisma: opts.prisma, engine, installRoot: opts.installRoot, stateDir });
  return { channel, apps, operations, reconciler };
}

/**
 * bancos-gerenciados (CAP-bgr-visao-servidor) — the server view over the`);
rep(`  /** Test override for the VPS disk and memory reader. */
  hostMetrics?: HostMetricsReader;`,
`  /** Test override for the VPS disk and memory reader. */
  hostMetrics?: HostMetricsReader;
  /** play-desktop-vps-bridge — \`AIOSON_RUNTIME_ENGINE\`: \`docker\` composes the Docker engine of the apps. */
  runtimeEngine?: 'pm2' | 'docker';`);
rep(`import type { PlayDesktopServices } from './routers/play-desktop.js';`,
`import type { PlayDesktopServices, PlayDockerServices } from './routers/play-desktop.js';
import { AppImageBuilder } from '../docker/app-image.js';
import { DockerBackingServices } from '../docker/app-backing-services.js';
import { DockerAppEngine } from '../docker/app-engine.js';
import { ContainerScriptRunner } from '../docker/container-script-runner.js';
import { DockerStateReconciler } from '../docker/state-reconciler.js';
import { probeHealth } from '../lifecycle/healthcheck.js';
import { OperationStore } from '../operations/operation-store.js';
import { AppsView } from '../play-channel/apps-view.js';
import { PlayChannel } from '../play-channel/publish.js';`);
fs.writeFileSync(p, crlf ? s.replace(/\n/g, '\r\n') : s);
