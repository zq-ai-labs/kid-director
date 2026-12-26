import {
  buildSafeGenerationPrompt,
  getCourseTemplate,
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

const MOCK_FIXES: Array<[string, string]> = [
  ['星师', '醒狮'],
  ['马莲', '马年'],
  ['白鹿', '白鹭'],
  ['深正弯', '深圳湾'],
  ['恐容', '恐龙'],
];

/** 零费用离线演示适配器：无 API Key 即可跑通完整课堂、沙箱、严审与大屏彩蛋闭环 */
export class MockModelAdapter implements ModelAdapter {
  readonly providerName = 'mock' as const;
  readonly realtimeModel = 'qwen3-omni-flash-realtime (mock)';
  readonly realtimeReady = false;

  async correctChildSpeech(rawText: string, _templateCode: TemplateCode): Promise<AsrCorrectionResult> {
    let correctedText = rawText.trim().replace(/^(嗯+|那个+|就是+)/g, '').trim();
    const corrections: Array<{ from: string; to: string }> = [];

    for (const [from, to] of MOCK_FIXES) {
      if (correctedText.includes(from)) {
        correctedText = correctedText.replaceAll(from, to);
        corrections.push({ from, to });
      }
    }

    return { rawText, correctedText: correctedText || rawText.trim(), corrections };
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    const tpl = getCourseTemplate(input.templateCode);
    const safePromptUsed = buildSafeGenerationPrompt({
      confirmedText: input.prompt,
      templateCode: input.templateCode,
      critiqueReason: input.critiqueReason,
    });

    // 初稿返回带破绽的演示初稿，迭代修改后返回对应主题的高清修改终版
    let imageUrl = tpl?.demoDraftUrl ?? '/demo/v1.jpg';
    if (input.isRevision) {
      imageUrl = tpl?.demoFinalUrl ?? '/demo/v2.jpg';
    }

    return {
      imageUrl,
      safePromptUsed,
      provider: 'mock',
      estimatedCostCents: input.isRevision ? 18 : 15,
    };
  }

  async generateSandboxWebapp(input: WebappGenerateInput): Promise<WebappGenerateResult> {
    const hasNewbieGuide =
      input.isRevision ||
      /线索|提示|词根|新手/.test(`${input.prompt} ${input.critiqueReason ?? ''}`);

    const htmlCode = buildDinoVocabSandboxHtml({
      hasNewbieGuide,
      customPrompt: input.prompt,
      critiqueReason: input.critiqueReason,
    });

    return {
      htmlCode,
      summaryNote: hasNewbieGuide
        ? '已热更新为 V2：新增“新手词根线索”按钮，严格遵守答错不直接报答案原则'
        : '已生成 V1 初版互动闯关网页，快在右侧真实试玩并寻找新手卡点吧',
      provider: 'mock',
      estimatedCostCents: 12,
    };
  }

  async analyzeSketchLive(input: SketchLiveInput): Promise<LiveEasterEggResponse> {
    const name = input.studentNickname || '小导演';
    const tpl = getCourseTemplate(input.templateCode);
    return {
      replyText: `哇，${name}！我通过镜头看清你的手绘草图啦——构图特别有故事感！围绕「${tpl?.title ?? '你的创意'}」，你不仅想好了主角外形，还藏了很棒的生活观察。`,
      detectedHighlights: [
        '画面主体清晰：大红醒狮圆润造型与紫砂壶细节',
        '场景氛围明确：深圳湾夜景与新春烟花构思',
        '人类原创力满分：先手绘再指挥 AI 的标准导演流程',
      ],
      followUpQuestion: `在正式开工前，考考总导演 ${name}：如果 AI 待会儿不小心把背景画冷了，你最想提醒它千万保留哪个细节？`,
      provider: 'mock',
      realtimeReady: false,
      privacyNotice: '单路实时识图模式：摄像头画面仅内存推理，绝不落盘存储任何视频或人脸信息。',
    };
  }
}
