import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { loadCliConfig } from '../cli/config.js';
import { buildCliServices } from '../cli/services-factory.js';
import { startApiServer } from './server.js';

// Entry executável da API interna — alvo do systemd unit e do boot local.
// `dist/api/server.js` apenas exporta `startApiServer`; este módulo faz o
// boot real: resolve o root, carrega o .env, monta os services de produção,
// sobe o Fastify em 127.0.0.1 e liga o retention cron (BR-RC-09).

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

  const fastify = await startApiServer({
    services,
    sharedSecret: config.internalApiSecret,
    port: config.internalApiPort,
  });
  services.retentionCron.start();

  let closing = false;
  const close = async (signal: string) => {
    if (closing) return;
    closing = true;
    fastify.log.info({ signal }, 'shutting down internal API');
    services.retentionCron.stop();
    await services.audit.flush();
    await fastify.close();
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
