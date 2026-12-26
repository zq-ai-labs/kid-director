import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { validateSandboxHtml } from '@kid-director/shared';
import { MockModelAdapter } from './adapters/mock.js';
import { createApp } from './app.js';
import type { ServerConfig } from './config.js';
import { KidDirectorDatabase } from './db/database.js';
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
      dashscopeVisionModel: 'qwen-vl-plus',
      dashscopeRealtimeModel: 'qwen3-omni-flash-realtime',
      defaultMaxQuota: 3,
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
});
