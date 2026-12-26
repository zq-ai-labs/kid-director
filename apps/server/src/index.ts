import type { Server as HttpServer } from 'node:http';
import { serve } from '@hono/node-server';
import { DashScopeModelAdapter } from './adapters/dashscope.js';
import { MockModelAdapter } from './adapters/mock.js';
import type { ModelAdapter } from './adapters/types.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { KidDirectorDatabase } from './db/database.js';
import { LocalMediaStorage } from './services/storage.js';
import { ClassroomWsHub } from './ws/hub.js';

const config = loadConfig();
const db = new KidDirectorDatabase(config.dbPath);
db.ensureDemoSeed(config.retentionDays);

const cleaned = db.cleanupExpiredSessions();
if (cleaned > 0) {
  console.log(`[kid-director-server] T+${config.retentionDays} 清理过期课堂 ${cleaned} 场`);
}

const adapter: ModelAdapter =
  config.aiProvider === 'dashscope'
    ? new DashScopeModelAdapter({
        apiKey: config.dashscopeApiKey,
        baseUrl: config.dashscopeBaseUrl,
        llmModel: config.dashscopeLlmModel,
        imageModel: config.dashscopeImageModel,
        visionModel: config.dashscopeVisionModel,
        realtimeModel: config.dashscopeRealtimeModel,
      })
    : new MockModelAdapter();

const storage = new LocalMediaStorage(config.uploadsDir);
const wsHub = new ClassroomWsHub();
const app = createApp({ config, db, adapter, storage, wsHub });

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: '0.0.0.0',
  },
  (info) => {
    console.log(
      `[kid-director-server] listening on http://0.0.0.0:${info.port} (provider=${adapter.providerName}, db=${config.dbPath})`
    );
  }
) as HttpServer;

wsHub.attach(server);

// 每小时巡检一次 T+7 自动过期数据清理
const cleanupTimer = setInterval(() => {
  const count = db.cleanupExpiredSessions();
  if (count > 0) {
    console.log(`[kid-director-server] scheduled cleanup removed ${count} expired sessions`);
  }
}, 60 * 60 * 1000);

function shutdown() {
  clearInterval(cleanupTimer);
  wsHub.close();
  server.close();
  db.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
