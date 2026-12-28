import {
  buildSafeGenerationPrompt,
  getCourseTemplate,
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

  async generateInspirationHints(input: {
    templateCode: TemplateCode;
    currentText?: string;
  }): Promise<InspirationResponse> {
    const tpl = getCourseTemplate(input.templateCode);
    const chips = tpl?.guideChips ?? ['温暖光影', '主角神情', '生活细节'];
    return {
      coachTip: `围绕「${tpl?.title ?? '今日创作'}」，挑 1 个你最想强调的画面细节补充进去，画面会立刻生动起来！`,
      suggestions: [
        {
          angle: '主角细节',
          question: '主角身上有没有一件代表你心意的小配饰或小工具？',
          appendSnippet: chips[0] ? `主角身上有${chips[0]}的专属细节` : '主角戴着亮眼的小配饰',
        },
        {
          angle: '故事场景',
          question: '这个故事发生在一天里的什么时刻，周围有什么温暖灯光？',
          appendSnippet: chips[1] ? `背景是${chips[1]}的温暖氛围` : '背景是傍晚暖金色灯光下的热闹街角',
        },
        {
          angle: '贴心动作',
          question: '主角正在做一个什么具体动作，让看画的人一眼感受到爱？',
          appendSnippet: chips[2] ? `画面里正在展示${chips[2]}` : '主角正微笑着递出一份贴心小礼物',
        },
      ],
      provider: 'mock',
      llmModel: this.llmModel,
    };
  }

  async generateCritiqueSuggestions(input: {
    templateCode: TemplateCode;
    currentPrompt: string;
    vagueCritique?: string;
  }): Promise<CritiqueHelperResponse> {
    const tpl = getCourseTemplate(input.templateCode);
    return {
      encouragement: '好导演修改画面有三个法宝：先说保留什么，再指出改哪里，最后说明换成什么样！',
      suggestions: [
        {
          focus: '调暖氛围',
          rewriteSentence: tpl?.sampleCritique || '保留主角造型不变，把背景冷色调换成温暖柔和的暖黄灯光与细腻光影',
          whyItHelps: '既守住原创主角不走样，又明确告诉 AI 氛围怎么调',
        },
        {
          focus: '突出主体',
          rewriteSentence: '保留主角表情和姿态，把前景杂乱元素去掉，让画面视觉焦点更集中在主角动作上',
          whyItHelps: '指出具体位置（前景），减少 AI 乱画多余细节',
        },
        {
          focus: '修正手部/细节',
          rewriteSentence: '保留整体构图与配色，修正主角手部与道具比例，让材质更有柔和绘本手绘质感',
          whyItHelps: '精准修复 AI 常见的手部与结构破绽',
        },
      ],
      provider: 'mock',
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
    const needHelp = input.seatsSummary.filter((s) => s.status === 'review' || s.status === 'help');
    const star = [...input.seatsSummary].sort((a, b) => b.versionsCount - a.versionsCount)[0];
    return {
      headline: `全班 ${input.seatsSummary.length} 个匿名小组整体节奏稳健，有效改稿率 ${input.revisedRatePercent}%${
        needHelp.length > 0 ? `，当前有 ${needHelp.length} 组需要优先响应` : '，暂无需紧急干预的小组'
      }。`,
      priorityGroups:
        needHelp.length > 0
          ? needHelp.slice(0, 2).map((s) => ({
              groupLabel: `${String(s.groupNo).padStart(2, '0')} 组 · ${s.nickname}`,
              issue: s.status === 'review' ? '作品等待严审决策' : '发起了助教代打字求助',
              actionTip:
                s.status === 'review'
                  ? '优先在中控台查看画面并一键放行或安全重绘，避免孩子等待焦虑'
                  : '用助教快捷短语把孩子口述整理成具体细节并推回核对',
            }))
          : [
              {
                groupLabel: '全班巡场节奏',
                issue: '各组创作流畅，可关注仅停留在 V1 初稿的小组',
                actionTip: '提醒质检官对照纸面草图挑出 1 个具体破绽再发起 V2 修改',
              },
            ],
      nextTalkTrack:
        '小导演们先停手 10 秒：请质检官指着纸面草图，告诉总导演“哪一个细节 AI 还没画到位”，再按下修改哦！',
      showcaseHighlight: star
        ? `${String(star.groupNo).padStart(2, '0')} 组「${star.nickname}」的《${star.workTitle}》已完成 ${star.versionsCount} 版进化，适合投屏做“人机协同改稿”示范！`
        : '各组正在稳步构思初稿，待出现首份 V2 作品后可开启大屏三联展厅对比。',
      provider: 'mock',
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
    const totalVersions = input.worksSummary.reduce((acc, w) => acc + w.versionsCount, 0);
    return {
      summaryText: `${input.nickname}在最近的 ${input.worksSummary.length} 件创作中累计完成了 ${totalVersions} 轮迭代打磨，最令人欣喜的是他面对 AI 初稿时没有照单全收，而是能够对照自己的手绘草图清楚表达修改意见，真正把 AI 当作顺手的小帮手而不是替代思考的工具。`,
      strengthTags: ['敢对 AI 说不', '生活细节观察力', '主动迭代把关'],
      homePlayTip: `今晚可以请${input.nickname}指着对比幕布，用 1 分钟当小老师讲讲「我为什么把这一处改成了现在这样」，多夸他的判断力而非画面本身！`,
      provider: 'mock',
      llmModel: this.llmModel,
      generatedAt: new Date().toISOString(),
    };
  }
}
