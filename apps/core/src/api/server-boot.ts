import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { ensureSystemSchedules } from '../background/system-tasks.js';
import { loadCliConfig } from '../cli/config.js';
import { buildCliServices } from '../cli/services-factory.js';
import { AppIsolationService } from '../app-runtime/migration-service.js';
import { METRICS_SAMPLE_INTERVAL_MS } from '../maintenance/metrics-history.js';
import { startApiServer } from './server.js';

// Entry executável da API interna — alvo do systemd unit e do boot local.
// `dist/api/server.js` apenas exporta `startApiServer`; este módulo faz o
// boot real: resolve o root, carrega o .env, monta os services de produção,
// sobe o Fastify em 127.0.0.1.
//
// play-vivo (CAP-pv-run-engine, CAP-pv-system-tasks): nenhum laço em memória
// sobe aqui. A retenção da auditoria, as revogações de IA e as tarefas de
// certificado são agendas do motor, disparadas pela batida do marca-passo.
// Antes de escutar: as agendas do sistema existem, as execuções que o core
// deixou rodando viram falha por interrupção (AC-pv-09) e o marcador `boot`
// explica o vão em volta do reinício. O supervisor dos workers assina o
// barramento do PM2 para a política de crash-loop e solta no desligamento.

// Precedência do root: AIOSON_PLAY_ONLINE_ROOT > path canônico Linux com .env
// presente > cwd com .env (dev local Windows/macOS sem env var).
function resolveRoot(): string | undefined {
  if (process.env.AIOSON_PLAY_ONLINE_ROOT) return process.env.AIOSON_PLAY_ONLINE_ROOT;
  const canonical = '/opt/aioson/play-online';
  if (existsSync(join(canonical, '.env'))) return canonical;
  if (existsSync(join(process.cwd(), '.env'))) return process.cwd();
  return undefined;
}

async function main(): Promise<void> {
  const config = loadCliConfig({ root: resolveRoot() });
  const { services, shutdown } = await buildCliServices(config);
  const { background } = services;
  // play-desktop-vps-bridge (D2, RULE-pdvb-18): on the Docker engine there is
  // no PM2 bus and no app-runtime broker to wait for; the apps reach the
  // engine from Phase 2 on.
  const dockerEngine = config.runtimeEngine === 'docker';

  await ensureSystemSchedules(services.prisma, { certificates: background.certificates });
  const recovered = await background.engine.recoverInterrupted();
  if (recovered.retried + recovered.failed > 0) {
    console.warn(
      `[server-boot] execuções interrompidas pelo reinício: ${recovered.retried} retentadas, ${recovered.failed} falharam`,
    );
  }
  await background.heartbeat.recordBootMarker();
  // bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-23): the panel's own server
  // with the version it reports, and the server jobs a restart cut off.
  await services.dbServers.boot().catch((err: unknown) => {
    console.warn(`[server-boot] database servers: ${err instanceof Error ? err.message : String(err)}`);
  });
  // Crash-loop of the declared workers (AC-pv-38): the PM2 bus feeds the policy.
  if (!dockerEngine) await services.workerSupervisor.watch();
  // play-desktop-vps-bridge (RULE-pdvb-21, BR-pdvb-23): the apps' containers
  // report their falls to the crash policy, and an operation this core was
  // running when it went down ends failed, releasing the VPS lock.
  const docker = services.playDesktop.docker;
  if (docker) {
    const orphaned = await docker.operations.recoverOrphans().catch((err: unknown) => {
      console.warn(`[server-boot] operations: ${err instanceof Error ? err.message : String(err)}`);
      return [] as string[];
    });
    if (orphaned.length > 0) console.warn(`[server-boot] operations cut by the restart closed failed: ${orphaned.join(', ')}`);
    docker.reconciler.watch();
  }

  const fastify = await startApiServer({
    services,
    sharedSecret: config.internalApiSecret,
    port: config.internalApiPort,
  });

  // AC-pdvb-21: one sample an hour keeps the 7-day history of the Play's
  // GET /status filled even when nobody asks for it.
  const sampler = dockerEngine
    ? setInterval(() => {
        void services.playDesktop.host.read()
          .then((current) => services.playDesktop.metrics.record(current))
          .catch((err: unknown) => console.warn(`[server-boot] metrics sample: ${err instanceof Error ? err.message : String(err)}`));
      }, METRICS_SAMPLE_INTERVAL_MS)
    : null;
  sampler?.unref();

  // Management liveness is independent of the execution barrier. Only trusted
  // metadata/file preparation can run while migration is pending.
  if (!dockerEngine) void (async () => {
    const isolation = new AppIsolationService(services);
    for (let attempt = 0; attempt < 30; attempt++) {
      const before = await isolation.status();
      if (before.reasons.some((reason) => ['runtime_unavailable', 'caddy_unavailable'].includes(reason))) { await delay(1000, undefined, { ref: false }); continue; }
      const status = await isolation.resume();
      if (!status.ready) { console.warn(`[server-boot] isolation blocked: ${status.reasons.join(',')}`); return; }
      const restored = await services.resurrect.resurrect({ actorUserId: 'system' });
      if (!restored.ok) console.warn(`[server-boot] ${restored.errorMessage}`);
      return;
    }
    console.warn('[server-boot] isolation preparation pending; use isolation status/resume');
  })().catch(() => console.warn('[server-boot] isolation preparation pending; use isolation status/resume'));

  let closing = false;
  const close = async (signal: string) => {
    if (closing) return;
    closing = true;
    fastify.log.info({ signal }, 'shutting down internal API');
    if (sampler) clearInterval(sampler);
    docker?.reconciler.close();
    // Stop taking beats first, then let the runs in flight close their row.
    await fastify.close();
    await background.engine.waitForIdle();
    await services.workerSupervisor.close();
    await services.audit.flush();
    await shutdown();
    process.exit(0);
  };
  process.once('SIGINT', () => void close('SIGINT'));
  process.once('SIGTERM', () => void close('SIGTERM'));
}

main().catch((err) => {
  console.error('[server-boot] fatal:', err);
  process.exit(1);
});
