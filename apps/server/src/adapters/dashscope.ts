import { getCourseTemplate, type TemplateCode } from '@kid-director/shared';
import type {
  ArtworkGenerateInput,
  ArtworkGenerateResult,
  AsrCorrectionResult,
  ModelAdapter,
} from './types.js';

export interface DashScopeConfig {
  apiKey: string;
  baseUrl: string;
  llmModel: string;
  imageModel: string;
}

/**
 * 阿里云百炼（DashScope）单 Key 一站式适配器
 * Stage 1 统一封装 Qwen 儿童口语纠偏 + 万相连续改图 + Qwen Omni Realtime 预留口
 */
export class DashScopeModelAdapter implements ModelAdapter {
  readonly providerName = 'dashscope' as const;

  constructor(private readonly cfg: DashScopeConfig) {}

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
    const tpl = getCourseTemplate(input.templateCode);
    const safePrompt = [
      input.prompt.trim(),
      input.critiqueReason ? `按要求定向修改：${input.critiqueReason.trim()}` : '',
      tpl ? `画风与安全约束：${tpl.promptGuardrail}` : '',
    ]
      .filter(Boolean)
      .join('。');

    // Stage 1 接入点：后续对接万相图像生成/编辑异步任务轮询与内容安全审核
    throw new Error(
      `DashScope 图像接口 (${this.cfg.imageModel}) 待完成异步轮询与安全审校实现；请先使用 AI_PROVIDER=mock 进行本地联调。SafePrompt=${safePrompt.slice(0, 60)}`
    );
  }
}
