import crypto from 'node:crypto';
import {
  evaluateFeynmanGuardrail,
  sanitizeBoardCues,
  sanitizeFeynmanResponse,
  type BoardActionCue,
  type CoachTurnEnvelope,
  type FeynmanBoardState,
} from '@kid-director/shared';

export type FeynmanTopicId = 'meeting' | 'chicken_rabbit' | 'circuit' | 'poetry';

type InternalTopicId = FeynmanTopicId | 'custom';

function makeBoardId(topic: InternalTopicId): string {
  return `fb_${topic}_${crypto.randomBytes(3).toString('hex')}`;
}

function normalizeTopicId(topicId?: string): FeynmanTopicId {
  if (!topicId) return 'meeting';
  const clean = topicId.trim().toLowerCase();
  if (clean === 'chicken_rabbit' || clean === 'math_chicken_rabbit') return 'chicken_rabbit';
  if (clean === 'circuit' || clean === 'science_circuit') return 'circuit';
  if (clean === 'poetry' || clean === 'chinese_spring_wind') return 'poetry';
  return 'meeting';
}

function detectTopicIdFromBoard(board: FeynmanBoardState): InternalTopicId {
  if (board.topicId) return board.topicId;
  const t = board.topicTitle;
  if (t.includes('鸡兔同笼')) return 'chicken_rabbit';
  if (t.includes('串联') || t.includes('并联') || t.includes('科学')) return 'circuit';
  if (t.includes('古诗') || t.includes('春风')) return 'poetry';
  if (t.includes('行程') || t.includes('相遇')) return 'meeting';
  return 'custom';
}

/**
 * V3-3 声明式跨区高亮 CueMap<1 | 2 | 3>（经 sanitizeBoardCues 零泄答过滤，绝不在未通关前剧透答案）
 */
export function buildFeynmanBoardCues(board: FeynmanBoardState): BoardActionCue[] {
  const topic = detectTopicIdFromBoard(board);
  const raw: BoardActionCue[] = [];

  if (topic === 'custom') {
    raw.push({
      id: `cue_custom_${board.step}`,
      targetSelector: '[data-cue-span="feynman-problem-card"]',
      kind: 'highlight',
      label: board.step === 1 ? '先圈出已知条件' : board.step === 2 ? '梳理数量关系' : '完成独立验证',
      durationMs: 280,
      step: board.step,
    });
    return sanitizeBoardCues(raw, board);
  }

  if (board.step === 1) {
    raw.push(
      {
        id: `cue_${topic}_fact0`,
        targetSelector: '[data-cue-span="fact-0"]',
        kind: 'highlight',
        label: '线索 1',
        durationMs: 280,
        step: 1,
      },
      {
        id: `cue_${topic}_fact1`,
        targetSelector: '[data-cue-span="fact-1"]',
        kind: 'highlight',
        label: '线索 2',
        durationMs: 280,
        step: 1,
      },
      {
        id: `cue_${topic}_svg1`,
        targetSelector: '[data-cue-span="svg-step-1"]',
        kind: 'pointer',
        label: '看这里找关系',
        durationMs: 280,
        step: 1,
      }
    );
  } else if (board.step === 2) {
    raw.push(
      {
        id: `cue_${topic}_fact2`,
        targetSelector: '[data-cue-span="fact-2"]',
        kind: 'highlight',
        label: '关键一步',
        durationMs: 280,
        step: 2,
      },
      {
        id: `cue_${topic}_svg2`,
        targetSelector: '[data-cue-span="svg-step-2"]',
        kind: 'pointer',
        label: '顺着图再推一步',
        durationMs: 280,
        step: 2,
      }
    );
  } else {
    raw.push({
      id: `cue_${topic}_svg3`,
      targetSelector: '[data-cue-span="svg-step-3"]',
      kind: 'circle',
      label: '小老师独立攻克！',
      durationMs: 280,
      step: 3,
    });
  }

  return sanitizeBoardCues(raw, board);
}

export function createFeynmanBoardByTopic(topicId?: string): FeynmanBoardState {
  const normalized = normalizeTopicId(topicId);

  if (normalized === 'chicken_rabbit') {
    const base: FeynmanBoardState = {
      boardId: makeBoardId('chicken_rabbit'),
      boardRev: 1,
      topicId: 'chicken_rabbit',
      topicTitle: '鸡兔同笼 · 抬脚法费曼白板',
      problemText: '笼子里有鸡和兔共 10 只，数一数一共有 28 条腿，鸡和兔各有几只？',
      step: 1,
      stepsLabel: ['01 圈出头数与腿数', '02 想象全部抬起2条腿', '03 自己算出兔与鸡'],
      knownFacts: [
        '鸡 + 兔总头数：10 只',
        '总腿数：28 条（鸡 2 条腿、兔 4 条腿）',
        '反偷懒提示：试着想象每只动物同时抬起 2 条腿',
      ],
      visualHint: '小老师，如果让笼子里 10 只动物全部抬起 2 条腿，地上还剩多少条腿？这些腿是谁的？',
      blockedCheatCount: 0,
      solvedByChild: false,
      segmentDiagram: undefined,
    };
    base.boardCues = buildFeynmanBoardCues(base);
    return base;
  }

  if (normalized === 'circuit') {
    const base: FeynmanBoardState = {
      boardId: makeBoardId('circuit'),
      boardRev: 1,
      topicId: 'circuit',
      topicTitle: '科学小实验 · 串联与并联排错白板',
      problemText: '书桌上有 1 节干电池和 2 个小灯泡，如何连接才能让拧掉其中 1 个灯泡时，另一个依然亮着？',
      step: 1,
      stepsLabel: ['01 区分单条路与分岔路', '02 画出电流分流路线', '03 自己验证断路实验'],
      knownFacts: [
        '串联电路：所有灯泡在一条首尾相连的闭合回路上',
        '并联电路：每个灯泡各自拥有独立支路连回电池正负极',
        '生活线索：想想教室里的日光灯坏了一根，其他灯为什么还亮？',
      ],
      visualHint: '先当科学小老师讲讲：为什么串联时拧掉一个灯泡，另一盏也会一起灭掉？',
      blockedCheatCount: 0,
      solvedByChild: false,
      segmentDiagram: undefined,
    };
    base.boardCues = buildFeynmanBoardCues(base);
    return base;
  }

  if (normalized === 'poetry') {
    const base: FeynmanBoardState = {
      boardId: makeBoardId('poetry'),
      boardRev: 1,
      topicId: 'poetry',
      topicTitle: '古诗意境思辨 · “春风又绿江南岸”',
      problemText: '王安石写《泊船瓜洲》时，曾试过“到、过、入、满”，最后为何独独选了“绿”字？',
      step: 1,
      stepsLabel: ['01 闭眼想象画面颜色', '02 对比动静表达力', '03 用自己的话讲理由'],
      knownFacts: [
        '候选动词：到 / 过 / 入 / 满 / 绿',
        '诗句语境：京口瓜洲一水间，钟山只隔数重山，春风又绿江南岸',
        '提示：把“绿”想象成一个正在让草木变色的动作',
      ],
      visualHint: '小老师请对比“春风又到江南岸”和“春风又绿江南岸”，哪一句让你眼前立刻出现色彩与动感？',
      blockedCheatCount: 0,
      solvedByChild: false,
      segmentDiagram: undefined,
    };
    base.boardCues = buildFeynmanBoardCues(base);
    return base;
  }

  return createDefaultFeynmanBoard();
}

export function createDefaultFeynmanBoard(): FeynmanBoardState {
  const base: FeynmanBoardState = {
    boardId: makeBoardId('meeting'),
    boardRev: 1,
    topicId: 'meeting',
    topicTitle: '行程相遇问题 · 费曼反讲白板',
    problemText: '小明（60米/分）与小红（40米/分）相距 500 米同时相向出发，几分钟相遇？',
    step: 1,
    stepsLabel: ['01 圈出已知条件', '02 画出相遇线段图', '03 自己说出算式'],
    knownFacts: ['小明速度：60 米/分', '小红速度：40 米/分', '初始总距离：500 米'],
    visualHint: '先当小老师告诉我：两人每分钟合起来一共拉近了多少米？',
    blockedCheatCount: 0,
    solvedByChild: false,
    segmentDiagram: {
      leftLabel: '小明 60m/分',
      rightLabel: '小红 40m/分',
      totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = ? 米',
      meetingProgress: 25,
      showMeetingPoint: false,
    },
  };
  base.boardCues = buildFeynmanBoardCues(base);
  return base;
}

export interface FeynmanTurnOptions {
  expectedBoardId?: string;
  expectedBoardRev?: number;
  turnId?: string;
}

export interface FeynmanTurnOutcome {
  board: FeynmanBoardState;
  replyText: string;
  tag: string;
  blockedCheat: boolean;
  stepPassed: boolean;
  replayed?: boolean;
  conflict?: boolean;
  coach: CoachTurnEnvelope;
}

function stripLoosePunctuation(text: string): string {
  return text.replace(/[，。！？、,.!?;；:：~～…\s]+/g, '');
}

/** 宽容儿童口语漏标点的分学科证据机：严禁无关胡言或空白推进步骤（0% 误跳） */
function evaluateEvidenceForStep(
  topic: InternalTopicId,
  targetStep: 2 | 3,
  rawText: string
): boolean {
  const clean = stripLoosePunctuation(rawText);
  if (!clean) return false;

  if (topic === 'meeting') {
    if (targetStep === 2) {
      return /(60.{0,6}40|40.{0,6}60|100|一百|速度和|合走|合起来|加起来|拉近|靠近)/.test(clean);
    }
    return /(500.{0,6}(除以|÷|\/).{0,6}100|总距离.{0,6}(除以|÷|\/)|等于5|5分钟|五分钟|走5|五个100|5个100)/.test(
      clean
    );
  }

  if (topic === 'chicken_rabbit') {
    if (targetStep === 2) {
      return /(抬脚|抬起|全是鸡|全都是鸡|都是鸡|假设.{0,6}鸡|20条|20只脚|20脚|10.{0,3}[乘×*x].{0,3}2|多出.{0,4}8|剩.{0,4}8|28.{0,3}(减|-).{0,3}20|差.{0,4}2)/.test(
        clean
      );
    }
    return /(8.{0,4}(除以|÷|\/).{0,4}2|4只兔|四只兔|兔子4|兔子有4|6只鸡|六只鸡|鸡6|多出的腿.{0,6}(除以|÷|\/)|每只.{0,4}2)/.test(
      clean
    );
  }

  if (topic === 'circuit') {
    if (targetStep === 2) {
      return /(串联|一条路|单条路|单行道|首尾相连|断路|断开|电流.{0,6}(过不去|不通|断)|全灭|一起灭|都不亮)/.test(
        clean
      );
    }
    return /(并联|分岔|两条路|两条支路|独立支路|各自连|互不影响|单独.{0,4}路|专属车道|分开接)/.test(clean);
  }

  if (topic === 'poetry') {
    if (targetStep === 2) {
      return /(绿|颜色|色彩|青草|变绿|吹绿|动词|画面|动感|生动|鲜活|比到|比过|比入|比满)/.test(clean);
    }
    return /(生机|动态|思乡|想家|回家|盼望|心情|画面感|活力|春天来|吹活|变化)/.test(clean);
  }

  // 自述新题：宽容口语但仍需出现数字或数量关系词
  if (targetStep === 2) {
    return /\d|已知|条件|共有|一共|每|速度|长|宽|头|腿/.test(clean) && clean.length >= 4;
  }
  return /(等于|除以|÷|\/|乘|加|减|所以|算式|一共|求出|算出)/.test(clean) && clean.length >= 5;
}

function getMicroGuidance(topic: InternalTopicId, step: 1 | 2 | 3): {
  hint: string;
  chips: string[];
  goal: string;
} {
  if (topic === 'chicken_rabbit') {
    if (step === 1) {
      return {
        hint: '试着先假设 10 只小动物全都是鸡（每只 2 条腿），算算一共有几条腿、比 28 条少了多少？',
        chips: ['如果10只全是鸡一共有20条腿', '地上还多出了8条腿'],
        goal: '用抬脚假设法找出多出的腿数',
      };
    }
    return {
      hint: '多出的 8 条腿都是兔子的，每只兔子比鸡多 2 条腿，该用什么算式算出兔子有几只呢？',
      chips: ['8除以2算出4只兔子', '再用10减4得出6只鸡'],
      goal: '把多出的腿数分给兔子算出只数',
    };
  }
  if (topic === 'circuit') {
    if (step === 1) {
      return {
        hint: '先想想串联时电流只有一条路，拧松一颗灯泡后电流还能流过去吗？',
        chips: ['串联只有一条路断开就全灭了', '电流走不过去另一盏也会灭'],
        goal: '讲清串联电路为何会一起熄灭',
      };
    }
    return {
      hint: '如果给两盏灯各自修一条独立小路连回电池，这种接法叫什么电路呢？',
      chips: ['用并联给两盏灯各连独立支路', '并联两条路互不影响'],
      goal: '说出并联电路的独立支路原理',
    };
  }
  if (topic === 'poetry') {
    if (step === 1) {
      return {
        hint: '闭眼读一遍“春风又绿江南岸”，和“春风又到江南岸”比，你眼前多出了什么色彩或动感？',
        chips: ['绿字把颜色变成动词很有画面感', '像春风把江南一下子吹绿了'],
        goal: '感受“绿”字的色彩与动态画面',
      };
    }
    return {
      hint: '看着满眼变绿的江南春色，这还悄悄映衬出诗人离家在外怎样的心情呢？',
      chips: ['绿字充满生机也勾起诗人思乡想回家的心情', '动态的春天让思乡更有画面感'],
      goal: '体会炼字背后的生机与思乡之情',
    };
  }
  if (step === 1) {
    return {
      hint: '先看看白板上的两个速度：小明每分钟 60 米、小红每分钟 40 米，两人相向而行每分钟合走多少米？',
      chips: ['两人每分钟合走60加40等于100米', '每分钟一共拉近100米'],
      goal: '先算出两人每分钟的速度和',
    };
  }
  return {
    hint: '总距离是 500 米，两人每分钟合走 100 米，接下来该用总距离和速度和做什么运算呢？',
    chips: ['用500除以100等于5分钟', '总距离除以速度和算出相遇时间'],
    goal: '用总距离除以速度和算出时间',
  };
}

/**
 * V3-2 唯一费曼领域裁决函数（REST / WS / tool-engine / rt-voice 四入口统一调用）：
 * - 支持 boardId + boardRev 乐观锁与 turnId 幂等防重
 * - 铁律 1：任何“直接报答案/告诉我几分钟”的请求一律拦截并计数
 * - 铁律 2：严格证据机推进（宽容口语漏标点，但无关内容绝不误跳步骤）
 * - 铁律 3：统一返回先扬后抑 CoachTurnEnvelope 与经 sanitizeBoardCues 过滤的声明式板书线索
 */
export function processFeynmanTurn(
  currentBoard: FeynmanBoardState,
  utterance: string,
  opts?: FeynmanTurnOptions
): FeynmanTurnOutcome {
  const baseBoard: FeynmanBoardState = {
    ...currentBoard,
    boardId: currentBoard.boardId || makeBoardId(detectTopicIdFromBoard(currentBoard)),
    boardRev: currentBoard.boardRev ?? 1,
    topicId: detectTopicIdFromBoard(currentBoard),
  };

  // 1. turnId 幂等去重（重复网络包 0 误跳）
  if (opts?.turnId && baseBoard.lastTurnId === opts.turnId) {
    const cues = buildFeynmanBoardCues(baseBoard);
    const guide = getMicroGuidance(detectTopicIdFromBoard(baseBoard), baseBoard.step);
    return {
      board: { ...baseBoard, boardCues: cues },
      replyText: sanitizeFeynmanResponse(baseBoard.visualHint, { solvedByChild: baseBoard.solvedByChild }),
      tag: '费曼白板 · 已同步',
      blockedCheat: false,
      stepPassed: false,
      replayed: true,
      coach: {
        praiseBadge: '白板已同步',
        praiseText: '刚才这条思路已经记录在白板上啦！',
        microHint: guide.hint,
        exampleChips: guide.chips,
        goalLabel: guide.goal,
        stepPassed: false,
        boardCues: cues,
      },
    };
  }

  // 2. boardId + boardRev 乐观锁检查（防止切题后迟到旧包错写新白板）
  if (
    (opts?.expectedBoardId && opts.expectedBoardId !== baseBoard.boardId) ||
    (opts?.expectedBoardRev !== undefined && opts.expectedBoardRev !== baseBoard.boardRev)
  ) {
    const cues = buildFeynmanBoardCues(baseBoard);
    const guide = getMicroGuidance(detectTopicIdFromBoard(baseBoard), baseBoard.step);
    return {
      board: { ...baseBoard, boardCues: cues },
      replyText: '白板题目刚刚切换过啦，咱们按眼前的新题目继续讲吧！',
      tag: '费曼白板 · 已切新题',
      blockedCheat: false,
      stepPassed: false,
      conflict: true,
      coach: {
        praiseBadge: '白板已刷新',
        praiseText: '你已经换到新的探究题目啦！',
        microHint: guide.hint,
        exampleChips: guide.chips,
        goalLabel: guide.goal,
        stepPassed: false,
        boardCues: cues,
      },
    };
  }

  const text = utterance.trim();
  const topic = detectTopicIdFromBoard(baseBoard);
  const guard = evaluateFeynmanGuardrail(text);

  // 3. 反偷懒硬拦截（0% 泄答）
  if (guard.isShortcutAsk) {
    const firstFact = baseBoard.knownFacts[0] || '题目里的关键线索';
    const guide = getMicroGuidance(topic, baseBoard.step);
    const nextBoard: FeynmanBoardState = {
      ...baseBoard,
      boardRev: (baseBoard.boardRev ?? 1) + 1,
      lastTurnId: opts?.turnId ?? baseBoard.lastTurnId,
      blockedCheatCount: baseBoard.blockedCheatCount + 1,
      visualHint: `反偷懒护栏已生效：先看看已知线索（${firstFact}），用你自己的话讲出第一步思路吧！`,
    };
    nextBoard.boardCues = buildFeynmanBoardCues(nextBoard);
    const replyText = sanitizeFeynmanResponse(
      `哈哈我可不能抢走你当小老师的成就感！围绕「${nextBoard.topicTitle}」，你先看互动白板上的已知线索（${firstFact}），讲讲你觉得第一步该先想什么？`,
      { solvedByChild: false }
    );
    return {
      board: nextBoard,
      replyText,
      tag: '费曼小老师守护 · 绝不直接报答案',
      blockedCheat: true,
      stepPassed: false,
      coach: {
        praiseBadge: '独立思考守护',
        praiseText: '敢向难题发起挑战就已经很棒啦，把最后揭晓答案的高光时刻留给你自己！',
        microHint: guide.hint,
        exampleChips: guide.chips,
        goalLabel: guide.goal,
        stepPassed: false,
        boardCues: nextBoard.boardCues,
      },
    };
  }

  // 4. 孩子口述换新应用题（仅在明确提出新题干时切换，避免误切鸡兔同笼本体解答）
  const wantsSwitchTopic =
    /(换一题|换道题|出个新题|我想问一题|帮我讲一题)/.test(text) ||
    (topic === 'meeting' && /鸡兔同笼|分数|长方形|周长|买.*苹果/.test(text) && text.length > 10 && !text.includes('100'));

  if (wantsSwitchTopic) {
    const isRabbit = text.includes('鸡兔');
    const newTopic: InternalTopicId = isRabbit ? 'chicken_rabbit' : 'custom';
    const nextBoard: FeynmanBoardState = isRabbit
      ? { ...createFeynmanBoardByTopic('chicken_rabbit'), blockedCheatCount: baseBoard.blockedCheatCount }
      : {
          boardId: makeBoardId('custom'),
          boardRev: 1,
          topicId: 'custom',
          lastTurnId: opts?.turnId,
          topicTitle:
            text.includes('周长') || text.includes('长方形')
              ? '图形周长与面积 · 费曼白板'
              : '生活中的数学 · 费曼反讲白板',
          problemText: text.slice(0, 80),
          step: 1,
          stepsLabel: ['01 圈出已知数字', '02 画出数量关系图', '03 自己验证算式'],
          knownFacts: ['等待小老师口述第 1 个已知条件', '等待小老师找出题目要求的未知量'],
          visualHint: '好题！请先用你自己的话告诉我：题目里给了哪两个最关键的数字？',
          blockedCheatCount: baseBoard.blockedCheatCount,
          solvedByChild: false,
          segmentDiagram: undefined,
        };
    nextBoard.boardCues = buildFeynmanBoardCues(nextBoard);
    const guide = getMicroGuidance(newTopic, 1);
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(
        '我已经把你的新题目写上互动白板啦！现在换你当小老师：先把题目里最重要的两个已知条件圈出来讲给我听吧。',
        { solvedByChild: false }
      ),
      tag: '费曼白板 · 已载入新题',
      blockedCheat: false,
      stepPassed: false,
      coach: {
        praiseBadge: '新题已上墙',
        praiseText: '自己出题挑战自己，说明你的小脑瓜正在主动思考！',
        microHint: guide.hint,
        exampleChips: guide.chips,
        goalLabel: guide.goal,
        stepPassed: false,
        boardCues: nextBoard.boardCues,
      },
    };
  }

  // 5. 证据机判定：第 3 步通关证据
  const hitStep3Evidence = evaluateEvidenceForStep(topic, 3, text);
  const hitStep2Evidence = evaluateEvidenceForStep(topic, 2, text);

  if (hitStep3Evidence && (baseBoard.step >= 2 || topic === 'meeting' || topic === 'chicken_rabbit')) {
    const step3Hint =
      topic === 'chicken_rabbit'
        ? '太棒啦小老师！你完全用自己的「抬脚假设法」拆解出了规律：多出的腿数 ÷ 每只差值 = 兔子只数！'
        : topic === 'circuit'
          ? '太酷了科学小老师！你讲透了并联电路的核心秘密：每盏灯都有独立小路，拆掉一盏另一盏照常亮！'
          : topic === 'poetry'
            ? '好细腻的小诗人！你讲透了「绿」字的炼字魔力：把颜色变成动作，瞬间吹绿了整片江南！'
            : '太棒了！你完全靠自己画图拆解出了规律：总距离 ÷ 速度和 = 相遇时间！';
    const step3Reply =
      topic === 'chicken_rabbit'
        ? '太厉害了小老师，你用抬脚魔法讲得超清楚！记住你的好方法：先假设全是鸡，再把多出来的腿分给兔子，以后这类题一眼就能秒解！'
        : topic === 'circuit'
          ? '科学小老师讲得太棒啦！并联电路就像给每个小灯泡修了专属车道，互不干扰，这正是家里电灯的设计原理！'
          : topic === 'poetry'
            ? '哇，你简直是小小诗词鉴赏家！一个「绿」字把春风吹拂、青草变绿的动态画面全写活了！'
            : '太厉害了小老师，你完全靠自己讲透了！记住你刚才总结的方法：先算每分钟合走多少，再用总距离去除它，以后遇到相遇问题画条线段图就秒懂！';

    const nextBoard: FeynmanBoardState = {
      ...baseBoard,
      boardRev: (baseBoard.boardRev ?? 1) + 1,
      lastTurnId: opts?.turnId ?? baseBoard.lastTurnId,
      step: 3,
      solvedByChild: true,
      visualHint: step3Hint,
      segmentDiagram: baseBoard.segmentDiagram
        ? {
            ...baseBoard.segmentDiagram,
            totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = 100 米',
            meetingProgress: 60,
            showMeetingPoint: true,
          }
        : undefined,
    };
    nextBoard.boardCues = buildFeynmanBoardCues(nextBoard);
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(step3Reply, { solvedByChild: true }),
      tag: '费曼通关成就 · 独立攻克',
      blockedCheat: false,
      stepPassed: true,
      coach: {
        praiseBadge: '费曼小讲师通关',
        praiseText: '完全靠你自己的逻辑一步步推出来了，讲得比闪电猫还清晰！',
        microHint: step3Hint,
        exampleChips: ['换下一道探究题试试'],
        goalLabel: '已独立攻克本题！',
        stepPassed: true,
        boardCues: nextBoard.boardCues,
      },
    };
  }

  // 6. 证据机判定：第 1 步 -> 第 2 步推进
  if (baseBoard.step === 1 && hitStep2Evidence) {
    const step2Hint =
      topic === 'chicken_rabbit'
        ? '抬脚魔法点亮啦！地上多出的 8 条腿都是兔子的，每只兔子比鸡多 2 条腿，接下来怎么算出几只兔子呢？'
        : topic === 'circuit'
          ? '电路思路超清楚！串联只有一条单行道，那如果要让两盏灯各自独立发光，该怎么连出两条分岔支路呢？'
          : topic === 'poetry'
            ? '画面感已经跃然纸上啦！除了颜色变化，「绿」字还能衬托出诗人看着江南春色时怎样的心情呢？'
            : '思路超清晰！相遇点已经点亮在白板上了，接下来 500 米和每分钟 100 米该做什么运算呢？';
    const step2Reply =
      topic === 'chicken_rabbit'
        ? '讲得太清楚啦！10 只动物全抬起 2 条腿后，地上果然还多出 8 条腿，这些全是兔子的！那每只兔子多 2 条腿，能算出几只兔子呢？'
        : topic === 'circuit'
          ? '分析得很准！串联断一处全灭，我已经把分岔电路画在互动白板上了。那怎么接才能让两颗灯泡互不影响呢？'
          : topic === 'poetry'
            ? '这个观察真敏锐！「绿」字一下就把春天生机吹活了。再想想，它还悄悄藏着诗人什么样的心情呢？'
            : '讲得太清楚啦！他俩每分钟确实合起来靠近 100 米，我已经把相遇点标在互动白板的线段图上了。那一共相距 500 米，要走几个 100 米才能碰面呢？';

    const nextBoard: FeynmanBoardState = {
      ...baseBoard,
      boardRev: (baseBoard.boardRev ?? 1) + 1,
      lastTurnId: opts?.turnId ?? baseBoard.lastTurnId,
      step: 2,
      visualHint: step2Hint,
      segmentDiagram: baseBoard.segmentDiagram
        ? {
            ...baseBoard.segmentDiagram,
            totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = 100 米',
            meetingProgress: 60,
            showMeetingPoint: true,
          }
        : undefined,
    };
    nextBoard.boardCues = buildFeynmanBoardCues(nextBoard);
    const guide = getMicroGuidance(topic, 2);
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(step2Reply, { solvedByChild: false }),
      tag: '闪电猫费曼导师 · 第 2 步',
      blockedCheat: false,
      stepPassed: true,
      coach: {
        praiseBadge: '第 1 步通关',
        praiseText: '太准啦，你一下子就抓住了最关键的第一步线索！',
        microHint: guide.hint,
        exampleChips: guide.chips,
        goalLabel: guide.goal,
        stepPassed: true,
        boardCues: nextBoard.boardCues,
      },
    };
  }

  // 7. 证据未通过：严格锁定当前步骤（0% 误跳），返回先扬后抑的温和微提示
  const guide = getMicroGuidance(topic, baseBoard.step);
  const lockedBoard: FeynmanBoardState = {
    ...baseBoard,
    lastTurnId: opts?.turnId ?? baseBoard.lastTurnId,
    visualHint: guide.hint,
  };
  lockedBoard.boardCues = buildFeynmanBoardCues(lockedBoard);
  const gentleReply = sanitizeFeynmanResponse(
    `谢谢小老师认真开口讲！咱们先把这一步讲透再过关：${guide.hint}`,
    { solvedByChild: false }
  );

  return {
    board: lockedBoard,
    replyText: gentleReply,
    tag: `费曼小老师 · 第 ${lockedBoard.step} 步打磨中`,
    blockedCheat: false,
    stepPassed: false,
    coach: {
      praiseBadge: '继续打磨思路',
      praiseText: '愿意大声讲出自己的想法就已经很棒啦，我们顺着线索再靠前一步！',
      microHint: guide.hint,
      exampleChips: guide.chips,
      goalLabel: guide.goal,
      stepPassed: false,
      boardCues: lockedBoard.boardCues,
    },
  };
}
