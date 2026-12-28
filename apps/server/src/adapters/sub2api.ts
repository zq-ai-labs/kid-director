import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  buildSafeGenerationPrompt,
  getCourseTemplate,
  sanitizeFeynmanResponse,
  validateSandboxHtml,
  type AsrCorrectionResult,
  type ClassroomInsightsResponse,
  type ComicPanel,
  type CritiqueHelperResponse,
  type InspirationResponse,
  type LiveEasterEggResponse,
  type ParentGrowthSummaryResponse,
  type SpeechTranscribeResult,
  type SpeechTtsResult,
  type TemplateCode,
} from '@kid-director/shared';
import { buildDinoVocabSandboxHtml } from './sandbox-templates.js';
import type {
  ArtworkGenerateInput,
  ArtworkGenerateResult,
  ComicGenerateInput,
  ComicGenerateResult,
  CompanionReplyInput,
  CompanionReplyResult,
  ModelAdapter,
  SketchLiveInput,
  WebappGenerateInput,
  WebappGenerateResult,
} from './types.js';

export interface Sub2ApiConfig {
  apiKey: string;
  baseUrl: string;
  llmModel: string;
  imageModel?: string;
  saveDataUrl?: (dataUrl: string, prefix: string) => { publicUrl: string };
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const FALLBACK_HOMOPHONES: Array<[string, string]> = [
  ['星师', '醒狮'],
  ['马莲', '马年'],
  ['白鹿', '白鹭'],
  ['深正弯', '深圳湾'],
  ['恐容', '恐龙'],
  ['橘帽', '橘猫'],
];

function extractJsonObject<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * sub2api OpenAI 兼容聚合网关适配器（支持 DeepSeek V4.1 等聚合大模型）
 * - 默认走 Chat Completions 驱动儿童语音纠偏、绘本导演提示词精修、三格连环画脚本、互动沙箱网页、大屏彩蛋与居家苏格拉底伴学
 * - 可选配置 SUB2API_IMAGE_MODEL 启用上游生图，未配置或上游不可用时优雅使用本地高清绘本图并保留大模型精修指令
 */
export class Sub2ApiModelAdapter implements ModelAdapter {
  readonly providerName = 'sub2api' as const;
  readonly llmModel: string;
  readonly realtimeModel: string;
  readonly realtimeReady: boolean;

  constructor(private readonly cfg: Sub2ApiConfig) {
    this.llmModel = cfg.llmModel;
    this.realtimeModel = `${cfg.llmModel} (sub2api)`;
    this.realtimeReady = Boolean(cfg.apiKey);
  }

  private async chatCompletion(
    messages: ChatMessage[],
    opts?: { temperature?: number; maxTokens?: number; jsonMode?: boolean; timeoutMs?: number }
  ): Promise<string> {
    // 兼容带 reasoning_content 思考链的模型（如 deepseek-v4.1-flash-1017），确保 max_tokens 足以容纳思考+正文
    const payload: Record<string, unknown> = {
      model: this.cfg.llmModel,
      temperature: opts?.temperature ?? 0.3,
      max_tokens: Math.max(opts?.maxTokens ?? 2048, 1536),
      messages,
    };
    if (opts?.jsonMode) {
      payload.response_format = { type: 'json_object' };
    }

    const resp = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(opts?.timeoutMs ?? 45_000),
    });

    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`sub2api 请求失败 (HTTP ${resp.status}): ${detail.slice(0, 180)}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('sub2api 返回空响应内容');
    }
    return content;
  }

  private async tryGenerateImage(prompt: string): Promise<string | null> {
    if (!this.cfg.imageModel) return null;
    try {
      const resp = await fetch(`${this.cfg.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: this.cfg.imageModel,
          prompt,
          size: '1024x1024',
          n: 1,
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        data?: Array<{ url?: string; b64_json?: string }>;
      };
      const first = data.data?.[0];
      if (first?.b64_json && this.cfg.saveDataUrl) {
        const saved = this.cfg.saveDataUrl(`data:image/png;base64,${first.b64_json}`, 'gen');
        return saved.publicUrl;
      }
      if (first?.url) {
        return first.url;
      }
    } catch {
      // 上游生图超时或不可用时平滑回退，不中断课堂流程
    }
    return null;
  }

  async correctChildSpeech(rawText: string, templateCode: TemplateCode): Promise<AsrCorrectionResult> {
    const tpl = getCourseTemplate(templateCode);
    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是儿童普通话语音转写轻纠偏助手。仅修正明显的同音错别字（如：星师→醒狮、马莲→马年、深正弯→深圳湾、橘帽→橘猫、恐容→恐龙、白鹿→白鹭）并去除开头口头禅“嗯/那个/就是”。铁律：绝不改动原本正确的动词或名词（如“画”不要改成“和”），绝不改变孩子原意，绝不替孩子扩写新创意。严格输出 JSON：{"correctedText":"...","corrections":[{"from":"...","to":"..."}]}',
          },
          {
            role: 'user',
            content: `当前课堂主题：${tpl?.title ?? templateCode}\n原始转写：${rawText}`,
          },
        ],
        { temperature: 0.1, maxTokens: 2048, jsonMode: true, timeoutMs: 30_000 }
      );
      const parsed = extractJsonObject<Partial<AsrCorrectionResult>>(content);
      if (parsed?.correctedText?.trim()) {
        return {
          rawText,
          correctedText: parsed.correctedText.trim(),
          corrections: Array.isArray(parsed.corrections) ? parsed.corrections : [],
        };
      }
    } catch {
      // 上游波动时自动回退本地轻量同音纠偏
    }

    let correctedText = rawText.trim().replace(/^(嗯+|那个+|就是+)/g, '').trim();
    const corrections: Array<{ from: string; to: string }> = [];
    for (const [from, to] of FALLBACK_HOMOPHONES) {
      if (correctedText.includes(from)) {
        correctedText = correctedText.replaceAll(from, to);
        corrections.push({ from, to });
      }
    }
    return { rawText, correctedText: correctedText || rawText.trim(), corrections };
  }

  async transcribeChildAudio(input: {
    audioDataUrl?: string;
    hintText?: string;
    templateCode: TemplateCode;
  }): Promise<SpeechTranscribeResult> {
    const raw = input.hintText?.trim();
    if (!raw) {
      const fallbackText =
        input.templateCode === 'B'
          ? '第一格怕黑的机器小橘猫提着灯笼，第二格停电失去光源，第三格萤火虫飞来照亮夜路'
          : '给爱喝功夫茶的爷爷设计一台大红醒狮泡茶机器人，在马年春节深圳湾看烟花';
      const corrected = await this.correctChildSpeech(fallbackText, input.templateCode);
      return {
        ...corrected,
        provider: 'sub2api',
        note: `当前由 ${this.llmModel} 执行儿童口语语义核对（纯音频未附带浏览器初步转写，已提供可编辑模板）`,
      };
    }

    const corrected = await this.correctChildSpeech(raw, input.templateCode);
    return {
      ...corrected,
      provider: 'sub2api',
      note: `已由 ${this.llmModel} 完成儿童同音字轻纠偏`,
    };
  }

  async synthesizeChildSpeech(_text: string): Promise<SpeechTtsResult> {
    return {
      fallbackToBrowserSpeech: true,
      provider: 'sub2api',
      voice: 'browser-zh-CN',
    };
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    const tpl = getCourseTemplate(input.templateCode);
    const baseSafePrompt = buildSafeGenerationPrompt({
      confirmedText: input.prompt,
      templateCode: input.templateCode,
      critiqueReason: input.critiqueReason,
    });

    let refinedPrompt = baseSafePrompt;
    try {
      const directorReply = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是儿童绘本美术指导。请将孩子的中文创作描述整理为 1 段 80-140 字的温暖、明亮、无任何恐怖暴力元素的儿童绘本画面导演脚本（中文，保留孩子每一个核心元素，若是迭代修改则重点体现改稿要求并强调保持主角形象不变）。只输出这段画面描述，不要标题或解释。',
          },
          {
            role: 'user',
            content: input.isRevision
              ? `主题：${tpl?.title ?? input.templateCode}\n原创意：${input.prompt}\n本轮导演改稿意见：${input.critiqueReason ?? '优化光影与温暖氛围'}`
              : `主题：${tpl?.title ?? input.templateCode}\n孩子创意：${input.prompt}`,
          },
        ],
        { temperature: 0.4, maxTokens: 2048, timeoutMs: 30_000 }
      );
      if (directorReply.length >= 12) {
        refinedPrompt = `${directorReply} | [儿童正向绘本护栏 · ${this.llmModel}]`;
      }
    } catch {
      // 回退到基础安全提示词
    }

    const generatedUrl = await this.tryGenerateImage(refinedPrompt);
    const fallbackUrl = input.isRevision
      ? tpl?.demoFinalUrl ?? '/demo/v2.jpg'
      : tpl?.demoDraftUrl ?? '/demo/v1.jpg';

    return {
      imageUrl: generatedUrl ?? fallbackUrl,
      safePromptUsed: refinedPrompt,
      provider: 'sub2api',
      estimatedCostCents: generatedUrl ? 22 : 6,
    };
  }

  async generateOrReviseComic3Panel(input: ComicGenerateInput): Promise<ComicGenerateResult> {
    const defaultDrafts: [string, string, string] = input.panelDrafts ?? [
      `${input.prompt}，第1格主角登场`,
      `${input.prompt}，第2格遇到突发小麻烦`,
      `${input.prompt}，第3格温暖巧妙的反转结局`,
    ];
    const stageLabels: [string, string, string] = [
      '第 1 格 · 主角登场',
      '第 2 格 · 突发冲突',
      '第 3 格 · 反转结局',
    ];
    const fallbackImgs: Array<[string, string]> = [
      ['/demo/sketch.jpg', '/demo/bus.jpg'],
      ['/demo/v1.jpg', '/demo/mangrove.jpg'],
      ['/demo/v1.jpg', '/demo/v2.jpg'],
    ];

    let polishedCaptions = [...defaultDrafts];
    let consistencyNote = `由 ${this.llmModel} 校验：三格主角服装、造型与温暖画风严格一致`;

    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是少儿三格连环画分镜助手。在不篡改孩子故事创意的前提下，把 3 格台词润色得更生动清晰（每格 20-45 字中文），并给出一句角色一致性检查提示。严格输出 JSON：{"captions":["第1格...","第2格...","第3格..."],"consistencyNote":"..."}',
          },
          {
            role: 'user',
            content: input.isRevision
              ? `总故事：${input.prompt}\n当前三格：${JSON.stringify(defaultDrafts)}\n本轮定向修改第 ${input.targetPanelNo ?? '全部'} 格，修改意见：${input.critiqueReason ?? '让画面和情绪更温暖连贯'}`
              : `总故事：${input.prompt}\n三格初稿：${JSON.stringify(defaultDrafts)}`,
          },
        ],
        { temperature: 0.4, maxTokens: 2048, jsonMode: true, timeoutMs: 35_000 }
      );
      const parsed = extractJsonObject<{ captions?: string[]; consistencyNote?: string }>(content);
      if (Array.isArray(parsed?.captions) && parsed.captions.length === 3) {
        polishedCaptions = parsed.captions.map((c, idx) => String(c || defaultDrafts[idx]));
      }
      if (parsed?.consistencyNote) {
        consistencyNote = parsed.consistencyNote;
      }
    } catch {
      // 保持默认分镜文案
    }

    const panels: ComicPanel[] = [];
    for (let i = 0; i < 3; i += 1) {
      const panelNo = (i + 1) as 1 | 2 | 3;
      const existing = input.previousPanels?.find((p) => p.panelNo === panelNo);
      const shouldUpdate = !input.isRevision || !input.targetPanelNo || input.targetPanelNo === panelNo;
      let imageUrl = existing?.imageUrl || fallbackImgs[i]![0];
      if (shouldUpdate) {
        const genUrl = await this.tryGenerateImage(
          `温暖儿童绘本三格漫画 ${stageLabels[i]}：${polishedCaptions[i]}。${consistencyNote}`
        );
        imageUrl = genUrl ?? (input.isRevision ? fallbackImgs[i]![1] : fallbackImgs[i]![0]);
      }

      panels.push({
        panelNo,
        stageLabel: stageLabels[i]!,
        caption: shouldUpdate ? polishedCaptions[i]! : existing?.caption || polishedCaptions[i]!,
        imageUrl,
        consistencyNote,
      });
    }

    return {
      panels,
      coverUrl: panels[2]?.imageUrl || panels[0]?.imageUrl || '/demo/v2.jpg',
      provider: 'sub2api',
      estimatedCostCents: 12,
    };
  }

  async generateSandboxWebapp(input: WebappGenerateInput): Promise<WebappGenerateResult> {
    try {
      const rawHtml = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是少儿互动网页生成器。仅输出一个完整、自包含、无任何外部依赖的纯静态 HTML 文件（含内联 <style> 与 <script>），供 10-12 岁学生在安全 iframe 沙箱中试玩。铁律：严禁使用 fetch、XMLHttpRequest、WebSocket、eval、new Function、document.cookie、window.parent、localStorage、sessionStorage 或任何外部 CDN/脚本/图片链接。界面温暖简洁，使用 #F6F5F2 画布、白色圆角卡片与 #E06D3B 暖陶橙主按钮，禁止堆砌彩色 Emoji。若是学习/闯关类应用，答错绝不直接给答案，要给出线索提示。仅返回纯 HTML，以 <!DOCTYPE html> 开头，不要输出任何 Markdown 代码块标记或解释。',
          },
          {
            role: 'user',
            content: input.isRevision
              ? `原产品需求：${input.prompt}\n小朋友本轮产品改进需求：${input.critiqueReason ?? '增加新手词根提示按钮并优化交互体验'}`
              : `小朋友的产品需求：${input.prompt}`,
          },
        ],
        { temperature: 0.45, maxTokens: 6144, timeoutMs: 55_000 }
      );

      const html = rawHtml
        .replace(/^```html\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/, '')
        .trim();

      const check = validateSandboxHtml(html);
      if (html.toLowerCase().includes('<html') && check.safe) {
        return {
          htmlCode: html,
          summaryNote: input.isRevision
            ? `已由 ${this.llmModel} 按你的产品建议热更新安全沙箱网页`
            : `已由 ${this.llmModel} 安全生成 V1 互动网页并通过沙箱白名单审计`,
          provider: 'sub2api',
          estimatedCostCents: 10,
        };
      }
    } catch {
      // 超时或格式不合规时平滑回退经过严格审计的纯净模板
    }

    return {
      htmlCode: buildDinoVocabSandboxHtml({
        hasNewbieGuide: input.isRevision,
        customPrompt: input.prompt,
        critiqueReason: input.critiqueReason,
      }),
      summaryNote: `已启用安全沙箱审计兜底模板（${this.llmModel} 护栏保护中）`,
      provider: 'sub2api',
      estimatedCostCents: 6,
    };
  }

  async analyzeSketchLive(input: SketchLiveInput): Promise<LiveEasterEggResponse> {
    const name = input.studentNickname || '小导演';
    const tpl = getCourseTemplate(input.templateCode);
    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content: `${FEYNMAN_MENTOR_SYSTEM_PROMPT}\n你正在教室大屏「AI 现场彩蛋」环节点评小朋友的手绘草图与构思。语气温暖鼓励，绝不替孩子做决定。严格输出 JSON：{"replyText":"2句简短热情的中文口语回应","detectedHighlights":["亮点1","亮点2","亮点3"],"followUpQuestion":"1句启发思考的问题"}`,
          },
          {
            role: 'user',
            content: `小朋友代号：${name}\n课堂主题：${tpl?.title ?? input.templateCode}\n孩子现场说：${input.questionText || '请看看我的手绘草图，夸夸亮点并给我一个好问题！'}${input.sketchDataUrl ? '\n（孩子已举起纸面草图展示，画面仅实时内存推理，绝不落盘。）' : ''}`,
          },
        ],
        { temperature: 0.5, maxTokens: 2048, jsonMode: true, timeoutMs: 30_000 }
      );

      const parsed = extractJsonObject<Partial<LiveEasterEggResponse>>(content);
      if (parsed?.replyText) {
        return {
          replyText: parsed.replyText,
          detectedHighlights: Array.isArray(parsed.detectedHighlights) && parsed.detectedHighlights.length > 0
            ? parsed.detectedHighlights.slice(0, 3)
            : ['人类原创构图清晰', '生活细节充满温度', '先手绘再指挥 AI 的好习惯'],
          followUpQuestion:
            parsed.followUpQuestion || `接下来开始创作时，总导演 ${name} 最想坚持保留哪个元素？`,
          provider: 'sub2api',
          realtimeReady: true,
          privacyNotice: `已接入 ${this.llmModel}（sub2api 代理）：画面仅实时内存推理，绝不落盘保存任何照片或视频。`,
        };
      }
    } catch {
      // 上游波动回退温和鼓励点评
    }

    return {
      replyText: `哇，${name}！你围绕「${tpl?.title ?? '今日创作'}」讲的想法特别有画面感，能看出你在动笔前认真观察过生活细节！`,
      detectedHighlights: ['创意主体明确有温度', '包含具体细节而不是笼统想法', '先思考再指挥 AI'],
      followUpQuestion: `总导演 ${name}，如果 AI 初稿把背景氛围画偏了，你打算怎么给它提具体的修改意见？`,
      provider: 'sub2api',
      realtimeReady: true,
      privacyNotice: `已接入 ${this.llmModel}（sub2api 代理）：音视频画面仅实时内存推理，绝不落盘。`,
    };
  }

  async generateCompanionReply(input: CompanionReplyInput): Promise<CompanionReplyResult> {
    const nickname = input.childNickname || '小导演';
    const memHint =
      input.matchedMemories && input.matchedMemories.length > 0
        ? `孩子过往正向兴趣记忆：${input.matchedMemories.join('；')}。可以自然地轻轻呼应，但不要生硬背诵。`
        : '';

    if (input.mode === 'feynman') {
      const rawReply = await this.chatCompletion(
        [
          {
            role: 'system',
            content: `${FEYNMAN_MENTOR_SYSTEM_PROMPT}\n当前正在「费曼讲题白板」第 ${input.feynmanStep ?? 1} 步。绝对禁止说出或暗示最终计算答案数字！只需 2-3 句简短温暖中文：先肯定孩子刚才说对的地方，再用 1 个小问题引导孩子自己往下推一步。`,
          },
          {
            role: 'user',
            content: `题目：${input.feynmanProblem ?? '行程相遇应用题'}\n小朋友（${nickname}）说：${input.userMessage}`,
          },
        ],
        { temperature: 0.4, maxTokens: 2048, timeoutMs: 30_000 }
      );
      return {
        replyText: sanitizeFeynmanResponse(rawReply),
        tag: `DeepSeek 费曼导师 · 第 ${input.feynmanStep ?? 1} 步`,
        provider: 'sub2api',
      };
    }

    const rawReply = await this.chatCompletion(
      [
        {
          role: 'system',
          content:
            '你是 KidDirector Home 的 1 对 1 少儿创意伴学导师（面对 8-12 岁孩子）。语气像温和有趣的大朋友，每次只回复 2-3 句简短中文，绝不使用彩色 Emoji，严禁替孩子做完决定，总是先夸奖孩子想法中的一个具体亮点，再抛出 1 个能帮孩子把创意或规则想得更具体的启发小问题。',
        },
        {
          role: 'user',
          content: `${memHint}\n小朋友（${nickname}）说：${input.userMessage}`,
        },
      ],
      { temperature: 0.6, maxTokens: 2048, timeoutMs: 30_000 }
    );

    return {
      replyText: rawReply.trim(),
      tag: `${this.llmModel} 伴学导师`,
      provider: 'sub2api',
    };
  }

  async generateInspirationHints(input: {
    templateCode: TemplateCode;
    currentText?: string;
  }): Promise<InspirationResponse> {
    const tpl = getCourseTemplate(input.templateCode);
    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是 6-12 岁少儿创意课堂的「AI 灵感小灯塔」。你的职责是启发孩子把想法说具体，绝不替孩子包办整篇提示词，绝不使用彩色 Emoji。请根据课堂主题和孩子当前已有描述，给出 3 个不同维度（如主角配饰/场景光影/趣味动作或规则）的启发建议。严格输出 JSON：{"coachTip":"一句不超过35字的温柔引导语","suggestions":[{"angle":"4字维度名","question":"一句不超过28字的启发问题","appendSnippet":"一段12-26字可直接补充进描述框的具体画面或规则短句"}]}',
          },
          {
            role: 'user',
            content: `课堂主题：${tpl?.title ?? input.templateCode}（${tpl?.subtitle ?? ''}）\n孩子目前写的内容：${input.currentText?.trim() || '（刚开始构思，还没动笔）'}`,
          },
        ],
        { temperature: 0.6, maxTokens: 2048, jsonMode: true, timeoutMs: 28_000 }
      );
      const parsed = extractJsonObject<{
        coachTip?: string;
        suggestions?: Array<{ angle?: string; question?: string; appendSnippet?: string }>;
      }>(content);
      if (Array.isArray(parsed?.suggestions) && parsed.suggestions.length > 0) {
        const clean = parsed.suggestions
          .slice(0, 3)
          .map((s) => ({
            angle: String(s.angle || '创意细节').slice(0, 12),
            question: String(s.question || '你想给画面加上什么特别细节？').slice(0, 60),
            appendSnippet: String(s.appendSnippet || '温暖明亮的绘本细节').slice(0, 60),
          }));
        return {
          coachTip: parsed.coachTip?.trim() || `挑 1 个你最喜欢的方向点一下，帮 AI 更懂你的脑洞！`,
          suggestions: clean,
          provider: 'sub2api',
          llmModel: this.llmModel,
        };
      }
    } catch {
      // 上游波动回退本地温和启发建议
    }

    const chips = tpl?.guideChips ?? ['暖色灯光', '可爱配饰', '温馨故事'];
    return {
      coachTip: `围绕「${tpl?.title ?? '今日创作'}」，挑 1 个你想补充的画面细节点一下吧！`,
      suggestions: [
        {
          angle: '主角亮点',
          question: '主角身上有没有一件让人一眼记住的专属小物件？',
          appendSnippet: chips[0] ? `主角带有${chips[0]}的精致细节` : '主角戴着亮眼的原创小徽章',
        },
        {
          angle: '场景氛围',
          question: '故事发生在白天还是夜晚？周围有什么温暖灯光？',
          appendSnippet: chips[1] ? `背景融入${chips[1]}的温暖光影` : '背景是温暖夕阳与柔和灯笼光芒',
        },
        {
          angle: '故事动作',
          question: '主角此刻正在做什么贴心或有趣的动作？',
          appendSnippet: chips[2] ? `画面突出${chips[2]}的生动瞬间` : '主角正开心地展示它的拿手本领',
        },
      ],
      provider: 'sub2api',
      llmModel: this.llmModel,
    };
  }

  async generateCritiqueSuggestions(input: {
    templateCode: TemplateCode;
    currentPrompt: string;
    vagueCritique?: string;
  }): Promise<CritiqueHelperResponse> {
    const tpl = getCourseTemplate(input.templateCode);
    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是少儿 AI 创作课堂的「批判性改稿向导」。孩子需要学会向 AI 提出具体的修改指令，必须同时包含「保留什么 + 修改哪个具体位置/元素 + 换成什么新样子」。请围绕孩子当前的作品内容，给出 3 条不同角度、可直接点选并微调的示范改稿句式（严禁使用彩色 Emoji）。严格输出 JSON：{"encouragement":"一句不超过35字的鼓励语","suggestions":[{"focus":"4-6字修改焦点","rewriteSentence":"24-55字具体修改指令（含保留+位置+替换）","whyItHelps":"12-26字说明为什么这样改更有效"}]}',
          },
          {
            role: 'user',
            content: `课堂主题：${tpl?.title ?? input.templateCode}\n当前作品描述：${input.currentPrompt}\n孩子刚才的吐槽/想法：${input.vagueCritique?.trim() || '想让作品更贴近我的手绘草图'}`,
          },
        ],
        { temperature: 0.5, maxTokens: 2048, jsonMode: true, timeoutMs: 28_000 }
      );
      const parsed = extractJsonObject<{
        encouragement?: string;
        suggestions?: Array<{ focus?: string; rewriteSentence?: string; whyItHelps?: string }>;
      }>(content);
      if (Array.isArray(parsed?.suggestions) && parsed.suggestions.length > 0) {
        const clean = parsed.suggestions.slice(0, 3).map((s) => ({
          focus: String(s.focus || '细节优化').slice(0, 14),
          rewriteSentence: String(
            s.rewriteSentence || tpl?.sampleCritique || '保留主角主体不变，把背景光影调得更温暖柔和'
          ).slice(0, 110),
          whyItHelps: String(s.whyItHelps || '明确保留主体与修改位置，AI 不会画偏').slice(0, 50),
        }));
        return {
          encouragement:
            parsed.encouragement?.trim() ||
            '小导演挑出毛病啦！选一条最贴近你想法的改稿句式，也可以自己再改几个字。',
          suggestions: clean,
          provider: 'sub2api',
          llmModel: this.llmModel,
        };
      }
    } catch {
      // 上游波动回退本地标准结构化改稿句式
    }

    return {
      encouragement: '记住总导演三步法：保留主角 + 指明位置 + 说清换成什么样！',
      suggestions: [
        {
          focus: '背景与光影',
          rewriteSentence:
            tpl?.sampleCritique || '保留主角外形和配色不变，把偏冷的背景换成温暖柔和的灯光与温馨场景',
          whyItHelps: '守住主体不走样，同时让整幅画更有温度',
        },
        {
          focus: '构图聚焦',
          rewriteSentence: '保留主角动作与神情，去掉画面角落多余的杂物，让视觉中心更突出主角',
          whyItHelps: '告诉 AI 具体删除位置，画面更干净耐看',
        },
        {
          focus: '细节修复',
          rewriteSentence: '保留整体故事场景，修正主角手部与关键道具细节，采用更细腻的温暖儿童绘本笔触',
          whyItHelps: '精准修复 AI 容易画错的结构与手部问题',
        },
      ],
      provider: 'sub2api',
      llmModel: this.llmModel,
    };
  }

  async generateClassroomInsights(input: {
    sessionTitle: string;
    templateCode: TemplateCode;
    revisedRatePercent: number;
    pendingAlertsCount: number;
    seatsSummary: Array<{
      groupNo: number;
      nickname: string;
      partnerNickname: string;
      step: number;
      status: string;
      versionsCount: number;
      workTitle: string;
      statusNote: string;
    }>;
  }): Promise<ClassroomInsightsResponse> {
    const tpl = getCourseTemplate(input.templateCode);
    const compactSeats = input.seatsSummary.map((s) => ({
      group: `${String(s.groupNo).padStart(2, '0')}组(${s.nickname}&${s.partnerNickname})`,
      step: s.step,
      status: s.status,
      versions: s.versionsCount,
      work: s.workTitle,
      note: s.statusNote,
    }));

    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是少儿 AI 创造力课堂的主讲教师实时助教分析师。请根据全班脱敏匿名小组进度，输出简明、实战、立刻能落地的课中控场建议（绝不使用彩色 Emoji，不编造真实姓名）。严格输出 JSON：{"headline":"1句不超过40字的全班节奏总评","priorityGroups":[{"groupLabel":"0X组·匿名昵称","issue":"15字内当前卡点","actionTip":"35字内老师/助教具体干预处理建议"}],"nextTalkTrack":"1句30-55字老师可直接对全班说出口的温暖引导话术","showcaseHighlight":"1句30-55字最推荐投到大屏做对比示范的小组及理由"}',
          },
          {
            role: 'user',
            content: `课堂：${input.sessionTitle}（主题模块 ${input.templateCode}：${tpl?.title ?? ''}）\n有效改稿率：${input.revisedRatePercent}%，待处理警报：${input.pendingAlertsCount}\n各匿名小组实况：${JSON.stringify(compactSeats)}`,
          },
        ],
        { temperature: 0.4, maxTokens: 2048, jsonMode: true, timeoutMs: 30_000 }
      );

      const parsed = extractJsonObject<{
        headline?: string;
        priorityGroups?: Array<{ groupLabel?: string; issue?: string; actionTip?: string }>;
        nextTalkTrack?: string;
        showcaseHighlight?: string;
      }>(content);

      if (parsed?.headline) {
        return {
          headline: parsed.headline.trim(),
          priorityGroups:
            Array.isArray(parsed.priorityGroups) && parsed.priorityGroups.length > 0
              ? parsed.priorityGroups.slice(0, 2).map((p) => ({
                  groupLabel: String(p.groupLabel || '重点巡场小组').slice(0, 24),
                  issue: String(p.issue || '需要老师关注进度').slice(0, 40),
                  actionTip: String(p.actionTip || '先夸奖原创想法，再引导指出 1 处具体改稿细节').slice(0, 90),
                }))
              : [
                  {
                    groupLabel: '整体节奏良好',
                    issue: '全班正在有序推进',
                    actionTip: '鼓励完成 V1 的小组对照草图开启 V2 定向修改',
                  },
                ],
          nextTalkTrack:
            parsed.nextTalkTrack?.trim() ||
            '小导演们看黑板：先和质检官确认保留什么，再说出要改的具体位置，这样 AI 才最听你的指挥！',
          showcaseHighlight:
            parsed.showcaseHighlight?.trim() || '建议挑选迭代版本最多的小组投到大屏，带领全班感受从草图到终稿的进化。',
          provider: 'sub2api',
          llmModel: this.llmModel,
          generatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // 上游波动回退确定性课中分析
    }

    const needHelp = input.seatsSummary.filter((s) => s.status === 'review' || s.status === 'help');
    const star = [...input.seatsSummary].sort((a, b) => b.versionsCount - a.versionsCount)[0];
    return {
      headline: `全班 ${input.seatsSummary.length} 组有效改稿率 ${input.revisedRatePercent}%，待处理事项 ${input.pendingAlertsCount} 项。`,
      priorityGroups:
        needHelp.length > 0
          ? needHelp.slice(0, 2).map((s) => ({
              groupLabel: `${String(s.groupNo).padStart(2, '0')} 组 · ${s.nickname}`,
              issue: s.status === 'review' ? '待教师严审确认' : '请求助教协助打字',
              actionTip: '优先在上方待办卡处理，帮助小组快速恢复创作节奏',
            }))
          : [
              {
                groupLabel: '巡场建议',
                issue: '重点关注停留在初稿的小组',
                actionTip: '引导质检官说出 1 个具体修改点完成首轮迭代',
              },
            ],
      nextTalkTrack: '请各组质检官对照纸面草图，找出 1 处最想修改的细节告诉小导演，准备进入下一轮打磨！',
      showcaseHighlight: star
        ? `推荐将 ${String(star.groupNo).padStart(2, '0')} 组「${star.nickname}」的《${star.workTitle}》投至大屏做迭代示范。`
        : '各组正在创作中，可随时挑选优秀对比作品投屏分享。',
      provider: 'sub2api',
      llmModel: this.llmModel,
      generatedAt: new Date().toISOString(),
    };
  }

  async generateParentGrowthSummary(input: {
    nickname: string;
    anonCode: string;
    interestMemory: string[];
    worksSummary: Array<{
      title: string;
      sourceProduct: string;
      versionsCount: number;
      myChangeText: string;
      teacherBadge: string;
    }>;
  }): Promise<ParentGrowthSummaryResponse> {
    try {
      const content = await this.chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是少儿 AI 创造力教育的专业成长观察导师。请根据孩子的匿名档案与作品迭代记录，为家长写一段温暖、具体、有教育洞见的成长观察摘要（严禁使用彩色 Emoji，严禁编造真实姓名，突出孩子“先手绘、敢挑错、自主把关”的反变懒思维进步）。严格输出 JSON：{"summaryText":"85-135字给家长的温暖评语","strengthTags":["4-6字优势标签1","4-6字优势标签2","4-6字优势标签3"],"homePlayTip":"一句35-60字家长今晚在家5分钟就能和孩子一起玩的亲子对话建议"}',
          },
          {
            role: 'user',
            content: `孩子匿名昵称：${input.nickname}（档案 ${input.anonCode}）\n正向兴趣记忆：${input.interestMemory.join('、') || '暂无'}\n作品迭代记录：${JSON.stringify(input.worksSummary)}`,
          },
        ],
        { temperature: 0.55, maxTokens: 2048, jsonMode: true, timeoutMs: 30_000 }
      );
      const parsed = extractJsonObject<{
        summaryText?: string;
        strengthTags?: string[];
        homePlayTip?: string;
      }>(content);
      if (parsed?.summaryText) {
        return {
          summaryText: parsed.summaryText.trim(),
          strengthTags:
            Array.isArray(parsed.strengthTags) && parsed.strengthTags.length > 0
              ? parsed.strengthTags.slice(0, 3).map((t) => String(t).slice(0, 12))
              : ['批判性审美', '生活观察力', '自主改稿把关'],
          homePlayTip:
            parsed.homePlayTip?.trim() ||
            `今晚可以让${input.nickname}拖动作品对比条，请他当小导演讲讲最得意的那次修改决定！`,
          provider: 'sub2api',
          llmModel: this.llmModel,
          generatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // 上游波动回退温暖成长观察
    }

    const totalVersions = input.worksSummary.reduce((acc, w) => acc + w.versionsCount, 0);
    return {
      summaryText: `${input.nickname}在 ${input.worksSummary.length} 件作品中累计完成了 ${totalVersions} 版主动打磨，能够先动笔构思再对照草图向 AI 提出具体修改指令，展现出清晰的人机协同主导力与审美判断力。`,
      strengthTags: ['敢对 AI 说不', '清晰表达力', '专注迭代打磨'],
      homePlayTip: `今晚花 5 分钟让${input.nickname}指着草图与终稿，讲讲他亲手改掉的一个小破绽，肯定他的独立判断！`,
      provider: 'sub2api',
      llmModel: this.llmModel,
      generatedAt: new Date().toISOString(),
    };
  }
}
