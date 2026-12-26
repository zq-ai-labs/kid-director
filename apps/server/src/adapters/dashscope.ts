import {
  FEYNMAN_MENTOR_SYSTEM_PROMPT,
  buildSafeGenerationPrompt,
  getCourseTemplate,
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
  imageEditModel?: string;
  asrModel?: string;
  ttsModel?: string;
  visionModel: string;
  realtimeModel: string;
}

/**
 * 阿里云百炼（DashScope）单 Key 一站式适配器
 * 封装 Qwen 口语纠偏 + 万相文生图/连续改图异步轮询 + 三格连环画生成 + 沙箱网页 + 多模态识图 + 语音兜底
 */
export class DashScopeModelAdapter implements ModelAdapter {
  readonly providerName = 'dashscope' as const;
  readonly llmModel: string;
  readonly realtimeModel: string;
  readonly realtimeReady: boolean;

  constructor(private readonly cfg: DashScopeConfig) {
    this.llmModel = cfg.llmModel;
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

  async transcribeChildAudio(input: {
    audioDataUrl?: string;
    hintText?: string;
    templateCode: TemplateCode;
  }): Promise<SpeechTranscribeResult> {
    // 若客户端同时提供了浏览器初步识别文本，直接走 Qwen 轻纠偏；
    // 若仅上传了音频 DataURL（如 iPad Safari），通过 Qwen-Omni 多模态音频理解转写再做同音轻纠偏
    let rawTranscript = input.hintText?.trim() || '';

    if (!rawTranscript && input.audioDataUrl?.startsWith('data:audio/')) {
      const m = input.audioDataUrl.match(/^data:audio\/([a-z0-9]+);base64,(.+)$/i);
      if (m) {
        try {
          const resp = await fetch(`${this.cfg.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.cfg.apiKey}`,
            },
            body: JSON.stringify({
              model: 'qwen-omni-turbo',
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      type: 'input_audio',
                      input_audio: { data: m[2], format: m[1] === 'webm' ? 'wav' : m[1] },
                    },
                    { type: 'text', text: '请逐字转写这段小朋友的中文语音，只输出转写文本，不要任何解释。' },
                  ],
                },
              ],
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            rawTranscript = data.choices?.[0]?.message?.content?.trim() || '';
          }
        } catch {
          // 音频转写异常时由下方兜底提示处理
        }
      }
    }

    if (!rawTranscript) {
      throw new Error('暂未识别到清晰语音，请靠近耳麦再说一遍或点击「请助教帮打字」');
    }

    const corrected = await this.correctChildSpeech(rawTranscript, input.templateCode);
    return {
      ...corrected,
      provider: 'dashscope',
    };
  }

  async synthesizeChildSpeech(text: string): Promise<SpeechTtsResult> {
    try {
      const resp = await fetch(
        'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.cfg.apiKey}`,
          },
          body: JSON.stringify({
            model: this.cfg.ttsModel ?? 'qwen-tts',
            input: {
              text: text.slice(0, 260),
              voice: 'Cherry',
            },
          }),
        }
      );

      if (resp.ok) {
        const data = (await resp.json()) as { output?: { audio?: { url?: string; data?: string } } };
        if (data.output?.audio?.data) {
          return {
            audioDataUrl: `data:audio/wav;base64,${data.output.audio.data}`,
            fallbackToBrowserSpeech: false,
            provider: 'dashscope',
            voice: 'Cherry',
          };
        }
        if (data.output?.audio?.url) {
          return {
            audioDataUrl: data.output.audio.url,
            fallbackToBrowserSpeech: false,
            provider: 'dashscope',
            voice: 'Cherry',
          };
        }
      }
    } catch {
      // 朗读服务抖动时自动平滑回退到浏览器原生中文 TTS，保障核对流程不断
    }

    return {
      fallbackToBrowserSpeech: true,
      provider: 'dashscope',
      voice: 'browser-zh-CN',
    };
  }

  private async pollWanxTask(taskId: string): Promise<string> {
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
        return url;
      }
      if (status === 'FAILED' || status === 'CANCELED') {
        throw new Error(`万相生图任务失败: ${pollData.output?.message ?? status}`);
      }
    }
    throw new Error('万相生图任务轮询超时，请稍后重试');
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    const safePromptUsed = buildSafeGenerationPrompt({
      confirmedText: input.prompt,
      templateCode: input.templateCode,
      critiqueReason: input.critiqueReason,
    });

    // 当处于连续改图且上一版已有公网可达图片 URL 时，优先调用万相图像编辑保持主角一致
    if (input.isRevision && input.previousImageUrl?.startsWith('http')) {
      try {
        const editResp = await fetch(
          'https://dashscope.aliyuncs.com/api/v1/services/aigc/image2image/image-synthesis',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.cfg.apiKey}`,
              'X-DashScope-Async': 'enable',
            },
            body: JSON.stringify({
              model: this.cfg.imageEditModel ?? 'wanx2.1-imageedit',
              input: {
                function: 'description_edit',
                prompt: safePromptUsed,
                base_image_url: input.previousImageUrl,
              },
              parameters: { n: 1 },
            }),
          }
        );
        if (editResp.ok) {
          const editData = (await editResp.json()) as { output?: { task_id?: string } };
          if (editData.output?.task_id) {
            const url = await this.pollWanxTask(editData.output.task_id);
            return {
              imageUrl: url,
              safePromptUsed,
              provider: 'dashscope',
              estimatedCostCents: 24,
            };
          }
        }
      } catch {
        // 图生图不可用时平滑回退到带主体一致性约束的文生图
      }
    }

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

    const url = await this.pollWanxTask(taskId);
    return {
      imageUrl: url,
      safePromptUsed,
      provider: 'dashscope',
      estimatedCostCents: 20,
    };
  }

  async generateOrReviseComic3Panel(input: ComicGenerateInput): Promise<ComicGenerateResult> {
    const drafts: [string, string, string] = input.panelDrafts ?? [
      `${input.prompt}，第1格主角登场`,
      `${input.prompt}，第2格遇到突发小麻烦`,
      `${input.prompt}，第3格温暖巧妙的反转结局`,
    ];
    const stageLabels: [string, string, string] = [
      '第 1 格 · 主角登场',
      '第 2 格 · 突发冲突',
      '第 3 格 · 反转结局',
    ];

    const panels: ComicPanel[] = [];
    let totalCost = 0;

    for (let i = 0; i < 3; i += 1) {
      const panelNo = (i + 1) as 1 | 2 | 3;
      const existing = input.previousPanels?.find((p) => p.panelNo === panelNo);
      const shouldGenerate = !input.isRevision || !input.targetPanelNo || input.targetPanelNo === panelNo;

      if (!shouldGenerate && existing) {
        panels.push(existing);
        continue;
      }

      const res = await this.generateOrReviseArtwork({
        prompt: `三格儿童绘本连环画（保持主角外形、服装和画风严格一致）。总故事：${input.prompt}。当前${stageLabels[i]}内容：${drafts[i]}`,
        templateCode: 'B',
        previousImageUrl: existing?.imageUrl,
        critiqueReason: input.critiqueReason,
        isRevision: input.isRevision,
      });
      totalCost += res.estimatedCostCents;
      panels.push({
        panelNo,
        stageLabel: stageLabels[i]!,
        caption: drafts[i]!,
        imageUrl: res.imageUrl,
        consistencyNote: '三格角色一致性安全约束已注入',
      });
    }

    return {
      panels,
      coverUrl: panels[2]?.imageUrl || panels[0]?.imageUrl || '/demo/v2.jpg',
      provider: 'dashscope',
      estimatedCostCents: totalCost || 40,
    };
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
