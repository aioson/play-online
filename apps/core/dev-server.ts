import { PrismaClient } from '@prisma/client';
import { buildServices } from './src/api/services.js';
import { startApiServer } from './src/api/server.js';
import type { Pm2ClientLike } from './src/pm2-wrapper/client.js';

const prisma = new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL,
});

const noopPm2: Pm2ClientLike = {
  async connect() {},
  disconnect() {},
  async startEcosystem() {},
  async stop() {},
  async restart() {},
  async delete() {},
  async describe() { return null; },
  async list() { return []; },
};

const services = buildServices({
  prisma,
  pm2Client: noopPm2,
  installRoot: process.env.AIOSON_PLAY_ONLINE_ROOT || './.local-runtime',
  downloader: { async download() { return '/dev/null'; } },
  extractor: { async extract() {} },
});

const port = Number(process.env.INTERNAL_API_PORT) || 5181;
const secret = process.env.INTERNAL_API_SECRET || 'dev-secret-32-bytes-base64url00';

startApiServer({
  services,
  sharedSecret: secret,
  host: '127.0.0.1',
  port,
}).then((server) => {
  console.log(`\n  Core API running at http://127.0.0.1:${port}`);
  console.log(`  Health check:       http://127.0.0.1:${port}/health\n`);
}).catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
