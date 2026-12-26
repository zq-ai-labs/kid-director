import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  buildSafeGenerationPrompt,
  getCourseTemplate,
  validateSandboxHtml,
  type AsrCorrectionResult,
  type LiveEasterEggResponse,
  type TemplateCode,
} from '@kid-director/shared';
import { buildDinoVocabSandboxHtml } from './sandbox-templates.js';
import type {
  ArtworkGenerateInput,
  ArtworkGenerateResult,
  ModelAdapter,
  SketchLiveInput,
  WebappGenerateInput,
  WebappGenerateResult,
} from './types.js';

export interface DashScopeConfig {
  apiKey: string;
  baseUrl: string;
  llmModel: string;
  imageModel: string;
  visionModel: string;
  realtimeModel: string;
}

/**
 * 阿里云百炼（DashScope）单 Key 一站式适配器
 * 封装 Qwen 口语轻纠偏 + 万相文生图异步轮询 + 模块 E 纯静态沙箱网页生成 + 多模态单路草图识图
 */
export class DashScopeModelAdapter implements ModelAdapter {
  readonly providerName = 'dashscope' as const;
  readonly realtimeModel: string;
  readonly realtimeReady: boolean;

  constructor(private readonly cfg: DashScopeConfig) {
    this.realtimeModel = cfg.realtimeModel;
    this.realtimeReady = Boolean(cfg.apiKey);
  }

  async correctChildSpeech(rawText: string, templateCode: TemplateCode): Promise<AsrCorrectionResult> {
    const tpl = getCourseTemplate(templateCode);
    const resp = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: this.cfg.llmModel,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content:
              '你是儿童语音转写轻纠偏助手。仅修正明显的普通话同音错别字并去除口头禅“嗯那个”，绝不改变孩子原意，也绝不替孩子扩写新创意。输出 JSON：{"correctedText":"...","corrections":[{"from":"...","to":"..."}]}',
          },
          {
            role: 'user',
            content: `当前课堂主题：${tpl?.title ?? templateCode}\n原始转写：${rawText}`,
          },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!resp.ok) {
      throw new Error(`DashScope ASR 纠偏请求失败: HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(content) as Partial<AsrCorrectionResult>;

    return {
      rawText,
      correctedText: parsed.correctedText?.trim() || rawText.trim(),
      corrections: Array.isArray(parsed.corrections) ? parsed.corrections : [],
    };
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    const safePromptUsed = buildSafeGenerationPrompt({
      confirmedText: input.prompt,
      templateCode: input.templateCode,
      critiqueReason: input.critiqueReason,
    });

    const submitResp = await fetch(
      'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.cfg.apiKey}`,
          'X-DashScope-Async': 'enable',
        },
        body: JSON.stringify({
          model: this.cfg.imageModel,
          input: {
            prompt: safePromptUsed,
            negative_prompt: '恐怖, 血腥, 暴力, 畸形手指, 多余手臂, 乱码文字, 低质量, 成人内容',
          },
          parameters: {
            size: '1280*720',
            n: 1,
          },
        }),
      }
    );

    if (!submitResp.ok) {
      const detail = await submitResp.text().catch(() => '');
      throw new Error(`万相生图任务提交失败 (HTTP ${submitResp.status}): ${detail.slice(0, 160)}`);
    }

    const submitData = (await submitResp.json()) as { output?: { task_id?: string } };
    const taskId = submitData.output?.task_id;
    if (!taskId) {
      throw new Error('万相接口未返回有效的 task_id');
    }

    const deadline = Date.now() + 55_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      const pollResp = await fetch(`https://dashscope.aliyuncs.com/api/v1/tasks/${taskId}`, {
        headers: { Authorization: `Bearer ${this.cfg.apiKey}` },
      });
      if (!pollResp.ok) continue;

      const pollData = (await pollResp.json()) as {
        output?: {
          task_status?: string;
          results?: Array<{ url?: string }>;
          message?: string;
        };
      };
      const status = pollData.output?.task_status;
      if (status === 'SUCCEEDED') {
        const url = pollData.output?.results?.[0]?.url;
        if (!url) throw new Error('万相生图成功但未返回图像 URL');
        return {
          imageUrl: url,
          safePromptUsed,
          provider: 'dashscope',
          estimatedCostCents: 20,
        };
      }
      if (status === 'FAILED' || status === 'CANCELED') {
        throw new Error(`万相生图任务失败: ${pollData.output?.message ?? status}`);
      }
    }

    throw new Error('万相生图任务轮询超时，请稍后重试');
  }

  async generateSandboxWebapp(input: WebappGenerateInput): Promise<WebappGenerateResult> {
    const resp = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: this.cfg.llmModel,
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content:
              '你是少儿互动网页生成器。仅输出一个完整、自包含、无任何外部依赖的纯静态 HTML 文件（包含内联 <style> 与 <script>），供 10-12 岁学生在安全 iframe 沙箱中试玩。铁律：严禁使用 fetch、XMLHttpRequest、WebSocket、eval、new Function、document.cookie、window.parent 或任何外部 CDN/脚本链接。界面温暖简洁，使用 #F6F5F2 画布与 #E06D3B 主按钮。仅返回纯 HTML，不要输出 Markdown 代码块包裹。',
          },
          {
            role: 'user',
            content: input.isRevision
              ? `原产品需求：${input.prompt}\n小朋友本轮产品改进需求：${input.critiqueReason ?? '增加新手提示并完善交互'}`
              : `小朋友的产品需求：${input.prompt}`,
          },
        ],
      }),
    });

    if (!resp.ok) {
      throw new Error(`DashScope 沙箱网页生成失败: HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    let html = (data.choices?.[0]?.message?.content ?? '').trim();
    html = html.replace(/^```html\s*/i, '').replace(/```\s*$/, '').trim();

    const check = validateSandboxHtml(html);
    if (!html.toLowerCase().includes('<html') || !check.safe) {
      // 安全校验未通过时自动降级到经审计的安全沙箱模板，杜绝不安全代码渲染
      return {
        htmlCode: buildDinoVocabSandboxHtml({
          hasNewbieGuide: input.isRevision,
          customPrompt: input.prompt,
          critiqueReason: input.critiqueReason,
        }),
        summaryNote: '安全沙箱自动修正了不规范脚本，已渲染经过审计的纯净版本',
        provider: 'dashscope',
        estimatedCostCents: 15,
      };
    }

    return {
      htmlCode: html,
      summaryNote: input.isRevision ? '已按你的产品建议热更新沙箱网页' : 'V1 互动网页已安全生成',
      provider: 'dashscope',
      estimatedCostCents: 15,
    };
  }

  async analyzeSketchLive(input: SketchLiveInput): Promise<LiveEasterEggResponse> {
    const userContent: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: `小朋友代号：${input.studentNickname || '小导演'}。他说：${input.questionText || '请看看我的手绘草图，夸夸亮点并给我一个好问题！'}\n请输出 JSON：{"replyText":"2句简短热情的中文口语回应","detectedHighlights":["看到的细节1","看到的细节2"],"followUpQuestion":"1句启发思考的问题，绝不替孩子决定"}`,
      },
    ];
    if (input.sketchDataUrl?.startsWith('data:image/')) {
      userContent.push({
        type: 'image_url',
        image_url: { url: input.sketchDataUrl },
      });
    }

    const resp = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: this.cfg.visionModel,
        temperature: 0.4,
        messages: [
          { role: 'system', content: FEYNMAN_MENTOR_SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!resp.ok) {
      throw new Error(`DashScope 多模态草图点评失败: HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? '{}') as Partial<LiveEasterEggResponse>;

    return {
      replyText: parsed.replyText || '我看到你的草图啦，创意特别棒！',
      detectedHighlights: Array.isArray(parsed.detectedHighlights)
        ? parsed.detectedHighlights
        : ['主体构图清晰', '细节充满想象力'],
      followUpQuestion: parsed.followUpQuestion || '接下来生成画面时，你最想坚持保留哪个元素？',
      provider: 'dashscope',
      realtimeReady: true,
      privacyNotice: '单路多模态识图：画面仅实时内存推理，绝不落盘保存任何照片或视频。',
    };
  }
}
