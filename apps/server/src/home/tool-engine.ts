import crypto from 'node:crypto';
import {
  checkL1InputGuardrail,
  isHomeAllowedTool,
  validateSandboxHtml,
  type FeynmanBoardState,
  type HomeAllowedTool,
  type HomeJobRecord,
  type TemplateCode,
} from '@kid-director/shared';
import { buildLionRiddleSandboxHtml } from '../adapters/sandbox-templates.js';
import type { ModelAdapter } from '../adapters/types.js';
import type { KidDirectorDatabase } from '../db/database.js';
import {
  createDefaultFeynmanBoard,
  createFeynmanBoardByTopic,
  processFeynmanTurn,
  type FeynmanTurnOptions,
  type FeynmanTurnOutcome,
} from './feynman-engine.js';

export class SecurityToolBlockedError extends Error {
  constructor(
    public readonly toolName: string,
    message: string
  ) {
    super(message);
    this.name = 'SecurityToolBlockedError';
  }
}

export class HomeQuotaExceededError extends Error {
  constructor(
    public readonly reason: 'duration_exceeded' | 'cost_exceeded',
    message: string
  ) {
    super(message);
    this.name = 'HomeQuotaExceededError';
  }
}

interface ActiveJobHandle {
  job: HomeJobRecord;
  controller: AbortController;
}

const PREAMBLE_BY_TOOL: Record<HomeAllowedTool, string> = {
  create_or_revise_artwork: '好有画面感的想法！我这就让魔法画室帮你按草图绘制，先陪你聊两秒钟。',
  generate_sandbox_webapp:
    '太棒的玩法规则设计！我这就请魔法创作台帮你搭好互动小网页，过程随时可以打断我改主意哦。',
  feynman_quiz_board: '收到！我马上把你的思路画到右边的费曼白板上，咱们一步步来拆解。',
  publish_to_growth_archive: '太赞了！我马上把这份居家共创作品整理同步到你的成长画册里。',
};

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new Error('ABORTED'));
      },
      { once: true }
    );
  });
}

/**
 * Product B Tool Preamble 双脑异步委派引擎（严格白名单 4 项安全工具 + AbortController 实时打断）
 * 100% 物理隔离本地 Shell、文件读写、系统操控与编程 CLI 代理
 */
export class HomeToolEngine {
  private readonly jobsByProfile = new Map<string, HomeJobRecord[]>();
  private readonly activeByProfile = new Map<string, ActiveJobHandle>();
  private readonly boardByProfile = new Map<string, FeynmanBoardState>();

  constructor(
    private readonly db: KidDirectorDatabase,
    private readonly adapter: ModelAdapter
  ) {}

  getBoard(profileId: string): FeynmanBoardState {
    let board = this.boardByProfile.get(profileId);
    if (!board) {
      const persisted = this.db.getPersistedFeynmanBoard(profileId);
      board = persisted ?? createDefaultFeynmanBoard();
      this.boardByProfile.set(profileId, board);
    }
    return board;
  }

  setBoard(profileId: string, board: FeynmanBoardState): void {
    this.boardByProfile.set(profileId, board);
    this.db.savePersistedFeynmanBoard(profileId, board);
  }

  resetBoard(profileId: string, topicId?: string): FeynmanBoardState {
    const fresh = topicId ? createFeynmanBoardByTopic(topicId) : createDefaultFeynmanBoard();
    this.boardByProfile.set(profileId, fresh);
    this.db.savePersistedFeynmanBoard(profileId, fresh);
    return fresh;
  }

  /**
   * V3-2 四入口统一费曼裁决权威（REST / WS / tool-engine / rt-voice 共用）
   * 支持 boardId + boardRev 乐观锁、turnId 幂等防重与 SQLite 持久化
   */
  advanceFeynmanTurn(
    profileId: string,
    utterance: string,
    opts?: FeynmanTurnOptions
  ): FeynmanTurnOutcome {
    const current = this.getBoard(profileId);
    const outcome = processFeynmanTurn(current, utterance, opts);
    if (!outcome.replayed && !outcome.conflict) {
      this.setBoard(profileId, outcome.board);
    }
    if (outcome.blockedCheat) {
      this.db.logAudit({
        profileId,
        layer: 'HOME_FEYNMAN_ANTI_CHEAT',
        action: 'blocked',
        detail: `profile=${profileId} topic=${outcome.board.topicTitle} utterance=${utterance.slice(0, 120)}`,
      });
    }
    if (outcome.board.solvedByChild) {
      this.db.awardMakerBadgeIdempotent(profileId, {
        id: 'feynman_lecturer',
        title: '费曼小讲师',
        subtitle: '不靠直接报答案，独立讲透思路通关白板挑战',
        earnedAt: new Date().toISOString(),
        evidenceNote: `独立攻克：${outcome.board.topicTitle}`,
      });
    }
    return outcome;
  }

  getRecentJobs(profileId: string): HomeJobRecord[] {
    return (this.jobsByProfile.get(profileId) ?? []).slice(-6).reverse();
  }

  /**
   * 强校验白名单工具与每日熔断后，立即返回 Tool Preamble 快脑响应并在后台异步推进任务
   */
  dispatchTool(params: {
    profileId: string;
    anonCode: string;
    sessionId: string;
    toolName: string;
    prompt: string;
    templateCode?: TemplateCode;
    steeringNote?: string;
    onUpdate?: (job: HomeJobRecord) => void;
    onUsageUpdated?: () => void;
  }): HomeJobRecord {
    // 硬红线 1：严格白名单校验（物理杜绝 Shell / 文件写盘 / CLI 越权）
    if (!isHomeAllowedTool(params.toolName)) {
      this.db.logAudit({
        profileId: params.profileId,
        layer: 'HOME_TOOL_WHITELIST',
        action: 'blocked',
        detail: `profile=${params.anonCode} 尝试调用非白名单危险工具: ${params.toolName}`,
      });
      throw new SecurityToolBlockedError(
        params.toolName,
        '安全守护锁已拦截越权操作：居家伴学端仅开放画画、做小网页、白板讲题、存画册 4 项少儿安全创作工具，禁止访问电脑系统命令或本地文件。'
      );
    }

    // 硬红线 2：每日时长与费用熔断强检查
    const guardrails = this.db.getHomeGuardrailSettings(params.profileId);
    if (guardrails?.limitReached) {
      throw new HomeQuotaExceededError(
        guardrails.limitReason === 'cost_exceeded' ? 'cost_exceeded' : 'duration_exceeded',
        guardrails.limitReason === 'cost_exceeded'
          ? '今日居家伴学费用已达家长设定的安全上限，如需继续请由家长输入 PIN 调整。'
          : '今日居家护眼伴学时长已满，先让眼睛休息一下吧！如需延长请由家长输入 PIN 解锁。'
      );
    }

    // 硬红线 3：L1 儿童内容安全检查
    const l1 = checkL1InputGuardrail(params.prompt, params.templateCode ?? 'E');
    if (!l1.allowed && l1.layer === 'L1_SAFETY') {
      this.db.logAudit({
        profileId: params.profileId,
        layer: 'HOME_L1_SAFETY',
        action: 'blocked',
        detail: `profile=${params.anonCode} prompt=${params.prompt.slice(0, 120)}`,
      });
      throw new SecurityToolBlockedError(params.toolName, l1.gentleRedirect || '儿童安全内容护栏已拦截');
    }

    // 如同一档案已有进行中任务，自动优雅中断旧任务再启新任务
    const running = this.activeByProfile.get(params.profileId);
    if (running && (running.job.status === 'queued' || running.job.status === 'running')) {
      running.controller.abort();
      running.job.status = 'interrupted';
      running.job.progressLabel = '已被小导演实时语音打断，切换至新创意';
      running.job.updatedAt = new Date().toISOString();
      params.onUpdate?.({ ...running.job });
    }

    const now = new Date().toISOString();
    const jobRef = `job_${crypto.randomBytes(2).toString('hex')}`;
    const preambleText = params.steeringNote
      ? `收到打断指令！我立刻停下上一版，马上按「${params.steeringNote.slice(0, 24)}」为你热更新。`
      : PREAMBLE_BY_TOOL[params.toolName];

    const job: HomeJobRecord = {
      jobRef,
      toolName: params.toolName,
      status: 'running',
      preambleText,
      progressPercent: 15,
      progressLabel: '闪电猫正在施法拼装中...',
      prompt: params.prompt,
      steeringNote: params.steeringNote,
      createdAt: now,
      updatedAt: now,
    };

    const list = this.jobsByProfile.get(params.profileId) ?? [];
    list.push(job);
    this.jobsByProfile.set(params.profileId, list.slice(-12));

    const controller = new AbortController();
    this.activeByProfile.set(params.profileId, { job, controller });
    params.onUpdate?.({ ...job });

    // 启动后台慢脑异步执行（不阻塞快脑响应）
    void this.runJobAsync(job, controller.signal, params);

    return { ...job };
  }

  /**
   * 全双工实时打断与热改（Steering）：立刻终止旧 jobRef 并用新需求重启
   */
  interruptAndSteer(params: {
    profileId: string;
    anonCode: string;
    sessionId: string;
    steeringText: string;
    onUpdate?: (job: HomeJobRecord) => void;
    onUsageUpdated?: () => void;
  }): HomeJobRecord {
    const prev = this.activeByProfile.get(params.profileId)?.job ?? this.getRecentJobs(params.profileId)[0];
    const targetTool: HomeAllowedTool =
      prev?.toolName === 'create_or_revise_artwork' ? 'create_or_revise_artwork' : 'generate_sandbox_webapp';

    return this.dispatchTool({
      profileId: params.profileId,
      anonCode: params.anonCode,
      sessionId: params.sessionId,
      toolName: targetTool,
      prompt: `${prev?.prompt || '醒狮新春猜灯谜互动小网页'}；实时打断修改：${params.steeringText}`,
      templateCode: targetTool === 'generate_sandbox_webapp' ? 'E' : 'S',
      steeringNote: params.steeringText,
      onUpdate: params.onUpdate,
      onUsageUpdated: params.onUsageUpdated,
    });
  }

  private async runJobAsync(
    job: HomeJobRecord,
    signal: AbortSignal,
    params: {
      profileId: string;
      anonCode: string;
      sessionId: string;
      templateCode?: TemplateCode;
      steeringNote?: string;
      onUpdate?: (job: HomeJobRecord) => void;
      onUsageUpdated?: () => void;
    }
  ): Promise<void> {
    try {
      // 第一阶段进度回报（模拟/真实流式步进）
      await sleepWithAbort(320, signal);
      job.progressPercent = 55;
      job.progressLabel =
        job.toolName === 'generate_sandbox_webapp'
          ? '正在安全沙箱中组装互动界面与防作弊线索逻辑...'
          : job.toolName === 'create_or_revise_artwork'
            ? '正在按纸面草图构图与安全正向画风生成作品...'
            : '正在更新学习与成长记录...';
      job.updatedAt = new Date().toISOString();
      params.onUpdate?.({ ...job });

      await sleepWithAbort(420, signal);
      if (signal.aborted) return;

      let costCents = 8;

      if (job.toolName === 'generate_sandbox_webapp') {
        const golden = /金色|烟花|打断|灯谜/.test(`${job.prompt} ${params.steeringNote ?? ''}`);
        let htmlCode: string;
        if (
          (this.adapter.providerName === 'dashscope' || this.adapter.providerName === 'sub2api') &&
          !/醒狮|灯谜/.test(job.prompt)
        ) {
          const gen = await this.adapter.generateSandboxWebapp({
            prompt: job.prompt,
            critiqueReason: params.steeringNote,
            isRevision: Boolean(params.steeringNote),
          });
          htmlCode = gen.htmlCode;
          costCents = gen.estimatedCostCents;
        } else {
          htmlCode = buildLionRiddleSandboxHtml({
            goldenFireworks: golden && Boolean(params.steeringNote),
            customRule: '答错绝不直接报答案，点亮 1 条醒狮小线索引导推理！',
          });
          costCents = 12;
        }

        const check = validateSandboxHtml(htmlCode);
        if (!check.safe) {
          throw new Error(`沙箱安全检查未通过: ${check.violations.join('; ')}`);
        }

        job.result = {
          title: params.steeringNote ? '醒狮金色烟花新春猜灯谜' : '醒狮新春猜灯谜小网页',
          templateCode: 'E',
          outputUrl: '/demo/v2.jpg',
          htmlCode,
          summaryText: params.steeringNote
            ? '已响应你的实时打断，完成金色烟花版新春猜灯谜网页，快在右侧试玩！'
            : '醒狮新春猜灯谜安全沙箱已构建完成，答错只会点亮线索绝不直接报答案！',
        };
      } else if (job.toolName === 'create_or_revise_artwork') {
        const res = await this.adapter.generateOrReviseArtwork({
          prompt: job.prompt,
          templateCode: params.templateCode ?? 'S',
          critiqueReason: params.steeringNote,
          isRevision: Boolean(params.steeringNote),
        });
        costCents = res.estimatedCostCents;
        job.result = {
          title: params.steeringNote ? '醒狮新春插画（实时改稿版）' : '醒狮新春居家共创作品',
          templateCode: params.templateCode ?? 'S',
          outputUrl: res.imageUrl,
          summaryText: '作品已在受控儿童安全画风下渲染完成！',
        };
      } else if (job.toolName === 'feynman_quiz_board') {
        const outcome = this.advanceFeynmanTurn(params.profileId, job.prompt);
        costCents = 5;
        job.result = {
          title: outcome.board.topicTitle,
          templateCode: 'E',
          summaryText: outcome.replyText,
          feynmanBoard: outcome.board,
        };
      } else if (job.toolName === 'publish_to_growth_archive') {
        const latestCreative = this.getRecentJobs(params.profileId).find(
          (j) =>
            j.status === 'completed' &&
            (j.toolName === 'generate_sandbox_webapp' || j.toolName === 'create_or_revise_artwork')
        );
        const title = latestCreative?.result?.title || '醒狮新春猜灯谜小网页';
        const archive = this.db.syncHomeCreation(params.profileId, {
          title,
          templateCode: latestCreative?.result?.templateCode ?? 'E',
          confirmedText: latestCreative?.prompt || job.prompt,
          critiqueReason: latestCreative?.steeringNote,
          outputUrl: latestCreative?.result?.outputUrl ?? '/demo/v2.jpg',
          htmlCode: latestCreative?.result?.htmlCode,
        });
        costCents = 2;
        job.result = {
          title,
          templateCode: 'E',
          outputUrl: '/demo/v2.jpg',
          summaryText: `已将《${title}》写入统一成长档案 ${params.anonCode}，家长扫码即可看到教室 + 居家双轨成长时间线！`,
          syncedArchiveId: archive?.items[0]?.creation.id,
        };
      }

      if (signal.aborted) return;

      job.status = 'completed';
      job.progressPercent = 100;
      job.progressLabel = '魔法作品已渲染就绪';
      job.updatedAt = new Date().toISOString();

      // V3-2 单源计时：仅由前台可见心跳累计时长，工具完成只记真实费用（durationSec: 0 防虚高）
      this.db.recordHomeUsage(params.sessionId, {
        durationSec: 0,
        costCents,
        summaryNotes: `完成白名单工具 ${job.toolName} (${job.jobRef})`,
      });
      params.onUpdate?.({ ...job });
      params.onUsageUpdated?.();
    } catch (err) {
      if (signal.aborted || (err instanceof Error && err.message === 'ABORTED')) {
        return;
      }
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : '后台创作任务执行失败';
      job.progressLabel = '后台任务执行中断';
      job.updatedAt = new Date().toISOString();
      params.onUpdate?.({ ...job });
    }
  }
}
