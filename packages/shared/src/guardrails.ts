import type { HomeAllowedTool } from './types.js';

/** Product B (qwen-live-harness 裁剪版) 仅允许注册的白名单安全工具 */
export const HOME_ALLOWED_TOOLS: readonly HomeAllowedTool[] = [
  'create_or_revise_artwork',
  'generate_sandbox_webapp',
  'feynman_quiz_board',
  'publish_to_growth_archive',
] as const;

const VAGUE_PATTERNS = [
  '不好看',
  '改好看',
  '再酷一点',
  '重画',
  '换一张',
  '不对',
  '丑',
  '随便改',
];

export interface CritiqueCheckResult {
  isSpecific: boolean;
  coachPrompt?: string;
}

/**
 * 思考向导护栏：检测过于笼统的修改指令，拒绝盲目重画，启发孩子具体表达
 */
export function evaluateCritiqueSpecificity(rawInput: string): CritiqueCheckResult {
  const text = rawInput.trim();
  const hitVague = VAGUE_PATTERNS.some((p) => text.includes(p)) && text.length < 18;
  if (text.length < 6 || hitVague) {
    return {
      isSpecific: false,
      coachPrompt:
        '“改好看点”对 AI 来说太笼统啦，它会乱猜哦！试试用「保留 + 位置 + 替换」三步法：你想保留画面里的哪部分、去掉或修改哪个具体细节、背景想换成什么场景？',
    };
  }
  return { isSpecific: true };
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
