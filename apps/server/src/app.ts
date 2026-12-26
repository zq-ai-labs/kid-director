import fs from 'node:fs';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  COURSE_TEMPLATES,
  HOME_ALLOWED_TOOLS,
  HONOR_BADGES,
  checkL1InputGuardrail,
  evaluateCritiqueSpecificity,
  evaluateFeynmanGuardrail,
  getCourseTemplate,
  validateSandboxHtml,
  type SafeReviewMode,
  type ScreenMode,
  type SessionStatus,
  type TemplateCode,
} from '@kid-director/shared';
import type { ModelAdapter } from './adapters/types.js';
import type { ServerConfig } from './config.js';
import type { KidDirectorDatabase } from './db/database.js';
import type { LocalMediaStorage } from './services/storage.js';
import type { ClassroomWsHub } from './ws/hub.js';

export interface AppDeps {
  config: ServerConfig;
  db: KidDirectorDatabase;
  adapter: ModelAdapter;
  storage: LocalMediaStorage;
  wsHub: ClassroomWsHub;
}

export function createApp(deps: AppDeps): Hono {
  const { config, db, adapter, storage, wsHub } = deps;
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
      allowHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // 本地上传媒体静态读取（草图 & 15 秒童声音频）
  app.get('/uploads/:filename', (c) => {
    const resolved = storage.resolveSafeFile(c.req.param('filename'));
    if (!resolved) return c.json({ error: '媒体文件不存在' }, 404);
    const bytes = fs.readFileSync(resolved.fullPath);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': resolved.contentType,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  });

  // 健康检查 & 元数据
  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      service: 'kid-director-server',
      provider: adapter.providerName,
      realtimeModel: adapter.realtimeModel,
      realtimeReady: adapter.realtimeReady,
      retentionDays: config.retentionDays,
      homeAllowedTools: HOME_ALLOWED_TOOLS,
      timestamp: new Date().toISOString(),
    })
  );

  app.get('/api/templates', (c) =>
    c.json({
      templates: COURSE_TEMPLATES,
      badges: HONOR_BADGES,
    })
  );

  // ===========================================================================
  // 1. 课堂会话管理（Class Sessions）
  // ===========================================================================
  app.get('/api/sessions', (c) => {
    const sessions = db.listSessions();
    return c.json({ sessions });
  });

  app.post('/api/sessions', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      title?: string;
      templateCode?: TemplateCode;
      safeMode?: SafeReviewMode;
      maxQuotaPerSeat?: number;
    };
    const code = (body.templateCode ?? 'S').toUpperCase() as TemplateCode;
    if (!getCourseTemplate(code)) {
      return c.json({ error: `无效课程模板代码: ${code}` }, 400);
    }

    const session = db.createSession({
      title: body.title,
      templateCode: code,
      safeMode: body.safeMode ?? 'standard',
      maxQuotaPerSeat: Math.max(1, Math.min(20, Number(body.maxQuotaPerSeat ?? config.defaultMaxQuota))),
      retentionDays: config.retentionDays,
    });

    // 为新课堂自动准备第 1 组引导席位，方便老师直接试演示
    db.joinOrCreateSeat(session.id, { nickname: '闪电猫', partnerNickname: '火箭熊' });

    const overview = db.getSessionOverview(session.id);
    return c.json({ session, overview }, 201);
  });

  app.get('/api/sessions/:idOrCode', (c) => {
    const overview = db.getSessionOverview(c.req.param('idOrCode'));
    if (!overview) return c.json({ error: '未找到该教室码或课堂，请核对 4 位教室码' }, 404);
    return c.json(overview);
  });

  app.patch('/api/sessions/:id', async (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as {
      status?: SessionStatus;
      safeMode?: SafeReviewMode;
      templateCode?: TemplateCode;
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

  // 兼容旧骨架路由 PATCH /api/sessions/:id/status
  app.patch('/api/sessions/:id/status', async (c) => {
    const target = db.findSession(c.req.param('id'));
    if (!target) return c.json({ error: '课堂不存在' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { status?: SessionStatus };
    const updated = db.updateSession(target.id, { status: body.status });
    if (!updated) return c.json({ error: '更新失败' }, 500);
    wsHub.broadcast(updated.id, {
      type: 'session:lock_changed',
      sessionId: updated.id,
      locked: updated.status === 'paused',
      status: updated.status,
    });
    return c.json({ session: updated });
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
      wsHub.broadcast(target.id, { type: 'seat:updated', sessionId: target.id, seatDetail: d });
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
    };

    const seatDetail = db.joinOrCreateSeat(target.id, body);
    if (!seatDetail) return c.json({ error: '入座失败' }, 500);
    wsHub.broadcast(target.id, { type: 'seat:updated', sessionId: target.id, seatDetail });
    return c.json({ seatDetail }, 201);
  });

  app.get('/api/seats/:seatId', (c) => {
    const detail = db.getSeatDetail(c.req.param('seatId'));
    if (!detail) return c.json({ error: '席位不存在' }, 404);
    return c.json(detail);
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
    wsHub.broadcast(sessionId, { type: 'seat:updated', sessionId, seatDetail: updated });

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
    wsHub.broadcast(updated.seat.sessionId, {
      type: 'seat:updated',
      sessionId: updated.seat.sessionId,
      seatDetail: updated,
    });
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
    };

    const templateCode = (body.templateCode ?? session.templateCode).toUpperCase() as TemplateCode;
    const tpl = getCourseTemplate(templateCode);
    if (!tpl) return c.json({ error: `无效课程模板: ${templateCode}` }, 400);

    const existingVersions = detail.creation?.versions ?? [];
    const isRevision = Boolean(body.forceRevision || (body.critiqueReason && body.critiqueReason.trim().length > 0));
    const confirmedText =
      body.confirmedText?.trim() ||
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
          },
          422
        );
      }
    }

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
        wsHub.broadcast(session.id, { type: 'seat:updated', sessionId: session.id, seatDetail: updatedDetail });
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

        return c.json({ seatDetail: updatedDetail, version, summaryNote: result.summaryNote }, 201);
      }

      // 图片 / 三格漫画生成与定向修改
      const prevUrl = existingVersions[existingVersions.length - 1]?.outputUrl;
      const result = await adapter.generateOrReviseArtwork({
        prompt: confirmedText,
        templateCode,
        previousImageUrl: prevUrl,
        critiqueReason: body.critiqueReason,
        isRevision,
      });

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
      wsHub.broadcast(session.id, { type: 'seat:updated', sessionId: session.id, seatDetail: updatedDetail });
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

      return c.json({ seatDetail: updatedDetail, version, safePromptUsed: result.safePromptUsed }, 201);
    } catch (err) {
      return c.json(
        {
          error: err instanceof Error ? err.message : '作品生成暂时失败，请稍后重试',
          code: 'GENERATION_FAILED',
        },
        502
      );
    }
  });

  // 教师人工审核：放行 或 拦截并安全重绘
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

    let safeReplacementUrl: string | undefined;
    if (!approved) {
      const tpl = getCourseTemplate(detail.creation.templateCode);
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
    }

    const updated = db.reviewVersion(seatId, versionNo, {
      approved,
      safeReplacementUrl,
      note: body.note,
    });
    if (!updated) return c.json({ error: '版本不存在' }, 404);

    const sessionId = updated.seat.sessionId;
    wsHub.broadcast(sessionId, { type: 'seat:updated', sessionId, seatDetail: updated });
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
    wsHub.broadcast(sessionId, { type: 'seat:updated', sessionId, seatDetail: updated });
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
    wsHub.broadcast(sessionId, { type: 'seat:updated', sessionId, seatDetail: updated });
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

    wsHub.broadcast(updated.seat.sessionId, {
      type: 'seat:updated',
      sessionId: updated.seat.sessionId,
      seatDetail: updated,
    });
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
    const profile = db.updateProfileMemory(c.req.param('codeOrId'), body.memories ?? []);
    if (!profile) return c.json({ error: '未找到该成长档案' }, 404);
    return c.json({ profile });
  });

  // Product B 居家费曼反偷懒护栏实时检查接口
  app.post('/api/home/feynman', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { message?: string };
    return c.json({
      ...evaluateFeynmanGuardrail(body.message ?? ''),
      allowedTools: HOME_ALLOWED_TOOLS,
    });
  });

  return app;
}
