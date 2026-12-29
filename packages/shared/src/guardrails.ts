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

/** 防止费曼模式输出意外直接泄答案的最后一道兜底清洗 */
export function sanitizeFeynmanResponse(text: string): string {
  const directAnswerPattern = /(正确答案是|答案就是|答案是|最终结果是|直接算出来是)\s*[\dA-Za-z一二三四五六七八九十]+/g;
  if (directAnswerPattern.test(text)) {
    return text.replace(
      directAnswerPattern,
      '这一步的关键结论留给你自己来揭晓（我提示你先核对题目里的两个速度数字）'
    );
  }
  return text;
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
    return {
      isSpecific: false,
      coachPrompt:
        '“改好看点”太笼统，AI 会乱猜哦！试试像真正的小导演一样说清楚 3 件事：要【保留】什么主体、把【哪里】的错误去掉、把背景或细节【替换】成什么？',
      checklist: ['保留：画面中哪部分做得不错', '位置：具体哪处画错了或太奇怪', '替换：想改成什么颜色、道具或场景'],
    };
  }
  return { isSpecific: true };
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
