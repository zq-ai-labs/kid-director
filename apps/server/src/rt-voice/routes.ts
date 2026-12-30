import { Hono } from 'hono';
import type { RtSessionCreateRequest, RtVoiceProfileConfig } from '@kid-director/shared';
import { RtVoiceCoordinator, RtVoiceError } from './coordinator.js';

function handleRtError(err: unknown) {
  if (err instanceof RtVoiceError) {
    return {
      status: err.statusCode as 400 | 401 | 403 | 404 | 409 | 412 | 429 | 500,
      body: { error: err.message, code: err.code, ...(err.details ?? {}) },
    };
  }
  return {
    status: 500 as const,
    body: { error: err instanceof Error ? err.message : 'rt-voice 内部错误', code: 'INTERNAL_ERROR' },
  };
}

/**
 * 挂载 V2.3 跨系统实时语音标准 REST 端点：/api/rt-voice/v1/*
 */
export function createRtVoiceRoutes(coordinator: RtVoiceCoordinator): Hono {
  const rt = new Hono();

  rt.get('/health', (c) => c.json({ ok: true, ...coordinator.getHealthSummary() }));

  // 1. 创建会话 + 签发单活 leaseId 与 30s 一次性 wsTicket
  rt.post('/sessions', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as Partial<RtSessionCreateRequest>;
      const created = coordinator.createSession({
        product: body.product === 'class' ? 'class' : 'home',
        profileCode: body.profileCode,
        sessionIdOrCode: body.sessionIdOrCode,
        seatId: body.seatId,
        desiredProfile: body.desiredProfile,
        capabilities: body.capabilities,
      });
      return c.json(created, 201);
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 2. 重连换发一次性 wsTicket（拒绝 C3 visionTicket）
  rt.post('/sessions/:id/tickets', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as { channel?: 'rt' | 'vision' };
      const res = coordinator.issueTicket(c.req.param('id'), body.channel ?? 'rt');
      return c.json(res, 201);
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 3. 七维策略热切换（支持 If-Match: policyRev，冲突返 412，收权 ≤50ms 生效）
  rt.patch('/sessions/:id/profile', async (c) => {
    try {
      const rawIfMatch = c.req.header('if-match');
      const parsedIfMatch =
        rawIfMatch !== undefined ? Number(rawIfMatch.replace(/^"|"$/g, '').trim()) : undefined;
      if (parsedIfMatch !== undefined && Number.isNaN(parsedIfMatch)) {
        return c.json({ error: '无效的 If-Match policyRev 头部', code: 'INVALID_IF_MATCH' }, 400);
      }
      const body = (await c.req.json().catch(() => ({}))) as {
        desired?: Partial<RtVoiceProfileConfig>;
        explicitUserResume?: boolean;
      } & Partial<RtVoiceProfileConfig>;
      const patch = body.desired ?? body;
      const result = coordinator.patchProfile(
        c.req.param('id'),
        patch,
        parsedIfMatch,
        Boolean(body.explicitUserResume)
      );
      return c.json(result);
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 4. C1 高清纸面草图上传与结构化采集（禁代理缓存与人脸上传）
  rt.post('/captures', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as {
        sessionId?: string;
        captureId?: string;
        imageDataUrl?: string;
        qualityScore?: number;
        faceDetectedLocal?: boolean;
        allowFaintOverride?: boolean;
        targetSeatId?: string;
      };
      if (!body.sessionId) {
        return c.json({ error: '缺少 sessionId', code: 'MISSING_SESSION_ID' }, 400);
      }
      const resp = coordinator.handleCaptureUpload({
        sessionId: body.sessionId,
        captureId: body.captureId,
        imageDataUrl: body.imageDataUrl,
        qualityScore: body.qualityScore,
        faceDetectedLocal: body.faceDetectedLocal,
        allowFaintOverride: body.allowFaintOverride,
        targetSeatId: body.targetSeatId,
      });
      c.header('Cache-Control', 'no-store');
      return c.json(resp, resp.status === 'accepted' ? 201 : 422);
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 5. 异步作业查询、取消与作用域转向
  rt.get('/jobs/:id', (c) => {
    const job = coordinator.findJobGlobal(c.req.param('id'));
    if (!job) return c.json({ error: '异步作业不存在', code: 'JOB_NOT_FOUND' }, 404);
    return c.json({ job });
  });

  rt.post('/jobs/:id/cancel', (c) => {
    const job = coordinator.cancelJobGlobal(c.req.param('id'));
    if (!job) return c.json({ error: '异步作业不存在', code: 'JOB_NOT_FOUND' }, 404);
    return c.json({ job });
  });

  rt.post('/jobs/:id/steer', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as {
        expectedGeneration?: number;
        steeringText?: string;
      };
      if (!body.steeringText?.trim()) {
        return c.json({ error: '请提供转向说明 steeringText', code: 'EMPTY_STEERING_TEXT' }, 400);
      }
      const job = coordinator.steerJobGlobal(
        c.req.param('id'),
        Number(body.expectedGeneration ?? 1),
        body.steeringText.trim()
      );
      return c.json({ job });
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 6. 断线/UNKNOWN 按 operationId 对账真实操作结果
  rt.get('/operations/:id', (c) => {
    const op = coordinator.getOperation(c.req.param('id'));
    if (!op) return c.json({ error: '操作账记录不存在', code: 'OPERATION_NOT_FOUND' }, 404);
    return c.json({ operation: op });
  });

  // 7. 换席/删敏显式洗忆接口（方便教师换席或家长一键清除上下文）
  rt.post('/sessions/:id/purge', async (c) => {
    try {
      const body = (await c.req.json().catch(() => ({}))) as {
        profileCode?: string;
        switchPrincipal?: boolean;
        entityIds?: string[];
        reason?: string;
      };
      const sessionId = c.req.param('id');
      const snapshot = coordinator.inspectSession(sessionId);
      if (!snapshot) return c.json({ error: '会话不存在', code: 'SESSION_NOT_FOUND' }, 404);
      const res = coordinator.purgePrivacyOrSwitchPrincipal({
        profileIdOrCode: body.profileCode || 'SZ-028',
        sessionId,
        switchPrincipal: Boolean(body.switchPrincipal),
        entityIds: body.entityIds,
        reason: body.reason || 'explicit_session_purge',
      });
      return c.json({ ok: true, ...res });
    } catch (err) {
      const mapped = handleRtError(err);
      return c.json(mapped.body, mapped.status);
    }
  });

  // 8. 幂等销毁会话、释放租约与上游连接
  rt.delete('/sessions/:id', (c) => {
    const deleted = coordinator.deleteSession(c.req.param('id'));
    return c.json({ ok: true, deleted });
  });

  return rt;
}
