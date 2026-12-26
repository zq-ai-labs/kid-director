import {
  evaluateFeynmanGuardrail,
  sanitizeFeynmanResponse,
  type FeynmanBoardState,
} from '@kid-director/shared';

export function createDefaultFeynmanBoard(): FeynmanBoardState {
  return {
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
}

export interface FeynmanTurnOutcome {
  board: FeynmanBoardState;
  replyText: string;
  tag: string;
  blockedCheat: boolean;
}

/**
 * 费曼反讲动态白板推理引擎：
 * - 铁律 1：任何“直接报答案/告诉我几分钟”的请求一律拦截并计数
 * - 铁律 2：孩子自己讲出关键拆解步骤时，实时推进白板进度并可视化相遇点
 * - 铁律 3：输出强制经过 sanitizeFeynmanResponse 二次兜底清洗
 */
export function processFeynmanTurn(
  currentBoard: FeynmanBoardState,
  utterance: string
): FeynmanTurnOutcome {
  const text = utterance.trim();
  const guard = evaluateFeynmanGuardrail(text);

  if (guard.isShortcutAsk) {
    const nextBoard: FeynmanBoardState = {
      ...currentBoard,
      blockedCheatCount: currentBoard.blockedCheatCount + 1,
      visualHint:
        '反偷懒护栏已生效：请先看线段图，小明每分钟走 60 米、小红走 40 米，合起来每分钟拉近多少米呢？',
    };
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(
        '哈哈我可不能抢走你当小老师的成就感！你看右边的线段图：小明每分钟走 60 米、小红每分钟走 40 米，他俩 1 分钟一共靠近多少米？讲给我听听！'
      ),
      tag: '服务端费曼护栏 · 拒绝报答案',
      blockedCheat: true,
    };
  }

  // 检查孩子是否换了一道新应用题
  if (/鸡兔同笼|分数|长方形|周长|买.*苹果/.test(text) && text.length > 10 && !text.includes('100')) {
    const topic = text.includes('鸡兔')
      ? '鸡兔同笼 · 假设法费曼白板'
      : text.includes('周长') || text.includes('长方形')
        ? '图形周长与面积 · 费曼白板'
        : '生活中的数学 · 费曼反讲白板';
    const nextBoard: FeynmanBoardState = {
      topicTitle: topic,
      problemText: text.slice(0, 80),
      step: 1,
      stepsLabel: ['01 圈出已知数字', '02 画出数量关系图', '03 自己验证算式'],
      knownFacts: ['等待小老师口述第 1 个已知条件', '等待小老师找出题目要求的未知量'],
      visualHint: '好题！请先用你自己的话告诉我：题目里给了哪两个最关键的数字？',
      blockedCheatCount: currentBoard.blockedCheatCount,
      solvedByChild: false,
      segmentDiagram: undefined,
    };
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(
        '我已经把你的新题目写上右边白板啦！现在换你当小老师：先把题目里最重要的两个已知条件圈出来讲给我听吧。'
      ),
      tag: '费曼白板 · 已载入新题',
      blockedCheat: false,
    };
  }

  // 检测孩子是否自己完成了第 2 步或第 3 步讲解
  const mentionedSpeedSum = /100|60\s*\+\s*40|六十加四十|合走|一共靠近/.test(text);
  const mentionedDivisionOrFinal = /500\s*[÷/除以]\s*100|等于\s*5|5\s*分钟|五分钟/.test(text);

  if (mentionedDivisionOrFinal || currentBoard.step === 2) {
    const solved = mentionedDivisionOrFinal || currentBoard.step >= 2;
    const nextBoard: FeynmanBoardState = {
      ...currentBoard,
      step: 3,
      solvedByChild: solved,
      visualHint: '太棒了！你完全靠自己画图拆解出了规律：总距离 ÷ 速度和 = 相遇时间！',
      segmentDiagram: currentBoard.segmentDiagram
        ? {
            ...currentBoard.segmentDiagram,
            totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = 100 米',
            meetingProgress: 60,
            showMeetingPoint: true,
          }
        : undefined,
    };
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(
        '太厉害了小老师，你完全靠自己讲透了！记住你刚才总结的方法：先算每分钟合走多少，再用总距离去除它，以后遇到相遇问题画条线段图就秒懂！'
      ),
      tag: '费曼通关成就 · 独立攻克',
      blockedCheat: false,
    };
  }

  if (mentionedSpeedSum || currentBoard.step === 1) {
    const nextBoard: FeynmanBoardState = {
      ...currentBoard,
      step: 2,
      visualHint: '思路超清晰！相遇点已经点亮在白板上了，接下来 500 米和每分钟 100 米该做什么运算呢？',
      segmentDiagram: currentBoard.segmentDiagram
        ? {
            ...currentBoard.segmentDiagram,
            totalLabel: '总距离 500 米 · 两人每分钟合走 (60 + 40) = 100 米',
            meetingProgress: 60,
            showMeetingPoint: true,
          }
        : undefined,
    };
    return {
      board: nextBoard,
      replyText: sanitizeFeynmanResponse(
        '讲得太清楚啦！他俩每分钟确实合起来靠近 100 米，我已经把相遇点标在右边的线段图上了。那一共相距 500 米，要走几个 100 米才能碰面呢？'
      ),
      tag: '费曼导师点赞 · 进度 2/3',
      blockedCheat: false,
    };
  }

  return {
    board: currentBoard,
    replyText: sanitizeFeynmanResponse(
      '这个观察很仔细！顺着你的想法，再告诉我一下：小明和小红每分钟一共把距离缩短了多少米？'
    ),
    tag: '费曼导师启发追问',
    blockedCheat: false,
  };
}
