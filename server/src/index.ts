import http from 'node:http';
import { createApp } from './app.js';
import { env } from './env.js';
import { prisma } from './lib/prisma.js';
import { getSettings } from './lib/settings.js';
import { getGateway } from './lib/razorpay.js';
import { initSocket } from './lib/sockets.js';
import { cloudinaryConfigured } from './env.js';

async function main() {
  await prisma.$connect();
  // Order numbers use a PostgreSQL sequence. Migrations create it too; this keeps
  // older databases and fresh dev databases working without a manual step.
  await prisma.$executeRawUnsafe('CREATE SEQUENCE IF NOT EXISTS "order_number_seq" START WITH 1000');
  const settings = await getSettings();
  const gateway = getGateway(settings);

  const app = createApp();
  const server = http.createServer(app);
  const io = initSocket(server);

  const host = process.env.HOST || (env.isProd ? '0.0.0.0' : '127.0.0.1');
  server.listen(env.port, host, () => {
    console.log(`[api] Brew Haven API listening on http://${host}:${env.port}`);
    console.log(`[api] Payment mode: ${gateway.mode}${env.isProd ? '' : ' (non-production)'}`);
    console.log(`[api] Image storage: ${cloudinaryConfigured ? 'Cloudinary' : 'local uploads folder'}`);
    console.log(`[api] Public app URL for QR: ${env.publicAppUrl || settings.publicBaseUrl || 'derived from request'}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] ${signal} received, shutting down...`);
    io.close();
    server.close(async () => {
      await prisma.$disconnect().catch(() => undefined);
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (error) => {
  console.error('[api] Failed to start:', error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
