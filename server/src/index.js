import http from 'node:http';
import { config } from './config.js';
import { connectDB, disconnectDB } from './db.js';
import { createApp } from './app.js';
import { initSocket } from './socket.js';
import { startScheduler } from './services/scheduler.js';
import User from './models/User.js';
import { seed } from './seed/seed.js';

async function main() {
  const { isMemory } = await connectDB();
  if (isMemory && (await User.estimatedDocumentCount()) === 0) {
    console.log('[seed] Empty embedded database – loading demo data');
    await seed();
  }
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  const timer = startScheduler();
  server.listen(config.port, () => console.log(`[server] TeamFlow API running on http://localhost:${config.port}`));

  const shutdown = async () => {
    clearInterval(timer);
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[server] Failed to start', err);
  process.exit(1);
});
