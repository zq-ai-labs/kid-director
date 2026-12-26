import {
  buildSafeGenerationPrompt,
  getCourseTemplate,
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

const MOCK_FIXES: Array<[string, string]> = [
  ['星师', '醒狮'],
  ['马莲', '马年'],
  ['白鹿', '白鹭'],
  ['深正弯', '深圳湾'],
  ['恐容', '恐龙'],
  ['橘帽', '橘猫'],
];

/** 零费用离线演示适配器：无 API Key 即可跑通完整课堂、三格漫画、沙箱、语音与大屏彩蛋闭环 */
export class MockModelAdapter implements ModelAdapter {
  readonly providerName = 'mock' as const;
  readonly llmModel = 'mock-local-engine';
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

  async transcribeChildAudio(input: {
    audioDataUrl?: string;
    hintText?: string;
    templateCode: TemplateCode;
  }): Promise<SpeechTranscribeResult> {
    const raw =
      input.hintText?.trim() ||
      (input.templateCode === 'B'
        ? '嗯那个第一格怕黑的机器小橘帽提着灯笼，第二格停电丢失发光电池，第三格萤火虫帮忙修好电路'
        : '嗯那个给爱喝功夫茶的爷爷设计一台大红星师泡茶机器人，在马莲春节深正弯看烟花');
    const corrected = await this.correctChildSpeech(raw, input.templateCode);
    return {
      ...corrected,
      provider: 'mock',
      note: '离线 Mock 语音转写已完成并自动执行儿童同音轻纠偏（配置百炼 Key 后将直连 Paraformer ASR）',
    };
  }

  async synthesizeChildSpeech(_text: string): Promise<SpeechTtsResult> {
    return {
      fallbackToBrowserSpeech: true,
      provider: 'mock',
      voice: 'browser-zh-CN',
    };
  }

  async generateOrReviseArtwork(input: ArtworkGenerateInput): Promise<ArtworkGenerateResult> {
    const tpl = getCourseTemplate(input.templateCode);
    const safePromptUsed = buildSafeGenerationPrompt({
      confirmedText: input.prompt,
      templateCode: input.templateCode,
      critiqueReason: input.critiqueReason,
    });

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

  async generateOrReviseComic3Panel(input: ComicGenerateInput): Promise<ComicGenerateResult> {
    const drafts: [string, string, string] = input.panelDrafts ?? [
      '第一格：怕黑的机器小橘猫戴着小红围巾，提着暖光灯笼在海边散步',
      '第二格：突然海风吹过停电了，小橘猫胸口的发光电池变暗并迷了路',
      '第三格：一群萤火虫飞进透明肚皮里帮它修好电路，照亮整个深圳湾夜路',
    ];

    const prev = input.previousPanels;
    const isRev = input.isRevision;

    const buildPanel = (
      panelNo: 1 | 2 | 3,
      stageLabel: string,
      defaultDraftUrl: string,
      defaultFinalUrl: string
    ): ComicPanel => {
      const existing = prev?.find((p) => p.panelNo === panelNo);
      const shouldUpdate = !isRev || !input.targetPanelNo || input.targetPanelNo === panelNo;
      const caption =
        isRev && shouldUpdate && input.critiqueReason
          ? `${existing?.caption || drafts[panelNo - 1]}（已按导演意见优化：${input.critiqueReason.slice(0, 26)}）`
          : drafts[panelNo - 1];

      return {
        panelNo,
        stageLabel,
        caption,
        imageUrl: isRev && shouldUpdate ? defaultFinalUrl : existing?.imageUrl || defaultDraftUrl,
        consistencyNote:
          isRev && shouldUpdate
            ? '主角红围巾、圆眼睛与温暖绘本光影三格保持一致'
            : '初版分镜：请检查三格里主角造型是否前后一致',
      };
    };

    const panels: ComicPanel[] = [
      buildPanel(1, '第 1 格 · 主角登场', '/demo/sketch.jpg', '/demo/bus.jpg'),
      buildPanel(2, '第 2 格 · 突发冲突', '/demo/v1.jpg', '/demo/mangrove.jpg'),
      buildPanel(3, '第 3 格 · 反转结局', '/demo/v1.jpg', '/demo/v2.jpg'),
    ];

    return {
      panels,
      coverUrl: panels[2]!.imageUrl,
      provider: 'mock',
      estimatedCostCents: isRev ? 24 : 32,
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
