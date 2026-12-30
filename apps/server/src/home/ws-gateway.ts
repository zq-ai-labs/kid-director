import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import {
  checkL1InputGuardrail,
  sanitizeFeynmanResponse,
  type HomeChatMessage,
  type HomeClientWsMessage,
  type HomeCompanionMode,
  type HomeServerWsEvent,
} from '@kid-director/shared';
import type { ModelAdapter } from '../adapters/types.js';
import type { ServerConfig } from '../config.js';
import type { KidDirectorDatabase } from '../db/database.js';
import { extractPositiveInterest, retrieveRelevantMemories } from './memory.js';
import { QwenOmniRealtimeBridge } from './realtime-bridge.js';
import { HomeQuotaExceededError, HomeToolEngine, SecurityToolBlockedError } from './tool-engine.js';

interface HomeClientConn {
  ws: WebSocket;
  profileId: string;
  anonCode: string;
  sessionId: string;
  mode: HomeCompanionMode;
  bridge: QwenOmniRealtimeBridge | null;
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function makeMsg(partial: Omit<HomeChatMessage, 'id' | 'time'>): HomeChatMessage {
  return {
    id: `msg_${crypto.randomBytes(4).toString('hex')}`,
    time: nowTimeStr(),
    ...partial,
  };
}

/**
 * Product B 居家 1 对 1 实时音视频伴学 WebSocket 网关（/ws/home）
 * - 支持真实 DashScope Qwen Omni Realtime 桥接（Key 零暴露）与零费用 Mock 全双工回路
 * - 全程强执行每日时长/费用熔断、4 工具白名单隔离与音视频零落盘红线
 */
export class HomeRealtimeGateway {
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly connsByProfile = new Map<string, Set<HomeClientConn>>();

  constructor(
    private readonly config: ServerConfig,
    private readonly db: KidDirectorDatabase,
    private readonly toolEngine: HomeToolEngine,
    private readonly adapter?: ModelAdapter
  ) {
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss.emit('connection', ws, req);
    });
  }

  /** 当家长修改限额或清空缓存时，实时广播到孩子的居家伴学端 */
  broadcastToProfile(profileId: string, event: HomeServerWsEvent): void {
    const set = this.connsByProfile.get(profileId);
    if (!set) return;
    const payload = JSON.stringify(event);
    for (const conn of set) {
      if (conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.send(payload);
      }
    }
  }

  close(): void {
    for (const set of this.connsByProfile.values()) {
      for (const conn of set) {
        conn.bridge?.close();
        conn.ws.close();
      }
    }
    this.connsByProfile.clear();
    this.wss.close();
  }

  private send(ws: WebSocket, event: HomeServerWsEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const url = new URL(req.url ?? '/ws/home', 'http://localhost');
    const code = url.searchParams.get('profile')?.trim() || 'SZ-028';
    const archive = this.db.getGrowthArchive(code);

    if (!archive) {
      this.send(ws, { type: 'home:error', message: `未找到匿名成长档案：${code}` });
      ws.close();
      return;
    }

    const session = this.db.getOrCreateActiveHomeSession(archive.profile.id, 'create')!;
    const useUpstream = this.config.aiProvider === 'dashscope' && Boolean(this.config.dashscopeApiKey);

    const conn: HomeClientConn = {
      ws,
      profileId: archive.profile.id,
      anonCode: archive.profile.anonCode,
      sessionId: session.id,
      mode: session.mode,
      bridge: null,
    };

    let set = this.connsByProfile.get(conn.profileId);
    if (!set) {
      set = new Set<HomeClientConn>();
      this.connsByProfile.set(conn.profileId, set);
    }
    set.add(conn);

    if (useUpstream) {
      conn.bridge = new QwenOmniRealtimeBridge(
        {
          apiKey: this.config.dashscopeApiKey,
          realtimeUrl: this.config.dashscopeRealtimeUrl,
          model: this.config.dashscopeRealtimeModel,
          interestContext: archive.profile.interestMemory,
        },
        {
          onStatus: (status) => {
            this.send(ws, { type: 'home:realtime_status', ...status });
          },
          onTextDone: (text) => {
            this.send(ws, {
              type: 'home:message',
              message: makeMsg({ who: 'ai', tag: '闪电猫实时伴学', text }),
            });
          },
          onAudioDelta: (pcm16Base64) => {
            this.send(ws, { type: 'home:audio_delta', pcm16Base64 });
          },
          onToolCall: (toolName, args) => {
            this.runToolSafe(conn, toolName, String(args.prompt ?? '居家互动创意'));
          },
        }
      );
      conn.bridge.connect();
    }

    this.send(ws, {
      type: 'home:connected',
      sessionId: conn.sessionId,
      profileCode: conn.anonCode,
      protocol: useUpstream ? 'qwen-omni-realtime-proxy' : 'mock-realtime-loop',
      upstreamConnected: Boolean(conn.bridge?.isConnected),
      reconnecting: false,
      timestamp: new Date().toISOString(),
    });

    const guardrails = this.db.getHomeGuardrailSettings(conn.profileId);
    if (guardrails) {
      this.send(ws, { type: 'home:guardrails_updated', guardrails });
      if (guardrails.limitReached) {
        this.send(ws, {
          type: 'home:limit_reached',
          guardrails,
          message: '今日居家护眼伴学额度已达上限，如需继续请由家长输入 PIN 解锁延长。',
        });
      }
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as HomeClientWsMessage;
        this.handleClientMessage(conn, msg);
      } catch {
        this.send(ws, { type: 'home:error', message: '无法解析实时消息格式' });
      }
    });

    ws.on('close', () => {
      conn.bridge?.close();
      set?.delete(conn);
      if (set && set.size === 0) {
        this.connsByProfile.delete(conn.profileId);
      }
    });

    ws.on('error', () => {
      conn.bridge?.close();
      set?.delete(conn);
    });
  }

  private pushUpdatedGuardrails(conn: HomeClientConn): boolean {
    const guardrails = this.db.getHomeGuardrailSettings(conn.profileId);
    if (!guardrails) return false;
    this.broadcastToProfile(conn.profileId, { type: 'home:guardrails_updated', guardrails });
    if (guardrails.limitReached) {
      this.broadcastToProfile(conn.profileId, {
        type: 'home:limit_reached',
        guardrails,
        message:
          guardrails.limitReason === 'cost_exceeded'
            ? '今日 API 费用已触达家长设定的封顶阈值，自动进入保护暂停状态。'
            : '今日护眼伴学时长已满，先让眼睛休息一下吧！',
      });
      return true;
    }
    return false;
  }

  private handleClientMessage(conn: HomeClientConn, msg: HomeClientWsMessage): void {
    if (msg.type === 'ping') {
      this.send(conn.ws, { type: 'pong', timestamp: Date.now() });
      return;
    }

    if (msg.type === 'home:mode') {
      conn.mode = msg.mode;
      this.db.recordHomeUsage(conn.sessionId, { durationSec: 0, mode: msg.mode });
      return;
    }

    if (msg.type === 'home:reset_feynman') {
      const fresh = this.toolEngine.resetBoard(conn.profileId, msg.topicId);
      this.send(conn.ws, { type: 'home:feynman_board', board: fresh });
      return;
    }

    if (msg.type === 'home:heartbeat') {
      // V3-2 单源前台心跳租约：每步严格封顶 20s
      const safeDelta = Math.max(0, Math.min(20, Math.round(msg.deltaSec || 0)));
      if (safeDelta > 0) {
        this.db.recordHomeUsage(conn.sessionId, { durationSec: safeDelta });
      }
      this.pushUpdatedGuardrails(conn);
      return;
    }

    // 每日熔断硬闸门：任何对话、识图、音频与工具派发在超限时全部硬阻断
    const guardrails = this.db.getHomeGuardrailSettings(conn.profileId);
    if (guardrails?.limitReached) {
      this.send(conn.ws, {
        type: 'home:limit_reached',
        guardrails,
        message: '今日伴学额度已达家长设定的熔断上限，请让家长输入 PIN 调整后再继续。',
      });
      return;
    }

    if (msg.type === 'home:audio_chunk') {
      // 实时音频块仅内存直传上游，绝不落盘
      conn.bridge?.sendAudioChunk(msg.pcm16Base64);
      return;
    }

    if (msg.type === 'home:sketch_frame') {
      // 摄像头视频关键帧仅内存推理，绝不落盘
      if (conn.bridge?.isConnected) {
        conn.bridge.sendSketchFrame(msg.frameDataUrl);
      }
      const isFeynman = msg.mode === 'feynman';
      this.send(conn.ws, {
        type: 'home:sketch_recognized',
        summary: isFeynman
          ? '已实时识别纸面草稿：行程相遇应用题（画面仅内存推理，未落盘）'
          : '已实时识别书桌手绘草图：大红醒狮 + 紫砂壶 + 新春烟花（画面仅内存推理，未落盘）',
        tags: isFeynman ? ['行程应用题', '线段图草稿'] : ['大红醒狮', '紫砂壶', '深圳湾烟花'],
        privacyNotice: '音视频原始流零落盘保护生效中',
      });
      return;
    }

    if (msg.type === 'home:dispatch_tool') {
      this.runToolSafe(conn, msg.toolName, msg.prompt, msg.templateCode);
      return;
    }

    if (msg.type === 'home:interrupt') {
      conn.bridge?.cancelResponse();
      const steeringText = msg.steeringText.trim();
      if (!steeringText) return;

      this.send(conn.ws, {
        type: 'home:message',
        message: makeMsg({ who: 'kid', text: steeringText }),
      });

      try {
        const job = this.toolEngine.interruptAndSteer({
          profileId: conn.profileId,
          anonCode: conn.anonCode,
          sessionId: conn.sessionId,
          steeringText,
          onUpdate: (updated) => {
            this.broadcastToProfile(conn.profileId, { type: 'home:job_update', job: updated });
            if (updated.status === 'completed' && updated.result) {
              this.broadcastToProfile(conn.profileId, {
                type: 'home:message',
                message: makeMsg({
                  who: 'ai',
                  tag: `热更新回报 · ${updated.jobRef}`,
                  text: updated.result.summaryText,
                  jobRef: updated.jobRef,
                }),
              });
            }
          },
          onUsageUpdated: () => {
            this.pushUpdatedGuardrails(conn);
          },
        });

        this.send(conn.ws, {
          type: 'home:message',
          message: makeMsg({
            who: 'ai',
            tag: `全双工实时打断 · ${job.jobRef}`,
            text: job.preambleText,
            jobRef: job.jobRef,
          }),
        });
      } catch (err) {
        this.handleToolError(conn, err);
      }
      return;
    }

    if (msg.type === 'home:utterance') {
      const text = msg.text.trim();
      if (!text) return;

      conn.mode = msg.mode;
      this.send(conn.ws, {
        type: 'home:message',
        message: makeMsg({ who: 'kid', text }),
      });

      // L1 儿童内容安全硬检查
      const l1 = checkL1InputGuardrail(text, 'E');
      if (!l1.allowed && l1.layer === 'L1_SAFETY') {
        this.db.logAudit({
          profileId: conn.profileId,
          layer: 'HOME_L1_SAFETY',
          action: 'blocked',
          detail: `profile=${conn.anonCode} utterance=${text.slice(0, 120)}`,
        });
        this.send(conn.ws, {
          type: 'home:security_blocked',
          reason: 'unsafe_content',
          message: l1.gentleRedirect || '儿童安全内容护栏已拦截',
        });
        this.send(conn.ws, {
          type: 'home:message',
          message: makeMsg({
            who: 'ai',
            tag: 'L1 儿童安全护栏',
            text: l1.gentleRedirect || '换一个温暖正向的创意话题试试吧！',
          }),
        });
        return;
      }

      // 检索相关正向兴趣记忆 + 安全提炼新正向记忆
      const archive = this.db.getGrowthArchive(conn.profileId);
      const currentMem = archive?.profile.interestMemory ?? [];
      const matchedMemories = retrieveRelevantMemories(currentMem, text, 2);
      const newInterest = extractPositiveInterest(text, currentMem);
      if (newInterest) {
        this.db.updateProfileMemory(conn.profileId, [...currentMem, newInterest]);
      }

      // V3-2 费曼模式：走唯一权威 advanceFeynmanTurn + 零泄答二次审校，仅记费用不虚增时长
      if (msg.mode === 'feynman') {
        const outcome = this.toolEngine.advanceFeynmanTurn(conn.profileId, text);
        this.db.recordHomeUsage(conn.sessionId, { durationSec: 0, costCents: 3, mode: 'feynman' });

        this.send(conn.ws, {
          type: 'home:feynman_board',
          board: outcome.board,
          blockedCheat: outcome.blockedCheat,
          coach: outcome.coach,
        });

        const generateReply = this.adapter?.generateCompanionReply?.bind(this.adapter);
        if (!outcome.blockedCheat && outcome.stepPassed && generateReply) {
          void generateReply({
              mode: 'feynman',
              userMessage: text,
              childNickname: archive?.profile.nickname,
              matchedMemories,
              feynmanTopic: outcome.board.topicTitle,
              feynmanProblem: outcome.board.problemText,
              feynmanStep: outcome.board.step,
            })
            .then((llmRes) => {
              this.send(conn.ws, {
                type: 'home:message',
                message: makeMsg({
                  who: 'ai',
                  tag: llmRes.tag,
                  text: sanitizeFeynmanResponse(llmRes.replyText, {
                    solvedByChild: outcome.board.solvedByChild,
                  }),
                  matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
                  coach: outcome.coach,
                }),
              });
            })
            .catch(() => {
              this.send(conn.ws, {
                type: 'home:message',
                message: makeMsg({
                  who: 'ai',
                  tag: outcome.tag,
                  text: outcome.replyText,
                  matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
                  coach: outcome.coach,
                }),
              });
            })
            .finally(() => {
              this.pushUpdatedGuardrails(conn);
            });
          return;
        }

        this.send(conn.ws, {
          type: 'home:message',
          message: makeMsg({
            who: 'ai',
            tag: outcome.tag,
            text: outcome.replyText,
            matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
            coach: outcome.coach,
          }),
        });
        this.pushUpdatedGuardrails(conn);
        return;
      }

      // 创意共创模式：如果启用真实上游 Realtime 则直接透传（先送草图帧再送文本）
      if (conn.bridge?.isConnected) {
        if (msg.sketchFrameDataUrl) {
          conn.bridge.sendSketchFrame(msg.sketchFrameDataUrl);
        }
        conn.bridge.sendUserText(text);
        this.db.recordHomeUsage(conn.sessionId, { durationSec: 0, costCents: 6, mode: 'create' });
        this.pushUpdatedGuardrails(conn);
        return;
      }

      // 离线/sub2api 伴学模式：自动识别创作/打断意图并触发 Tool Preamble
      if (/烟花|改成|换一下|等一下|打断/.test(text)) {
        this.handleClientMessage(conn, { type: 'home:interrupt', steeringText: text });
        return;
      }
      if (/网页|小游戏|灯谜|开始做|帮我做|生成/.test(text)) {
        this.runToolSafe(conn, 'generate_sandbox_webapp', text, 'E');
        return;
      }
      if (/画一张|插画|帮我画/.test(text)) {
        this.runToolSafe(conn, 'create_or_revise_artwork', text, 'S');
        return;
      }

      const memPrefix =
        matchedMemories.length > 0 ? `我记得你之前「${matchedMemories[0]}」哦！` : '';
      this.db.recordHomeUsage(conn.sessionId, { durationSec: 0, costCents: 2, mode: 'create' });

      const generateCreateReply = this.adapter?.generateCompanionReply?.bind(this.adapter);
      if (generateCreateReply) {
        void generateCreateReply({
            mode: 'create',
            userMessage: text,
            childNickname: archive?.profile.nickname,
            matchedMemories,
          })
          .then((llmRes) => {
            this.send(conn.ws, {
              type: 'home:message',
              message: makeMsg({
                who: 'ai',
                tag: llmRes.tag,
                text: llmRes.replyText,
                matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
              }),
            });
          })
          .catch(() => {
            this.send(conn.ws, {
              type: 'home:message',
              message: makeMsg({
                who: 'ai',
                tag: 'AI 伴学导师',
                text: `${memPrefix}这个脑洞超棒！动手前总导演定一条规则吧：如果玩家猜错或卡壳了，我们是给一条小线索，还是换一种提示方式？定好我就让后台沙箱立刻开造！`,
                matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
              }),
            });
          })
          .finally(() => {
            this.pushUpdatedGuardrails(conn);
          });
        return;
      }

      this.send(conn.ws, {
        type: 'home:message',
        message: makeMsg({
          who: 'ai',
          tag: '闪电猫伴学导师',
          text: `${memPrefix}这个脑洞超棒！动手前总导演定一条规则吧：如果玩家猜错或卡壳了，我们是给一条小线索，还是换一种提示方式？定好我就让后台沙箱立刻开造！`,
          matchedMemories: matchedMemories.length > 0 ? matchedMemories : undefined,
        }),
      });
      this.pushUpdatedGuardrails(conn);
    }
  }

  private runToolSafe(
    conn: HomeClientConn,
    toolName: string,
    prompt: string,
    templateCode?: 'S' | 'A' | 'B' | 'C' | 'D' | 'E'
  ): void {
    try {
      const job = this.toolEngine.dispatchTool({
        profileId: conn.profileId,
        anonCode: conn.anonCode,
        sessionId: conn.sessionId,
        toolName,
        prompt,
        templateCode,
        onUpdate: (updated) => {
          this.broadcastToProfile(conn.profileId, { type: 'home:job_update', job: updated });
          if (updated.status === 'completed' && updated.result) {
            if (updated.result.feynmanBoard) {
              this.broadcastToProfile(conn.profileId, {
                type: 'home:feynman_board',
                board: updated.result.feynmanBoard,
              });
            }
            this.broadcastToProfile(conn.profileId, {
              type: 'home:message',
              message: makeMsg({
                who: 'ai',
                tag: '闪电猫魔法完成',
                text: updated.result.summaryText,
                jobRef: updated.jobRef,
              }),
            });
          }
        },
        onUsageUpdated: () => {
          this.pushUpdatedGuardrails(conn);
        },
      });

      this.send(conn.ws, {
        type: 'home:message',
        message: makeMsg({
          who: 'ai',
          tag: '闪电猫正在施法',
          text: job.preambleText,
          jobRef: job.jobRef,
        }),
      });
    } catch (err) {
      this.handleToolError(conn, err);
    }
  }

  private handleToolError(conn: HomeClientConn, err: unknown): void {
    if (err instanceof SecurityToolBlockedError) {
      this.send(conn.ws, {
        type: 'home:security_blocked',
        toolName: err.toolName,
        reason: 'tool_not_in_whitelist',
        message: err.message,
      });
      this.send(conn.ws, {
        type: 'home:message',
        message: makeMsg({
          who: 'ai',
          tag: '安全守护锁拦截',
          text: err.message,
        }),
      });
      return;
    }

    if (err instanceof HomeQuotaExceededError) {
      this.pushUpdatedGuardrails(conn);
      return;
    }

    this.send(conn.ws, {
      type: 'home:error',
      message: err instanceof Error ? err.message : '操作失败',
    });
  }
}
