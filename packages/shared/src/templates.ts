import type { BugPin, CourseTemplate } from './types.js';

export const DEFAULT_BUG_PINS: BugPin[] = [
  { id: 1, label: '背景冷暗无烟花', topPercent: 12, leftPercent: 5 },
  { id: 2, label: '胸口乱码', topPercent: 61, leftPercent: 43 },
  { id: 3, label: '多出第 3 只手与悬空杯', bottomPercent: 25, rightPercent: 3, topPercent: 68 },
];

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
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/bus.jpg',
    bugPins: DEFAULT_BUG_PINS,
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
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/v2.jpg',
    bugPins: DEFAULT_BUG_PINS,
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
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/v2.jpg',
    bugPins: DEFAULT_BUG_PINS,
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
    demoSketchUrl: '/demo/sketch.jpg',
    demoDraftUrl: '/demo/v1.jpg',
    demoFinalUrl: '/demo/mangrove.jpg',
    bugPins: DEFAULT_BUG_PINS,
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
    bugPins: DEFAULT_BUG_PINS,
  },
] as const;

export function getCourseTemplate(code: string): CourseTemplate | undefined {
  return COURSE_TEMPLATES.find((t) => t.code === code.toUpperCase());
}
