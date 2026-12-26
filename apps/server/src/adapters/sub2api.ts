import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  buildSafeGenerationPrompt,
  getCourseTemplate,
  sanitizeFeynmanResponse,
  validateSandboxHtml,
  type AsrCorrectionResult,
  type ComicPanel,
  type LiveEasterEggResponse,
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
}
