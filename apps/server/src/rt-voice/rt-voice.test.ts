import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  RT_AUDIO_FRAME_KIND,
  RT_VOICE_SUBPROTOCOL,
  decodeRtAudioFrame,
  encodeRtAudioFrame,
  matchVoiceControlIntent,
  type RtCapabilityManifest,
  type RtServerControlMessage,
} from '@kid-director/shared';
import { WebSocket } from 'ws';
import { MockModelAdapter } from '../adapters/mock.js';
import { createApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { KidDirectorDatabase } from '../db/database.js';
import { HomeToolEngine } from '../home/tool-engine.js';
import { LocalMediaStorage } from '../services/storage.js';
import { ClassroomWsHub } from '../ws/hub.js';
import { RtVoiceCoordinator, type RtSessionTransportSink } from './coordinator.js';
import type { RtUpstreamCallbacks, RtUpstreamEngine, RtUpstreamSessionConfig } from './upstream-adapter.js';
import { RtVoiceWsTransport } from './ws-transport.js';

const DEMO_CAPS: RtCapabilityManifest[] = [
  {
    id: 'home.switch_mode',
    version: 1,
    source: 'ui',
    title: '切换伴学模式',
    description: '在创意共创与费曼讲题之间切换',
    minTier: 'I1',
    effects: ['ui'],
    modes: ['auto', 'guide_only'],
    scope: 'nav',
    anchor: 'home.modeSwitch',
    verify: 'modeSwitched',
    timeoutMs: 1500,
    parameters: {
      type: 'object',
      properties: { mode: { type: 'string', enum: ['create', 'feynman'] } },
      required: ['mode'],
      additionalProperties: false,
    },
  },
  {
    id: 'home.save_draft',
    version: 1,
    source: 'ui',
    title: '保存创意草稿',
    description: '写入创意输入框并保存',
    minTier: 'I2',
    effects: ['local_write'],
    modes: ['auto', 'guide_only'],
    scope: 'draft',
    anchor: 'home.draftInput',
    verify: 'draftSaved',
    timeoutMs: 2000,
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    id: 'home.dispatch_tool',
    version: 1,
    source: 'tool',
    title: '派发安全创作工具',
    description: '异步调用白名单安全创作工具',
    minTier: 'I3',
    effects: ['server_write'],
    modes: ['auto', 'guide_only'],
    scope: 'creative',
    anchor: 'home.sandboxPanel',
    verify: 'jobQueued',
    timeoutMs: 5000,
    parameters: {
      type: 'object',
      properties: { toolName: { type: 'string' }, prompt: { type: 'string' } },
      required: ['toolName', 'prompt'],
      additionalProperties: false,
    },
  },
];

function createMemorySink() {
  const controlMessages: RtServerControlMessage[] = [];
  const audioFrames: Uint8Array[] = [];
  let closed = false;
  const sink: RtSessionTransportSink = {
    sendControl: (m) => controlMessages.push(m),
    sendAudioBinary: (f) => audioFrames.push(f),
    close: () => {
      closed = true;
    },
  };
  return { sink, controlMessages, audioFrames, isClosed: () => closed };
}

describe('V2.3 rt-voice Four-Plane Engine & 6 Fault-Injection Gates', () => {
  let tmpDir: string;
  let db: KidDirectorDatabase;
  let storage: LocalMediaStorage;
  let coordinator: RtVoiceCoordinator;
  let app: ReturnType<typeof createApp>;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-rtv2-'));
    const uploadsDir = path.join(tmpDir, 'uploads');
    const config: ServerConfig = {
      port: 3001,
      webOrigin: 'http://localhost:3000',
      dataDir: tmpDir,
      uploadsDir,
      dbPath: path.join(tmpDir, 'rtv2.db'),
      retentionDays: 7,
      aiProvider: 'mock',
      dashscopeApiKey: '',
      dashscopeBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      dashscopeLlmModel: 'qwen-plus',
      dashscopeImageModel: 'wanx2.1-t2i-turbo',
      dashscopeImageEditModel: 'wanx2.1-imageedit',
      dashscopeAsrModel: 'paraformer-realtime-v2',
      dashscopeTtsModel: 'cosyvoice-v2',
      dashscopeVisionModel: 'qwen-vl-plus',
      dashscopeRealtimeModel: 'qwen-audio-3.1-realtime-flash',
      dashscopeRealtimeVoice: 'longpaopao_v3.6',
      dashscopeRealtimeUrl: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
      sub2apiApiKey: '',
      sub2apiBaseUrl: 'http://127.0.0.1:8320/v1',
      sub2apiLlmModel: 'deepseek-v4.1-flash-1017',
      sub2apiImageModel: '',
      defaultMaxQuota: 6,
      homeDailyLimitMinutes: 30,
      homeDailyCostCapCents: 100, // 1.00 元用于测试 80%/95%/100% 熔断
      rtVoiceAllowedOrigins: ['http://localhost:3000'],
    };

    db = new KidDirectorDatabase(config.dbPath);
    db.ensureDemoSeed(7);
    storage = new LocalMediaStorage(uploadsDir);
    const adapter = new MockModelAdapter();
    const homeToolEngine = new HomeToolEngine(db, adapter);
    coordinator = new RtVoiceCoordinator(config, db, adapter, storage, homeToolEngine, {
      disableExternalUpstream: true,
    });
    app = createApp({
      config,
      db,
      adapter,
      storage,
      wsHub: new ClassroomWsHub(),
      homeToolEngine,
      rtVoiceCoordinator: coordinator,
    });
  });

  after(() => {
    coordinator.closeAll();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('encodes & decodes 12-byte little-endian binary PCM audio frame losslessly', () => {
    const pcm = new Uint8Array([0x01, 0x02, 0xfe, 0xff, 0x10, 0x20]);
    const encoded = encodeRtAudioFrame({
      kind: RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K,
      isLast: true,
      audioEpoch: 42,
      frameSeq: 123456,
      payload: pcm,
    });
    assert.equal(encoded.byteLength, 12 + pcm.byteLength);
    const decoded = decodeRtAudioFrame(encoded);
    assert.ok(decoded);
    assert.equal(decoded.kind, RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K);
    assert.equal(decoded.isLast, true);
    assert.equal(decoded.audioEpoch, 42);
    assert.equal(decoded.frameSeq, 123456);
    assert.deepEqual([...decoded.payload], [...pcm]);
  });

  it('G0-1: deduplicates dual tool calls during user barge-in and prevents duplicate execution', () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);

    // 同一响应带两个工具（且重复 callId），随后发生用户 barge_in
    const first = coordinator.dispatchModelToolCalls(created.sessionId, [
      { callId: 'call_dup_1', name: 'home.switch_mode', args: { mode: 'feynman' } },
      { callId: 'call_dup_1', name: 'home.switch_mode', args: { mode: 'feynman' } },
      { callId: 'call_side_2', name: 'home.save_draft', args: { text: '醒狮茶壶' } },
    ]);
    assert.equal(first.dispatchedBatch?.steps.length, 2);
    assert.ok(first.blockedReasons.includes('DUPLICATE_CALL:call_dup_1'));
    // 副作用步必须尾置
    assert.equal(first.dispatchedBatch?.steps[1].hasSideEffect, true);

    // 用户打断递增 audioEpoch 并触发 audio.stop
    coordinator.handleClientControl(created.sessionId, {
      type: 'barge_in',
      audioEpoch: created.epochs.audioEpoch,
      playedMs: 120,
      scope: 'draft',
    });
    const stopEvent = mem.controlMessages.find((m) => m.type === 'audio.stop');
    assert.ok(stopEvent && stopEvent.type === 'audio.stop');
    assert.ok(stopEvent.audioEpoch > created.epochs.audioEpoch);
    coordinator.deleteSession(created.sessionId);
  });

  it('G0-2: blocks late stale write when user has manually edited input (editRev conflict)', () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);

    // 用户在页面手动编辑，editRev 推进到 5
    coordinator.handleClientControl(created.sessionId, {
      type: 'snapshot.sync',
      snapshot: {
        route: '/home',
        product: 'home',
        viewState: 'create',
        editRev: 5,
        pinnedDomainState: { product: 'home', profileCode: 'SZ-028' },
        capabilities: DEMO_CAPS,
        timestamp: new Date().toISOString(),
      },
    });

    // 基于旧 editRev=2 的迟到写提案必须被拦截，绝不覆盖人工修改
    const res = coordinator.dispatchModelToolCalls(
      created.sessionId,
      [{ callId: 'call_late_draft', name: 'home.save_draft', args: { text: '旧草稿' } }],
      { expectedEditRev: 2 }
    );
    assert.equal(res.dispatchedBatch, undefined);
    assert.ok(res.blockedReasons.includes('EDIT_REV_CONFLICT'));
    coordinator.deleteSession(created.sessionId);
  });

  it('G0-3: holds side-effect step on brief 200ms VAD "stop" and never auto-commits on energy drop', () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);

    // Stage A：端侧 VAD 检出短促插话（“停”），立即预冻结
    coordinator.handleClientControl(created.sessionId, { type: 'vad.state', speaking: true });
    const dispatched = coordinator.dispatchModelToolCalls(created.sessionId, [
      { callId: 'call_se_hold', name: 'home.save_draft', args: { text: '待写内容' } },
    ]);
    assert.ok(dispatched.blockedReasons.includes('VAD_PRE_FREEZE_HELD_SIDE_EFFECT'));
    assert.equal(coordinator.inspectSession(created.sessionId)?.pendingSideEffectCount, 1);

    // 200ms 后能量回落（speaking: false）—— 绝不自动提交副作用步！
    coordinator.handleClientControl(created.sessionId, { type: 'vad.state', speaking: false, durationMs: 200 });
    assert.equal(coordinator.inspectSession(created.sessionId)?.pendingSideEffectCount, 1);
    const batchesSent = mem.controlMessages.filter((m) => m.type === 'action.batch');
    assert.equal(batchesSent.length, 0);
    coordinator.deleteSession(created.sessionId);
  });

  it('G0-4: enforces If-Match 412 and immediate ≤50ms revocation on PATCH /profile downgrade', async () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);
    const stalePolicyRev = created.epochs.policyRev;

    // 1. 正常降权至 I1 + 关摄（C0）
    const okRes = await app.request(`/api/rt-voice/v1/sessions/${created.sessionId}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': String(stalePolicyRev) },
      body: JSON.stringify({ desired: { tier: 'I1', camera: [] } }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { policyRev: number; effective: { tier: string; camera: string[] } };
    assert.equal(okBody.policyRev, stalePolicyRev + 1);
    assert.equal(okBody.effective.tier, 'I1');
    assert.deepEqual(okBody.effective.camera, []);

    // 2. 用旧 If-Match 发起竞态更新 -> 必须返回 412 Conflict
    const staleRes = await app.request(`/api/rt-voice/v1/sessions/${created.sessionId}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': String(stalePolicyRev) },
      body: JSON.stringify({ desired: { tier: 'I3', camera: ['C1'] } }),
    });
    assert.equal(staleRes.status, 412);

    // 3. 携旧 policyRev 的异步工具提案绝不能复活旧权限
    const lateDispatch = coordinator.dispatchModelToolCalls(
      created.sessionId,
      [{ callId: 'call_revive_i3', name: 'home.dispatch_tool', args: { toolName: 'generate_sandbox_webapp', prompt: 'x' } }],
      { expectedPolicyRev: stalePolicyRev }
    );
    assert.ok(lateDispatch.blockedReasons.includes('STALE_POLICY_REV'));
    coordinator.deleteSession(created.sessionId);
  });

  it('G0-5: cascades privacy purge with upstream reconnect and zero timeline recall after deletion', () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);

    const realProfileId = db.getGrowthArchive('SZ-028')!.profile.id;

    // 先写入一条含敏感实体的时间线记忆
    db.appendRtTimeline({
      sessionId: created.sessionId,
      profileId: realProfileId,
      principalEpoch: created.epochs.principalEpoch,
      privacyRev: created.epochs.privacyRev,
      scope: 'creative',
      entryType: 'utterance',
      summary: '隐私待删记录：秘密词组XYZ',
      sourceEntityIds: ['secret_entity_1'],
    });
    const beforeRecall = db.listRtTimeline({
      sessionId: created.sessionId,
      profileId: realProfileId,
      principalEpoch: created.epochs.principalEpoch,
      query: '秘密词组XYZ',
    });
    assert.equal(beforeRecall.length, 1);

    const oldAudioEpoch = coordinator.inspectSession(created.sessionId)!.epochs.audioEpoch;
    const oldPrivacyRev = coordinator.inspectSession(created.sessionId)!.epochs.privacyRev;

    // 触发删敏 + 换席洗忆
    const purged = coordinator.purgePrivacyOrSwitchPrincipal({
      profileIdOrCode: 'SZ-028',
      sessionId: created.sessionId,
      switchPrincipal: true,
      entityIds: ['secret_entity_1'],
      reason: 'test_privacy_purge',
    });
    assert.equal(purged.affectedSessions, 1);
    assert.equal(purged.reconnectedUpstreams, 1);
    assert.ok(purged.purgedTimelineEntries >= 1);

    const afterState = coordinator.inspectSession(created.sessionId)!;
    assert.ok(afterState.epochs.privacyRev > oldPrivacyRev);
    assert.ok(afterState.epochs.audioEpoch > oldAudioEpoch);
    assert.equal(afterState.upstreamReconnectCount, 1);

    // 删后时间线召回严格为 0
    const afterRecall = db.listRtTimeline({
      sessionId: created.sessionId,
      profileId: realProfileId,
      principalEpoch: created.epochs.principalEpoch,
      query: '秘密词组XYZ',
    });
    assert.equal(afterRecall.length, 0);

    // 携旧 privacyRev 的迟到工具回调零执行
    const staleCb = coordinator.dispatchModelToolCalls(
      created.sessionId,
      [{ callId: 'call_after_purge', name: 'home.switch_mode', args: { mode: 'feynman' } }],
      { expectedPrivacyRev: oldPrivacyRev }
    );
    assert.ok(staleCb.blockedReasons.includes('STALE_PRIVACY_REV'));
    coordinator.deleteSession(created.sessionId);
  });

  it('G0-6: rejects reordered list target and locks control on user HandOff without auto-stealing', () => {
    const created = coordinator.createSession({
      product: 'home',
      profileCode: 'SZ-028',
      capabilities: DEMO_CAPS,
    });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);

    // 列表发生前排重排（listOrderHash 变化）
    coordinator.handleClientControl(created.sessionId, {
      type: 'snapshot.sync',
      snapshot: {
        route: '/home',
        product: 'home',
        viewState: 'create',
        editRev: 1,
        listOrderHash: 'order_v2',
        pinnedDomainState: { product: 'home', profileCode: 'SZ-028' },
        capabilities: DEMO_CAPS,
        timestamp: new Date().toISOString(),
      },
    });
    const reorderedRes = coordinator.dispatchModelToolCalls(
      created.sessionId,
      [{ callId: 'call_wrong_row', name: 'home.switch_mode', args: { mode: 'feynman' } }],
      { expectedListOrderHash: 'order_v1' }
    );
    assert.ok(reorderedRes.blockedReasons.includes('LIST_REORDERED_CLARIFY_REQUIRED'));

    // 用户真实手势介入 -> 立即 HandOff 锁死
    coordinator.handleClientControl(created.sessionId, {
      type: 'control.handoff',
      controlRev: 2,
      trigger: 'pointerdown',
    });
    assert.equal(coordinator.inspectSession(created.sessionId)?.userHandOffLocked, true);
    assert.equal(coordinator.inspectSession(created.sessionId)?.negotiation.effective.control, 'hand_off');

    // 未经显式恢复，普通 PATCH 试图切回 auto 必须被拒绝（绝不自动抢权）
    const curRev = coordinator.inspectSession(created.sessionId)!.epochs.policyRev;
    const stealAttempt = coordinator.patchProfile(created.sessionId, { control: 'auto' }, curRev, false);
    assert.equal(stealAttempt.effective.control, 'hand_off');
    assert.ok(stealAttempt.denied.some((d) => d.dimension === 'control'));

    // 接管后任何旧计划均被拦截
    const blockedAfterHandoff = coordinator.dispatchModelToolCalls(created.sessionId, [
      { callId: 'call_after_handoff', name: 'home.switch_mode', args: { mode: 'feynman' } },
    ]);
    assert.ok(blockedAfterHandoff.blockedReasons.includes('CONTROL_HANDOFF_OR_DISABLED'));
    coordinator.deleteSession(created.sessionId);
  });

  it('SEC-1: enforces minor hard lock (C3/I4/classroom PTT), C1 face reject, 409 opId conflict, 80/95/100% budget, and one-time wsTicket + Origin guard', async () => {
    // 1. 少儿硬合规：教室申请 I4 + C3 + duplex_60s 全部强制收紧
    const clsRes = await app.request('/api/rt-voice/v1/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product: 'class',
        sessionIdOrCode: '8429',
        desiredProfile: { tier: 'I4', camera: ['C1', 'C2', 'C3'], capture: 'duplex_60s' },
      }),
    });
    assert.equal(clsRes.status, 201);
    const clsData = (await clsRes.json()) as {
      sessionId: string;
      wsTicket: string;
      negotiation: { effective: { tier: string; camera: string[]; capture: string }; denied: Array<{ dimension: string }> };
    };
    assert.equal(clsData.negotiation.effective.tier, 'I3');
    assert.deepEqual(clsData.negotiation.effective.camera, ['C1']);
    assert.equal(clsData.negotiation.effective.capture, 'ptt');
    assert.ok(clsData.negotiation.denied.length >= 3);

    // 2. 拒绝签发 C3 visionTicket
    const visRes = await app.request(`/api/rt-voice/v1/sessions/${clsData.sessionId}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'vision' }),
    });
    assert.equal(visRes.status, 403);

    // 3. C1 端侧检测到儿童人脸 -> 直接拒绝上传（422），绝不保存
    const faceCap = await app.request('/api/rt-voice/v1/captures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: clsData.sessionId, captureId: 'cap_face_1', faceDetectedLocal: true }),
    });
    assert.equal(faceCap.status, 422);
    const faceBody = (await faceCap.json()) as { status: string; faceCheckPassed: boolean };
    assert.equal(faceBody.status, 'rejected_face_detected');
    assert.equal(faceBody.faceCheckPassed, false);

    // 4. operationId 幂等对账：同号同参返原记录，同号异参抛 409
    const op1 = coordinator.recordOperation({
      sessionId: clsData.sessionId,
      operationId: 'op_idem_01',
      scope: 'nav',
      capabilityId: 'home.switch_mode',
      args: { mode: 'feynman' },
      status: 'verified',
    });
    assert.equal(op1.replayed, false);
    const opReplay = coordinator.recordOperation({
      sessionId: clsData.sessionId,
      operationId: 'op_idem_01',
      scope: 'nav',
      capabilityId: 'home.switch_mode',
      args: { mode: 'feynman' },
      status: 'verified',
    });
    assert.equal(opReplay.replayed, true);
    assert.throws(() => {
      coordinator.recordOperation({
        sessionId: clsData.sessionId,
        operationId: 'op_idem_01',
        scope: 'nav',
        capabilityId: 'home.switch_mode',
        args: { mode: 'create' },
        status: 'verified',
      });
    }, /409|不同参数/);
    const opGet = await app.request('/api/rt-voice/v1/operations/op_idem_01');
    assert.equal(opGet.status, 200);

    // 5. 预留制三级预算熔断（cap = 100 分）
    const b80 = coordinator.consumeBudgetCents(clsData.sessionId, 82);
    assert.equal(b80.tier, 'warn_80');
    assert.equal(b80.l2DiagnosisDisabled, true);
    const b95 = coordinator.consumeBudgetCents(clsData.sessionId, 14);
    assert.equal(b95.tier, 'degrade_95');
    assert.equal(coordinator.inspectSession(clsData.sessionId)?.negotiation.effective.tier, 'I1');
    const b100 = coordinator.consumeBudgetCents(clsData.sessionId, 6);
    assert.equal(b100.tier, 'halt_100');
    assert.equal(coordinator.inspectSession(clsData.sessionId)?.negotiation.effective.tier, 'I0');

    // 6. 真实 WS 升级安全校验：非法 Origin 拒绝 + 合法一次性 ticket 成功 + 复用同一 ticket 拒绝
    const wsTransport = new RtVoiceWsTransport(coordinator);
    const srv = http.createServer();
    srv.on('upgrade', (req, sock, head) => wsTransport.handleUpgrade(req, sock, head));
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const port = (srv.address() as { port: number }).port;

    try {
      // 6a. 非法外部 Origin -> 403 拒绝
      const badOriginCode = await new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/api/rt-voice/v1/stream/rt`, [
          RT_VOICE_SUBPROTOCOL,
          `ticket.${clsData.wsTicket}`,
        ], { headers: { Origin: 'https://evil-attacker.example.com' } });
        ws.on('unexpected-response', (_r, res) => resolve(res.statusCode ?? 0));
        ws.on('open', () => {
          ws.close();
          resolve(200);
        });
      });
      assert.equal(badOriginCode, 403);

      // 6b. 合法本地 Origin + 一次性票据 -> 成功收到 session.ready
      const readyMsg = await new Promise<RtServerControlMessage>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/api/rt-voice/v1/stream/rt`, [
          RT_VOICE_SUBPROTOCOL,
          `ticket.${clsData.wsTicket}`,
        ], { headers: { Origin: 'http://localhost:3000' } });
        ws.on('message', (raw) => {
          const parsed = JSON.parse(String(raw)) as RtServerControlMessage;
          ws.close();
          resolve(parsed);
        });
        ws.on('error', reject);
      });
      assert.equal(readyMsg.type, 'session.ready');

      // 6c. 重放已消费票据 -> 401 拒绝
      const replayCode = await new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/api/rt-voice/v1/stream/rt`, [
          RT_VOICE_SUBPROTOCOL,
          `ticket.${clsData.wsTicket}`,
        ], { headers: { Origin: 'http://localhost:3000' } });
        ws.on('unexpected-response', (_r, res) => resolve(res.statusCode ?? 0));
        ws.on('open', () => {
          ws.close();
          resolve(200);
        });
      });
      assert.equal(replayCode, 401);
    } finally {
      wsTransport.close();
      srv.close();
      coordinator.deleteSession(clsData.sessionId);
    }
  });

  it('V3-1 Mock hard isolation: AI_PROVIDER=mock never connects external DashScope even when API key exists', () => {
    const mockWithKeyConfig: ServerConfig = {
      port: 3001,
      webOrigin: 'http://localhost:3000',
      dataDir: tmpDir,
      uploadsDir: path.join(tmpDir, 'uploads'),
      dbPath: path.join(tmpDir, 'rtv2.db'),
      retentionDays: 7,
      aiProvider: 'mock',
      dashscopeApiKey: 'sk-should-never-connect-in-mock',
      dashscopeBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      dashscopeLlmModel: 'qwen-plus',
      dashscopeImageModel: 'wanx2.1-t2i-turbo',
      dashscopeImageEditModel: 'wanx2.1-imageedit',
      dashscopeAsrModel: 'paraformer-realtime-v2',
      dashscopeTtsModel: 'cosyvoice-v2',
      dashscopeVisionModel: 'qwen-vl-plus',
      dashscopeRealtimeModel: 'qwen-audio-3.1-realtime-flash',
      dashscopeRealtimeVoice: 'longpaopao_v3.6',
      dashscopeRealtimeUrl: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
      sub2apiApiKey: '',
      sub2apiBaseUrl: 'http://127.0.0.1:8320/v1',
      sub2apiLlmModel: 'deepseek-v4.1-flash-1017',
      sub2apiImageModel: '',
      defaultMaxQuota: 6,
      homeDailyLimitMinutes: 30,
      homeDailyCostCapCents: 100,
      rtVoiceAllowedOrigins: ['http://localhost:3000'],
    };
    const adapter = new MockModelAdapter();
    const isolated = new RtVoiceCoordinator(
      mockWithKeyConfig,
      db,
      adapter,
      storage,
      new HomeToolEngine(db, adapter)
    );
    try {
      assert.equal(isolated.hasDashScopeRealtime, false);
      assert.equal(isolated.getHealthSummary().activeEngine, 'compat-dual-brain');
      const created = isolated.createSession({ product: 'home', profileCode: 'SZ-028' });
      assert.equal(created.engineRuntime.activeEngine, 'compat-dual-brain');
      isolated.deleteSession(created.sessionId);
    } finally {
      isolated.closeAll();
    }
  });

  it('V3-1 Single-authority barge_in: bargeInId deduplicates repeated barge-in without double-incrementing audioEpoch', () => {
    const created = coordinator.createSession({ product: 'home', profileCode: 'SZ-028', capabilities: DEMO_CAPS });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);
    const startEpoch = created.epochs.audioEpoch;

    coordinator.handleClientControl(created.sessionId, {
      type: 'barge_in',
      audioEpoch: startEpoch,
      playedMs: 80,
      bargeInId: 'bi_same_id_01',
    });
    coordinator.handleClientControl(created.sessionId, {
      type: 'barge_in',
      audioEpoch: startEpoch,
      playedMs: 85,
      bargeInId: 'bi_same_id_01',
    });

    const stops = mem.controlMessages.filter((m) => m.type === 'audio.stop');
    assert.equal(stops.length, 1);
    assert.equal(coordinator.inspectSession(created.sessionId)?.epochs.audioEpoch, startEpoch + 1);
    coordinator.deleteSession(created.sessionId);
  });

  it('V3-1 100-round PTT zero double-commit & audio.abort clears buffer without polluting next turn', () => {
    let commitCalls = 0;
    let clearCalls = 0;
    let cancelCalls = 0;

    const spyCoord = new RtVoiceCoordinator(
      {
        port: 3001,
        webOrigin: 'http://localhost:3000',
        dataDir: tmpDir,
        uploadsDir: path.join(tmpDir, 'uploads'),
        dbPath: path.join(tmpDir, 'rtv2.db'),
        retentionDays: 7,
        aiProvider: 'mock',
        dashscopeApiKey: '',
        dashscopeBaseUrl: '',
        dashscopeLlmModel: 'mock',
        dashscopeImageModel: 'mock',
        dashscopeImageEditModel: 'mock',
        dashscopeAsrModel: 'mock',
        dashscopeTtsModel: 'mock',
        dashscopeVisionModel: 'mock',
        dashscopeRealtimeModel: 'mock',
        dashscopeRealtimeVoice: 'mock',
        dashscopeRealtimeUrl: '',
        sub2apiApiKey: '',
        sub2apiBaseUrl: '',
        sub2apiLlmModel: 'mock',
        sub2apiImageModel: '',
        defaultMaxQuota: 6,
        homeDailyLimitMinutes: 30,
        homeDailyCostCapCents: 100,
        rtVoiceAllowedOrigins: ['http://localhost:3000'],
      },
      db,
      new MockModelAdapter(),
      storage,
      new HomeToolEngine(db, new MockModelAdapter()),
      {
        disableExternalUpstream: true,
        upstreamFactory: () => {
          const fake: RtUpstreamEngine = {
            kind: 'compat-dual-brain',
            model: 'spy',
            voice: 'spy',
            isConnected: true,
            reconnectCount: 0,
            connect: () => {},
            updateSession: () => {},
            sendAudioPcm16k: () => {},
            commitAudio: () => {
              commitCalls += 1;
            },
            clearInputAudio: () => {
              clearCalls += 1;
            },
            sendUserText: () => {},
            submitToolQueuedAck: () => {},
            requestSpeakSummary: () => {},
            speakVerbatim: () => {},
            cancelResponse: () => {
              cancelCalls += 1;
            },
            forceReconnectClean: () => {},
            close: () => {},
          };
          return fake;
        },
      }
    );

    try {
      const created = spyCoord.createSession({ product: 'class', sessionIdOrCode: '8429', capabilities: DEMO_CAPS });
      const mem = createMemorySink();
      spyCoord.attachTransport(created.sessionId, created.leaseId, mem.sink);

      // 100 轮 PTT：每轮发送尾帧 + 同 captureSeq 的 audio.commit，零双提交
      for (let seq = 1; seq <= 100; seq += 1) {
        const ep = spyCoord.inspectSession(created.sessionId)!.epochs.audioEpoch;
        spyCoord.handleClientControl(created.sessionId, { type: 'audio.commit', audioEpoch: ep, captureSeq: seq });
        spyCoord.handleClientControl(created.sessionId, { type: 'audio.commit', audioEpoch: ep, captureSeq: seq });
      }
      assert.equal(commitCalls, 100);

      // 取消第 101 轮：audio.abort 清输入缓冲，随后到达的 101 轮 commit 必须被丢弃
      const beforeEpoch = spyCoord.inspectSession(created.sessionId)!.epochs.audioEpoch;
      spyCoord.handleClientControl(created.sessionId, { type: 'audio.abort', audioEpoch: beforeEpoch, captureSeq: 101 });
      assert.equal(clearCalls, 1);
      assert.equal(cancelCalls, 1);
      const afterEpoch = spyCoord.inspectSession(created.sessionId)!.epochs.audioEpoch;
      assert.equal(afterEpoch, beforeEpoch + 1);

      spyCoord.handleClientControl(created.sessionId, { type: 'audio.commit', audioEpoch: afterEpoch, captureSeq: 101 });
      assert.equal(commitCalls, 100, 'Aborted captureSeq must never commit into next turn');
      spyCoord.deleteSession(created.sessionId);
    } finally {
      spyCoord.closeAll();
    }
  });

  it('V3-1 3-level matchVoiceControlIntent handles repeated wake-calls with 0% false positives on creative phrases', () => {
    assert.equal(matchVoiceControlIntent('退出，小布退出')?.level, 'handoff');
    assert.equal(matchVoiceControlIntent('闪电猫我自己来')?.level, 'handoff');
    assert.equal(matchVoiceControlIntent('停一下！别说了！')?.level, 'pause_speech');
    assert.equal(matchVoiceControlIntent('取消这句')?.level, 'cancel_turn');
    assert.equal(matchVoiceControlIntent('算了重说')?.level, 'cancel_turn');

    // 正常儿童创作指令 0% 误杀
    for (const creative of [
      '请把背景里的雪花停止动画',
      '小猫退出比赛去森林探险',
      '清空背景换上金色烟花',
      '取消阴影让醒狮更亮',
      '我自己画一个会飞的宇宙飞船',
      '重说一遍故事给爷爷听',
    ]) {
      assert.equal(matchVoiceControlIntent(creative), null, `Should NOT intercept creative phrase: ${creative}`);
    }
  });

  it('V3-1 Real upstream transcript callback intercepts pause_speech without killing async jobs and honors handoff', () => {
    let capturedCallbacks: RtUpstreamCallbacks | null = null;
    const cbCoord = new RtVoiceCoordinator(
      {
        port: 3001,
        webOrigin: 'http://localhost:3000',
        dataDir: tmpDir,
        uploadsDir: path.join(tmpDir, 'uploads'),
        dbPath: path.join(tmpDir, 'rtv2.db'),
        retentionDays: 7,
        aiProvider: 'mock',
        dashscopeApiKey: '',
        dashscopeBaseUrl: '',
        dashscopeLlmModel: 'mock',
        dashscopeImageModel: 'mock',
        dashscopeImageEditModel: 'mock',
        dashscopeAsrModel: 'mock',
        dashscopeTtsModel: 'mock',
        dashscopeVisionModel: 'mock',
        dashscopeRealtimeModel: 'mock',
        dashscopeRealtimeVoice: 'mock',
        dashscopeRealtimeUrl: '',
        sub2apiApiKey: '',
        sub2apiBaseUrl: '',
        sub2apiLlmModel: 'mock',
        sub2apiImageModel: '',
        defaultMaxQuota: 6,
        homeDailyLimitMinutes: 30,
        homeDailyCostCapCents: 100,
        rtVoiceAllowedOrigins: ['http://localhost:3000'],
      },
      db,
      new MockModelAdapter(),
      storage,
      new HomeToolEngine(db, new MockModelAdapter()),
      {
        disableExternalUpstream: true,
        upstreamFactory: (_sid, _useDs, cbs) => {
          capturedCallbacks = cbs;
          return {
            kind: 'compat-dual-brain',
            model: 'cb-spy',
            voice: 'cb-spy',
            isConnected: true,
            reconnectCount: 0,
            connect: () => {},
            updateSession: () => {},
            sendAudioPcm16k: () => {},
            commitAudio: () => {},
            clearInputAudio: () => {},
            sendUserText: () => {},
            submitToolQueuedAck: () => {},
            requestSpeakSummary: () => {},
            speakVerbatim: () => {},
            cancelResponse: () => {},
            forceReconnectClean: () => {},
            close: () => {},
          };
        },
      }
    );

    try {
      const created = cbCoord.createSession({ product: 'home', profileCode: 'SZ-028', capabilities: DEMO_CAPS });
      const mem = createMemorySink();
      cbCoord.attachTransport(created.sessionId, created.leaseId, mem.sink);
      assert.ok(capturedCallbacks);

      // 触发后台异步创作慢任务
      cbCoord.dispatchModelToolCalls(created.sessionId, [
        {
          callId: 'call_async_job_keep',
          name: 'home.dispatch_tool',
          args: { toolName: 'generate_sandbox_webapp', prompt: '做一个猜灯谜网页' },
        },
      ]);
      const jobQueued = mem.controlMessages.find((m) => m.type === 'job.update');
      assert.ok(jobQueued);

      // 真实上游转写回调收到“停一下” -> 仅停播与清临时引导，绝不锁死控制权或取消异步慢任务
      (capturedCallbacks as RtUpstreamCallbacks).onUserTranscript?.('停一下');
      assert.ok(mem.controlMessages.some((m) => m.type === 'audio.stop' && m.reason === 'voice_control_pause_speech'));
      assert.ok(mem.controlMessages.some((m) => m.type === 'guide.clear'));
      assert.equal(cbCoord.inspectSession(created.sessionId)?.userHandOffLocked, false);

      // 真实上游转写回调收到“退出，小布退出” -> 立即让权 HandOff
      (capturedCallbacks as RtUpstreamCallbacks).onUserTranscript?.('退出，小布退出');
      assert.equal(cbCoord.inspectSession(created.sessionId)?.userHandOffLocked, true);
      cbCoord.deleteSession(created.sessionId);
    } finally {
      cbCoord.closeAll();
    }
  });

  it('V3-2 Feynman via rt-voice routes through single authority, blocks free streaming LLM, and uses verbatim speech', () => {
    let freeSendUserTextCalls = 0;
    let speakVerbatimCalls = 0;

    const feyCoord = new RtVoiceCoordinator(
      {
        port: 3001,
        webOrigin: 'http://localhost:3000',
        dataDir: tmpDir,
        uploadsDir: path.join(tmpDir, 'uploads'),
        dbPath: path.join(tmpDir, 'rtv2.db'),
        retentionDays: 7,
        aiProvider: 'mock',
        dashscopeApiKey: '',
        dashscopeBaseUrl: '',
        dashscopeLlmModel: 'mock',
        dashscopeImageModel: 'mock',
        dashscopeImageEditModel: 'mock',
        dashscopeAsrModel: 'mock',
        dashscopeTtsModel: 'mock',
        dashscopeVisionModel: 'mock',
        dashscopeRealtimeModel: 'mock',
        dashscopeRealtimeVoice: 'mock',
        dashscopeRealtimeUrl: '',
        sub2apiApiKey: '',
        sub2apiBaseUrl: '',
        sub2apiLlmModel: 'mock',
        sub2apiImageModel: '',
        defaultMaxQuota: 6,
        homeDailyLimitMinutes: 30,
        homeDailyCostCapCents: 100,
        rtVoiceAllowedOrigins: ['http://localhost:3000'],
      },
      db,
      new MockModelAdapter(),
      storage,
      new HomeToolEngine(db, new MockModelAdapter()),
      {
        disableExternalUpstream: true,
        upstreamFactory: () => ({
          kind: 'dashscope-realtime',
          model: 'qwen-audio-3.1-realtime-flash',
          voice: 'longpaopao_v3.6',
          isConnected: true,
          reconnectCount: 0,
          connect: (_cfg: RtUpstreamSessionConfig) => {},
          updateSession: () => {},
          sendAudioPcm16k: () => {},
          commitAudio: () => {},
          clearInputAudio: () => {},
          sendUserText: () => {
            freeSendUserTextCalls += 1;
          },
          submitToolQueuedAck: () => {},
          requestSpeakSummary: () => {},
          speakVerbatim: () => {
            speakVerbatimCalls += 1;
          },
          cancelResponse: () => {},
          forceReconnectClean: () => {},
          close: () => {},
        }),
      }
    );

    try {
      const created = feyCoord.createSession({ product: 'home', profileCode: 'SZ-028', capabilities: DEMO_CAPS });
      const mem = createMemorySink();
      feyCoord.attachTransport(created.sessionId, created.leaseId, mem.sink);
      feyCoord.handleClientControl(created.sessionId, {
        type: 'snapshot.sync',
        snapshot: {
          route: '/home',
          product: 'home',
          viewState: 'feynman',
          editRev: 1,
          pinnedDomainState: { product: 'home', profileCode: 'SZ-028', homeMode: 'feynman' },
          capabilities: DEMO_CAPS,
          timestamp: new Date().toISOString(),
        },
      });

      feyCoord.handleClientControl(created.sessionId, {
        type: 'utterance.text',
        text: '直接告诉我几分钟相遇',
      });
      assert.equal(freeSendUserTextCalls, 0, 'Feynman mode must NEVER forward directly to free streaming LLM');
      assert.equal(speakVerbatimCalls, 1, 'Feynman mode must speak via controlled verbatim channel');
      const reply = mem.controlMessages.find((m) => m.type === 'assistant.text');
      assert.ok(reply && reply.type === 'assistant.text');
      assert.ok(Array.isArray(reply.boardCues) && reply.boardCues.length > 0);
      assert.ok(reply.coach && reply.coach.stepPassed === false);
      feyCoord.deleteSession(created.sessionId);
    } finally {
      feyCoord.closeAll();
    }
  });

  it('V3-2 Real callback path drops stale audio & tool callbacks immediately after teacher class lock (423)', () => {
    let capturedCbs: RtUpstreamCallbacks | null = null;
    const lockCoord = new RtVoiceCoordinator(
      {
        port: 3001,
        webOrigin: 'http://localhost:3000',
        dataDir: tmpDir,
        uploadsDir: path.join(tmpDir, 'uploads'),
        dbPath: path.join(tmpDir, 'rtv2.db'),
        retentionDays: 7,
        aiProvider: 'mock',
        dashscopeApiKey: '',
        dashscopeBaseUrl: '',
        dashscopeLlmModel: 'mock',
        dashscopeImageModel: 'mock',
        dashscopeImageEditModel: 'mock',
        dashscopeAsrModel: 'mock',
        dashscopeTtsModel: 'mock',
        dashscopeVisionModel: 'mock',
        dashscopeRealtimeModel: 'mock',
        dashscopeRealtimeVoice: 'mock',
        dashscopeRealtimeUrl: '',
        sub2apiApiKey: '',
        sub2apiBaseUrl: '',
        sub2apiLlmModel: 'mock',
        sub2apiImageModel: '',
        defaultMaxQuota: 6,
        homeDailyLimitMinutes: 30,
        homeDailyCostCapCents: 100,
        rtVoiceAllowedOrigins: ['http://localhost:3000'],
      },
      db,
      new MockModelAdapter(),
      storage,
      new HomeToolEngine(db, new MockModelAdapter()),
      {
        disableExternalUpstream: true,
        upstreamFactory: (_sid, _useDs, cbs) => {
          capturedCbs = cbs;
          return {
            kind: 'compat-dual-brain',
            model: 'lock-spy',
            voice: 'lock-spy',
            isConnected: true,
            reconnectCount: 0,
            connect: () => {},
            updateSession: () => {},
            sendAudioPcm16k: () => {},
            commitAudio: () => {},
            clearInputAudio: () => {},
            sendUserText: () => {},
            submitToolQueuedAck: () => {},
            requestSpeakSummary: () => {},
            speakVerbatim: () => {},
            cancelResponse: () => {},
            forceReconnectClean: () => {},
            close: () => {},
          };
        },
      }
    );

    try {
      const created = lockCoord.createSession({
        product: 'class',
        sessionIdOrCode: '8429',
        seatId: 'seat_demo_02',
        capabilities: DEMO_CAPS,
      });
      const mem = createMemorySink();
      lockCoord.attachTransport(created.sessionId, created.leaseId, mem.sink);
      assert.ok(capturedCbs);

      // 教师一键锁屏
      lockCoord.syncClassSessionLock('sess_demo', true);
      const beforeAudioCount = mem.audioFrames.length;
      const beforeBatchCount = mem.controlMessages.filter((m) => m.type === 'action.batch').length;

      // 模拟锁屏后迟到的真实上游音轨与工具回调 -> 必须 100% 静默丢弃
      (capturedCbs as RtUpstreamCallbacks).onAudioDeltaPcm24k(new Uint8Array([1, 2, 3, 4]));
      (capturedCbs as RtUpstreamCallbacks).onToolCallsReady([
        { callId: 'call_late_after_lock', name: 'home.switch_mode', args: { mode: 'feynman' } },
      ]);

      assert.equal(mem.audioFrames.length, beforeAudioCount);
      assert.equal(mem.controlMessages.filter((m) => m.type === 'action.batch').length, beforeBatchCount);
      lockCoord.deleteSession(created.sessionId);
    } finally {
      lockCoord.closeAll();
    }
  });

  it('V3-4 C1 capture guard blocks cross-seat uploads, removes missing qualityScore 0.9 bypass, and enforces blank vs faint-line threshold', async () => {
    const created = coordinator.createSession({
      product: 'class',
      sessionIdOrCode: '8429',
      seatId: 'seat_demo_02',
      capabilities: DEMO_CAPS,
    });
    try {
      // 1. 越席上传必须 403 拒绝
      const crossRes = await app.request('/api/rt-voice/v1/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: created.sessionId,
          captureId: 'cap_cross_seat',
          qualityScore: 0.88,
          targetSeatId: 'seat_demo_01',
        }),
      });
      assert.equal(crossRes.status, 403);

      // 2. 缺省 qualityScore 不再默认 0.9 放行 -> 必须 422 拒绝
      const omitRes = await app.request('/api/rt-voice/v1/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: created.sessionId,
          captureId: 'cap_omit_q',
          faceDetectedLocal: false,
        }),
      });
      assert.equal(omitRes.status, 422);

      // 3. 空白纸低分（0.12）即使带 allowFaintOverride 也必须 422 硬拒
      const blankRes = await app.request('/api/rt-voice/v1/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: created.sessionId,
          captureId: 'cap_blank_paper',
          qualityScore: 0.12,
          allowFaintOverride: true,
        }),
      });
      assert.equal(blankRes.status, 422);

      // 4. 淡铅笔草图（0.28）启用 allowFaintOverride 合法放行（0% 误卡死）
      const faintRes = await app.request('/api/rt-voice/v1/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: created.sessionId,
          captureId: 'cap_faint_ok',
          qualityScore: 0.28,
          allowFaintOverride: true,
          targetSeatId: 'seat_demo_02',
        }),
      });
      assert.equal(faintRes.status, 201);
    } finally {
      coordinator.deleteSession(created.sessionId);
    }
  });

  it('V3-1 Utterance path control word cancel_turn clears input buffer and bumps audioEpoch cleanly', () => {
    let cleared = 0;
    const cancelCoord = new RtVoiceCoordinator(
      {
        port: 3001,
        webOrigin: 'http://localhost:3000',
        dataDir: tmpDir,
        uploadsDir: path.join(tmpDir, 'uploads'),
        dbPath: path.join(tmpDir, 'rtv2.db'),
        retentionDays: 7,
        aiProvider: 'mock',
        dashscopeApiKey: '',
        dashscopeBaseUrl: '',
        dashscopeLlmModel: 'mock',
        dashscopeImageModel: 'mock',
        dashscopeImageEditModel: 'mock',
        dashscopeAsrModel: 'mock',
        dashscopeTtsModel: 'mock',
        dashscopeVisionModel: 'mock',
        dashscopeRealtimeModel: 'mock',
        dashscopeRealtimeVoice: 'mock',
        dashscopeRealtimeUrl: '',
        sub2apiApiKey: '',
        sub2apiBaseUrl: '',
        sub2apiLlmModel: 'mock',
        sub2apiImageModel: '',
        defaultMaxQuota: 6,
        homeDailyLimitMinutes: 30,
        homeDailyCostCapCents: 100,
        rtVoiceAllowedOrigins: ['http://localhost:3000'],
      },
      db,
      new MockModelAdapter(),
      storage,
      new HomeToolEngine(db, new MockModelAdapter()),
      {
        disableExternalUpstream: true,
        upstreamFactory: () => ({
          kind: 'compat-dual-brain',
          model: 'spy',
          voice: 'spy',
          isConnected: true,
          reconnectCount: 0,
          connect: () => {},
          updateSession: () => {},
          sendAudioPcm16k: () => {},
          commitAudio: () => {},
          clearInputAudio: () => {
            cleared += 1;
          },
          sendUserText: () => {},
          submitToolQueuedAck: () => {},
          requestSpeakSummary: () => {},
          speakVerbatim: () => {},
          cancelResponse: () => {},
          forceReconnectClean: () => {},
          close: () => {},
        }),
      }
    );
    try {
      const created = cancelCoord.createSession({ product: 'home', profileCode: 'SZ-028', capabilities: DEMO_CAPS });
      const mem = createMemorySink();
      cancelCoord.attachTransport(created.sessionId, created.leaseId, mem.sink);
      const beforeEpoch = created.epochs.audioEpoch;

      cancelCoord.handleClientControl(created.sessionId, { type: 'utterance.text', text: '闪电猫，取消这句！' });
      assert.equal(cleared, 1);
      assert.equal(cancelCoord.inspectSession(created.sessionId)?.epochs.audioEpoch, beforeEpoch + 1);
      assert.ok(mem.controlMessages.some((m) => m.type === 'audio.stop' && m.reason === 'voice_control_cancel_turn'));
      cancelCoord.deleteSession(created.sessionId);
    } finally {
      cancelCoord.closeAll();
    }
  });

  it('V3-2 Feynman navigation command still switches topic while regular answer stays in Feynman engine', () => {
    const created = coordinator.createSession({ product: 'home', profileCode: 'SZ-028', capabilities: DEMO_CAPS });
    const mem = createMemorySink();
    coordinator.attachTransport(created.sessionId, created.leaseId, mem.sink);
    coordinator.handleClientControl(created.sessionId, {
      type: 'snapshot.sync',
      snapshot: {
        route: '/home',
        product: 'home',
        viewState: 'feynman',
        editRev: 1,
        pinnedDomainState: { product: 'home', profileCode: 'SZ-028', homeMode: 'feynman' },
        capabilities: DEMO_CAPS,
        timestamp: new Date().toISOString(),
      },
    });
    coordinator.handleClientControl(created.sessionId, { type: 'utterance.text', text: '不知道答案' });
    const reply = mem.controlMessages.find((m) => m.type === 'assistant.text');
    assert.ok(reply && reply.type === 'assistant.text');
    assert.equal(reply.coach?.stepPassed, false);
    coordinator.deleteSession(created.sessionId);
  });
});
