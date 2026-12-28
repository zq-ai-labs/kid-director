import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AiProviderName } from '@kid-director/shared';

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
  aiProvider: AiProviderName;
  dashscopeApiKey: string;
  dashscopeBaseUrl: string;
  dashscopeLlmModel: string;
  dashscopeImageModel: string;
  dashscopeImageEditModel: string;
  dashscopeAsrModel: string;
  dashscopeTtsModel: string;
  dashscopeVisionModel: string;
  dashscopeRealtimeModel: string;
  dashscopeRealtimeVoice: string;
  dashscopeRealtimeUrl: string;
  sub2apiApiKey: string;
  sub2apiBaseUrl: string;
  sub2apiLlmModel: string;
  sub2apiImageModel: string;
  defaultMaxQuota: number;
  homeDailyLimitMinutes: number;
  homeDailyCostCapCents: number;
  rtVoiceAllowedOrigins: string[];
}

export function loadConfig(): ServerConfig {
  const rawDataDir = process.env.DATA_DIR?.trim() || './data';
  const dataDir = path.isAbsolute(rawDataDir) ? rawDataDir : path.resolve(repoRoot, rawDataDir);
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const requestedProvider = (process.env.AI_PROVIDER ?? 'mock').toLowerCase();
  const dashscopeApiKey = process.env.DASHSCOPE_API_KEY?.trim() ?? '';
  const sub2apiApiKey = process.env.SUB2API_API_KEY?.trim() ?? '';

  let aiProvider: AiProviderName = 'mock';
  if (requestedProvider === 'sub2api' && sub2apiApiKey.length > 0) {
    aiProvider = 'sub2api';
  } else if (requestedProvider === 'dashscope' && dashscopeApiKey.length > 0) {
    aiProvider = 'dashscope';
  }

  return {
    port: Number(process.env.PORT ?? 3001),
    webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    dataDir,
    uploadsDir,
    dbPath: path.join(dataDir, 'kid-director.db'),
    retentionDays: Math.max(1, Number(process.env.DATA_RETENTION_DAYS ?? 7)),
    aiProvider,
    dashscopeApiKey,
    dashscopeBaseUrl: process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    dashscopeLlmModel: process.env.DASHSCOPE_LLM_MODEL ?? 'qwen-plus',
    dashscopeImageModel: process.env.DASHSCOPE_IMAGE_MODEL ?? 'wanx2.1-t2i-turbo',
    dashscopeImageEditModel: process.env.DASHSCOPE_IMAGE_EDIT_MODEL ?? 'wanx2.1-imageedit',
    dashscopeAsrModel: process.env.DASHSCOPE_ASR_MODEL ?? 'paraformer-realtime-v2',
    dashscopeTtsModel: process.env.DASHSCOPE_TTS_MODEL ?? 'cosyvoice-v2',
    dashscopeVisionModel: process.env.DASHSCOPE_VISION_MODEL ?? 'qwen-vl-plus',
    // M0 实测：旧 qwen3-omni-flash-realtime 已失效；少儿模式默认禁 C3 上云，首选 qwen-audio-3.1-realtime-flash（省 ~12x Token）
    dashscopeRealtimeModel: (() => {
      const raw = (process.env.DASHSCOPE_REALTIME_MODEL ?? '').trim();
      if (!raw || raw === 'qwen3-omni-flash-realtime') return 'qwen-audio-3.1-realtime-flash';
      return raw;
    })(),
    dashscopeRealtimeVoice: process.env.DASHSCOPE_REALTIME_VOICE?.trim() || 'longpaopao_v3.6',
    dashscopeRealtimeUrl:
      process.env.DASHSCOPE_REALTIME_URL ?? 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
    sub2apiApiKey,
    sub2apiBaseUrl: (process.env.SUB2API_BASE_URL ?? 'http://127.0.0.1:8320/v1').replace(/\/+$/, ''),
    sub2apiLlmModel: process.env.SUB2API_LLM_MODEL ?? 'deepseek-v4.1-flash-1017',
    sub2apiImageModel: process.env.SUB2API_IMAGE_MODEL?.trim() ?? '',
    defaultMaxQuota: Math.max(1, Number(process.env.DEFAULT_MAX_QUOTA_PER_SEAT ?? 6)),
    homeDailyLimitMinutes: Math.max(5, Number(process.env.HOME_DAILY_LIMIT_MINUTES ?? 30)),
    homeDailyCostCapCents: Math.max(
      100,
      Math.round(Number(process.env.HOME_DAILY_COST_CAP_CNY ?? 5) * 100)
    ),
    rtVoiceAllowedOrigins: (process.env.RT_VOICE_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}
