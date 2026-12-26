/**
 * 轻量中文正向兴趣记忆检索模块（参考 qwen-live-harness memory 思路，零原生编译依赖）
 * - 支持中英文词项 + 中文 2-gram 切分与相似度检索
 * - 严禁提取或存储任何儿童真实姓名、学校、手机号等隐私信息
 */

const STOP_WORDS = new Set([
  '的', '了', '吗', '呢', '吧', '啊', '哦', '嗯', '那个', '就是', '可以', '帮我', '我想',
  '一个', '这个', '什么', '怎么', '如何', '今天', '我们', '你们', '他们', '小导演',
]);

const PRIVACY_BLOCK_RE = /(1[3-9]\d{9}|身份证|手机号|微信号|家庭住址|小学|中学|几年级\d+班)/;

const INTEREST_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /醒狮|舞狮|功夫茶|紫砂壶/, label: '喜欢醒狮与功夫茶文化创意' },
  { pattern: /恐龙|霸王龙|三角龙|侏罗纪/, label: '对恐龙科普与恐龙单词游戏充满兴趣' },
  { pattern: /深圳湾|烟花|红树林|白鹭/, label: '善于观察深圳湾自然与城市夜景' },
  { pattern: /线段图|画图|应用题|相遇/, label: '偏好用画线段图拆解数学应用题' },
  { pattern: /线索|不直接报答案|猜谜|灯谜/, label: '做互动游戏偏好“先给线索不直接报答案”' },
  { pattern: /火箭|太空|宇航员|星球/, label: '喜欢宇宙探索与未来航天发明' },
  { pattern: /鲸鱼|海豚|海洋|校车/, label: '热爱海洋生物与未来交通工具设计' },
];

export function tokenizeZh(input: string): string[] {
  const clean = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  if (!clean) return [];

  const tokens = new Set<string>();
  const parts = clean.split(/\s+/);
  for (const part of parts) {
    if (!part) continue;
    // 英文/数字词直接加入
    if (/^[a-z0-9]+$/.test(part)) {
      if (part.length >= 2) tokens.add(part);
      continue;
    }
    // 中文连续片段生成 2-gram 与 3-gram
    const chars = Array.from(part);
    for (let i = 0; i < chars.length; i += 1) {
      if (i + 2 <= chars.length) {
        const bg = chars.slice(i, i + 2).join('');
        if (!STOP_WORDS.has(bg)) tokens.add(bg);
      }
      if (i + 3 <= chars.length) {
        const tg = chars.slice(i, i + 3).join('');
        if (!STOP_WORDS.has(tg)) tokens.add(tg);
      }
    }
  }
  return Array.from(tokens);
}

/**
 * 检索与孩子当前发言最相关的正向历史兴趣记忆
 */
export function retrieveRelevantMemories(
  memories: readonly string[],
  query: string,
  topK = 2
): string[] {
  if (memories.length === 0 || !query.trim()) return [];
  const qTokens = new Set(tokenizeZh(query));
  if (qTokens.size === 0) return [];

  const scored = memories
    .map((mem) => {
      const mTokens = tokenizeZh(mem);
      let overlap = 0;
      for (const tok of mTokens) {
        if (qTokens.has(tok)) overlap += tok.length >= 3 ? 2 : 1;
      }
      return { mem, score: overlap };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topK).map((s) => s.mem);
}

/**
 * 从对话中安全提炼 1 条正向兴趣记忆（若包含隐私或已存在则返回 null）
 */
export function extractPositiveInterest(
  utterance: string,
  existing: readonly string[]
): string | null {
  if (!utterance.trim() || PRIVACY_BLOCK_RE.test(utterance)) return null;
  for (const rule of INTEREST_KEYWORDS) {
    if (rule.pattern.test(utterance)) {
      const dup = existing.some(
        (e) => e === rule.label || retrieveRelevantMemories([e], rule.label, 1).length > 0
      );
      if (!dup) return rule.label;
    }
  }
  return null;
}
