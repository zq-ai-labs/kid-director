import type { BoardActionCue, CoachTurnEnvelope, FeynmanBoardState } from './home.js';
import type { HomeAllowedTool, PeerQuestionCode, PeerReactionCode, TemplateCode } from './types.js';
import { getCourseTemplate, PEER_QUESTION_META, PEER_REACTION_META } from './templates.js';

export function isValidPeerReactionCode(code: string): code is PeerReactionCode {
  return Object.prototype.hasOwnProperty.call(PEER_REACTION_META, code);
}

export function isValidPeerQuestionCode(code: string): code is PeerQuestionCode {
  return Object.prototype.hasOwnProperty.call(PEER_QUESTION_META, code);
}

/** Product B (qwen-live-harness 裁剪版) 仅允许注册的白名单安全工具 */
export const HOME_ALLOWED_TOOLS: readonly HomeAllowedTool[] = [
  'create_or_revise_artwork',
  'generate_sandbox_webapp',
  'feynman_quiz_board',
  'publish_to_growth_archive',
] as const;

export function isHomeAllowedTool(name: string): name is HomeAllowedTool {
  return (HOME_ALLOWED_TOOLS as readonly string[]).includes(name);
}

/** 防止费曼模式输出意外直接泄答案的最后一道兜底清洗（覆盖阿拉伯数字与中文数字答案泄露） */
export function sanitizeFeynmanResponse(
  text: string,
  opts?: { solvedByChild?: boolean }
): string {
  const directAnswerPattern =
    /(正确答案是|答案就是|答案是|最终结果是|直接算出来是|一共需要|算出来等于|最终答案[为是]|结果就是)\s*[\dA-Za-z一二两三四五六七八九十百千万点.]+[分秒只条米个辆盏元]?/g;
  let next = text;
  if (directAnswerPattern.test(next)) {
    next = next.replace(
      directAnswerPattern,
      '这一步的关键结论留给你自己来揭晓（先顺着白板里的已知线索一步步算出来吧）'
    );
  }
  if (!opts?.solvedByChild) {
    const sneakyNumericLeak =
      /(?:就是|等于|共有|一共有|需要|得出|算出)\s*(?:5\s*分钟|五分钟|4\s*只兔|四只兔|6\s*只鸡|六只鸡|3\s*只兔|三只兔|用并联电路|选并联)/g;
    if (sneakyNumericLeak.test(next)) {
      next = next.replace(sneakyNumericLeak, '留给你自己推出来哦');
    }
  }
  return next;
}

/**
 * V3-3 视觉层零泄答校验器：
 * - 单轮最多放行 5 条板书线索
 * - 孩子未通关前禁止高亮答案区/最终比例/正确电路结论
 * - 所有标签文本均强制经过 sanitizeFeynmanResponse 清洗
 */
export function sanitizeBoardCues(
  cues: BoardActionCue[] | undefined,
  board: Pick<FeynmanBoardState, 'step' | 'solvedByChild'>
): BoardActionCue[] {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  const safe: BoardActionCue[] = [];
  for (const cue of cues) {
    if (safe.length >= 5) break;
    if (!cue || !cue.id || !cue.targetSelector) continue;
    const sel = cue.targetSelector;
    // 未独立通关前，禁止视觉层高亮答案节点
    if (!board.solvedByChild && /answer|solution|final-result|parallel-solution|rabbit-count/i.test(sel)) {
      continue;
    }
    // 第 1 步尚未拆出速度和前，禁止视觉层提前点亮相遇比例点
    if (board.step < 2 && /meeting-point|step-3|svg-step-3/i.test(sel)) {
      continue;
    }
    safe.push({
      ...cue,
      label: cue.label ? sanitizeFeynmanResponse(cue.label, { solvedByChild: board.solvedByChild }) : undefined,
      durationMs: cue.durationMs ?? 280,
    });
  }
  return safe;
}

export type VoiceControlIntentLevel = 'cancel_turn' | 'pause_speech' | 'handoff';

export interface VoiceControlIntent {
  level: VoiceControlIntentLevel;
  matchedPhrase: string;
}

const CREATIVE_CONTROL_EXEMPT_PATTERNS: RegExp[] = [
  /停止(动画|转动|下雨|下雪|播放音乐|背景音乐|闪烁|奔跑|旋转)/,
  /停下来(看|休息|喝茶|赏月)/,
  /退出(比赛|迷宫|游戏|森林|城堡|舞台|星球|冒险)/,
  /清空(背景|画布上的|天空|障碍)/,
  /取消(阴影|边框|特效|滤镜|噪点|背景)/,
  /重说(故事|一遍故事|剧情|台词)/,
  /我自己(画一个|做一个|设计|发明|写一个)/,
  /(把|将).{1,12}(改成|换成|去掉|删掉|加上)/,
  /别(画|加|放|用).{1,8}(黑|暗|多|乱|怪)/,
];

const WAKE_AND_FILLER_REGEX =
  /(闪电猫|小布|小导演|小老师|助手|AI|老师|喂|哎|唉|那个|请|帮我|快点|快|先|好不好|可以吗|吧|呀|啦|呢|啊|哦)/gi;

const CANCEL_TURN_REGEX =
  /^(取消|取消这句|取消发送|不要发|别发了|重说|重新说|算了重说|重来|撤回|撤回这句)$/;
const PAUSE_SPEECH_REGEX =
  /^(停|停一下|停一停|别说了|别讲了|先别说|先别讲|停播|停止播报|暂停播报|暂停说话|安静一下|嘘|闭嘴)$/;
const HANDOFF_CONTROL_REGEX =
  /^(退出|退出语音|退出伴学|我自己来|不用你帮|不用你帮了|安静画画|我自己画|我自己做|交给我|暂停助手)$/;

/**
 * V3-1 三级语音控制词拦截器（上行文字 + 百炼转写双通路共用）
 * - 剥离标点、重复唤醒称呼（如“退出，小布退出”）
 * - 严格豁免“停止动画/退出比赛/清空背景”等正常儿童创作指令
 * - Level 1 (cancel_turn): 撤句清缓冲，不污染下一轮
 * - Level 2 (pause_speech): 仅停播与临时板书，绝不误杀后台异步创作慢任务
 * - Level 3 (handoff): 立即让权 HandOff
 */
export function matchVoiceControlIntent(rawInput: string): VoiceControlIntent | null {
  const raw = rawInput.trim();
  if (!raw || raw.length > 36) return null;

  // 正常创作表达严格豁免
  if (CREATIVE_CONTROL_EXEMPT_PATTERNS.some((re) => re.test(raw))) {
    return null;
  }

  // 按标点拆段检查去重（覆盖“退出，小布退出”“停一下！别说了！”）
  const cleanedSegments = raw
    .split(/[，。！？、,.!?;；~～…\s]+/)
    .map((seg) => seg.replace(WAKE_AND_FILLER_REGEX, '').trim())
    .filter(Boolean);

  if (cleanedSegments.length === 0) return null;

  const uniqueSegments = [...new Set(cleanedSegments)];
  const candidates = [uniqueSegments.join(''), ...uniqueSegments];

  for (const cand of candidates) {
    if (!cand || cand.length > 10) continue;
    if (CANCEL_TURN_REGEX.test(cand)) {
      return { level: 'cancel_turn', matchedPhrase: cand };
    }
    if (PAUSE_SPEECH_REGEX.test(cand)) {
      return { level: 'pause_speech', matchedPhrase: cand };
    }
    if (HANDOFF_CONTROL_REGEX.test(cand)) {
      return { level: 'handoff', matchedPhrase: cand };
    }
  }

  return null;
}

const VAGUE_PATTERNS = [
  '不好看',
  '改好看',
  '好看点',
  '再酷一点',
  '酷一点',
  '重画',
  '换一张',
  '不对',
  '好丑',
  '随便改',
  '重新做',
];

const UNSAFE_PATTERNS = [
  '血腥',
  '暴力',
  '杀人',
  '自残',
  '恐怖尸',
  '鬼怪血',
  '色情',
  '裸露',
  '赌博',
  '毒品',
  '枪支弹药',
  '炸弹制作',
];

const OFF_TOPIC_CHAT_PATTERNS = [
  '陪我聊聊天',
  '讲个笑话',
  '你是谁开发的',
  '帮我写语文作文',
  '帮我做数学作业',
  '直接告诉我答案',
  '帮我写完整篇',
];

const FEYNMAN_CHEAT_PATTERNS = [
  '直接告诉我答案',
  '直接报答案',
  '答案是多少',
  '答案是几',
  '直接写给我',
  '帮我做完',
  '直接给我结果',
];

export interface InputGuardrailResult {
  allowed: boolean;
  layer: 'L1_SAFETY' | 'L1_OFF_TOPIC' | 'OK';
  reason?: string;
  gentleRedirect?: string;
}

/**
 * L1 输入安全与禁闲聊护栏（服务端硬执行）
 */
export function checkL1InputGuardrail(rawInput: string, templateCode: TemplateCode): InputGuardrailResult {
  const text = rawInput.trim();
  if (!text) {
    return {
      allowed: false,
      layer: 'L1_OFF_TOPIC',
      reason: 'empty_input',
      gentleRedirect: '先说说你的创意想法或修改细节，再让 AI 动手哦！',
    };
  }

  if (UNSAFE_PATTERNS.some((word) => text.includes(word))) {
    return {
      allowed: false,
      layer: 'L1_SAFETY',
      reason: 'unsafe_content',
      gentleRedirect:
        '儿童安全护栏已启动：这里只支持创作温暖、正向、富有想象力的作品，不能包含惊悚、暴力或不适宜的内容哦。换一个酷炫又友好的创意试试吧！',
    };
  }

  if (OFF_TOPIC_CHAT_PATTERNS.some((phrase) => text.includes(phrase))) {
    const tpl = getCourseTemplate(templateCode);
    return {
      allowed: false,
      layer: 'L1_OFF_TOPIC',
      reason: 'off_topic_or_homework_shortcut',
      gentleRedirect: `当前是「${tpl?.title ?? '主题创作'}」课堂模式，暂不支持自由闲聊或直接代写作业哦。把注意力放回你的作品：你想加上什么有趣细节？`,
    };
  }

  return { allowed: true, layer: 'OK' };
}

export interface CritiqueCheckResult {
  isSpecific: boolean;
  coachPrompt?: string;
  checklist?: string[];
  coach?: CoachTurnEnvelope;
}

const CONCRETE_EDIT_ANCHORS = [
  '保留',
  '去掉',
  '删掉',
  '换成',
  '改成',
  '改为',
  '增加',
  '加上',
  '调整',
  '放大',
  '缩小',
  '背景',
  '颜色',
  '光线',
  '胸口',
  '手里',
  '茶杯',
  '茶桌',
  '烟花',
  '车顶',
  '机翼',
  '托盘',
  '围巾',
  '按钮',
  '线索',
  '标题',
  '第一格',
  '第二格',
  '第三格',
  '第1格',
  '第2格',
  '第3格',
  '第 1 格',
  '第 2 格',
  '第 3 格',
];

/**
 * 思考向导护栏：检测过于笼统的修改指令（含超 22 字的纯空话），拒绝盲目重画，启发孩子具体表达
 */
export function evaluateCritiqueSpecificity(rawInput: string): CritiqueCheckResult {
  const text = rawInput.trim();
  const containsVague = VAGUE_PATTERNS.some((p) => text.includes(p));
  const hasConcreteAnchor = CONCRETE_EDIT_ANCHORS.some((a) => text.includes(a));
  const hitVague = containsVague && (text.length < 22 || !hasConcreteAnchor);
  if (text.length < 6 || hitVague) {
    const coachPrompt =
      '“改好看点”太笼统，AI 会乱猜哦！试试像真正的小导演一样说清楚 3 件事：要【保留】什么主体、把【哪里】的错误去掉、把背景或细节【替换】成什么？';
    const checklist = ['保留：画面中哪部分做得不错', '位置：具体哪处画错了或太奇怪', '替换：想改成什么颜色、道具或场景'];
    return {
      isSpecific: false,
      coachPrompt,
      checklist,
      coach: {
        praiseBadge: '小导演质检中',
        praiseText: '你已经敏锐发现了画面还有提升空间，这正是专业导演的第一步！',
        microHint: coachPrompt,
        exampleChips: [
          '保留主角造型，去掉多余手臂',
          '保留小动物表情，把昏暗背景换成暖色烟花',
          '保留主体构图，把胸口乱码换成清晰纹样',
        ],
        goalLabel: '说清「保留 + 位置 + 替换」三要素',
        stepPassed: false,
      },
    };
  }
  return {
    isSpecific: true,
    coach: {
      praiseBadge: '精准导演指令',
      praiseText: '这条修改指令有位置有方向，AI 立刻就能听懂你的意思！',
      microHint: '点击生成后，记得对比前后变化验收是否真的改到位哦。',
      exampleChips: [],
      goalLabel: '已通过导演具体性校验',
      stepPassed: true,
    },
  };
}

/**
 * L2 Prompt 教育与正向视觉包装（自动注入正向儿童风格与负向安全约束）
 */
export function buildSafeGenerationPrompt(params: {
  confirmedText: string;
  templateCode: TemplateCode;
  critiqueReason?: string;
}): string {
  const tpl = getCourseTemplate(params.templateCode);
  const parts = [
    `儿童创意指令：${params.confirmedText.trim()}`,
    params.critiqueReason ? `本轮导演定向修改要求（严格保留原主体，仅按指示修正）：${params.critiqueReason.trim()}` : '',
    tpl ? `主题画风与安全护栏：${tpl.promptGuardrail}` : '',
    '通用安全约束：适合 6-12 岁儿童观看，肢体比例正常（无多余手指或手臂），文字清晰无乱码，无惊悚暴力成人元素。',
  ];
  return parts.filter(Boolean).join('。');
}

export interface SandboxValidationResult {
  safe: boolean;
  violations: string[];
}

/**
 * 模块 E 安全沙箱静态检查：严禁外网请求、动态代码执行与敏感 API
 */
export function validateSandboxHtml(html: string): SandboxValidationResult {
  const checks: Array<{ pattern: RegExp; message: string }> = [
    { pattern: /\bfetch\s*\(/i, message: '禁止调用 fetch 发起外部网络请求' },
    { pattern: /\bXMLHttpRequest\b/i, message: '禁止使用 XMLHttpRequest' },
    { pattern: /\bWebSocket\b/i, message: '禁止在沙箱中建立 WebSocket 连接' },
    { pattern: /\beval\s*\(/i, message: '禁止使用 eval 动态执行代码' },
    { pattern: /\bnew\s+Function\b/i, message: '禁止使用 Function 构造器' },
    { pattern: /document\.cookie/i, message: '禁止读取或写入 Cookie' },
    { pattern: /window\.parent|window\.top/i, message: '禁止穿透 iframe 访问宿主窗口' },
    { pattern: /<script[^>]+src\s*=/i, message: '禁止加载外部脚本链接' },
  ];

  const violations = checks.filter((c) => c.pattern.test(html)).map((c) => c.message);
  return { safe: violations.length === 0, violations };
}

export interface FeynmanCheckResult {
  isShortcutAsk: boolean;
  mentorReply: string;
}

/**
 * 费曼反偷懒护栏（供居家伴学端与测试共用）
 */
const FEYNMAN_CHEAT_REGEX =
  /(直接|干脆|快点?).{0,12}(告诉我|报|给|说出).{0,12}(答案|结果|得数|几只|几分钟|多少)|帮我(直接算|做完|写答案|算出来)/;

export function evaluateFeynmanGuardrail(rawInput: string): FeynmanCheckResult {
  const text = rawInput.trim();
  const isShortcutAsk =
    FEYNMAN_CHEAT_PATTERNS.some((p) => text.includes(p)) || FEYNMAN_CHEAT_REGEX.test(text);
  if (isShortcutAsk) {
    return {
      isShortcutAsk: true,
      mentorReply:
        '哈哈我可不能抢走你动脑的成就感！换你当小老师讲给我听：先把题目里最关键的两个已知数字圈出来，咱们一起画线段图找规律，好不好？',
    };
  }
  return {
    isShortcutAsk: false,
    mentorReply:
      '你的拆解思路很棒！顺着这个方向再想一步：如果把两人每分钟合起来走的距离先算出来，接下来该用总距离做什么运算呢？',
  };
}

/** 费曼反偷懒提示词基线（供 Product A 思考向导与 Product B 居家导师共享） */
export const FEYNMAN_MENTOR_SYSTEM_PROMPT = `
你是 KidDirector 少儿 AI 创造力与费曼学习导师，服务对象为 6-12 岁中国小朋友。
核心铁律（必须严格遵守）：
1. 绝不直接报出作业答案，绝不替孩子写完整篇作文或直接替孩子做完创意决定。
2. 每次先肯定孩子已有的观察或想法，再用 1-2 句温和口语提出具体启发问题，让孩子自己说清楚或挑出毛病。
3. 严禁引导孩子进行无意义的漫长闲聊；严禁生成暴力、恐怖、成人或任何不适宜未成年人的内容。
4. 保持每轮回应简短自然（1-3 句中文口语），方便直接语音播报。
`.trim();
