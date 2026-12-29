import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { COURSE_TEMPLATES, validateSandboxHtml } from '@kid-director/shared';
import { MockModelAdapter } from './adapters/mock.js';
import { buildDinoVocabSandboxHtml, buildLionRiddleSandboxHtml } from './adapters/sandbox-templates.js';
import { Sub2ApiModelAdapter } from './adapters/sub2api.js';
import { createApp } from './app.js';
import type { ServerConfig } from './config.js';
import { KidDirectorDatabase } from './db/database.js';
import { createFeynmanBoardByTopic, processFeynmanTurn } from './home/feynman-engine.js';
import { LocalMediaStorage } from './services/storage.js';
import { ClassroomWsHub } from './ws/hub.js';

describe('KidDirector Core Engine & Guardrails', () => {
  let tmpDir: string;
  let db: KidDirectorDatabase;
  let wsHub: ClassroomWsHub;
  let app: ReturnType<typeof createApp>;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-test-'));
    const uploadsDir = path.join(tmpDir, 'uploads');
    const config: ServerConfig = {
      port: 3001,
      webOrigin: 'http://localhost:3000',
      dataDir: tmpDir,
      uploadsDir,
      dbPath: path.join(tmpDir, 'test.db'),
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
      defaultMaxQuota: 3,
      homeDailyLimitMinutes: 30,
      homeDailyCostCapCents: 500,
      rtVoiceAllowedOrigins: [],
    };

    db = new KidDirectorDatabase(config.dbPath);
    db.ensureDemoSeed(7);
    wsHub = new ClassroomWsHub();
    app = createApp({
      config,
      db,
      adapter: new MockModelAdapter(),
      storage: new LocalMediaStorage(uploadsDir),
      wsHub,
    });
  });

  after(() => {
    wsHub.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('loads seeded demo session by 4-digit join code 8429', async () => {
    const res = await app.request('/api/sessions/8429');
    assert.equal(res.status, 200);
    const data = (await res.json()) as { session: { id: string; joinCode: string }; seats: unknown[] };
    assert.equal(data.session.id, 'sess_demo');
    assert.equal(data.session.joinCode, '8429');
    assert.equal(data.seats.length, 4);
  });

  it('corrects children homophones without altering intent', async () => {
    const res = await app.request('/api/speech/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: '嗯那个我想画大红星师在马莲过春节', templateCode: 'S' }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as { correctedText: string; corrections: Array<{ from: string; to: string }> };
    assert.ok(data.correctedText.includes('醒狮'));
    assert.ok(data.correctedText.includes('马年'));
    assert.equal(data.corrections.length, 2);
  });

  it('enforces server-side L1 safety, vague critique coach, lock screen, and strict pre-approve', async () => {
    // 创建新课堂并开启严审模式
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'S', safeMode: 'strict_pre_approve', maxQuotaPerSeat: 2 }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      session: { id: string };
      overview: { seats: Array<{ seat: { id: string } }> };
    };
    const sessionId = created.session.id;
    const seatId = created.overview.seats[0]!.seat.id;

    // 1. L1 敏感词拦截
    const unsafeRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedText: '画一个血腥暴力场景' }),
    });
    assert.equal(unsafeRes.status, 400);

    // 2. 正常初稿生成，严审模式应进入 pending
    const v1Res = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedText: '给爷爷设计的红色醒狮泡茶机器人，深圳湾烟花夜景' }),
    });
    assert.equal(v1Res.status, 201);
    const v1Data = (await v1Res.json()) as { version: { versionNo: number; auditStatus: string } };
    assert.equal(v1Data.version.versionNo, 1);
    assert.equal(v1Data.version.auditStatus, 'pending');

    // 3. 教师拦截并安全重绘
    const reviewRes = await app.request(`/api/seats/${seatId}/versions/1/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved: false }),
    });
    assert.equal(reviewRes.status, 200);
    const reviewed = (await reviewRes.json()) as {
      seatDetail: { creation: { versions: Array<{ auditStatus: string }> } };
    };
    assert.equal(reviewed.seatDetail.creation.versions[0]!.auditStatus, 'approved');

    // 4. 笼统修改意见触发思考向导拦截 (422)
    const vagueRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ critiqueReason: '不好看，帮我改好看点', forceRevision: true }),
    });
    assert.equal(vagueRes.status, 422);

    // 5. 教师一键锁屏 -> 服务端硬拒绝 (423 Locked)
    await app.request(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'paused' }),
    });
    const lockedRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        critiqueReason: '保留红醒狮主体，把背景换成温暖原木茶桌和深圳湾烟花',
        forceRevision: true,
      }),
    });
    assert.equal(lockedRes.status, 423);

    // 6. 解锁后正常迭代成功，且再超配额会被 429 拒绝
    await app.request(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'active' }),
    });
    const v2Res = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        critiqueReason: '保留红醒狮主体，把背景换成温暖原木茶桌和深圳湾烟花',
        forceRevision: true,
      }),
    });
    assert.equal(v2Res.status, 201);

    const quotaRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        critiqueReason: '保留主体，把茶杯颜色换成青花瓷风格并调亮灯笼光芒',
        forceRevision: true,
      }),
    });
    assert.equal(quotaRes.status, 429);
  });

  it('generates safe Module E sandbox webapp and syncs Home creation to unified SZ-028 archive', async () => {
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'E' }),
    });
    const created = (await createRes.json()) as {
      overview: { seats: Array<{ seat: { id: string } }> };
    };
    const seatId = created.overview.seats[0]!.seat.id;

    const webRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        confirmedText: '做一个恐龙英语单词闯关小网页，答错不直接报答案并加词根线索',
        templateCode: 'E',
      }),
    });
    assert.equal(webRes.status, 201);
    const webData = (await webRes.json()) as { version: { htmlCode: string } };
    assert.ok(webData.version.htmlCode.includes('Herbivore'));
    assert.equal(validateSandboxHtml(webData.version.htmlCode).safe, true);

    // 费曼反偷懒护栏
    const feynmanRes = await app.request('/api/home/feynman', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '太难了你直接告诉我答案是多少嘛' }),
    });
    assert.equal(feynmanRes.status, 200);
    const feynmanData = (await feynmanRes.json()) as { isShortcutAsk: boolean };
    assert.equal(feynmanData.isShortcutAsk, true);

    // 居家同步至 SZ-028 统一成长档案
    const syncRes = await app.request('/api/profiles/SZ-028/home-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '醒狮新春猜灯谜小网页', templateCode: 'E' }),
    });
    assert.equal(syncRes.status, 201);
    const archive = (await syncRes.json()) as { items: Array<{ creation: { sourceProduct: string } }> };
    assert.ok(archive.items.some((i) => i.creation.sourceProduct === 'class'));
    assert.ok(archive.items.some((i) => i.creation.sourceProduct === 'home'));
  });

  it('enforces Stage 2 Product B parent PIN auth, daily quota circuit-breaker, tool whitelist, and memory search', async () => {
    // 1. 拉取居家引导态
    const bootRes = await app.request('/api/home/bootstrap/SZ-028');
    assert.equal(bootRes.status, 200);
    const boot = (await bootRes.json()) as {
      activeSession: { id: string };
      guardrails: { dailyLimitMinutes: number; limitReached: boolean };
    };
    assert.equal(boot.guardrails.dailyLimitMinutes, 30);
    assert.equal(boot.guardrails.limitReached, false);

    // 2. 未鉴权修改家长护栏返回 401
    const unauthRes = await app.request('/api/home/guardrails/SZ-028', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dailyLimitMinutes: 45 }),
    });
    assert.equal(unauthRes.status, 401);

    // 3. 错误 PIN 返回 401；正确默认演示 PIN (1234) 返回 parentToken
    const badPinRes = await app.request('/api/home/pin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileCode: 'SZ-028', pin: '9999' }),
    });
    assert.equal(badPinRes.status, 401);

    const okPinRes = await app.request('/api/home/pin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileCode: 'SZ-028', pin: '1234' }),
    });
    assert.equal(okPinRes.status, 200);
    const pinData = (await okPinRes.json()) as { parentToken: string };
    assert.ok(pinData.parentToken.startsWith('pt_'));

    // 4. 物理隔离非白名单危险工具（如 exec_shell）-> 403 TOOL_BLOCKED
    const blockedToolRes = await app.request('/api/home/tools/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileCode: 'SZ-028',
        toolName: 'exec_shell',
        prompt: 'rm -rf /',
      }),
    });
    assert.equal(blockedToolRes.status, 403);
    const blockedData = (await blockedToolRes.json()) as { code: string };
    assert.equal(blockedData.code, 'TOOL_BLOCKED');

    // 5. 白名单工具正常异步派发（202 + Tool Preamble）+ 实时打断热改
    const okToolRes = await app.request('/api/home/tools/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileCode: 'SZ-028',
        toolName: 'generate_sandbox_webapp',
        prompt: '做一个醒狮新春猜灯谜小网页',
      }),
    });
    assert.equal(okToolRes.status, 202);
    const jobData = (await okToolRes.json()) as { job: { jobRef: string; preambleText: string } };
    assert.ok(jobData.job.jobRef.startsWith('job_'));
    assert.ok(jobData.job.preambleText.length > 10);

    const steerRes = await app.request('/api/home/tools/interrupt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileCode: 'SZ-028',
        steeringText: '把窗外烟花改成大朵金色烟花',
      }),
    });
    assert.equal(steerRes.status, 202);

    // 6. 中文正向兴趣记忆检索
    const memRes = await app.request('/api/home/memory/search?profile=SZ-028&q=我想画深圳湾醒狮烟花');
    assert.equal(memRes.status, 200);
    const memData = (await memRes.json()) as { matches: string[] };
    assert.ok(memData.matches.length >= 1);
    assert.ok(memData.matches[0]!.includes('醒狮'));

    // 7. 家长调低限额为 5 分钟 + 心跳上报 360 秒触发每日时长硬熔断 (429 HOME_QUOTA_LOCKED)
    const tightenRes = await app.request('/api/home/guardrails/SZ-028', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pinData.parentToken}`,
      },
      body: JSON.stringify({ dailyLimitMinutes: 5 }),
    });
    assert.equal(tightenRes.status, 200);

    const hbRes = await app.request(`/api/home/sessions/${boot.activeSession.id}/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ durationSec: 360 }),
    });
    assert.equal(hbRes.status, 429);

    // 熔断状态下连合法白名单工具也必须被 429 拒绝
    const lockedToolRes = await app.request('/api/home/tools/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileCode: 'SZ-028',
        toolName: 'generate_sandbox_webapp',
        prompt: '再玩一会儿',
      }),
    });
    assert.equal(lockedToolRes.status, 429);

    // 家长用 parentToken 延长限额后立即解封
    const extendRes = await app.request('/api/home/guardrails/SZ-028', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pinData.parentToken}`,
      },
      body: JSON.stringify({ dailyLimitMinutes: 45 }),
    });
    assert.equal(extendRes.status, 200);
    const extended = (await extendRes.json()) as { guardrails: { limitReached: boolean } };
    assert.equal(extended.guardrails.limitReached, false);
  });

  it('supports Module B 3-panel comic generation, iPad audio transcribe/TTS, session export report, and demo reset', async () => {
    // 1. 模块 B 三格连环画初版 + 指定第 3 格定向修订
    const createB = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'B' }),
    });
    const bSession = (await createB.json()) as {
      session: { id: string };
      overview: { seats: Array<{ seat: { id: string } }> };
    };
    const seatId = bSession.overview.seats[0]!.seat.id;

    const comicV1 = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateCode: 'B',
        confirmedText: '怕黑的机器小橘猫停电后得到萤火虫帮助的三格故事',
        panelDrafts: [
          '第一格：怕黑的机器小橘猫戴着小红围巾提着灯笼',
          '第二格：突然停电发光电池变暗',
          '第三格：萤火虫飞来点亮整条路',
        ],
      }),
    });
    assert.equal(comicV1.status, 201);
    const v1Json = (await comicV1.json()) as { version: { comicPanels?: Array<{ panelNo: number }> } };
    assert.equal(v1Json.version.comicPanels?.length, 3);

    const comicV2 = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateCode: 'B',
        forceRevision: true,
        targetPanelNo: 3,
        critiqueReason: '保留小橘猫圆眼睛和红围巾造型，把第三格的萤火虫光芒画得更温暖明亮',
      }),
    });
    assert.equal(comicV2.status, 201);
    const v2Json = (await comicV2.json()) as { version: { comicPanels?: Array<{ caption: string }> } };
    assert.ok(v2Json.version.comicPanels?.[2]?.caption.includes('已按导演意见优化'));

    // 2. iPad 后端录音转写 + TTS 朗读接口
    const asrRes = await app.request('/api/speech/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateCode: 'B',
        hintText: '嗯那个机器小橘帽提着灯笼在深正弯散步',
      }),
    });
    assert.equal(asrRes.status, 200);
    const asrJson = (await asrRes.json()) as { correctedText: string };
    assert.ok(asrJson.correctedText.includes('橘猫'));
    assert.ok(asrJson.correctedText.includes('深圳湾'));

    const ttsRes = await app.request('/api/speech/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '请和质检官一起读一遍' }),
    });
    assert.equal(ttsRes.status, 200);

    // 3. 整场脱敏教学复盘报告 & 演示课堂一键重置 & 局域网探测
    const reportRes = await app.request('/api/sessions/8429/report');
    assert.equal(reportRes.status, 200);
    const reportJson = (await reportRes.json()) as { groups: unknown[]; privacyStatement: string };
    assert.equal(reportJson.groups.length, 4);
    assert.ok(reportJson.privacyStatement.includes('匿名'));

    const netRes = await app.request('/api/network-info');
    assert.equal(netRes.status, 200);

    const resetRes = await app.request('/api/sessions/demo/reset', { method: 'POST' });
    assert.equal(resetRes.status, 200);
    const resetJson = (await resetRes.json()) as { overview: { seats: unknown[] } };
    assert.equal(resetJson.overview.seats.length, 4);
  });

  it('routes OpenAI-compatible requests through Sub2ApiModelAdapter with deepseek-v4.1-flash-1017', async () => {
    const origFetch = globalThis.fetch;
    const seenModels: string[] = [];
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: Array<{ content: string }> };
      seenModels.push(body.model ?? '');
      const sys = body.messages?.[0]?.content ?? '';
      let content = '你已经发现速度关系啦！下一步想想两人 1 分钟一共走多少米？';
      if (sys.includes('轻纠偏')) {
        content = JSON.stringify({
          correctedText: '大红醒狮在深圳湾看烟花',
          corrections: [{ from: '星师', to: '醒狮' }],
        });
      } else if (sys.includes('少儿互动网页生成器')) {
        content = '<!DOCTYPE html><html><body><h1>醒狮小游戏</h1><button>开始</button></body></html>';
      }
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const subAdapter = new Sub2ApiModelAdapter({
        apiKey: 'sk-test-dummy',
        baseUrl: 'http://127.0.0.1:8320/v1',
        llmModel: 'deepseek-v4.1-flash-1017',
      });
      const asr = await subAdapter.correctChildSpeech('嗯那个大红星师在深圳湾看烟花', 'S');
      assert.equal(asr.correctedText, '大红醒狮在深圳湾看烟花');

      const web = await subAdapter.generateSandboxWebapp({
        prompt: '做个醒狮猜谜网页',
        isRevision: false,
      });
      assert.equal(web.provider, 'sub2api');
      assert.ok(web.htmlCode.includes('醒狮小游戏'));

      const reply = await subAdapter.generateCompanionReply({
        mode: 'feynman',
        userMessage: '我觉得应该先算每分钟合走多少米',
        feynmanStep: 2,
      });
      assert.equal(reply.provider, 'sub2api');
      assert.ok(reply.replyText.length > 5);
      assert.ok(seenModels.every((m) => m === 'deepseek-v4.1-flash-1017'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('exposes voice reserved capabilities in /api/health and serves AI inspiration & critique helper endpoints', async () => {
    const healthRes = await app.request('/api/health');
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      capabilities: {
        llm: { status: string };
        speechAsr: { status: string };
        speechTts: { status: string };
        realtimeVoice: { status: string };
      };
    };
    assert.equal(health.capabilities.speechAsr.status, 'reserved');
    assert.equal(health.capabilities.speechTts.status, 'reserved');
    assert.equal(health.capabilities.realtimeVoice.status, 'reserved');

    const inspRes = await app.request('/api/ai/inspiration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'S', currentText: '给爷爷设计的红色醒狮机器人' }),
    });
    assert.equal(inspRes.status, 200);
    const insp = (await inspRes.json()) as { suggestions: Array<{ appendSnippet: string }>; coachTip: string };
    assert.equal(insp.suggestions.length, 3);
    assert.ok(insp.coachTip.length > 5);

    const critRes = await app.request('/api/ai/critique-helper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateCode: 'S',
        currentPrompt: '大红醒狮泡茶机器人',
        vagueCritique: '不好看，想改温暖一点',
      }),
    });
    assert.equal(critRes.status, 200);
    const crit = (await critRes.json()) as { suggestions: Array<{ rewriteSentence: string }> };
    assert.equal(crit.suggestions.length, 3);

    // L1 安全护栏同样覆盖新接口
    const unsafeInsp = await app.request('/api/ai/inspiration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'S', currentText: '血腥暴力场景' }),
    });
    assert.equal(unsafeInsp.status, 400);

    // 教师中控台 AI 课中教学洞察接口（匿名脱敏输入）
    const insightRes = await app.request('/api/sessions/8429/ai-insights', { method: 'POST' });
    assert.equal(insightRes.status, 200);
    const insights = (await insightRes.json()) as {
      headline: string;
      priorityGroups: Array<{ groupLabel: string; actionTip: string }>;
      nextTalkTrack: string;
      showcaseHighlight: string;
    };
    assert.ok(insights.headline.length > 5);
    assert.ok(insights.priorityGroups.length >= 1);
    assert.ok(insights.nextTalkTrack.length > 5);
    assert.ok(insights.showcaseHighlight.length > 5);

    // 管理台全局汇总指标与测试课堂安全归档清理（且保护默认演示课不可删）
    const sumRes = await app.request('/api/admin/summary');
    assert.equal(sumRes.status, 200);
    const summary = (await sumRes.json()) as { totalSessions: number; totalSeats: number; totalVersions: number };
    assert.ok(summary.totalSessions >= 1);
    assert.ok(summary.totalSeats >= 4);

    const delDemoRes = await app.request('/api/sessions/sess_demo', { method: 'DELETE' });
    assert.equal(delDemoRes.status, 400);

    const tmpCreate = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '临时清理测试课', templateCode: 'C' }),
    });
    const tmpJson = (await tmpCreate.json()) as { session: { id: string } };
    const delTmpRes = await app.request(`/api/sessions/${tmpJson.session.id}`, { method: 'DELETE' });
    assert.equal(delTmpRes.status, 200);
  });

  it('generates parent AI growth summary, guards memory PII, supports multi-subject Feynman topics, and installs DB indexes', async () => {
    // 1. 家长 AI 温柔成长评语摘要
    const pSumRes = await app.request('/api/profiles/SZ-028/ai-growth-summary', { method: 'POST' });
    assert.equal(pSumRes.status, 200);
    const pSum = (await pSumRes.json()) as { summaryText: string; strengthTags: string[]; homePlayTip: string };
    assert.ok(pSum.summaryText.length > 20);
    assert.equal(pSum.strengthTags.length, 3);
    assert.ok(pSum.homePlayTip.length > 10);

    // 2. 记忆编辑隐私与安全护栏（拦截手机号与敏感词）
    const piiMem = await app.request('/api/profiles/SZ-028/memory', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: ['联系手机 13800138000'] }),
    });
    assert.equal(piiMem.status, 400);

    const safeMem = await app.request('/api/profiles/SZ-028/memory', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memories: ['喜欢醒狮与深圳湾夜景', '热爱恐龙科学画'] }),
    });
    assert.equal(safeMem.status, 200);

    // 3. 费曼白板跨学科多题库 + 反偷懒护栏
    const rabbitBoard = createFeynmanBoardByTopic('chicken_rabbit');
    assert.ok(rabbitBoard.topicTitle.includes('鸡兔同笼'));
    const circuitBoard = createFeynmanBoardByTopic('circuit');
    assert.ok(circuitBoard.topicTitle.includes('串联与并联'));
    const poetryBoard = createFeynmanBoardByTopic('poetry');
    assert.ok(poetryBoard.topicTitle.includes('春风又绿江南岸'));
    const cheatCheck = processFeynmanTurn(rabbitBoard, '你直接告诉我鸡和兔各有几只答案吧');
    assert.equal(cheatCheck.blockedCheat, true);

    // 跨学科 Step 2/3 提示语隔离校验（严禁鸡兔同笼/电路/古诗串台出现“500米/相遇点”）
    const rabbitStep2 = processFeynmanTurn(rabbitBoard, '如果 10 只小动物全都是鸡，多出了 8 只脚！');
    assert.equal(rabbitStep2.board.step, 2);
    assert.ok(rabbitStep2.board.visualHint.includes('兔子'));
    assert.ok(!rabbitStep2.board.visualHint.includes('500'));
    assert.ok(!rabbitStep2.board.visualHint.includes('相遇点'));

    const circuitStep2 = processFeynmanTurn(circuitBoard, '串联只有一条路，拧松一颗灯泡就全灭了！');
    assert.equal(circuitStep2.board.step, 2);
    assert.ok(circuitStep2.board.visualHint.includes('串联'));
    assert.ok(!circuitStep2.board.visualHint.includes('500'));

    const poetryStep2 = processFeynmanTurn(poetryBoard, '绿字把形容词变成动词，画面一下子就有春天色彩！');
    assert.equal(poetryStep2.board.step, 2);
    assert.ok(poetryStep2.board.visualHint.includes('绿'));
    assert.ok(!poetryStep2.board.visualHint.includes('500'));

    // 4. 数据库 WAL 模式与高频索引存在性校验
    const idxRows = db.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'")
      .all() as Array<{ name: string }>;
    assert.ok(idxRows.length >= 6);
  });

  it('Club v1: creates 4 physical stations with 8 independent seats/profiles and idempotent A/B turn relay', async () => {
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '俱乐部 4 工位双人接力班',
        templateCode: 'C',
        classroomMode: 'challenge',
        clubStations: 4,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      session: { id: string; classroomMode: string; activeTurn: string };
      overview: {
        seats: Array<{ seat: { id: string; stationNo: number; turnSlot: string; anonCode: string; nickname: string } }>;
        metrics: { stationsCount: number };
      };
    };
    assert.equal(created.session.classroomMode, 'challenge');
    assert.equal(created.session.activeTurn, 'A');
    assert.equal(created.overview.seats.length, 8);
    assert.equal(created.overview.metrics.stationsCount, 4);

    const uniqueCodes = new Set(created.overview.seats.map((s) => s.seat.anonCode));
    assert.equal(uniqueCodes.size, 8);

    // 幂等切 B 轮两次，绝不误翻回 A 轮
    const turn1 = await app.request(`/api/sessions/${created.session.id}/switch-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turn: 'B' }),
    });
    assert.equal(turn1.status, 200);
    const turn2 = await app.request(`/api/sessions/${created.session.id}/switch-turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turn: 'B' }),
    });
    assert.equal(turn2.status, 200);
    const t2Json = (await turn2.json()) as { session: { activeTurn: string } };
    assert.equal(t2Json.session.activeTurn, 'B');

    // 单工位接力切回对方独立席位，作品与档案零串写
    const seat1A = created.overview.seats.find((s) => s.seat.stationNo === 1 && s.seat.turnSlot === 'A')!;
    const relayRes = await app.request(`/api/seats/${seat1A.seat.id}/relay`, { method: 'POST' });
    assert.equal(relayRes.status, 200);
    const relayJson = (await relayRes.json()) as { created: boolean; partnerSeat: { seat: { id: string; turnSlot: string; anonCode: string } } };
    assert.equal(relayJson.created, false);
    assert.equal(relayJson.partnerSeat.seat.turnSlot, 'B');
    assert.notEqual(relayJson.partnerSeat.seat.id, seat1A.seat.id);
    assert.notEqual(relayJson.partnerSeat.seat.anonCode, seat1A.seat.anonCode);
  });

  it('Club v1: enforces formal blank-prompt block, long-fluff vague critique catch, constraints & honest keep_v1 verdict', async () => {
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'C', classroomMode: 'guided' }),
    });
    const created = (await createRes.json()) as {
      overview: { seats: Array<{ seat: { id: string } }> };
    };
    const seatId = created.overview.seats[0]!.seat.id;

    // 正式课堂拒绝空白 V1 直接提交
    const emptyRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedText: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    // 正常提交 V1
    const v1Res = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedText: '给小学生设计的静音书桌收纳螃蟹机器人，带透明草稿托盘' }),
    });
    assert.equal(v1Res.status, 201);

    // 超 22 字纯空话改稿指令同样必须被 422 拦截
    const longFluffRes = await app.request(`/api/seats/${seatId}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        forceRevision: true,
        critiqueReason: '我觉得这张图特别不好看请你帮我重新画一张更好看的吧真的太普通了',
      }),
    });
    assert.equal(longFluffRes.status, 422);

    // 质检官保存多约束勾选与“还没改到位，决定保留 V1”诚实结论
    const cRes = await app.request(`/api/seats/${seatId}/constraints`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        constraintsState: { c_mechanism: 'passed', c_safety: 'missing' },
        reviewVerdict: 'keep_v1',
      }),
    });
    assert.equal(cRes.status, 200);
    const cJson = (await cRes.json()) as {
      seatDetail: { creation: { constraintsState: Record<string, string>; reviewVerdict: string } };
    };
    assert.equal(cJson.seatDetail.creation.constraintsState.c_safety, 'missing');
    assert.equal(cJson.seatDetail.creation.reviewVerdict, 'keep_v1');
  });

  it('Club v1: enforces whitelist-only peer feedback gallery guardrails without free-text bullying or self-voting', async () => {
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'S', clubStations: 2, peerGalleryOpen: false }),
    });
    const created = (await createRes.json()) as {
      session: { id: string };
      overview: { seats: Array<{ seat: { id: string; stationNo: number; turnSlot: string } }> };
    };
    const s1A = created.overview.seats.find((s) => s.seat.stationNo === 1 && s.seat.turnSlot === 'A')!;
    const s1B = created.overview.seats.find((s) => s.seat.stationNo === 1 && s.seat.turnSlot === 'B')!;
    const s2A = created.overview.seats.find((s) => s.seat.stationNo === 2 && s.seat.turnSlot === 'A')!;

    // 先为 s1A 生成一张已审作品
    await app.request(`/api/seats/${s1A.seat.id}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedText: '送给爷爷的温暖红色醒狮控温茶壶机器人' }),
    });

    // 1. 画廊关闭时返回 403
    const closedRes = await app.request(`/api/sessions/${created.session.id}/peer-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetSeatId: s1A.seat.id, fromSeatId: s2A.seat.id, reactionCode: 'creative_wow' }),
    });
    assert.equal(closedRes.status, 403);

    // 教师开启同伴画廊
    await app.request(`/api/sessions/${created.session.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ peerGalleryOpen: true }),
    });

    // 2. 同工位（s1B -> s1A）互投被拦截 (400)
    const sameStationRes = await app.request(`/api/sessions/${created.session.id}/peer-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetSeatId: s1A.seat.id, fromSeatId: s1B.seat.id, reactionCode: 'creative_wow' }),
    });
    assert.equal(sameStationRes.status, 400);

    // 3. 非白名单自定义文本/枚举被拦截 (400)
    const badCodeRes = await app.request(`/api/sessions/${created.session.id}/peer-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetSeatId: s1A.seat.id,
        fromSeatId: s2A.seat.id,
        reactionCode: 'creative_wow',
        questionCode: '自由输入王小明画得好丑',
      }),
    });
    assert.equal(badCodeRes.status, 400);

    // 4. 跨工位合法白名单赞赏 + 好奇提问成功 (201)，再次提交幂等更新不刷票 (200)
    const okRes = await app.request(`/api/sessions/${created.session.id}/peer-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetSeatId: s1A.seat.id,
        fromSeatId: s2A.seat.id,
        reactionCode: 'sharp_inspector',
        questionCode: 'q_how_idea',
      }),
    });
    assert.equal(okRes.status, 201);

    const updRes = await app.request(`/api/sessions/${created.session.id}/peer-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetSeatId: s1A.seat.id,
        fromSeatId: s2A.seat.id,
        reactionCode: 'warm_story',
        questionCode: 'q_hardest_bug',
      }),
    });
    assert.equal(updRes.status, 200);
    const seatAfter = (await (await app.request(`/api/seats/${s1A.seat.id}`)).json()) as {
      peerFeedbacks: Array<{ reactionCode: string; questionCode: string }>;
    };
    assert.equal(seatAfter.peerFeedbacks.length, 1);
    assert.equal(seatAfter.peerFeedbacks[0]!.questionCode, 'q_hardest_bug');
  });

  it('Security P0: redacts pending media for student/screen viewers, rejects unsafe Module E cleanly, and stops sticker side-effects', async () => {
    const createRes = await app.request('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode: 'E', safeMode: 'strict_pre_approve' }),
    });
    const created = (await createRes.json()) as {
      session: { id: string };
      overview: { seats: Array<{ seat: { id: string; anonCode: string } }> };
    };
    const seatId = created.overview.seats[0]!.seat.id;
    const anonCode = created.overview.seats[0]!.seat.anonCode;

    // 1. 无版本空席位点贴纸不再伪造复盘、不跳 Step 4、不篡改大屏投屏
    const emptySticker = await app.request(`/api/seats/${seatId}/stickers`, { method: 'POST' });
    assert.equal(emptySticker.status, 200);
    const afterSticker = (await (await app.request(`/api/seats/${seatId}`)).json()) as {
      seat: { step: number };
      reflection: unknown;
    };
    assert.equal(afterSticker.seat.step, 1);
    assert.equal(afterSticker.reflection, null);

    // 2. 严审模式下模块 E 生成待审网页 -> student/screen 视角绝不泄 htmlCode / outputUrl
    const genRes = await app.request(`/api/seats/${seatId}/generate?viewer=student`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateCode: 'E',
        confirmedText: '做一个恐龙英语单词闯关小网页，答错只给线索不报答案',
      }),
    });
    assert.equal(genRes.status, 201);
    const genJson = (await genRes.json()) as { version: { auditStatus: string; htmlCode?: string; outputUrl?: string } };
    assert.equal(genJson.version.auditStatus, 'pending');
    assert.equal(genJson.version.htmlCode, undefined);
    assert.equal(genJson.version.outputUrl, undefined);

    // 家长画册同样过滤未审版本
    const archivePending = (await (await app.request(`/api/profiles/${anonCode}`)).json()) as { items: unknown[] };
    assert.equal(archivePending.items.length, 0);

    // 3. 教师驳回模块 E 网页 -> 必须置 rejected 且清空 htmlCode，绝不误标 approved 放行原代码
    const rejRes = await app.request(`/api/seats/${seatId}/versions/1/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved: false }),
    });
    assert.equal(rejRes.status, 200);
    const rejJson = (await rejRes.json()) as {
      seatDetail: { creation: { versions: Array<{ auditStatus: string; htmlCode?: string }> } };
    };
    assert.equal(rejJson.seatDetail.creation.versions[0]!.auditStatus, 'rejected');
    assert.equal(rejJson.seatDetail.creation.versions[0]!.htmlCode, undefined);
  });

  it('Security P0: isolates mock provider even when DashScope key exists, preserves home daily limits on cache clear, and enforces private uploads', async () => {
    // 1. Mock 模式即使配置了占位 DASHSCOPE_API_KEY，/api/health 仍绝不激活付费百炼引擎
    const mockWithKeyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-mock-key-'));
    try {
      const mStorage = new LocalMediaStorage(path.join(mockWithKeyDir, 'uploads'));
      const mDb = new KidDirectorDatabase(path.join(mockWithKeyDir, 'test.db'));
      mDb.ensureDemoSeed(7);
      const mWs = new ClassroomWsHub();
      const mApp = createApp({
        config: {
          port: 3001,
          webOrigin: 'http://localhost:3000',
          dataDir: mockWithKeyDir,
          uploadsDir: path.join(mockWithKeyDir, 'uploads'),
          dbPath: path.join(mockWithKeyDir, 'test.db'),
          retentionDays: 7,
          aiProvider: 'mock',
          dashscopeApiKey: 'sk-fake-key-should-never-activate-in-mock',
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
          defaultMaxQuota: 3,
          homeDailyLimitMinutes: 30,
          homeDailyCostCapCents: 500,
          rtVoiceAllowedOrigins: [],
        },
        db: mDb,
        adapter: new MockModelAdapter(),
        storage: mStorage,
        wsHub: mWs,
      });

      const hRes = await mApp.request('/api/health');
      const hJson = (await hRes.json()) as {
        realtimeReady: boolean;
        capabilities: { speechAsr: { status: string }; rtVoiceV2: { activeEngine: string } };
      };
      assert.equal(hJson.realtimeReady, false);
      assert.equal(hJson.capabilities.speechAsr.status, 'reserved');
      assert.equal(hJson.capabilities.rtVoiceV2.activeEngine, 'compat-dual-brain');

      // 2. /uploads/* 强制返回 Cache-Control: private, no-store，且过期课堂清理联删物理文件
      const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const expCreate = await mApp.request('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateCode: 'S' }),
      });
      const expJson = (await expCreate.json()) as {
        session: { id: string };
        overview: { seats: Array<{ seat: { id: string } }> };
      };
      const sketchRes = await mApp.request(`/api/seats/${expJson.overview.seats[0]!.seat.id}/sketch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: tinyPng }),
      });
      const sketchJson = (await sketchRes.json()) as { seatDetail: { creation: { sketchUrl: string } } };
      const uploadUrl = sketchJson.seatDetail.creation.sketchUrl;
      const mediaRes = await mApp.request(uploadUrl);
      assert.equal(mediaRes.status, 200);
      assert.equal(mediaRes.headers.get('cache-control'), 'private, no-store');

      // 模拟课堂过期后触发清理 -> 物理文件同步删除
      mDb.db.prepare('UPDATE class_sessions SET expire_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', expJson.session.id);
      const removed = mDb.cleanupExpiredSessions((u) => mStorage.deleteByUrl(u));
      assert.equal(removed, 1);
      const mediaAfter = await mApp.request(uploadUrl);
      assert.equal(mediaAfter.status, 404);

      // 3. 清理居家缓存与兴趣记忆绝不重置当日使用时长熔断账本
      const homeSess = mDb.getOrCreateActiveHomeSession('prof_sz028', 'create')!;
      mDb.recordHomeUsage(homeSess.id, { durationSec: 600, costCents: 120 });
      const afterClear = mDb.clearHomeDailyUsageAndCache('SZ-028', true)!;
      assert.ok(afterClear.usedMinutesToday >= 10);
      assert.ok(afterClear.usedCostCentsToday >= 120);

      // 4. 并发双发防穿透（最后 1 次配额并发提交，最多成功 1 次，绝不出现 quotaUsed = 2）
      const concSess = await mApp.request('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateCode: 'S', maxQuotaPerSeat: 1 }),
      });
      const concJson = (await concSess.json()) as {
        overview: { seats: Array<{ seat: { id: string } }> };
      };
      const concSeatId = concJson.overview.seats[0]!.seat.id;
      const [r1, r2] = await Promise.all([
        mApp.request(`/api/seats/${concSeatId}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmedText: '送给爷爷的红色醒狮泡茶机器人方案一' }),
        }),
        mApp.request(`/api/seats/${concSeatId}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmedText: '送给爷爷的红色醒狮泡茶机器人方案二' }),
        }),
      ]);
      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.equal(statuses[0], 201);
      assert.ok(statuses[1] === 409 || statuses[1] === 429);
      const seatFinal = (await (await mApp.request(`/api/seats/${concSeatId}`)).json()) as {
        seat: { quotaUsed: number };
      };
      assert.equal(seatFinal.seat.quotaUsed, 1);

      mWs.close();
      mDb.close();
    } finally {
      fs.rmSync(mockWithKeyDir, { recursive: true, force: true });
    }
  });

  it('validates built-in DinoVocab & LionRiddle sandbox templates cleanly with zero child-facing jargon', () => {
    const htmlSamples = [
      buildDinoVocabSandboxHtml({ hasNewbieGuide: false }),
      buildDinoVocabSandboxHtml({ hasNewbieGuide: true, critiqueReason: '增加新手词根提示按钮' }),
      buildLionRiddleSandboxHtml({ goldenFireworks: false }),
      buildLionRiddleSandboxHtml({ goldenFireworks: true }),
    ];
    for (const html of htmlSamples) {
      const check = validateSandboxHtml(html);
      assert.equal(check.safe, true, `Template failed sandbox validation: ${check.violations.join(', ')}`);
      assert.ok(!html.includes('异步构建'), 'Should not leak engineering jargon');
      assert.ok(!html.includes('左侧'), 'Should match bottom revision layout');
    }
  });

  it('returns clean 404 responses for invalid join code/profile and falls back safely on unsafe Sub2Api webapp output', async () => {
    const badSession = await app.request('/api/sessions/9999');
    assert.equal(badSession.status, 404);
    const badProfile = await app.request('/api/profiles/SZ-999');
    assert.equal(badProfile.status, 404);

    // 模拟上游返回包含非法 fetch() 的网页或网络异常时，自动回退纯净安全模板且不泄露底层模型名
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '<!DOCTYPE html><html><body><script>fetch("https://evil.example")</script></body></html>' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    try {
      const adapter = new Sub2ApiModelAdapter({
        apiKey: 'sk-test',
        baseUrl: 'https://sub2api.invalid/v1',
        llmModel: 'deepseek-v4.1-flash-1017',
      });
      const res = await adapter.generateSandboxWebapp({ prompt: '做个恐龙单词小游戏', isRevision: false });
      assert.equal(validateSandboxHtml(res.htmlCode).safe, true);
      assert.ok(res.htmlCode.includes('DinoVocab'));
      assert.ok(!res.summaryNote.includes('deepseek'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('enforces per-theme demo assets (whale bus & mangrove) with idempotent legacy migration', async () => {
    const overviewRes = await app.request('/api/sessions/8429?viewer=screen');
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as {
      seats: Array<{
        seat: { id: string };
        creation: { id: string; sketchUrl?: string | null; versions: Array<{ id: string; outputUrl?: string }> } | null;
      }>;
    };
    const seat01 = overview.seats.find((s) => s.seat.id === 'seat_demo_01');
    const seat04 = overview.seats.find((s) => s.seat.id === 'seat_demo_04');
    assert.equal(seat01?.creation?.sketchUrl, '/demo/bus-sketch.svg');
    assert.equal(seat01?.creation?.versions[0]?.outputUrl, '/demo/bus-v1.svg');
    assert.equal(seat01?.creation?.versions[1]?.outputUrl, '/demo/bus.jpg');
    assert.equal(seat04?.creation?.sketchUrl, '/demo/mangrove-sketch.svg');

    // 模拟旧库残留 null / 醒狮 v1.jpg 后再调用 ensureDemoSeed 应自动无损修复
    db.db.prepare(`UPDATE creations SET sketch_url = NULL WHERE id = 'cr_demo_01'`).run();
    db.db.prepare(`UPDATE creation_versions SET output_url = '/demo/v1.jpg' WHERE id = 'ver_d1_1'`).run();
    db.db.prepare(`UPDATE creations SET sketch_url = NULL WHERE id = 'cr_demo_04'`).run();
    db.ensureDemoSeed(7);

    const afterOverview = (await (await app.request('/api/sessions/8429?viewer=screen')).json()) as typeof overview;
    const healed01 = afterOverview.seats.find((s) => s.seat.id === 'seat_demo_01');
    const healed04 = afterOverview.seats.find((s) => s.seat.id === 'seat_demo_04');
    assert.equal(healed01?.creation?.sketchUrl, '/demo/bus-sketch.svg');
    assert.equal(healed01?.creation?.versions[0]?.outputUrl, '/demo/bus-v1.svg');
    assert.equal(healed04?.creation?.sketchUrl, '/demo/mangrove-sketch.svg');
  });

  it('publishes Home sandbox webapp HTML into unified SZ-028 archive and hard-blocks non-whitelist dangerous tools', async () => {
    // 确保 SZ-028 未被前一测试用例的 5 分钟护眼限额锁死
    db.db.prepare(`UPDATE growth_profiles SET daily_limit_minutes = 60 WHERE anon_code = 'SZ-028'`).run();

    const bootRes = await app.request('/api/home/bootstrap/SZ-028');
    assert.equal(bootRes.status, 200);

    // 1. 严禁越权工具（run_shell / read_file / write_file）
    for (const badTool of ['run_shell', 'read_file', 'write_file']) {
      const blocked = await app.request('/api/home/tools/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileCode: 'SZ-028', toolName: badTool, prompt: '查看系统文件' }),
      });
      assert.equal(blocked.status, 403);
    }

    // 2. 通过 home-sync 将安全沙箱互动小网页收录进统一成长画册 SZ-028，校验可试玩 htmlCode 完整保留
    const safeHtml = buildLionRiddleSandboxHtml({ goldenFireworks: true });
    const syncRes = await app.request('/api/profiles/SZ-028/home-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '醒狮新春猜灯谜小网页',
        templateCode: 'E',
        htmlCode: safeHtml,
        ideaText: '和爷爷一起猜灯谜',
        myChangeText: '加了三盏通关心愿灯笼',
      }),
    });
    assert.equal(syncRes.status, 201);

    const archiveRes = await app.request('/api/profiles/SZ-028');
    assert.equal(archiveRes.status, 200);
    const archive = (await archiveRes.json()) as {
      items: Array<{
        creation: { sourceProduct: string; title: string; versions: Array<{ htmlCode?: string }> };
      }>;
    };
    const homeWebapp = archive.items.find(
      (i) => i.creation.sourceProduct === 'home' && i.creation.versions.some((v) => Boolean(v.htmlCode))
    );
    assert.ok(homeWebapp, 'Published Home sandbox webapp must retain playable htmlCode in SZ-028 archive');
  });

  it('verifies all 6 course theme demo assets exist on disk and Theme C bugPins are staggered without overlap', () => {
    const webPublicDir = path.resolve(process.cwd(), '../web/public');
    assert.equal(COURSE_TEMPLATES.length, 6);
    for (const tpl of COURSE_TEMPLATES) {
      for (const relUrl of [tpl.demoSketchUrl, tpl.demoDraftUrl, tpl.demoFinalUrl]) {
        assert.ok(relUrl.startsWith('/demo/'), `${tpl.code} demo asset must live under /demo/: ${relUrl}`);
        const absPath = path.join(webPublicDir, relUrl.replace(/^\//, ''));
        assert.ok(fs.existsSync(absPath), `Missing static asset for theme ${tpl.code}: ${absPath}`);
        assert.ok(fs.statSync(absPath).size > 200, `Asset looks empty: ${absPath}`);
      }
      for (const pin of tpl.bugPins) {
        if (pin.topPercent !== undefined) assert.ok(pin.topPercent >= 0 && pin.topPercent <= 100);
        if (pin.bottomPercent !== undefined) assert.ok(pin.bottomPercent >= 0 && pin.bottomPercent <= 100);
        if (pin.leftPercent !== undefined) assert.ok(pin.leftPercent >= 0 && pin.leftPercent <= 100);
        if (pin.rightPercent !== undefined) assert.ok(pin.rightPercent >= 0 && pin.rightPercent <= 100);
      }
    }
    const themeC = COURSE_TEMPLATES.find((t) => t.code === 'C')!;
    assert.equal(themeC.bugPins.length, 3);
    // 主题 C 1 号与 2 号标点须在垂直方向明显错开（>= 25%）避免标签相撞
    assert.ok(
      Math.abs((themeC.bugPins[0]!.topPercent ?? 0) - (themeC.bugPins[1]!.topPercent ?? 0)) >= 25,
      'Theme C pins #1 and #2 must stay vertically staggered'
    );
  });

  it('corrects kid ASR homophones and completes Student->Teacher->Student helper text relay', async () => {
    const speechRes = await app.request('/api/speech/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawText: '我要给爷爷画一个深正弯马莲星师机器人',
        templateCode: 'S',
        sessionId: 'sess_demo',
      }),
    });
    assert.equal(speechRes.status, 200);
    const speechJson = (await speechRes.json()) as {
      correctedText: string;
      corrections: Array<{ from: string; to: string }>;
    };
    assert.ok(speechJson.correctedText.includes('深圳湾'));
    assert.ok(speechJson.correctedText.includes('马年'));
    assert.ok(speechJson.correctedText.includes('醒狮'));
    assert.ok(speechJson.corrections.length >= 3);

    // 助教远程打字协助：学生求救 -> 席位进入 help -> 助教推送修正文本 -> 恢复 active
    const reqRes = await app.request('/api/seats/seat_demo_02', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestHelperDraft: '画一个深正弯星师泡茶机器人' }),
    });
    assert.equal(reqRes.status, 200);
    const reqJson = (await reqRes.json()) as { seatDetail: { seat: { status: string; helperRequestText: string | null } } };
    assert.equal(reqJson.seatDetail.seat.status, 'help');
    assert.equal(reqJson.seatDetail.seat.helperRequestText, '画一个深正弯星师泡茶机器人');

    const pushRes = await app.request('/api/seats/seat_demo_02', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pushHelperText: '画一个深圳湾醒狮泡茶机器人' }),
    });
    assert.equal(pushRes.status, 200);
    const pushJson = (await pushRes.json()) as {
      seatDetail: { seat: { status: string; helperRequestText: string | null; helperPushedText: string | null } };
    };
    assert.equal(pushJson.seatDetail.seat.status, 'active');
    assert.equal(pushJson.seatDetail.seat.helperRequestText, null);
    assert.equal(pushJson.seatDetail.seat.helperPushedText, '画一个深圳湾醒狮泡茶机器人');
  });

  it('enforces V2 rt-voice child hard guardrails: blocks C3 vision ticket, blocks face uploads, clamps I4 & checks If-Match', async () => {
    const createRes = await app.request('/api/rt-voice/v1/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product: 'class', sessionIdOrCode: '8429', seatId: 'seat_demo_02' }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      sessionId: string;
      epochs: { policyRev: number };
      negotiation: { effective: { intelligenceTier: string } };
    };
    assert.ok(created.sessionId);

    // 1. 严禁签发 C3 实时视频流 vision ticket
    const visionTicketRes = await app.request(`/api/rt-voice/v1/sessions/${created.sessionId}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'vision' }),
    });
    assert.ok(visionTicketRes.status >= 400 && visionTicketRes.status < 500, 'C3 vision channel must be rejected');

    // 2. C1 拍照若本地检测到人脸（faceDetectedLocal: true），必须硬拦截 422
    const faceRes = await app.request('/api/rt-voice/v1/captures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: created.sessionId,
        qualityScore: 0.92,
        faceDetectedLocal: true,
        targetSeatId: 'seat_demo_02',
      }),
    });
    assert.equal(faceRes.status, 422);

    // 3. If-Match 携带过期 policyRev 必须返 412 冲突
    const stalePatch = await app.request(`/api/rt-voice/v1/sessions/${created.sessionId}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': '9999' },
      body: JSON.stringify({ desired: { persona: 'P1' } }),
    });
    assert.equal(stalePatch.status, 412);

    // 4. 尝试切换高危自主执行级别 I4 时，服务端必须硬熔断或钳制在安全白名单内（绝不生效 I4）
    const i4Res = await app.request(`/api/rt-voice/v1/sessions/${created.sessionId}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': String(created.epochs.policyRev) },
      body: JSON.stringify({ desired: { tier: 'I4' } }),
    });
    if (i4Res.status === 200) {
      const i4Json = (await i4Res.json()) as { effective: { tier: string } };
      assert.notEqual(i4Json.effective.tier, 'I4');
    } else {
      assert.ok(i4Res.status >= 400 && i4Res.status < 500);
    }
  });

  it('redacts unapproved pending artwork URLs on Big Screen viewer while preserving safe hand-drawn sketch preview', async () => {
    const screenRes = await app.request('/api/sessions/8429?viewer=screen');
    assert.equal(screenRes.status, 200);
    const overview = (await screenRes.json()) as {
      seats: Array<{
        seat: { id: string; nickname: string };
        creation: {
          sketchUrl?: string | null;
          versions: Array<{ auditStatus: string; outputUrl?: string | null }>;
        } | null;
      }>;
    };
    const seat03 = overview.seats.find((s) => s.seat.id === 'seat_demo_03');
    assert.ok(seat03, 'Demo seat 03 should exist');
    const pendingVers = (seat03?.creation?.versions ?? []).filter((v) => v.auditStatus === 'pending');
    assert.ok(pendingVers.length > 0, 'Demo seat 03 should have a pending review version');
    for (const v of pendingVers) {
      assert.ok(!v.outputUrl, 'Pending version outputUrl must be redacted for Big Screen viewer');
    }
  });

  it('includes mobile safe-center responsive CSS in both sandbox templates and attaches HTTP security headers', async () => {
    const dinoHtml = buildDinoVocabSandboxHtml({ hasNewbieGuide: true });
    const lionHtml = buildLionRiddleSandboxHtml({ goldenFireworks: false });
    for (const html of [dinoHtml, lionHtml]) {
      assert.ok(html.includes('@media (max-width: 480px)'));
      assert.ok(html.includes('align-items: safe center'));
    }

    const healthRes = await app.request('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  });

  it('generates sanitized classroom report & AI teaching insights with structured coaching fields', async () => {
    const reportRes = await app.request('/api/sessions/8429/report');
    assert.equal(reportRes.status, 200);
    const reportJson = (await reportRes.json()) as {
      groups: Array<{ anonCode: string; nickname: string }>;
      privacyStatement: string;
    };
    assert.ok(reportJson.groups.length >= 4);
    assert.ok(reportJson.privacyStatement.includes('匿名'));

    const insightsRes = await app.request('/api/sessions/8429/ai-insights', { method: 'POST' });
    assert.equal(insightsRes.status, 200);
    const insightsJson = (await insightsRes.json()) as {
      headline: string;
      nextTalkTrack: string;
      showcaseHighlight: string;
    };
    assert.ok(insightsJson.headline.length > 5);
    assert.ok(insightsJson.nextTalkTrack.length > 5);
    assert.ok(insightsJson.showcaseHighlight.length > 5);
  });
});
