import fs from 'node:fs';
import os from 'node:os';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  COURSE_TEMPLATES,
  HOME_ALLOWED_TOOLS,
  HONOR_BADGES,
  PEER_QUESTION_META,
  PEER_REACTION_META,
  checkL1InputGuardrail,
  evaluateCritiqueSpecificity,
  evaluateFeynmanGuardrail,
  getCourseTemplate,
  isValidPeerQuestionCode,
  isValidPeerReactionCode,
  sanitizeFeynmanResponse,
  validateSandboxHtml,
  type ClassroomMode,
  type ConstraintCheckState,
  type CreationVersion,
  type HomeBootstrapState,
  type HomeCompanionMode,
  type PeerQuestionCode,
  type PeerReactionCode,
  type ReviewVerdict,
  type SafeReviewMode,
  type ScreenMode,
  type SeatDetail,
  type SessionOverview,
  type SessionStatus,
  type TemplateCode,
  type TurnSlot,
} from '@kid-director/shared';
import type { ModelAdapter } from './adapters/types.js';
import type { ServerConfig } from './config.js';
import type { KidDirectorDatabase } from './db/database.js';
import { retrieveRelevantMemories } from './home/memory.js';
import { ParentAuthTokenStore } from './home/parent-auth.js';
import { HomeQuotaExceededError, HomeToolEngine, SecurityToolBlockedError } from './home/tool-engine.js';
import type { HomeRealtimeGateway } from './home/ws-gateway.js';
import { RtVoiceCoordinator } from './rt-voice/coordinator.js';
import { createRtVoiceRoutes } from './rt-voice/routes.js';
import type { LocalMediaStorage } from './services/storage.js';
import type { ClassroomWsHub, WsViewerRole } from './ws/hub.js';

function sanitizeVersionForViewer(version: CreationVersion, viewer: WsViewerRole): CreationVersion {
  if (viewer === 'teacher' || version.auditStatus === 'approved') {
    return version;
  }
  return {
    ...version,
    outputUrl: undefined,
    htmlCode: undefined,
    comicPanels: undefined,
  };
}

function sanitizeSeatDetailForViewer(detail: SeatDetail, viewer: WsViewerRole): SeatDetail {
  if (viewer === 'teacher' || !detail.creation) return detail;
  return {
    ...detail,
    creation: {
      ...detail.creation,
      versions: detail.creation.versions.map((v) => sanitizeVersionForViewer(v, viewer)),
    },
  };
}

function sanitizeOverviewForViewer(overview: SessionOverview, viewer: WsViewerRole): SessionOverview {
  if (viewer === 'teacher') return overview;
  return {
    ...overview,
    seats: overview.seats.map((d) => sanitizeSeatDetailForViewer(d, viewer)),
  };
}

function parseViewerRole(raw?: string | null): WsViewerRole | null {
  if (raw === 'student' || raw === 'screen' || raw === 'teacher') return raw;
  return null;
}

export interface AppDeps {
  config: ServerConfig;
  db: KidDirectorDatabase;
  adapter: ModelAdapter;
  storage: LocalMediaStorage;
  wsHub: ClassroomWsHub;
  homeToolEngine?: HomeToolEngine;
  homeGateway?: HomeRealtimeGateway;
  parentAuth?: ParentAuthTokenStore;
  rtVoiceCoordinator?: RtVoiceCoordinator;
}

export function createApp(deps: AppDeps): Hono {
  const { config, db, adapter, storage, wsHub } = deps;
  const homeToolEngine = deps.homeToolEngine ?? new HomeToolEngine(db, adapter);
  const parentAuth = deps.parentAuth ?? new ParentAuthTokenStore();
  const homeGateway = deps.homeGateway;
  const rtVoiceCoordinator =
    deps.rtVoiceCoordinator ?? new RtVoiceCoordinator(config, db, adapter, storage, homeToolEngine);

  // 同席位生成并发互斥锁（防跨 await 双发穿透最后一次配额）
  const inFlightSeatGenerations = new Set<string>();

  const broadcastSeatDetail = (sessionId: string, fullDetail: SeatDetail) => {
    wsHub.broadcastByViewer(sessionId, (viewer) => ({
      type: 'seat:updated',
      sessionId,
      seatDetail: sanitizeSeatDetailForViewer(fullDetail, viewer),
    }));
  };
  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return config.webOrigin;
        if (config.webOrigin === '*') return origin;
        // 放行配置的前端源以及教室局域网/本机调试地址（零配置支持多 iPad 连主讲笔记本 Wi-Fi）
        if (
          origin === config.webOrigin ||
          /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(
            origin
          )
        ) {
          return origin;
        }
        return config.webOrigin;
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'If-Match'],
    })
  );

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  // V2.3 跨系统实时流式语音标准路由（/api/rt-voice/v1/*）
  app.route('/api/rt-voice/v1', createRtVoiceRoutes(rtVoiceCoordinator));

  // 本地上传媒体静态读取（草图 & 15 秒童声音频，强制私有禁缓存）
  app.get('/uploads/:filename', (c) => {
    const resolved = storage.resolveSafeFile(c.req.param('filename'));
    if (!resolved) return c.json({ error: '媒体文件不存在' }, 404);
    const bytes = fs.readFileSync(resolved.fullPath);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': resolved.contentType,
        'Cache-Control': 'private, no-store',
      },
    });
  });

  // 健康检查 & 元数据（含各能力通道就绪态与 V2 实时语音网关状态）
  app.get('/api/health', (c) => {
    const hasDashscopeKey = config.aiProvider !== 'mock' && Boolean(config.dashscopeApiKey);
    const hasDashscopeAsrTts = config.aiProvider === 'dashscope' && Boolean(config.dashscopeApiKey);
    const rtV2 = rtVoiceCoordinator.getHealthSummary();
    return c.json({
      ok: true,
      service: 'kid-director-server',
      provider: adapter.providerName,
      llmModel: adapter.llmModel,
      realtimeModel: hasDashscopeKey ? config.dashscopeRealtimeModel : adapter.realtimeModel,
      realtimeReady: hasDashscopeKey || adapter.realtimeReady,
      capabilities: {
        llm: {
          status: adapter.providerName === 'mock' ? 'mock' : 'active',
          label:
            adapter.providerName === 'sub2api'
              ? `sub2api 代理在线 · ${adapter.llmModel}`
              : adapter.providerName === 'dashscope'
                ? `阿里云百炼在线 · ${adapter.llmModel}`
                : 'Mock 零费用离线推理引擎',
          detail:
            adapter.providerName === 'sub2api'
              ? '已接入 DeepSeek V4.1，负责同音纠偏、灵感引导、改稿助手、沙箱生成与苏格拉底伴学'
              : '通过统一 ModelAdapter 无缝切换模型通道',
        },
        speechAsr: {
          status: hasDashscopeKey ? 'active' : 'reserved',
          label: hasDashscopeKey
            ? hasDashscopeAsrTts
              ? '云端语音转写（Paraformer）在线'
              : `百炼 V2 流式实时语音在线 · ${config.dashscopeRealtimeModel}`
            : '语音转写（ASR）已预留界面与接口',
          detail: hasDashscopeKey
            ? '支持 AudioWorklet 16kHz 实时采集与 V2 双向流式语音交互（非 HTTPS 环境自动平滑降级）'
            : '暂未接入外部云端语音模型，已预留耳麦交互位并支持文字/灵感一键输入与语义纠偏',
        },
        speechTts: {
          status: hasDashscopeKey ? 'active' : 'reserved',
          label: hasDashscopeKey
            ? `原音色流式播报在线 · ${rtV2.realtimeVoice}`
            : '童声播报（TTS）已预留接口',
          detail: hasDashscopeKey
            ? '采用 V2 单音色实时出口（24kHz PCM 环形播报，P0 模式支持物理纯文本静默）'
            : '暂未接入云端 TTS，核对门控自动平滑降级为浏览器原生中文朗读',
        },
        realtimeVoice: {
          status: hasDashscopeKey ? 'active' : 'reserved',
          label: hasDashscopeKey
            ? `V2 流式全双工在线 · ${config.dashscopeRealtimeModel}`
            : 'V2 协议兼容双脑在线（待填百炼 Key 切真音流）',
          detail: hasDashscopeKey
            ? `已启用 /api/rt-voice/v1 协议（6纪元+7维开关+三态控制权+少儿硬熔断禁C3/I4）`
            : `已启用 /api/rt-voice/v1 协议兼容双脑（${adapter.llmModel}），填入 DASHSCOPE_API_KEY 即秒切真全双工语音`,
        },
        rtVoiceV2: {
          protocol: rtV2.protocol,
          wsPath: rtV2.wsPath,
          activeEngine: rtV2.activeEngine,
          realtimeModel: rtV2.realtimeModel,
          realtimeVoice: rtV2.realtimeVoice,
          dashScopeConfigured: rtV2.dashScopeConfigured,
          activeSessions: rtV2.activeSessions,
          operationsRecorded: rtV2.operationsRecorded,
        },
      },
      retentionDays: config.retentionDays,
      homeAllowedTools: HOME_ALLOWED_TOOLS,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/templates', (c) =>
    c.json({
      templates: COURSE_TEMPLATES,
      badges: HONOR_BADGES,
      peerReactions: PEER_REACTION_META,
      peerQuestions: PEER_QUESTION_META,
    })
  );

  // 局域网教室 IP 自动探测：供前端二维码自动生成同 Wi-Fi 平板可扫码地址
  app.get('/api/network-info', (c) => {
    const nets = os.networkInterfaces();
    const lanIps: string[] = [];
    for (const entries of Object.values(nets)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          lanIps.push(info.address);
        }
      }
    }
    const primaryLanIp =
      lanIps.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) ??
      lanIps[0] ??
      'localhost';
    return c.json({
      primaryLanIp,
      lanIps,
      serverPort: config.port,
      suggestedWebOrigin: `http://${primaryLanIp}:3000`,
    });
  });

  // 管理台全局运营指标汇总（匿名脱敏统计）
  app.get('/api/admin/summary', (c) => {
    return c.json(db.getAdminSummary());
  });

  // 教师排练后一键还原 8429 演示课堂
  app.post('/api/sessions/demo/reset', (c) => {
    const overview = db.resetDemoSession(config.retentionDays);
    wsHub.broadcast(overview.session.id, { type: 'session:updated', session: overview.session });
    for (const d of overview.seats) {
      broadcastSeatDetail(overview.session.id, d);
    }
    return c.json({ ok: true, overview });
  });

  // 导出整场脱敏教学复盘报告
  app.get('/api/sessions/:idOrCode/report', (c) => {
    const report = db.buildSessionReport(c.req.param('idOrCode'));
    if (!report) return c.json({ error: '课堂不存在' }, 404);
    return c.json(report);
  });

  // AI 课中实时教学洞察（全脱敏匿名学情摘要 -> DeepSeek V4.1 给出控场与巡场建议）
  app.post('/api/sessions/:idOrCode/ai-insights', async (c) => {
    const overview = db.getSessionOverview(c.req.param('idOrCode'));
    if (!overview) return c.json({ error: '课堂不存在' }, 404);

    const seatsSummary = overview.seats.map((item) => ({
      groupNo: item.seat.groupNo,
      nickname: item.seat.nickname,
      partnerNickname: item.seat.partnerNickname,
      step: item.seat.step,
      status: item.seat.status,
      versionsCount: item.creation?.versions.length ?? 0,
      workTitle: item.seat.workTitle,
      statusNote: item.seat.statusNote,
    }));

    if (adapter.generateClassroomInsights) {
      const insights = await adapter.generateClassroomInsights({
        sessionTitle: overview.session.title,
        templateCode: overview.session.templateCode,
        revisedRatePercent: overview.metrics.revisedRatePercent,
        pendingAlertsCount: overview.metrics.pendingAlertsCount,
        seatsSummary,
      });
      return c.json(insights);
    }

    return c.json({
      headline: `当前全班 ${seatsSummary.length} 组有效改稿率 ${overview.metrics.revisedRatePercent}%，待处理事项 ${overview.metrics.pendingAlertsCount} 项。`,
      priorityGroups: [],
      nextTalkTrack: '提醒各组质检官对照纸面草图指出具体细节，共同打磨出更有温度的作品！',
      showcaseHighlight: '可优先将完成多轮修改的小组投到大屏进行三联进化对比。',
      provider: adapter.providerName,
      llmModel: adapter.llmModel,
      generatedAt: new Date().toISOString(),
    });
  });

  // ===========================================================================
  // 1. 课堂会话管理（Class Sessions）
  // ===========================================================================
  app.get('/api/sessions', (c) => {
    const sessions = db.listSessions();
    return c.json({ sessions });
  });

  app.delete('/api/sessions/:id', (c) => {
    const res = db.deleteSession(c.req.param('id'));
    if (!res.ok) {
      return c.json({ error: res.reason || '删除失败' }, res.reason === '课堂不存在' ? 404 : 400);
    }
    return c.json({ ok: true });
  });

  app.post('/api/sessions', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      title?: string;
      templateCode?: TemplateCode;
      safeMode?: SafeReviewMode;
      maxQuotaPerSeat?: number;
      classroomMode?: ClassroomMode;
      clubStations?: number;
      peerGalleryOpen?: boolean;
    };
    const code = (body.templateCode ?? 'S').toUpperCase() as TemplateCode;
    if (!getCourseTemplate(code)) {
      return c.json({ error: `无效课程模板代码: ${code}` }, 400);
    }

    const classroomMode: ClassroomMode =
      body.classroomMode === 'challenge' || body.classroomMode === 'rehearsal'
        ? body.classroomMode
        : 'guided';

    const session = db.createSession({
      title: body.title,
      templateCode: code,
      safeMode: body.safeMode ?? 'standard',
      maxQuotaPerSeat: Math.max(1, Math.min(20, Number(body.maxQuotaPerSeat ?? config.defaultMaxQuota))),
      retentionDays: config.retentionDays,
      classroomMode,
      peerGalleryOpen: Boolean(body.peerGalleryOpen),
    });

    if (body.clubStations && Number(body.clubStations) >= 1) {
      // 俱乐部多工位班：一次建好 N 个物理工位 × A/B 两轮独立席位与独立 SZ 成长档案
      db.createClubStations(session.id, Number(body.clubStations));
    } else {
      // 为新课堂自动准备第 1 组引导席位，保持向下兼容
      db.joinOrCreateSeat(session.id, { nickname: '闪电猫', partnerNickname: '火箭熊', stationNo: 1, turnSlot: 'A' });
    }

    const overview = db.getSessionOverview(session.id);
    return c.json({ session, overview }, 201);
  });

  app.get('/api/sessions/:idOrCode', (c) => {
    const overview = db.getSessionOverview(c.req.param('idOrCode'));
    if (!overview) return c.json({ error: '未找到该教室码或课堂，请核对 4 位教室码' }, 404);
    const viewer = parseViewerRole(c.req.query('viewer') ?? c.req.header('x-kid-viewer'));
    return c.json(viewer ? sanitizeOverviewForViewer(overview, viewer) : overview);
  });

  app.patch('/api/sessions/:id', async (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      status?: SessionStatus;
      safeMode?: SafeReviewMode;
      templateCode?: TemplateCode;
      classroomMode?: ClassroomMode;
      activeTurn?: TurnSlot;
      peerGalleryOpen?: boolean;
      screenMode?: ScreenMode;
      activeShowcaseSeatId?: string | null;
      showBugPins?: boolean;
      maxQuotaPerSeat?: number;
    };

    if (body.templateCode && !getCourseTemplate(body.templateCode)) {
      return c.json({ error: `无效课程模板代码: ${body.templateCode}` }, 400);
    }

    const updated = db.updateSession(target.id, body);
    if (!updated) return c.json({ error: '更新失败' }, 500);

    wsHub.broadcast(updated.id, { type: 'session:updated', session: updated });

    if (body.status !== undefined && body.status !== target.status) {
      wsHub.broadcast(updated.id, {
        type: 'session:lock_changed',
        sessionId: updated.id,
        locked: updated.status === 'paused',
        status: updated.status,
      });
      // 同步触发 V2 流式语音 ≤50ms 收权降档或解锁
      rtVoiceCoordinator.syncClassSessionLock(updated.id, updated.status === 'paused');
    }

    if (
      body.screenMode !== undefined ||
      body.activeShowcaseSeatId !== undefined ||
      body.showBugPins !== undefined
    ) {
      wsHub.broadcast(updated.id, {
        type: 'showcase:updated',
        sessionId: updated.id,
        screenMode: updated.screenMode,
        activeShowcaseSeatId: updated.activeShowcaseSeatId,
        showBugPins: updated.showBugPins,
      });
    }

    if (body.templateCode && body.templateCode !== target.templateCode) {
      wsHub.broadcast(updated.id, {
        type: 'template:changed',
        sessionId: updated.id,
        templateCode: updated.templateCode,
      });
    }

    return c.json({ session: updated, overview: db.getSessionOverview(updated.id) });
  });

  // 兼容旧骨架路由 PATCH /api/sessions/:id/status（补齐语音全局锁联动）
  app.patch('/api/sessions/:id/status', async (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { status?: SessionStatus };
    const updated = db.updateSession(target.id, { status: body.status });
    if (!updated) return c.json({ error: '更新失败' }, 500);
    wsHub.broadcast(updated.id, { type: 'session:updated', session: updated });
    wsHub.broadcast(updated.id, {
      type: 'session:lock_changed',
      sessionId: updated.id,
      locked: updated.status === 'paused',
      status: updated.status,
    });
    rtVoiceCoordinator.syncClassSessionLock(updated.id, updated.status === 'paused');
    return c.json({ session: updated });
  });

  // 教师一键幂等切换全班轮次（A 轮上半场 / B 轮下半场独立作品接力，重复点击绝不翻回）
  app.post('/api/sessions/:id/switch-turn', async (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { turn?: TurnSlot };
    const turn: TurnSlot = body.turn === 'A' ? 'A' : 'B';

    const result = db.switchSessionTurn(target.id, turn);
    if (!result) return c.json({ error: '切换轮次失败' }, 500);

    wsHub.broadcast(target.id, { type: 'session:updated', session: result.session });
    wsHub.broadcast(target.id, {
      type: 'session:roles_swapped',
      sessionId: target.id,
      message:
        turn === 'B'
          ? '主讲老师开启了下半场接力（B 轮）：由搭档接棒当主导演，独立创作属于自己的作品与画册！'
          : '主讲老师切换回上半场（A 轮）作品查看与打磨。',
    });
    for (const d of result.seats) {
      broadcastSeatDetail(target.id, d);
    }
    return c.json({ ok: true, session: result.session, seats: result.seats });
  });

  // 教师一键广播全场角色互换（导演 <-> 质检官）
  app.post('/api/sessions/:id/swap-roles', (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);

    const seats = db.swapAllSeatRoles(target.id);
    wsHub.broadcast(target.id, {
      type: 'session:roles_swapped',
      sessionId: target.id,
      message: '主讲老师发起了全场角色互换：导演与质检官交换职责！',
    });
    for (const d of seats) {
      broadcastSeatDetail(target.id, d);
    }
    return c.json({ ok: true, seats });
  });

  // ===========================================================================
  // 2. 学生匿名席位与交互（Student Seats）
  // ===========================================================================
  app.post('/api/sessions/:idOrCode/seats', async (c) => {
    const target = db.findSession(c.req.param('idOrCode'));
    if (!target) return c.json({ error: '教室不存在' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as {
      nickname?: string;
      partnerNickname?: string;
      stationNo?: number;
      turnSlot?: TurnSlot;
    };

    const seatDetail = db.joinOrCreateSeat(target.id, body);
    if (!seatDetail) return c.json({ error: '入座失败' }, 500);
    broadcastSeatDetail(target.id, seatDetail);
    return c.json({ seatDetail }, 201);
  });

  app.get('/api/seats/:seatId', (c) => {
    const detail = db.getSeatDetail(c.req.param('seatId'));
    if (!detail) return c.json({ error: '席位不存在' }, 404);
    const viewer = parseViewerRole(c.req.query('viewer') ?? c.req.header('x-kid-viewer'));
    return c.json(viewer ? sanitizeSeatDetailForViewer(detail, viewer) : detail);
  });

  // 同工位 A/B 导演独立接力（按需幂等创建搭档独立席位与独立 SZ 成长档案，零覆盖）
  app.post('/api/seats/:seatId/relay', (c) => {
    const seatId = c.req.param('seatId');
    const current = db.getSeatDetail(seatId);
    if (!current) return c.json({ error: '席位不存在' }, 404);
    const session = db.findSession(current.seat.sessionId);
    if (!session) return c.json({ error: '课堂不存在' }, 404);
    if (session.status === 'paused') {
      return c.json({ error: '主讲老师已暂停全班平板，请先抬头看教室大屏哦！', code: 'SESSION_PAUSED' }, 423);
    }

    const res = db.relayStationSeat(seatId);
    if (!res) return c.json({ error: '接力失败' }, 500);

    broadcastSeatDetail(session.id, res.partnerSeat);
    const viewer = parseViewerRole(c.req.query('viewer') ?? c.req.header('x-kid-viewer'));
    return c.json(
      {
        created: res.created,
        partnerSeat: viewer ? sanitizeSeatDetailForViewer(res.partnerSeat, viewer) : res.partnerSeat,
      },
      res.created ? 201 : 200
    );
  });

  // 质检官多约束清单勾选与改稿验收结论（支持诚实判定「还没改到位，决定保留 V1」）
  app.patch('/api/seats/:seatId/constraints', async (c) => {
    const seatId = c.req.param('seatId');
    const existing = db.getSeatDetail(seatId);
    if (!existing) return c.json({ error: '席位不存在' }, 404);
    const session = db.findSession(existing.seat.sessionId);
    if (!session) return c.json({ error: '课堂不存在' }, 404);
    if (session.status === 'paused') {
      return c.json({ error: '主讲老师已暂停全班平板，请先抬头看教室大屏哦！', code: 'SESSION_PAUSED' }, 423);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      constraintsState?: Record<string, ConstraintCheckState>;
      reviewVerdict?: ReviewVerdict | null;
    };

    const allowedStates = new Set<ConstraintCheckState>(['unchecked', 'passed', 'missing']);
    let sanitizedConstraints: Record<string, ConstraintCheckState> | undefined;
    if (body.constraintsState && typeof body.constraintsState === 'object') {
      sanitizedConstraints = {};
      for (const [k, v] of Object.entries(body.constraintsState).slice(0, 12)) {
        if (allowedStates.has(v)) {
          sanitizedConstraints[k.slice(0, 32)] = v;
        }
      }
    }

    const reviewVerdict =
      body.reviewVerdict === 'met' || body.reviewVerdict === 'keep_v1' || body.reviewVerdict === null
        ? body.reviewVerdict
        : undefined;

    const updated = db.updateCreationConstraints(seatId, {
      constraintsState: sanitizedConstraints,
      reviewVerdict,
    });
    if (!updated) return c.json({ error: '更新质检记录失败' }, 500);

    broadcastSeatDetail(session.id, updated);
    const viewer = parseViewerRole(c.req.query('viewer') ?? c.req.header('x-kid-viewer'));
    return c.json({ seatDetail: viewer ? sanitizeSeatDetailForViewer(updated, viewer) : updated });
  });

  // 俱乐部零霸凌同伴画廊：白名单赞赏贴纸 + 白名单好奇提问（严禁自由文本输入）
  app.post('/api/sessions/:idOrCode/peer-feedback', async (c) => {
    const session = db.findSession(c.req.param('idOrCode'));
    if (!session) return c.json({ error: '课堂不存在' }, 404);
    if (session.status === 'paused') {
      return c.json({ error: '主讲老师已暂停全班平板，请先抬头看教室大屏哦！', code: 'SESSION_PAUSED' }, 423);
    }
    if (!session.peerGalleryOpen && session.status !== 'showcase') {
      return c.json({ error: '同伴画廊暂未开放，请等老师宣布进入互赏交流环节哦！', code: 'GALLERY_CLOSED' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      targetSeatId?: string;
      fromSeatId?: string;
      reactionCode?: string;
      questionCode?: string;
    };

    if (!body.targetSeatId || !body.fromSeatId) {
      return c.json({ error: '缺少目标作品席位或来源席位信息' }, 400);
    }
    if (!body.reactionCode || !isValidPeerReactionCode(body.reactionCode)) {
      return c.json({ error: '请选择白名单内的正向赞赏贴纸哦！', code: 'INVALID_REACTION' }, 400);
    }
    if (body.questionCode && !isValidPeerQuestionCode(body.questionCode)) {
      return c.json({ error: '为保护同学隐私与安全，提问仅支持选择预设好奇问题胶囊哦！', code: 'INVALID_QUESTION' }, 400);
    }

    const targetDetail = db.getSeatDetail(body.targetSeatId);
    const fromDetail = db.getSeatDetail(body.fromSeatId);
    if (!targetDetail || !fromDetail) {
      return c.json({ error: '席位不存在' }, 404);
    }
    if (targetDetail.seat.sessionId !== session.id || fromDetail.seat.sessionId !== session.id) {
      return c.json({ error: '只能给同班同学的作品送出赞赏和提问哦！', code: 'CROSS_SESSION_FORBIDDEN' }, 403);
    }
    if (
      targetDetail.seat.id === fromDetail.seat.id ||
      (targetDetail.seat.stationNo === fromDetail.seat.stationNo && targetDetail.seat.stationNo > 0)
    ) {
      return c.json({ error: '不能给本工位自己的作品投票，去看看其他小组的脑洞吧！', code: 'SELF_FEEDBACK_FORBIDDEN' }, 400);
    }
    const approvedVersions = (targetDetail.creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
    if (!targetDetail.creation || approvedVersions.length === 0) {
      return c.json({ error: '该作品还在创作或老师审核中，稍后再来欣赏吧！', code: 'TARGET_NOT_APPROVED' }, 400);
    }

    const result = db.addPeerFeedback({
      sessionId: session.id,
      targetSeatId: targetDetail.seat.id,
      targetCreationId: targetDetail.creation.id,
      fromSeatId: fromDetail.seat.id,
      fromNickname: fromDetail.seat.nickname,
      reactionCode: body.reactionCode as PeerReactionCode,
      questionCode: body.questionCode ? (body.questionCode as PeerQuestionCode) : undefined,
    });

    wsHub.broadcast(session.id, {
      type: 'peer:feedback_added',
      sessionId: session.id,
      targetSeatId: targetDetail.seat.id,
      targetCreationId: targetDetail.creation.id,
      feedback: result.feedback,
    });
    broadcastSeatDetail(session.id, result.targetDetail);

    return c.json(
      {
        ok: true,
        inserted: result.inserted,
        feedback: result.feedback,
      },
      result.inserted ? 201 : 200
    );
  });

  app.patch('/api/seats/:seatId', async (c) => {
    const seatId = c.req.param('seatId');
    const existing = db.getSeatDetail(seatId);
    if (!existing) return c.json({ error: '席位不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      step?: 1 | 2 | 3 | 4;
      swapRoles?: boolean;
      addQuota?: number;
      workTitle?: string;
      requestHelperDraft?: string;
      pushHelperText?: string;
    };

    const patch: Parameters<KidDirectorDatabase['updateSeat']>[1] = {
      step: body.step,
      swapRoles: body.swapRoles,
      addQuota: body.addQuota,
      workTitle: body.workTitle,
    };

    if (body.requestHelperDraft !== undefined) {
      patch.status = 'help';
      patch.helperRequestText = body.requestHelperDraft;
      patch.statusNote = '请求助教远程协助打字核对';
    }

    if (body.pushHelperText !== undefined) {
      patch.status = 'active';
      patch.helperPushedText = body.pushHelperText;
      patch.helperRequestText = null;
      patch.statusNote = '助教修正后的文字已推送至学生屏幕，等待孩子朗读确认';
    }

    const updated = db.updateSeat(seatId, patch);
    if (!updated) return c.json({ error: '更新席位失败' }, 500);

    const sessionId = updated.seat.sessionId;
    broadcastSeatDetail(sessionId, updated);

    if (body.requestHelperDraft !== undefined) {
      wsHub.broadcast(sessionId, {
        type: 'helper:requested',
        sessionId,
        seatId,
        groupNo: updated.seat.groupNo,
        draftText: body.requestHelperDraft,
      });
    }

    if (body.pushHelperText !== undefined) {
      wsHub.broadcast(sessionId, {
        type: 'helper:pushed',
        sessionId,
        seatId,
        pushedText: body.pushHelperText,
      });
    }

    return c.json({ seatDetail: updated });
  });

  // 上传或更换纸面手绘草图
  app.post('/api/seats/:seatId/sketch', async (c) => {
    const seatId = c.req.param('seatId');
    const existing = db.getSeatDetail(seatId);
    if (!existing) return c.json({ error: '席位不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      imageDataUrl?: string;
      demoUrl?: string;
    };

    let sketchUrl = body.demoUrl?.trim() || '';
    if (body.imageDataUrl) {
      try {
        const stored = storage.saveDataUrl(body.imageDataUrl, 'image', `sketch_${seatId}`);
        sketchUrl = stored.url;
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : '草图上传失败' }, 400);
      }
    }

    if (!sketchUrl) {
      return c.json({ error: '请提供草图图片数据或示例草图路径' }, 400);
    }

    const updated = db.saveSketch(seatId, sketchUrl);
    if (!updated) return c.json({ error: '保存草图失败' }, 500);
    broadcastSeatDetail(updated.seat.sessionId, updated);
    return c.json({ seatDetail: updated });
  });

  // ===========================================================================
  // 3. 语音纠偏、思考向导 & 安全生成核心闭环（服务端硬护栏）
  // ===========================================================================
  app.post('/api/speech/correct', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      rawText?: string;
      templateCode?: TemplateCode;
      sessionId?: string;
    };
    if (!body.rawText?.trim()) {
      return c.json({ error: 'rawText 不能为空' }, 400);
    }

    const result = await adapter.correctChildSpeech(body.rawText, body.templateCode ?? 'S');
    if (body.sessionId && result.corrections.length > 0) {
      db.incrementSessionCounters(body.sessionId, { asrCorrectionCount: result.corrections.length });
    }
    return c.json(result);
  });

  // AI 灵感小灯塔：围绕课堂主题给出 3 个启发式细节维度（绝不替孩子包办成品）
  app.post('/api/ai/inspiration', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      templateCode?: TemplateCode;
      currentText?: string;
    };
    const templateCode = body.templateCode ?? 'S';
    const currentText = body.currentText?.trim() ?? '';
    if (currentText) {
      const l1 = checkL1InputGuardrail(currentText, templateCode);
      if (!l1.allowed && l1.layer === 'L1_SAFETY') {
        return c.json({ error: l1.gentleRedirect || '请使用温暖正向的创意描述哦' }, 400);
      }
    }

    if (adapter.generateInspirationHints) {
      const res = await adapter.generateInspirationHints({ templateCode, currentText });
      return c.json(res);
    }
    const tpl = getCourseTemplate(templateCode);
    return c.json({
      coachTip: `挑 1 个「${tpl?.title ?? '今日创作'}」的细节维度补充进去吧！`,
      suggestions: (tpl?.guideChips ?? ['温暖灯光', '主角配饰', '贴心动作']).slice(0, 3).map((chip, idx) => ({
        angle: ['主角细节', '场景氛围', '故事动作'][idx] ?? '画面亮点',
        question: `要不要把「${chip}」放进画面里？`,
        appendSnippet: chip,
      })),
      provider: adapter.providerName,
      llmModel: adapter.llmModel,
    });
  });

  // AI 批判性改稿向导：帮孩子把笼统吐槽转化为「保留 + 位置 + 替换」的具体导演指令
  app.post('/api/ai/critique-helper', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      templateCode?: TemplateCode;
      currentPrompt?: string;
      vagueCritique?: string;
    };
    const templateCode = body.templateCode ?? 'S';
    const currentPrompt = body.currentPrompt?.trim() || getCourseTemplate(templateCode)?.defaultPrompt || '';
    const vagueCritique = body.vagueCritique?.trim() || '';

    if (vagueCritique) {
      const l1 = checkL1InputGuardrail(vagueCritique, templateCode);
      if (!l1.allowed && l1.layer === 'L1_SAFETY') {
        return c.json({ error: l1.gentleRedirect || '请用友善具体的语言提修改建议哦' }, 400);
      }
    }

    if (adapter.generateCritiqueSuggestions) {
      const res = await adapter.generateCritiqueSuggestions({
        templateCode,
        currentPrompt,
        vagueCritique,
      });
      return c.json(res);
    }

    const tpl = getCourseTemplate(templateCode);
    return c.json({
      encouragement: '好导演改稿三步法：保留主角 + 指出位置 + 说明换成什么样！',
      suggestions: [
        {
          focus: '优化光影氛围',
          rewriteSentence: tpl?.sampleCritique || '保留主角不变，把背景换成温暖柔和的灯光与温馨氛围',
          whyItHelps: '保留原创主角同时改善整体氛围',
        },
      ],
      provider: adapter.providerName,
      llmModel: adapter.llmModel,
    });
  });

  // iPad Safari 兼容后端音频转写 + 儿童同音轻纠偏（Paraformer/Qwen-Omni/Mock）
  app.post('/api/speech/transcribe', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      audioDataUrl?: string;
      hintText?: string;
      templateCode?: TemplateCode;
      sessionId?: string;
    };
    try {
      const result = await adapter.transcribeChildAudio({
        audioDataUrl: body.audioDataUrl,
        hintText: body.hintText,
        templateCode: body.templateCode ?? 'S',
      });
      if (body.sessionId && result.corrections.length > 0) {
        db.incrementSessionCounters(body.sessionId, { asrCorrectionCount: result.corrections.length });
      }
      return c.json(result);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : '语音识别失败，请重试或请助教帮打字' },
        400
      );
    }
  });

  // 后端童声朗读接口（CosyVoice / 自动平滑回退浏览器 Web Speech）
  app.post('/api/speech/tts', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { text?: string };
    const text = body.text?.trim();
    if (!text) return c.json({ error: '朗读文本不能为空' }, 400);
    const result = await adapter.synthesizeChildSpeech(text);
    return c.json(result);
  });

  app.post('/api/critique/check', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      critiqueText?: string;
      templateCode?: TemplateCode;
    };
    const text = body.critiqueText ?? '';
    const l1 = checkL1InputGuardrail(text, body.templateCode ?? 'S');
    if (!l1.allowed) {
      return c.json({
        isSpecific: false,
        blockedBySafety: l1.layer === 'L1_SAFETY',
        coachPrompt: l1.gentleRedirect,
      });
    }
    return c.json(evaluateCritiqueSpecificity(text));
  });

  app.post('/api/seats/:seatId/generate', async (c) => {
    const seatId = c.req.param('seatId');
    const detail = db.getSeatDetail(seatId);
    if (!detail) return c.json({ error: '席位不存在' }, 404);

    const session = db.findSession(detail.seat.sessionId);
    if (!session) return c.json({ error: '课堂不存在' }, 404);

    // 护栏 1：服务端强制锁屏校验（不可仅靠前端遮罩）
    if (session.status === 'paused') {
      db.logAudit({
        sessionId: session.id,
        seatId,
        layer: 'SESSION_LOCK',
        action: 'blocked',
        detail: '课堂处于全局冻结状态，拒绝生成请求',
      });
      return c.json(
        {
          error: '主讲老师已暂停全班平板，请先抬头看教室大屏哦！',
          code: 'SESSION_PAUSED',
        },
        423
      );
    }

    // 护栏 2：单组配额硬封顶（防刷爆费用）
    const totalQuota = session.maxQuotaPerSeat + detail.seat.extraQuota;
    if (detail.seat.quotaUsed >= totalQuota) {
      return c.json(
        {
          error: `本组创作配额（${totalQuota} 次）已用完，如需继续迭代请举手请主讲老师增加配额。`,
          code: 'QUOTA_EXCEEDED',
        },
        429
      );
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      rawAsrText?: string;
      confirmedText?: string;
      critiqueReason?: string;
      templateCode?: TemplateCode;
      forceRevision?: boolean;
      panelDrafts?: [string, string, string];
      targetPanelNo?: 1 | 2 | 3;
    };

    const templateCode = (body.templateCode ?? session.templateCode).toUpperCase() as TemplateCode;
    const tpl = getCourseTemplate(templateCode);
    if (!tpl) return c.json({ error: `无效课程模板: ${templateCode}` }, 400);

    const existingVersions = detail.creation?.versions ?? [];
    const isRevision = Boolean(body.forceRevision || (body.critiqueReason && body.critiqueReason.trim().length > 0));
    const rawConfirmed = body.confirmedText?.trim() || '';
    if (!isRevision && !rawConfirmed && session.classroomMode !== 'rehearsal') {
      return c.json(
        {
          error: '请先说出或写下你自己的创意想法，再请 AI 动手绘制哦！',
          code: 'EMPTY_PROMPT_IN_CLASS',
        },
        400
      );
    }
    const confirmedText =
      rawConfirmed ||
      existingVersions[existingVersions.length - 1]?.confirmedText ||
      tpl.defaultPrompt;

    // 护栏 3：L1 敏感词与禁自由闲聊检测
    const textToInspect = isRevision ? `${confirmedText} ${body.critiqueReason ?? ''}` : confirmedText;
    const l1 = checkL1InputGuardrail(textToInspect, templateCode);
    if (!l1.allowed) {
      db.incrementSessionCounters(session.id, { safetyBlockCount: 1 });
      db.logAudit({
        sessionId: session.id,
        seatId,
        layer: l1.layer,
        action: 'blocked',
        detail: `拦截原因=${l1.reason}; 原文=${textToInspect.slice(0, 120)}`,
      });
      const updatedSession = db.findSession(session.id)!;
      wsHub.broadcast(session.id, { type: 'session:updated', session: updatedSession });
      return c.json(
        {
          error: l1.gentleRedirect,
          code: l1.layer,
          coachPrompt: l1.gentleRedirect,
        },
        400
      );
    }

    // 护栏 4：修改阶段必须通过「思考向导具体性检查」，拒绝笼统“改好看点”
    if (isRevision) {
      const critiqueCheck = evaluateCritiqueSpecificity(body.critiqueReason ?? '');
      if (!critiqueCheck.isSpecific) {
        return c.json(
          {
            error: critiqueCheck.coachPrompt,
            code: 'VAGUE_CRITIQUE',
            coachPrompt: critiqueCheck.coachPrompt,
            checklist: critiqueCheck.checklist,
            coach: critiqueCheck.coach,
          },
          422
        );
      }
    }

    // 护栏 5：同席位并发生成互斥锁（防止双击或并发请求穿破最后一次配额）
    if (inFlightSeatGenerations.has(seatId)) {
      return c.json(
        {
          error: '小导演正在认真绘制上一条指令，请稍等几秒完成再发哦！',
          code: 'GENERATION_IN_PROGRESS',
        },
        409
      );
    }
    inFlightSeatGenerations.add(seatId);

    const callerViewer = parseViewerRole(c.req.query('viewer') ?? c.req.header('x-kid-viewer'));
    const assertStillCommitAllowed = (): Response | null => {
      const latestSession = db.findSession(session.id);
      if (!latestSession || latestSession.status === 'paused') {
        return c.json(
          {
            error: '生成期间老师已暂停全班平板，本轮迟到结果已拦截不扣配额。',
            code: 'SESSION_PAUSED_DURING_GENERATION',
          },
          423
        );
      }
      const latestSeat = db.getSeatDetail(seatId);
      const latestMax = latestSession.maxQuotaPerSeat + (latestSeat?.seat.extraQuota ?? 0);
      if (!latestSeat || latestSeat.seat.quotaUsed >= latestMax) {
        return c.json(
          {
            error: `本组创作配额（${latestMax} 次）已用完。`,
            code: 'QUOTA_EXCEEDED',
          },
          429
        );
      }
      return null;
    };

    try {
      const strictPending = session.safeMode === 'strict_pre_approve';

      if (tpl.mode === 'mini_web_app') {
        const lastHtml = existingVersions[existingVersions.length - 1]?.htmlCode;
        const result = await adapter.generateSandboxWebapp({
          prompt: confirmedText,
          critiqueReason: body.critiqueReason,
          isRevision,
          previousHtml: lastHtml,
        });

        const htmlValidation = validateSandboxHtml(result.htmlCode);
        if (!htmlValidation.safe) {
          db.incrementSessionCounters(session.id, { safetyBlockCount: 1 });
          return c.json(
            {
              error: `沙箱安全校验拦截了不合规脚本：${htmlValidation.violations.join('；')}`,
              code: 'SANDBOX_VIOLATION',
            },
            400
          );
        }

        const commitGuard = assertStillCommitAllowed();
        if (commitGuard) return commitGuard;

        const { detail: updatedDetail, version } = db.addCreationVersion(seatId, {
          rawAsrText: body.rawAsrText,
          confirmedText,
          critiqueReason: body.critiqueReason,
          htmlCode: result.htmlCode,
          outputUrl: tpl.demoFinalUrl,
          auditStatus: strictPending ? 'pending' : 'approved',
          auditNote: strictPending ? '严审模式：互动网页待教师放行' : result.summaryNote,
          provider: result.provider,
          templateCode,
        });

        db.incrementSessionCounters(session.id, { apiCostCents: result.estimatedCostCents });
        broadcastSeatDetail(session.id, updatedDetail);
        wsHub.broadcast(session.id, { type: 'session:updated', session: db.findSession(session.id)! });

        if (strictPending) {
          wsHub.broadcast(session.id, {
            type: 'audit:pending',
            sessionId: session.id,
            seatId,
            groupNo: updatedDetail.seat.groupNo,
            versionNo: version.versionNo,
            note: '严审模式：新生成的互动小网页等待教师复核',
          });
        }

        return c.json(
          {
            seatDetail: callerViewer ? sanitizeSeatDetailForViewer(updatedDetail, callerViewer) : updatedDetail,
            version: callerViewer ? sanitizeVersionForViewer(version, callerViewer) : version,
            summaryNote: result.summaryNote,
          },
          201
        );
      }

      // 模块 B：三格奇幻微故事连环画（3 格连续叙事 + 角色一致性约束 + 单格定向修改）
      if (tpl.mode === 'comic_3panel') {
        const prevPanels = existingVersions[existingVersions.length - 1]?.comicPanels;
        const comicRes = await adapter.generateOrReviseComic3Panel({
          prompt: confirmedText,
          panelDrafts: body.panelDrafts,
          critiqueReason: body.critiqueReason,
          targetPanelNo: body.targetPanelNo,
          isRevision,
          previousPanels: prevPanels,
        });

        const commitGuard = assertStillCommitAllowed();
        if (commitGuard) return commitGuard;

        const { detail: updatedDetail, version } = db.addCreationVersion(seatId, {
          rawAsrText: body.rawAsrText,
          confirmedText,
          critiqueReason: body.critiqueReason,
          outputUrl: comicRes.coverUrl,
          comicPanels: comicRes.panels,
          auditStatus: strictPending ? 'pending' : 'approved',
          auditNote: strictPending ? '严审模式：三格微故事等待教师审核放行' : undefined,
          provider: comicRes.provider,
          templateCode,
        });

        db.incrementSessionCounters(session.id, { apiCostCents: comicRes.estimatedCostCents });
        broadcastSeatDetail(session.id, updatedDetail);
        wsHub.broadcast(session.id, { type: 'session:updated', session: db.findSession(session.id)! });
        if (strictPending) {
          wsHub.broadcast(session.id, {
            type: 'audit:pending',
            sessionId: session.id,
            seatId,
            groupNo: updatedDetail.seat.groupNo,
            versionNo: version.versionNo,
            note: '严审模式：三格连环画待教师审核放行',
          });
        }
        return c.json(
          {
            seatDetail: callerViewer ? sanitizeSeatDetailForViewer(updatedDetail, callerViewer) : updatedDetail,
            version: callerViewer ? sanitizeVersionForViewer(version, callerViewer) : version,
            panels: callerViewer && strictPending ? undefined : comicRes.panels,
          },
          201
        );
      }

      // 单图模式（S / A / C / D）生成与连续改图
      const prevUrl = existingVersions[existingVersions.length - 1]?.outputUrl;
      const result = await adapter.generateOrReviseArtwork({
        prompt: confirmedText,
        templateCode,
        previousImageUrl: prevUrl,
        critiqueReason: body.critiqueReason,
        isRevision,
      });

      const commitGuard = assertStillCommitAllowed();
      if (commitGuard) return commitGuard;

      const { detail: updatedDetail, version } = db.addCreationVersion(seatId, {
        rawAsrText: body.rawAsrText,
        confirmedText,
        critiqueReason: body.critiqueReason,
        outputUrl: result.imageUrl,
        auditStatus: strictPending ? 'pending' : 'approved',
        auditNote: strictPending ? '严审模式：新画面已生成，等待教师审核放行' : undefined,
        provider: result.provider,
        templateCode,
      });

      db.incrementSessionCounters(session.id, { apiCostCents: result.estimatedCostCents });
      broadcastSeatDetail(session.id, updatedDetail);
      wsHub.broadcast(session.id, { type: 'session:updated', session: db.findSession(session.id)! });

      if (strictPending) {
        wsHub.broadcast(session.id, {
          type: 'audit:pending',
          sessionId: session.id,
          seatId,
          groupNo: updatedDetail.seat.groupNo,
          versionNo: version.versionNo,
          note: '严审模式：新画面待教师放行或安全重绘',
        });
      }

      return c.json(
        {
          seatDetail: callerViewer ? sanitizeSeatDetailForViewer(updatedDetail, callerViewer) : updatedDetail,
          version: callerViewer ? sanitizeVersionForViewer(version, callerViewer) : version,
          safePromptUsed: result.safePromptUsed,
        },
        201
      );
    } catch (err) {
      return c.json(
        {
          error: err instanceof Error ? err.message : '作品生成暂时失败，请稍后重试',
          code: 'GENERATION_FAILED',
        },
        502
      );
    } finally {
      inFlightSeatGenerations.delete(seatId);
    }
  });

  // 教师人工审核：放行 或 拦截并安全重绘（模块 B/E 拒绝不留违规原内容）
  app.post('/api/seats/:seatId/versions/:versionNo/review', async (c) => {
    const seatId = c.req.param('seatId');
    const versionNo = Number(c.req.param('versionNo'));
    const detail = db.getSeatDetail(seatId);
    if (!detail?.creation) return c.json({ error: '席位或作品不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      approved?: boolean;
      note?: string;
    };
    const approved = Boolean(body.approved);
    const tpl = getCourseTemplate(detail.creation.templateCode);
    const isNonImageMode = tpl?.mode === 'comic_3panel' || tpl?.mode === 'mini_web_app';

    let safeReplacementUrl: string | undefined;
    if (!approved && !isNonImageMode) {
      const regen = await adapter.generateOrReviseArtwork({
        prompt: detail.creation.versions[detail.creation.versions.length - 1]?.confirmedText ?? tpl?.defaultPrompt ?? '',
        templateCode: detail.creation.templateCode,
        critiqueReason: '教师安全审核重绘：严格修复多余肢体与文字乱码，确保画面清晰健康温暖',
        isRevision: true,
      });
      safeReplacementUrl = regen.imageUrl;
      db.incrementSessionCounters(detail.seat.sessionId, {
        safetyBlockCount: 1,
        apiCostCents: regen.estimatedCostCents,
      });
    } else if (!approved && isNonImageMode) {
      db.incrementSessionCounters(detail.seat.sessionId, { safetyBlockCount: 1 });
    }

    const updated = db.reviewVersion(seatId, versionNo, {
      approved,
      safeReplacementUrl,
      rejectWithoutReplacement: !approved && isNonImageMode,
      note: body.note,
    });
    if (!updated) return c.json({ error: '版本不存在' }, 404);

    const sessionId = updated.seat.sessionId;
    broadcastSeatDetail(sessionId, updated);
    wsHub.broadcast(sessionId, {
      type: 'audit:resolved',
      sessionId,
      seatId,
      versionNo,
      approved,
    });
    wsHub.broadcast(sessionId, { type: 'session:updated', session: db.findSession(sessionId)! });

    return c.json({ seatDetail: updated });
  });

  // ===========================================================================
  // 4. 三问复盘、童声上传、大屏互动与单路 Live 彩蛋
  // ===========================================================================
  app.put('/api/seats/:seatId/reflection', async (c) => {
    const seatId = c.req.param('seatId');
    const existing = db.getSeatDetail(seatId);
    if (!existing) return c.json({ error: '席位不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      ideaText?: string;
      aiHelpText?: string;
      myChangeText?: string;
      voiceDataUrl?: string;
      voiceDurationSec?: number;
      submittedToShowcase?: boolean;
    };

    let voiceAudioUrl: string | undefined;
    if (body.voiceDataUrl) {
      try {
        const stored = storage.saveDataUrl(body.voiceDataUrl, 'audio', `voice_${seatId}`);
        voiceAudioUrl = stored.url;
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : '童声音频上传失败' }, 400);
      }
    }

    const updated = db.saveReflection(seatId, {
      ideaText: body.ideaText ?? existing.reflection?.ideaText ?? '',
      aiHelpText: body.aiHelpText ?? existing.reflection?.aiHelpText ?? '',
      myChangeText: body.myChangeText ?? existing.reflection?.myChangeText ?? '',
      voiceAudioUrl,
      voiceDurationSec: body.voiceDurationSec,
      submittedToShowcase: body.submittedToShowcase,
    });

    if (!updated) return c.json({ error: '保存复盘失败' }, 500);

    const sessionId = updated.seat.sessionId;
    broadcastSeatDetail(sessionId, updated);
    if (body.submittedToShowcase) {
      const session = db.findSession(sessionId)!;
      wsHub.broadcast(sessionId, {
        type: 'showcase:updated',
        sessionId,
        screenMode: session.screenMode,
        activeShowcaseSeatId: seatId,
        showBugPins: session.showBugPins,
      });
    }

    return c.json({ seatDetail: updated });
  });

  app.post('/api/seats/:seatId/stickers', (c) => {
    const seatId = c.req.param('seatId');
    const updated = db.incrementSticker(seatId);
    if (!updated) return c.json({ error: '席位不存在' }, 404);

    const sessionId = updated.seat.sessionId;
    wsHub.broadcast(sessionId, {
      type: 'sticker:added',
      sessionId,
      seatId,
      stickersCount: updated.reflection?.stickersCount ?? 1,
    });
    broadcastSeatDetail(sessionId, updated);
    return c.json({ seatDetail: updated, stickersCount: updated.reflection?.stickersCount ?? 1 });
  });

  app.patch('/api/seats/:seatId/award', async (c) => {
    const seatId = c.req.param('seatId');
    const body = (await c.req.json().catch(() => ({}))) as {
      teacherBadge?: string;
      teacherComment?: string;
    };
    const updated = db.updateAward(seatId, body);
    if (!updated) return c.json({ error: '席位不存在' }, 404);

    broadcastSeatDetail(updated.seat.sessionId, updated);
    return c.json({ seatDetail: updated });
  });

  // 大屏单路 Qwen Live 摄像头识草图彩蛋（严格不落盘原始画面）
  app.post('/api/sessions/:idOrCode/live-easter-egg', async (c) => {
    const session = db.findSession(c.req.param('idOrCode'));
    if (!session) return c.json({ error: '课堂不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      questionText?: string;
      sketchDataUrl?: string;
      studentNickname?: string;
    };

    try {
      // 注意：sketchDataUrl 仅在内存直传多模态模型，绝不写磁盘！
      const result = await adapter.analyzeSketchLive({
        questionText: body.questionText?.trim() || '看看我的手绘草图，给我一点导演灵感！',
        sketchDataUrl: body.sketchDataUrl,
        studentNickname: body.studentNickname,
        templateCode: session.templateCode,
      });
      return c.json(result);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : '单路 Live 识图调用失败' },
        502
      );
    }
  });

  // ===========================================================================
  // 5. 统一成长档案（家长微信 H5 + Product B 居家同步共享）
  // ===========================================================================
  app.get('/api/profiles/:codeOrId', (c) => {
    const archive = db.getGrowthArchive(c.req.param('codeOrId'));
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);
    return c.json(archive);
  });

  app.post('/api/profiles/:codeOrId/home-sync', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      title?: string;
      templateCode?: TemplateCode;
      confirmedText?: string;
      critiqueReason?: string;
      outputUrl?: string;
      htmlCode?: string;
      ideaText?: string;
      myChangeText?: string;
    };

    const archive = db.syncHomeCreation(c.req.param('codeOrId'), {
      title: body.title?.trim() || '醒狮新春猜灯谜小网页',
      templateCode: body.templateCode ?? 'E',
      confirmedText: body.confirmedText?.trim() || '结合纸面醒狮草图做的新春猜灯谜互动网页，答错不直接报答案',
      critiqueReason: body.critiqueReason,
      outputUrl: body.outputUrl,
      htmlCode: body.htmlCode,
      ideaText: body.ideaText,
      myChangeText: body.myChangeText,
    });

    if (!archive) return c.json({ error: '未找到该成长档案' }, 404);
    return c.json(archive, 201);
  });

  app.put('/api/profiles/:codeOrId/memory', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { memories?: string[] };
    const rawList = Array.isArray(body.memories) ? body.memories : [];
    const sanitized: string[] = [];
    for (const item of rawList.slice(0, 10)) {
      const cleaned = String(item ?? '').trim().slice(0, 28);
      if (!cleaned) continue;
      const l1 = checkL1InputGuardrail(cleaned, 'S');
      if (!l1.allowed && l1.layer === 'L1_SAFETY') {
        return c.json({ error: l1.gentleRedirect || '仅允许保存温暖正向的儿童兴趣标签' }, 400);
      }
      if (/1[3-9]\d{9}/.test(cleaned)) {
        return c.json({ error: '儿童隐私护栏：兴趣记忆中禁止包含手机号等个人隐私信息' }, 400);
      }
      if (!sanitized.includes(cleaned)) {
        sanitized.push(cleaned);
      }
    }
    const profile = db.updateProfileMemory(c.req.param('codeOrId'), sanitized);
    if (!profile) return c.json({ error: '未找到该成长档案' }, 404);
    // 记忆变更/删敏触发 V2 强制换连洗忆，杜绝已删内容在后续推理中残留召回
    rtVoiceCoordinator.purgePrivacyOrSwitchPrincipal({
      profileIdOrCode: profile.id,
      reason: 'profile_memory_updated',
    });
    return c.json({ profile });
  });

  // 家长成长档案 AI 温柔成长观察摘要（基于孩子教室+居家全部迭代把关记录）
  app.post('/api/profiles/:codeOrId/ai-growth-summary', async (c) => {
    const archive = db.getGrowthArchive(c.req.param('codeOrId'));
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);

    const worksSummary = archive.items.map((item) => ({
      title: item.creation.title,
      sourceProduct: item.creation.sourceProduct,
      versionsCount: item.creation.versions.length,
      myChangeText:
        item.reflection?.myChangeText ||
        item.creation.versions[item.creation.versions.length - 1]?.critiqueReason ||
        '完成主动迭代打磨',
      teacherBadge: item.reflection?.teacherBadge || '小导演之星',
    }));

    if (adapter.generateParentGrowthSummary) {
      const res = await adapter.generateParentGrowthSummary({
        nickname: archive.profile.nickname,
        anonCode: archive.profile.anonCode,
        interestMemory: archive.profile.interestMemory,
        worksSummary,
      });
      return c.json(res);
    }

    return c.json({
      summaryText: `${archive.profile.nickname}在最近的创作中主动思考并对照草图完成多轮修改，展现出优秀的批判性判断与人机协同主导意识。`,
      strengthTags: ['敢对 AI 说不', '生活观察力', '主动改稿把关'],
      homePlayTip: '今晚可以请孩子当小导演，讲讲自己最满意的一次修改决定！',
      provider: adapter.providerName,
      llmModel: adapter.llmModel,
      generatedAt: new Date().toISOString(),
    });
  });

  // ===========================================================================
  // 6. Product B 居家 1 对 1 伴学核心引擎（家长 PIN + 每日熔断 + 白名单工具 + 费曼）
  // ===========================================================================
  const extractParentToken = (authHeader?: string): string | null => {
    if (!authHeader) return null;
    const m = authHeader.match(/^Bearer\s+(.+)$/i);
    return m ? m[1]!.trim() : null;
  };

  app.get('/api/home/bootstrap/:code', (c) => {
    const code = c.req.param('code');
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);

    const guardrails = db.getHomeGuardrailSettings(archive.profile.id)!;
    const activeSession = db.getOrCreateActiveHomeSession(archive.profile.id, 'create')!;
    const useUpstream = config.aiProvider === 'dashscope' && Boolean(config.dashscopeApiKey);

    const payload: HomeBootstrapState = {
      profile: {
        id: archive.profile.id,
        anonCode: archive.profile.anonCode,
        nickname: archive.profile.nickname,
        interestMemory: archive.profile.interestMemory,
        ageBand: archive.profile.ageBand ?? 'senior',
        badges: archive.profile.badges ?? [],
      },
      guardrails,
      activeSession,
      realtime: {
        provider: adapter.providerName,
        model: adapter.realtimeModel,
        llmModel: adapter.llmModel,
        upstreamReady: useUpstream || adapter.realtimeReady,
        protocol: useUpstream ? 'qwen-omni-realtime-proxy' : 'mock-realtime-loop',
      },
      recentJobs: homeToolEngine.getRecentJobs(archive.profile.id),
      feynmanBoard: homeToolEngine.getBoard(archive.profile.id),
      hasSyncedHomeArchive: archive.items.some((i) => i.creation.sourceProduct === 'home'),
    };
    return c.json(payload);
  });

  app.post('/api/home/pin/verify', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      profileCode?: string;
      pin?: string;
    };
    const code = body.profileCode?.trim() || 'SZ-028';
    const pin = body.pin?.trim() || '';
    if (!/^\d{4,6}$/.test(pin)) {
      return c.json({ error: '请输入 4–6 位数字家长 PIN 码' }, 400);
    }

    // V3-6 家长 PIN 失败限速保护（5 分钟最多 5 次失败）
    const rateKey = `pin:${code.toUpperCase()}`;
    const rate = parentAuth.checkRateLimit(rateKey);
    if (!rate.allowed) {
      return c.json(
        {
          error: `家长 PIN 尝试次数过多，请 ${rate.retryAfterSec} 秒后再试`,
          code: 'PIN_RATE_LIMITED',
          retryAfterSec: rate.retryAfterSec,
        },
        429
      );
    }

    // 生产严格模式若显式禁用演示 PIN（ALLOW_DEMO_PARENT_PIN=false），则拒绝默认 1234
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_DEMO_PARENT_PIN === 'false' &&
      pin === '1234'
    ) {
      parentAuth.recordFailure(rateKey);
      return c.json({ error: '生产模式已禁用默认演示 PIN，请先设置专属 4–6 位家长 PIN', code: 'DEMO_PIN_DISABLED' }, 403);
    }

    const res = db.verifyProfilePin(code, pin);
    if (!res.valid || !res.profileId) {
      parentAuth.recordFailure(rateKey);
      db.logAudit({
        profileId: res.profileId,
        layer: 'HOME_PARENT_PIN',
        action: 'denied',
        detail: `profile=${code} PIN 校验失败`,
      });
      return c.json({ error: '家长 PIN 码错误，请核对后重试（演示档案默认 PIN 为 1234）' }, 401);
    }

    parentAuth.clearFailures(rateKey);
    const issued = parentAuth.issue(res.profileId);
    const guardrails = db.getHomeGuardrailSettings(res.profileId)!;
    return c.json({
      ok: true,
      parentToken: issued.token,
      expiresAt: issued.expiresAt,
      guardrails,
    });
  });

  // V3-5 两档轻分龄偏好（senior | junior），跨 Class/Home 随匿名档案继承，绝不询问生日/真实年龄
  app.patch('/api/profiles/:code/age-band', async (c) => {
    const code = c.req.param('code');
    const body = (await c.req.json().catch(() => ({}))) as { ageBand?: string };
    if (body.ageBand !== 'senior' && body.ageBand !== 'junior') {
      return c.json({ error: 'ageBand 仅支持 senior 或 junior' }, 400);
    }
    const profile = db.updateProfileAgeBand(code, body.ageBand);
    if (!profile) return c.json({ error: '未找到该匿名成长档案' }, 404);
    return c.json({ profile });
  });

  // V3-6 分层家长信任面板（复用 15 分钟 PIN 授权，不向公开画册泄露账单与偷懒计数）
  app.get('/api/home/trust/:code', (c) => {
    const code = c.req.param('code');
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);

    const token = extractParentToken(c.req.header('Authorization'));
    if (!parentAuth.verify(token, archive.profile.id)) {
      return c.json({ error: '请先输入家长 PIN 码查看私密信任面板', code: 'PARENT_PIN_REQUIRED' }, 401);
    }

    const trust = db.getParentTrustSummary(archive.profile.id);
    if (!trust) return c.json({ error: '未找到信任面板数据' }, 404);
    return c.json({ trust });
  });

  app.patch('/api/home/guardrails/:code', async (c) => {
    const code = c.req.param('code');
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);

    const token = extractParentToken(c.req.header('Authorization'));
    if (!parentAuth.verify(token, archive.profile.id)) {
      return c.json({ error: '请先输入家长 PIN 码解锁护栏设置', code: 'PARENT_PIN_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      dailyLimitMinutes?: number;
      dailyCostCapCents?: number;
      newPin?: string;
    };

    const guardrails = db.updateHomeGuardrails(archive.profile.id, body);
    if (!guardrails) return c.json({ error: '更新失败' }, 500);

    homeGateway?.broadcastToProfile(archive.profile.id, {
      type: 'home:guardrails_updated',
      guardrails,
    });
    return c.json({ guardrails });
  });

  app.post('/api/home/cache/clear/:code', async (c) => {
    const code = c.req.param('code');
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到该匿名成长档案' }, 404);

    const token = extractParentToken(c.req.header('Authorization'));
    if (!parentAuth.verify(token, archive.profile.id)) {
      return c.json({ error: '清空今日缓存与兴趣记忆需先验证家长 PIN 码', code: 'PARENT_PIN_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { clearMemory?: boolean };
    const guardrails = db.clearHomeDailyUsageAndCache(archive.profile.id, body.clearMemory !== false)!;
    homeToolEngine.resetBoard(archive.profile.id);
    rtVoiceCoordinator.purgePrivacyOrSwitchPrincipal({
      profileIdOrCode: archive.profile.id,
      switchPrincipal: true,
      reason: 'parent_clear_cache_and_memory',
    });
    homeGateway?.broadcastToProfile(archive.profile.id, {
      type: 'home:guardrails_updated',
      guardrails,
    });
    return c.json({ ok: true, guardrails });
  });

  app.post('/api/home/sessions/:sessionId/heartbeat', async (c) => {
    const sessionId = c.req.param('sessionId');
    const body = (await c.req.json().catch(() => ({}))) as {
      durationSec?: number;
      costCents?: number;
      mode?: HomeCompanionMode;
    };

    const guardrails = db.recordHomeUsage(sessionId, {
      durationSec: body.durationSec ?? 30,
      costCents: body.costCents ?? 0,
      mode: body.mode,
    });
    if (!guardrails) return c.json({ error: '居家会话不存在' }, 404);

    homeGateway?.broadcastToProfile(guardrails.profileId, {
      type: 'home:guardrails_updated',
      guardrails,
    });

    if (guardrails.limitReached) {
      const msg =
        guardrails.limitReason === 'cost_exceeded'
          ? '今日费用已达到家长设定的安全封顶，已触发自动熔断。'
          : '今日居家护眼伴学时长已满，请先休息一下！如需延长请由家长输入 PIN 解锁。';
      homeGateway?.broadcastToProfile(guardrails.profileId, {
        type: 'home:limit_reached',
        guardrails,
        message: msg,
      });
      return c.json({ error: msg, code: 'HOME_QUOTA_LOCKED', guardrails }, 429);
    }

    return c.json({ guardrails });
  });

  app.post('/api/home/tools/dispatch', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      profileCode?: string;
      toolName?: string;
      prompt?: string;
      templateCode?: TemplateCode;
    };
    const code = body.profileCode?.trim() || 'SZ-028';
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到成长档案' }, 404);

    const session = db.getOrCreateActiveHomeSession(archive.profile.id, 'create')!;
    try {
      const job = homeToolEngine.dispatchTool({
        profileId: archive.profile.id,
        anonCode: archive.profile.anonCode,
        sessionId: session.id,
        toolName: body.toolName?.trim() || '',
        prompt: body.prompt?.trim() || '醒狮新春猜灯谜互动网页',
        templateCode: body.templateCode,
        onUpdate: (updated) => {
          homeGateway?.broadcastToProfile(archive.profile.id, {
            type: 'home:job_update',
            job: updated,
          });
        },
        onUsageUpdated: () => {
          const g = db.getHomeGuardrailSettings(archive.profile.id);
          if (g) {
            homeGateway?.broadcastToProfile(archive.profile.id, {
              type: 'home:guardrails_updated',
              guardrails: g,
            });
          }
        },
      });
      return c.json({ job }, 202);
    } catch (err) {
      if (err instanceof SecurityToolBlockedError) {
        return c.json({ error: err.message, code: 'TOOL_BLOCKED', toolName: err.toolName }, 403);
      }
      if (err instanceof HomeQuotaExceededError) {
        return c.json(
          {
            error: err.message,
            code: 'HOME_QUOTA_LOCKED',
            guardrails: db.getHomeGuardrailSettings(archive.profile.id),
          },
          429
        );
      }
      return c.json({ error: err instanceof Error ? err.message : '工具派发失败' }, 400);
    }
  });

  app.post('/api/home/tools/interrupt', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      profileCode?: string;
      steeringText?: string;
    };
    const code = body.profileCode?.trim() || 'SZ-028';
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到成长档案' }, 404);
    const session = db.getOrCreateActiveHomeSession(archive.profile.id, 'create')!;

    try {
      const job = homeToolEngine.interruptAndSteer({
        profileId: archive.profile.id,
        anonCode: archive.profile.anonCode,
        sessionId: session.id,
        steeringText: body.steeringText?.trim() || '把窗外烟花改成大朵金色烟花',
        onUpdate: (updated) => {
          homeGateway?.broadcastToProfile(archive.profile.id, {
            type: 'home:job_update',
            job: updated,
          });
        },
      });
      return c.json({ job }, 202);
    } catch (err) {
      if (err instanceof HomeQuotaExceededError) {
        return c.json({ error: err.message, code: 'HOME_QUOTA_LOCKED' }, 429);
      }
      return c.json({ error: err instanceof Error ? err.message : '打断失败' }, 400);
    }
  });

  app.get('/api/home/memory/search', (c) => {
    const code = c.req.query('profile')?.trim() || 'SZ-028';
    const q = c.req.query('q')?.trim() || '';
    const archive = db.getGrowthArchive(code);
    if (!archive) return c.json({ error: '未找到成长档案' }, 404);
    const matches = retrieveRelevantMemories(archive.profile.interestMemory, q, 3);
    return c.json({ profileCode: archive.profile.anonCode, query: q, matches });
  });

  // Product B 居家费曼反偷懒护栏与动态白板接口（V3-2 收敛至唯一权威 + 乐观锁/幂等）
  app.post('/api/home/feynman', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      message?: string;
      profileCode?: string;
      boardId?: string;
      boardRev?: number;
      turnId?: string;
    };
    const msg = body.message ?? '';
    const baseCheck = evaluateFeynmanGuardrail(msg);
    const code = body.profileCode?.trim() || 'SZ-028';
    const archive = db.getGrowthArchive(code);

    if (archive) {
      const outcome = homeToolEngine.advanceFeynmanTurn(archive.profile.id, msg, {
        expectedBoardId: body.boardId,
        expectedBoardRev: body.boardRev,
        turnId: body.turnId,
      });
      let mentorReply = outcome.replyText;
      let tag = outcome.tag;
      if (!outcome.blockedCheat && !outcome.replayed && !outcome.conflict && outcome.stepPassed && adapter.generateCompanionReply) {
        try {
          const llm = await adapter.generateCompanionReply({
            mode: 'feynman',
            userMessage: msg,
            childNickname: archive.profile.nickname,
            feynmanTopic: outcome.board.topicTitle,
            feynmanProblem: outcome.board.problemText,
            feynmanStep: outcome.board.step,
          });
          mentorReply = sanitizeFeynmanResponse(llm.replyText, {
            solvedByChild: outcome.board.solvedByChild,
          });
          tag = llm.tag;
        } catch {
          // 回退到规则白板引导
        }
      }
      return c.json({
        isShortcutAsk: outcome.blockedCheat,
        mentorReply,
        tag,
        stepPassed: outcome.stepPassed,
        replayed: outcome.replayed ?? false,
        conflict: outcome.conflict ?? false,
        coach: outcome.coach,
        board: outcome.board,
        provider: adapter.providerName,
        llmModel: adapter.llmModel,
        allowedTools: HOME_ALLOWED_TOOLS,
      });
    }

    return c.json({
      ...baseCheck,
      allowedTools: HOME_ALLOWED_TOOLS,
    });
  });

  return app;
}
