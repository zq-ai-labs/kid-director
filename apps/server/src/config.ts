import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

// 优先尝试加载根目录或 server 目录下的 .env（Node 22.13+/24 原生支持）
for (const envPath of [path.join(repoRoot, '.env'), path.resolve(__dirname, '../.env')]) {
  if (fs.existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
      break;
    } catch {
      // 忽略无效或已被环境覆盖的 .env
    }
  }
}

export interface ServerConfig {
  port: number;
  webOrigin: string;
  dataDir: string;
  uploadsDir: string;
  dbPath: string;
  retentionDays: number;
  aiProvider: 'mock' | 'dashscope';
  dashscopeApiKey: string;
  dashscopeBaseUrl: string;
  dashscopeLlmModel: string;
  dashscopeImageModel: string;
  dashscopeImageEditModel: string;
  dashscopeAsrModel: string;
  dashscopeTtsModel: string;
  dashscopeVisionModel: string;
  dashscopeRealtimeModel: string;
  dashscopeRealtimeUrl: string;
  defaultMaxQuota: number;
  homeDailyLimitMinutes: number;
  homeDailyCostCapCents: number;
}

export function loadConfig(): ServerConfig {
  const rawDataDir = process.env.DATA_DIR?.trim() || './data';
  const dataDir = path.isAbsolute(rawDataDir) ? rawDataDir : path.resolve(repoRoot, rawDataDir);
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const requestedProvider = (process.env.AI_PROVIDER ?? 'mock').toLowerCase();
  const apiKey = process.env.DASHSCOPE_API_KEY?.trim() ?? '';
  const aiProvider: 'mock' | 'dashscope' =
    requestedProvider === 'dashscope' && apiKey.length > 0 ? 'dashscope' : 'mock';

  return {
    port: Number(process.env.PORT ?? 3001),
    webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    dataDir,
    uploadsDir,
    dbPath: path.join(dataDir, 'kid-director.db'),
    retentionDays: Math.max(1, Number(process.env.DATA_RETENTION_DAYS ?? 7)),
    aiProvider,
    dashscopeApiKey: apiKey,
    dashscopeBaseUrl: process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    dashscopeLlmModel: process.env.DASHSCOPE_LLM_MODEL ?? 'qwen-plus',
    dashscopeImageModel: process.env.DASHSCOPE_IMAGE_MODEL ?? 'wanx2.1-t2i-turbo',
    dashscopeImageEditModel: process.env.DASHSCOPE_IMAGE_EDIT_MODEL ?? 'wanx2.1-imageedit',
    dashscopeAsrModel: process.env.DASHSCOPE_ASR_MODEL ?? 'paraformer-realtime-v2',
    dashscopeTtsModel: process.env.DASHSCOPE_TTS_MODEL ?? 'cosyvoice-v2',
    dashscopeVisionModel: process.env.DASHSCOPE_VISION_MODEL ?? 'qwen-vl-plus',
    dashscopeRealtimeModel: process.env.DASHSCOPE_REALTIME_MODEL ?? 'qwen3-omni-flash-realtime',
    dashscopeRealtimeUrl:
      process.env.DASHSCOPE_REALTIME_URL ?? 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
    defaultMaxQuota: Math.max(1, Number(process.env.DEFAULT_MAX_QUOTA_PER_SEAT ?? 6)),
    homeDailyLimitMinutes: Math.max(5, Number(process.env.HOME_DAILY_LIMIT_MINUTES ?? 30)),
    homeDailyCostCapCents: Math.max(
      100,
      Math.round(Number(process.env.HOME_DAILY_COST_CAP_CNY ?? 5) * 100)
    ),
  };
}
