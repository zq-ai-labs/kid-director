import type { Server as HttpServer } from 'node:http';
import { serve } from '@hono/node-server';
import { DashScopeModelAdapter } from './adapters/dashscope.js';
import { MockModelAdapter } from './adapters/mock.js';
import { Sub2ApiModelAdapter } from './adapters/sub2api.js';
import type { ModelAdapter } from './adapters/types.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { KidDirectorDatabase } from './db/database.js';
import { ParentAuthTokenStore } from './home/parent-auth.js';
import { HomeToolEngine } from './home/tool-engine.js';
import { HomeRealtimeGateway } from './home/ws-gateway.js';
import { RtVoiceCoordinator } from './rt-voice/coordinator.js';
import { RtVoiceWsTransport } from './rt-voice/ws-transport.js';
import { LocalMediaStorage } from './services/storage.js';
import { ClassroomWsHub } from './ws/hub.js';

const config = loadConfig();
const storage = new LocalMediaStorage(config.uploadsDir);
const db = new KidDirectorDatabase(config.dbPath);
db.ensureDemoSeed(config.retentionDays);

const cleaned = db.cleanupExpiredSessions((url) => storage.deleteByUrl(url));
if (cleaned > 0) {
  console.log(`[kid-director-server] T+${config.retentionDays} 清理过期课堂 ${cleaned} 场`);
}

const adapter: ModelAdapter =
  config.aiProvider === 'sub2api'
    ? new Sub2ApiModelAdapter({
        apiKey: config.sub2apiApiKey,
        baseUrl: config.sub2apiBaseUrl,
        llmModel: config.sub2apiLlmModel,
        imageModel: config.sub2apiImageModel || undefined,
        saveDataUrl: (dataUrl, prefix) => ({
          publicUrl: storage.saveDataUrl(dataUrl, 'image', prefix).url,
        }),
      })
    : config.aiProvider === 'dashscope'
      ? new DashScopeModelAdapter({
          apiKey: config.dashscopeApiKey,
          baseUrl: config.dashscopeBaseUrl,
          llmModel: config.dashscopeLlmModel,
          imageModel: config.dashscopeImageModel,
          imageEditModel: config.dashscopeImageEditModel,
          asrModel: config.dashscopeAsrModel,
          ttsModel: config.dashscopeTtsModel,
          visionModel: config.dashscopeVisionModel,
          realtimeModel: config.dashscopeRealtimeModel,
        })
      : new MockModelAdapter();

const wsHub = new ClassroomWsHub();
const parentAuth = new ParentAuthTokenStore();
const homeToolEngine = new HomeToolEngine(db, adapter);
const homeGateway = new HomeRealtimeGateway(config, db, homeToolEngine, adapter);
const rtVoiceCoordinator = new RtVoiceCoordinator(config, db, adapter, storage, homeToolEngine);
const rtVoiceWs = new RtVoiceWsTransport(rtVoiceCoordinator);

const app = createApp({
  config,
  db,
  adapter,
  storage,
  wsHub,
  homeToolEngine,
  homeGateway,
  parentAuth,
  rtVoiceCoordinator,
});

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: '0.0.0.0',
  },
  (info) => {
    const rtSummary = rtVoiceCoordinator.getHealthSummary();
    console.log(
      `[kid-director-server] listening on http://0.0.0.0:${info.port} (provider=${adapter.providerName}, llm=${adapter.llmModel}, rtVoiceV2=${rtSummary.activeEngine}:${rtSummary.realtimeModel}, ws=/ws & /ws/home & /api/rt-voice/v1/stream/rt, db=${config.dbPath})`
    );
  }
) as HttpServer;

// 统一 Upgrade 分发：支持 Product A (/ws)、Product B (/ws/home) 与 V2 流式语音 (/api/rt-voice/v1/stream/rt)
server.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (pathname === '/ws') {
    wsHub.handleUpgrade(req, socket, head);
  } else if (pathname === '/ws/home') {
    homeGateway.handleUpgrade(req, socket, head);
  } else if (pathname === '/api/rt-voice/v1/stream/rt') {
    rtVoiceWs.handleUpgrade(req, socket, head);
  } else {
    socket.destroy();
  }
});

// 每小时巡检一次 T+7 自动过期数据清理
const cleanupTimer = setInterval(() => {
  const count = db.cleanupExpiredSessions((url) => storage.deleteByUrl(url));
  if (count > 0) {
    console.log(`[kid-director-server] scheduled cleanup removed ${count} expired sessions`);
  }
}, 60 * 60 * 1000);

function shutdown() {
  clearInterval(cleanupTimer);
  wsHub.close();
  homeGateway.close();
  rtVoiceWs.close();
  rtVoiceCoordinator.closeAll();
  server.close();
  db.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
