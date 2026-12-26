import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  COURSE_TEMPLATES,
  HOME_ALLOWED_TOOLS,
  evaluateCritiqueSpecificity,
  getCourseTemplate,
  type ClassSession,
  type TemplateCode,
} from '@kid-director/shared';
import { DashScopeModelAdapter } from './adapters/dashscope.js';
import { MockModelAdapter } from './adapters/mock.js';
import type { ModelAdapter } from './adapters/types.js';

function createModelAdapter(): ModelAdapter {
  const provider = (process.env.AI_PROVIDER ?? 'mock').toLowerCase();
  const apiKey = process.env.DASHSCOPE_API_KEY?.trim() ?? '';
  if (provider === 'dashscope' && apiKey) {
    return new DashScopeModelAdapter({
      apiKey,
      baseUrl: process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      llmModel: process.env.DASHSCOPE_LLM_MODEL ?? 'qwen-plus',
      imageModel: process.env.DASHSCOPE_IMAGE_MODEL ?? 'wanx2.1-t2i-turbo',
    });
  }
  return new MockModelAdapter();
}

const adapter = createModelAdapter();
const sessions = new Map<string, ClassSession>();

const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
  })
);

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'kid-director-server',
    provider: adapter.providerName,
    homeAllowedTools: HOME_ALLOWED_TOOLS,
    timestamp: new Date().toISOString(),
  })
);

app.get('/api/templates', (c) => c.json({ templates: COURSE_TEMPLATES }));

app.post('/api/sessions', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    templateCode?: TemplateCode;
    safeMode?: ClassSession['safeMode'];
    maxQuotaPerSeat?: number;
  };
  const code = body.templateCode ?? 'S';
  if (!getCourseTemplate(code)) {
    return c.json({ error: `无效课程模板代码: ${code}` }, 400);
  }

  const now = new Date();
  const expire = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const joinCode = String(Math.floor(1000 + Math.random() * 9000));
  const session: ClassSession = {
    id: `sess_${Date.now()}`,
    joinCode,
    templateCode: code,
    status: 'active',
    safeMode: body.safeMode ?? 'standard',
    maxQuotaPerSeat: body.maxQuotaPerSeat ?? 6,
    createdAt: now.toISOString(),
    expireAt: expire.toISOString(),
  };

  sessions.set(session.id, session);
  return c.json({ session }, 201);
});

app.patch('/api/sessions/:id/status', async (c) => {
  const session = sessions.get(c.req.param('id'));
  if (!session) return c.json({ error: '课堂不存在' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { status?: ClassSession['status'] };
  if (body.status) {
    session.status = body.status;
  }
  return c.json({ session });
});

app.post('/api/speech/correct', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    rawText?: string;
    templateCode?: TemplateCode;
  };
  if (!body.rawText?.trim()) {
    return c.json({ error: 'rawText 不能为空' }, 400);
  }
  const result = await adapter.correctChildSpeech(body.rawText, body.templateCode ?? 'S');
  return c.json(result);
});

app.post('/api/critique/check', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { critiqueText?: string };
  return c.json(evaluateCritiqueSpecificity(body.critiqueText ?? ''));
});

const port = Number(process.env.PORT ?? 3001);
serve({ fetch: app.fetch, port }, () => {
  console.log(`[kid-director-server] listening on http://localhost:${port} (provider=${adapter.providerName})`);
});
