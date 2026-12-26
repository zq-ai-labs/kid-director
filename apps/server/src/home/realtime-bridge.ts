import { WebSocket } from 'ws';
import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  sanitizeFeynmanResponse,
} from '@kid-director/shared';

export interface RealtimeBridgeCallbacks {
  onStatus: (status: { upstreamConnected: boolean; reconnecting: boolean; attempt: number; detail: string }) => void;
  onTextDone: (text: string) => void;
  onAudioDelta: (pcm16Base64: string) => void;
  onToolCall: (toolName: string, args: Record<string, unknown>) => void;
}

/** 白名单 4 项安全工具的 Realtime Function Schema（绝不注册任何 Shell/文件/CLI 工具） */
const HOME_WHITELIST_TOOL_SCHEMAS = [
  {
    type: 'function',
    name: 'create_or_revise_artwork',
    description: '在儿童正向安全画风约束下，按孩子描述或纸面草图异步生成或定向修改插画作品。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '孩子的创意描述与具体修改意见' },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function',
    name: 'generate_sandbox_webapp',
    description: '生成纯静态无外网请求的少儿互动小网页（如猜灯谜、单词闯关）在安全 iframe 沙箱试玩。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '互动小网页的玩法与防作弊线索规则' },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function',
    name: 'feynman_quiz_board',
    description: '更新费曼反讲白板（画线段图或分步追问卡），严禁直接输出作业最终答案。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '孩子的解题复述或题目描述' },
      },
      required: ['prompt'],
    },
  },
  {
    type: 'function',
    name: 'publish_to_growth_archive',
    description: '经孩子确认后将本次居家作品写入跨期个人成长档案。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '作品标题与复盘摘要' },
      },
      required: ['prompt'],
    },
  },
] as const;

/**
 * DashScope Qwen Omni Realtime 服务端安全代理桥接器
 * - 借鉴 qwen-live-harness 的 recovering-session 断线指数退避重连机制
 * - API Key 严格留在服务端内存与请求头，绝不暴露给浏览器
 * - 音视频帧仅内存透传，零落盘
 */
export class QwenOmniRealtimeBridge {
  private upstream: WebSocket | null = null;
  private disposed = false;
  private attempt = 0;
  private readonly maxAttempts = 3;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly cfg: {
      apiKey: string;
      realtimeUrl: string;
      model: string;
      interestContext: string[];
    },
    private readonly callbacks: RealtimeBridgeCallbacks
  ) {}

  get isConnected(): boolean {
    return this.upstream?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    if (this.disposed || !this.cfg.apiKey) return;
    this.attempt += 1;

    const endpoint = `${this.cfg.realtimeUrl}?model=${encodeURIComponent(this.cfg.model)}`;
    this.callbacks.onStatus({
      upstreamConnected: false,
      reconnecting: this.attempt > 1,
      attempt: this.attempt,
      detail: `正在连接 Qwen Omni Realtime (${this.cfg.model})...`,
    });

    const ws = new WebSocket(endpoint, {
      headers: {
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
    });
    this.upstream = ws;

    ws.on('open', () => {
      this.attempt = 0;
      const memoryHint =
        this.cfg.interestContext.length > 0
          ? `\n孩子已公开的正向兴趣偏好（可供温和呼应，勿泄露隐私）：${this.cfg.interestContext.join('；')}`
          : '';

      // 强制注入少儿费曼导师系统指令 + 仅 4 项白名单安全工具
      this.sendJson({
        type: 'session.update',
        session: {
          modalities: ['text', 'audio'],
          instructions: `${FEYNMAN_MENTOR_SYSTEM_PROMPT}${memoryHint}`,
          tools: HOME_WHITELIST_TOOL_SCHEMAS,
          turn_detection: { type: 'server_vad' },
        },
      });

      this.callbacks.onStatus({
        upstreamConnected: true,
        reconnecting: false,
        attempt: 0,
        detail: `Qwen Omni Realtime 实时全双工已连接（白名单 4 工具已锁定）`,
      });
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        const type = String(msg.type ?? '');

        if (type === 'response.audio.delta' && typeof msg.delta === 'string') {
          this.callbacks.onAudioDelta(msg.delta);
        } else if (
          (type === 'response.audio_transcript.done' || type === 'response.text.done') &&
          typeof (msg.transcript ?? msg.text) === 'string'
        ) {
          const text = sanitizeFeynmanResponse(String(msg.transcript ?? msg.text));
          this.callbacks.onTextDone(text);
        } else if (type === 'response.function_call_arguments.done') {
          const toolName = String(msg.name ?? '');
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(String(msg.arguments ?? '{}')) as Record<string, unknown>;
          } catch {
            args = { prompt: String(msg.arguments ?? '') };
          }
          this.callbacks.onToolCall(toolName, args);
        }
      } catch {
        // 忽略非标准帧
      }
    });

    ws.on('close', () => {
      this.upstream = null;
      if (this.disposed) return;

      if (this.attempt < this.maxAttempts) {
        const backoffMs = Math.min(8000, 1000 * 2 ** (this.attempt - 1));
        this.callbacks.onStatus({
          upstreamConnected: false,
          reconnecting: true,
          attempt: this.attempt,
          detail: `实时通道断开，${backoffMs / 1000}s 后自动重连（第 ${this.attempt}/${this.maxAttempts} 次）`,
        });
        this.reconnectTimer = setTimeout(() => this.connect(), backoffMs);
      } else {
        this.callbacks.onStatus({
          upstreamConnected: false,
          reconnecting: false,
          attempt: this.attempt,
          detail: '上游实时通道暂不可达，已平滑降级至本地安全伴学引擎',
        });
      }
    });

    ws.on('error', () => {
      ws.close();
    });
  }

  sendAudioChunk(pcm16Base64: string): boolean {
    return this.sendJson({
      type: 'input_audio_buffer.append',
      audio: pcm16Base64,
    });
  }

  /** 转发书桌摄像头低频 JPEG 帧（纯内存，零落盘） */
  sendSketchFrame(jpegBase64: string): boolean {
    const clean = jpegBase64.replace(/^data:image\/[^;]+;base64,/, '');
    return this.sendJson({
      type: 'input_image_buffer.append',
      image: clean,
    });
  }

  sendUserText(text: string): boolean {
    const ok1 = this.sendJson({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text }],
      },
    });
    const ok2 = this.sendJson({ type: 'response.create' });
    return ok1 && ok2;
  }

  cancelResponse(): boolean {
    return this.sendJson({ type: 'response.cancel' });
  }

  close(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.upstream?.close();
    this.upstream = null;
  }

  private sendJson(payload: Record<string, unknown>): boolean {
    if (this.upstream?.readyState !== WebSocket.OPEN) return false;
    this.upstream.send(JSON.stringify(payload));
    return true;
  }
}
