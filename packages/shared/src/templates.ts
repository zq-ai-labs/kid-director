import type {
  BugPin,
  CourseTemplate,
  PeerQuestionCode,
  PeerReactionCode,
} from './types.js';

export const DEFAULT_BUG_PINS: BugPin[] = [
  { id: 1, label: '背景冷暗无烟花', topPercent: 12, leftPercent: 5 },
  { id: 2, label: '胸口乱码', topPercent: 52, leftPercent: 43 },
  { id: 3, label: '多出第 3 只手与悬空杯', bottomPercent: 25, rightPercent: 3, topPercent: 68 },
];

export const PEER_REACTION_META: Record<PeerReactionCode, { label: string; tone: string }> = {
  creative_wow: { label: '脑洞太酷啦', tone: 'orange' },
  sharp_inspector: { label: '抓错超犀利', tone: 'blue' },
  warm_story: { label: '好暖心的设计', tone: 'emerald' },
  want_try: { label: '我也好想体验', tone: 'violet' },
};

export const PEER_QUESTION_META: Record<PeerQuestionCode, string> = {
  q_how_idea: '哇，这个奇妙点子你一开始是怎么想到的？',
  q_hardest_bug: 'AI 刚才最难改的是哪一处，你是怎么驯服它的？',
  q_for_whom: '如果是给不同的人来用，你还会怎么调整细节？',
  q_safety_rule: '你加的那条安全小规则好聪明，为什么会想到它？',
  q_next_upgrade: '如果还能再升级一个神奇功能，你最想加什么？',
  q_co_world: '如果把咱们两组的作品放在同一个世界里，会发生什么故事？',
};

export const HONOR_BADGES = [
  '最敢说“不”质检官',
  '最佳好问题导演',
  '黄金搭档协作奖',
  '脑洞突破想象奖',
] as const;

export const ANONYMOUS_NICKNAMES = [
  '闪电猫',
  '火箭熊',
  '乐高侠',
  '星星',
  '暴龙宝',
  '橘子',
  '小海豚',
  '糯米',
  '极光狐',
  '云朵鲸',
  '探险兔',
  '星际鸭',
] as const;

export const COURSE_TEMPLATES: readonly CourseTemplate[] = [
  {
    code: 'S',
    tag: '主题 S · 春节限定',
    title: '送给家人的未来新年超级礼物',
    subtitle: '春节限定 · 视觉创意与家庭情感表达',
    mode: 'image',
    targetAge: '8-10岁',
    guideChips: ['送给爱喝茶的爷爷', '圆滚滚大红醒狮', '深圳湾烟花夜景', '温暖皮克斯绘本风'],
    minRevisions: 1,
    promptGuardrail: '温馨明亮的儿童绘本或皮克斯3D画风，严禁惊悚、暴力、成人化或畸形画面。',
    taskCardSteps: [
      { num: '01', title: '明确使用者', desc: '这份礼物送给哪位家人？他最喜欢什么或平时有什么小烦恼？' },
      { num: '02', title: '画出 3 个看得见的细节', desc: '外形像什么、手里拿什么道具、背景在什么地方？' },
      { num: '03', title: '定一条专属规则或惊喜彩蛋', desc: '例如：自动控温不烫手，或藏一个只有家人认得出的细节。' },
    ],
    defaultPrompt:
      '给爱喝功夫茶的爷爷设计一台未来自动控温醒狮泡茶机器人，圆滚滚大红绒毛造型，两只对称小手端着紫砂壶和白瓷茶杯，背景是深圳湾跨海大桥的新春烟花夜景，温暖皮克斯绘本光影。',
    sampleCritique:
      '保留红醒狮主体，去掉多画的第 3 只机械手，把灰暗实验室换成深圳湾烟花夜景和原木茶桌，胸口乱码改成清晰暖光马年图标。',
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/v2.jpg',
    bugPins: DEFAULT_BUG_PINS,
    clubWorldTitle: '新春神兽团圆街 · 俱乐部联展',
    challengeConstraints: [
      {
        id: 's_user',
        title: '明确送给谁与温暖用途',
        verifyPrompt: '画面里一眼能看出这份礼物是送给哪位家人、帮他解决什么小烦恼吗？',
        fixStarter: '保留醒狮主体，把礼物用途改成让【某位家人】看得懂的【具体细节】',
        level: 'core',
      },
      {
        id: 's_symmetry',
        title: '肢体对称且无多余道具',
        verifyPrompt: '仔细数一数手脚和道具数量，有没有多出第 3 只手、悬空杯子或文字乱码？',
        fixStarter: '保留主体造型，去掉【某处多画/怪异部位】，改成清晰对称的【具体物件】',
        level: 'core',
      },
      {
        id: 's_scene',
        title: '温暖节庆光影与安全彩蛋',
        verifyPrompt: '背景光影够不够温暖？能不能加上一个只有家人才懂的惊喜细节？',
        fixStarter: '保留主角不变，把冷暗背景换成【具体温暖场景】并加上【安全/惊喜小细节】',
        level: 'stretch',
      },
    ],
  },
  {
    code: 'A',
    tag: '主题 A · 小小想象家',
    title: '未来超级城市蓝图',
    subtitle: '小小想象家 · 未来交通、校园与生态乐园',
    mode: 'image',
    targetAge: '7-9岁',
    guideChips: ['透明鲸鱼水陆空校车', '太阳能翅膀', '会聊天的书包管家', '阳光明媚 3D 动画风'],
    minRevisions: 1,
    promptGuardrail: '积极向上的科幻童趣风格，画面清晰、色彩明亮。',
    taskCardSteps: [
      { num: '01', title: '选一个未来城市场景', desc: '你最想改造上学路线、校园操场，还是海边生态公园？' },
      { num: '02', title: '画出 3 个超级黑科技装置', desc: '能源从哪来？怎么保护小朋友和自然环境？' },
      { num: '03', title: '设定一条城市安全守则', desc: '例如：遇到候鸟群自动减速绕行，绝不制造噪音。' },
    ],
    defaultPrompt:
      '在深圳湾碧海蓝天间穿梭的透明鲸鱼水陆空三栖校车，顶部展开太阳能发光羽翼，车厢里是温馨的阳光玻璃教室，明亮 3D 动画电影质感。',
    sampleCritique:
      '保留鲸鱼校车主体，把灰蒙蒙的天空换成阳光明媚的深圳湾晴空，并在车头加上清晰的太阳能透明机翼。',
    demoSketchUrl: '/demo/bus-sketch.svg',
    demoDraftUrl: '/demo/bus-v1.svg',
    demoFinalUrl: '/demo/bus.jpg',
    bugPins: [
      { id: 1, label: '天空灰暗缺少阳光', topPercent: 14, leftPercent: 8 },
      { id: 2, label: '车身方正无太阳能羽翼', topPercent: 34, leftPercent: 42 },
      { id: 3, label: '海边环境单调缺少浪花', bottomPercent: 18, rightPercent: 6, topPercent: 72 },
    ],
    clubWorldTitle: '2050 深圳湾未来生态城 · 全班合体蓝图',
    challengeConstraints: [
      {
        id: 'a_energy',
        title: '看得见的绿色能源来源',
        verifyPrompt: '这件未来交通/建筑靠什么能量运行？画面里画清楚太阳能/风能装置了吗？',
        fixStarter: '保留主体结构，在【顶部/侧面位置】加上清晰的【太阳能/风能装置】',
        level: 'core',
      },
      {
        id: 'a_weather',
        title: '全天候乘坐与安全防护',
        verifyPrompt: '如果遇到刮风下雨或海浪，里面的小朋友和老人还能安全舒服地使用吗？',
        fixStarter: '保留整体外形，增加【透明防雨罩/安全护栏】保护里面的【使用者】',
        level: 'core',
      },
      {
        id: 'a_eco',
        title: '与动物或自然和谐共处',
        verifyPrompt: '你的设计有没有留出保护小鸟、海洋或绿树的贴心细节？',
        fixStarter: '保留主体，把周围环境改成【明亮生态背景】并加上【保护自然的细节】',
        level: 'stretch',
      },
    ],
  },
  {
    code: 'B',
    tag: '主题 B · 小小故事家',
    title: '我的三格奇幻微故事',
    subtitle: '小小故事家 · 角色、冲突与反转结局',
    mode: 'comic_3panel',
    targetAge: '8-11岁',
    guideChips: ['怕黑的机器小橘猫', '停电丢失发光电池', '萤火虫帮忙修好电路', '三格连环画保持角色一致'],
    minRevisions: 1,
    promptGuardrail: '三格连续叙事绘本，保持主角外观一致、情节健康温暖。',
    taskCardSteps: [
      { num: '01', title: '定下主角与小缺点', desc: '谁是主角？它有什么可爱又真实的小缺点？' },
      { num: '02', title: '设计第 2 格的突发麻烦', desc: '故事中遇到了什么意想不到的困难？' },
      { num: '03', title: '用善意与智慧完成反转结局', desc: '主角怎么和朋友一起化解难题？' },
    ],
    defaultPrompt:
      '三格温暖手绘绘本故事：第一格怕黑的机器小橘猫提着灯笼；第二格海边停电电池没光了；第三格一群萤火虫飞进透明肚皮里帮它点亮整条路，三格保持同一只小橘猫外观。',
    sampleCritique:
      '保留第一格小橘猫的圆眼睛和红围巾造型，把第三格变形的猫耳修正统一，增加温暖的萤火虫金色光点。',
    demoSketchUrl: '/demo/comic-cat-sketch.svg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/v2.jpg',
    bugPins: [
      { id: 1, label: '核对三格主角服装与颜色是否一致', topPercent: 18, leftPercent: 8 },
      { id: 2, label: '核对第 2 格麻烦冲突是否清楚', topPercent: 52, leftPercent: 38 },
      { id: 3, label: '核对第 3 格反转结局光影变化', bottomPercent: 22, rightPercent: 6, topPercent: 70 },
    ],
    clubWorldTitle: '奇幻绘本微电影节 · 故事联展',
    challengeConstraints: [
      {
        id: 'b_consistency',
        title: '三格主角长相服装统一',
        verifyPrompt: '对比第 1、2、3 格：主角的耳朵、围巾和颜色有没有被 AI 画串？',
        fixStarter: '保留第 1 格主角的【外形特征】，把第【2/3】格画串的【具体部位】改回统一',
        level: 'core',
      },
      {
        id: 'b_conflict',
        title: '第 2 格难题与第 3 格解法呼应',
        verifyPrompt: '不看旁白文字，光看画面能看懂主角遇到什么困难、又是怎么化解的吗？',
        fixStarter: '保留主角表情，在第【2/3】格突出画出【难题/朋友帮忙的关键画面】',
        level: 'core',
      },
      {
        id: 'b_mood',
        title: '情绪氛围随剧情明显变化',
        verifyPrompt: '遇到困难时的冷色调和圆满结局时的暖光芒形成对比了吗？',
        fixStarter: '保留人物站位，把第 3 格光线调成【温暖金色/明亮氛围】',
        level: 'stretch',
      },
    ],
  },
  {
    code: 'C',
    tag: '主题 C · 小小发明家',
    title: '消灭生活里最讨厌的一件小麻烦',
    subtitle: '小小发明家 · 发现问题、定义功能与安全边界',
    mode: 'image',
    targetAge: '8-11岁',
    guideChips: ['解决书包太重', '桌面静音收纳蟹', '绝不能扔掉草稿纸', '透明待确认小托盘'],
    minRevisions: 1,
    promptGuardrail: '清晰的产品概念插画风，准确呈现发明功能与安全限制细节。',
    taskCardSteps: [
      { num: '01', title: '锁定真实小麻烦', desc: '平时写作业、整理书桌或出门上学时，哪件事最让你头疼？' },
      { num: '02', title: '画出发明的核心结构', desc: '它长什么样？靠哪 2 个部件把麻烦解决掉？' },
      { num: '03', title: '定一条绝对安全红线', desc: '例如：绝不能误扔草稿纸，必须放进透明待确认托盘由我决定。' },
    ],
    defaultPrompt:
      '给小学生设计的桌面静音收纳小螃蟹机器人，柔和原木与白色机身，机械钳只归类铅笔橡皮，并配有透明“待确认草稿纸”小托盘绝不乱扔，明亮工业设计插画风。',
    sampleCritique:
      '保留圆润友好的小螃蟹外观，去掉多余的尖锐金属爪子，把背景换成温暖整洁的书桌，并清晰画出透明待确认草稿托盘。',
    demoSketchUrl: '/demo/crab-sketch.svg',
    demoDraftUrl: '/demo/crab-v1.svg',
    demoFinalUrl: '/demo/crab-v2.svg',
    bugPins: [
      { id: 1, label: '尖锐金属剪刀爪不安全', topPercent: 28, leftPercent: 10 },
      { id: 2, label: '多出第 3 只机械臂', topPercent: 24, leftPercent: 52 },
      { id: 3, label: '缺少透明待确认草稿托盘', bottomPercent: 16, rightPercent: 6, topPercent: 72 },
    ],
    clubWorldTitle: '小小发明家博览会 · 生活解法墙',
    challengeConstraints: [
      {
        id: 'c_mechanism',
        title: '核心解题结构看得见',
        verifyPrompt: '同学当“挑剔用户”看这张图时，能看出它靠哪个部件解决麻烦吗？',
        fixStarter: '保留发明主体，把【核心功能部件】画得更大更清楚，去掉【多余装饰】',
        level: 'core',
      },
      {
        id: 'c_safety',
        title: '防误伤/防出错安全红线',
        verifyPrompt: '你的发明有没有圆角防夹手、绝不乱扔作业或防摔倒的安全保护设计？',
        fixStarter: '保留外形风格，去掉【尖锐/危险部件】，增加【透明托盘/圆润软垫】作为安全保护',
        level: 'core',
      },
      {
        id: 'c_context',
        title: '放在真实生活场景中检验',
        verifyPrompt: '把它放到真实书桌、超市或楼梯场景里，大小比例用起来顺手吗？',
        fixStarter: '保留发明装置，把背景换成真实的【书桌/家庭场景】并调整合适大小比例',
        level: 'stretch',
      },
    ],
  },
  {
    code: 'D',
    tag: '主题 D · 小小公益宣传官',
    title: '用视觉与口号守护深圳湾',
    subtitle: '小小设计师 · 受众洞察、视觉对比与走心口号',
    mode: 'image',
    targetAge: '8-11岁',
    guideChips: ['给四年级同学看', '深圳湾红树林与白鹭', '一半清澈一半塑料警示', '留出简洁标题区'],
    minRevisions: 1,
    promptGuardrail: '现代公益海报插画构图，主题正向、排版干净。',
    taskCardSteps: [
      { num: '01', title: '明确海报给谁看', desc: '你的公益海报想打动同班同学、社区居民还是海边游客？' },
      { num: '02', title: '设计强烈但正向的视觉对比', desc: '怎么让人一眼看懂保护自然前后的差别？' },
      { num: '03', title: '写一句 15 字以内的走心口号', desc: '留出干净的天空标题区，拒绝 AI 生成乱码字。' },
    ],
    defaultPrompt:
      '深圳湾金色夕阳下的红树林与洁白优雅的白鹭振翅起飞，画面清澈透亮，上方天空留出干净简洁的公益海报标题留白区，现代绘本海报构图。',
    sampleCritique:
      '保留红树林和展翅白鹭的主体，去掉画面上乱码英文字母，让夕阳水面反光更温暖透亮。',
    demoSketchUrl: '/demo/mangrove-sketch.svg',
    demoDraftUrl: '/demo/mangrove-v1.svg',
    demoFinalUrl: '/demo/mangrove.jpg',
    bugPins: [
      { id: 1, label: '顶部天空出现乱码字母', topPercent: 14, leftPercent: 14 },
      { id: 2, label: '白鹭剪影僵硬模糊', topPercent: 46, leftPercent: 48 },
      { id: 3, label: '水面发灰缺少夕阳暖光', bottomPercent: 18, rightPercent: 8, topPercent: 72 },
    ],
    clubWorldTitle: '守护深圳湾公益画廊 · 城市海报展',
    challengeConstraints: [
      {
        id: 'd_clean_text',
        title: '零 AI 乱码字 + 干净标题留白区',
        verifyPrompt: '海报上方和角落有没有出现 AI 瞎编的怪异文字或乱码字母？',
        fixStarter: '保留【红树林和白鹭】主体，彻底去掉画面里的【乱码文字】，顶部留出干净天空',
        level: 'core',
      },
      {
        id: 'd_contrast',
        title: '不用读字也能看懂守护主题',
        verifyPrompt: '站在两米外看，能不能一眼认出你想呼吁大家保护什么？',
        fixStarter: '保留主景构图，强化【清澈水面/守护动作】让环保主题更突出',
        level: 'core',
      },
      {
        id: 'd_warmth',
        title: '正向有希望而非恐吓画面',
        verifyPrompt: '整体配色是不是让人感到大自然很美、想一起守护它？',
        fixStarter: '保留构图，把灰暗部分调成【温暖金色夕阳与清透水面反光】',
        level: 'stretch',
      },
    ],
  },
  {
    code: 'E',
    tag: '主题 E · 高年级进阶',
    title: '用自然语言造一个可玩的互动小网页',
    subtitle: '进阶创客 · 产品思维、新手体验与沙箱迭代',
    mode: 'mini_web_app',
    targetAge: '10-12岁',
    guideChips: ['恐龙主题单词闯关', '加新手词根线索', '答错绝不直接报答案', '集满 5 颗蛋孵化'],
    minRevisions: 1,
    promptGuardrail: '仅输出纯静态自包含单页 HTML/CSS/JS，严禁外部网络请求、eval 或敏感权限调用。',
    taskCardSteps: [
      { num: '01', title: '定义玩法与玩家对象', desc: '你的互动网页是给同学背单词、练口算还是科普闯关？' },
      { num: '02', title: '定下防作弊规则', desc: '玩家卡壳或答错时，怎么给线索而不直接报答案？' },
      { num: '03', title: '亲自试玩并迭代 V2', desc: '先像真实用户试玩 V1，找出新手卡点再用语音升级代码。' },
    ],
    defaultPrompt:
      '做一个恐龙主题英语单词闯关小网页 DinoVocab，玩家通过二选一答对恐龙词汇收集 5 颗恐龙蛋，界面简洁明亮。',
    sampleCritique:
      '很多同学不认识 Herbivore，请增加一个「新手词根线索」按钮，只提示前缀 Herb- 代表草本植物，绝对不要直接报答案，答满 5 颗蛋弹出孵化彩蛋。',
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/v2.jpg',
    bugPins: [
      { id: 1, label: '试玩检验新手是否能秒懂规则', topPercent: 18, leftPercent: 8 },
      { id: 2, label: '检查答错时有没有给线索而非直接报答案', topPercent: 52, leftPercent: 38 },
      { id: 3, label: '检查通关时有没有惊喜反馈', bottomPercent: 22, rightPercent: 6, topPercent: 70 },
    ],
    clubWorldTitle: '少儿创客互动游乐场 · 试玩发布会',
    challengeConstraints: [
      {
        id: 'e_hint',
        title: '卡壳给线索绝不直接泄答案',
        verifyPrompt: '当玩家答错或点提示时，网页是不是只给小线索而不直接报标准答案？',
        fixStarter: '保留现有闯关界面，增加一个【新手提示按钮】，只给出【词根/步骤线索】绝不直接报答案',
        level: 'core',
      },
      {
        id: 'e_playable',
        title: '同学不问你也能 10 秒上手',
        verifyPrompt: '把平板递给质检官试玩，按钮大不大？有没有点不动或看不懂的地方？',
        fixStarter: '保留核心玩法，把【某个按钮/说明文字】改得更清晰好点，并加【进度提示】',
        level: 'core',
      },
      {
        id: 'e_reward',
        title: '通关彩蛋与再玩一次闭环',
        verifyPrompt: '全部闯关成功后有没有有趣的庆祝动画，而且能顺利重新开一局？',
        fixStarter: '保留题目内容，通关后加入【孵化/烟花庆祝反馈】和【再玩一次按钮】',
        level: 'stretch',
      },
    ],
  },
] as const;

export function getCourseTemplate(code: string): CourseTemplate | undefined {
  return COURSE_TEMPLATES.find((t) => t.code === code.toUpperCase());
}
