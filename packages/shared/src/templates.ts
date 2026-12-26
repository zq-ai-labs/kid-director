import type { CourseTemplate } from './types.js';

export const COURSE_TEMPLATES: readonly CourseTemplate[] = [
  {
    code: 'S',
    title: '送给家人的“未来新年超级礼物”',
    subtitle: '春节限定 · 视觉创意与家庭情感表达',
    mode: 'image',
    targetAge: '8-10岁',
    guideChips: ['送给爱喝茶的爷爷', '圆滚滚大红醒狮', '深圳湾烟花夜景', '温暖皮克斯绘本风'],
    minRevisions: 1,
    promptGuardrail: '温馨明亮的儿童绘本或皮克斯3D画风，严禁惊悚、暴力、成人化或畸形画面。',
  },
  {
    code: 'A',
    title: '未来超级城市蓝图',
    subtitle: '小小想象家 · 未来交通、校园与生态乐园',
    mode: 'image',
    targetAge: '7-9岁',
    guideChips: ['透明鲸鱼水陆空校车', '太阳能翅膀', '会聊天的书包管家', '阳光明媚 3D 动画风'],
    minRevisions: 1,
    promptGuardrail: '积极向上的科幻童趣风格，画面清晰、色彩明亮。',
  },
  {
    code: 'B',
    title: '我的三格奇幻微故事',
    subtitle: '小小故事家 · 角色、冲突与反转结局',
    mode: 'comic_3panel',
    targetAge: '8-11岁',
    guideChips: ['怕黑的机器小橘猫', '停电丢失发光电池', '萤火虫帮忙修好电路', '三格连环画保持角色一致'],
    minRevisions: 1,
    promptGuardrail: '三格连续叙事绘本，保持主角外观一致、情节健康温暖。',
  },
  {
    code: 'C',
    title: '消灭最讨厌的一件小麻烦',
    subtitle: '小小发明家 · 发现问题、定义功能与安全边界',
    mode: 'image',
    targetAge: '8-11岁',
    guideChips: ['给小学生用的', '桌面静音收纳蟹', '绝不能扔掉草稿纸', '透明待确认小托盘'],
    minRevisions: 1,
    promptGuardrail: '清晰的产品概念插画风，准确呈现发明功能与安全限制细节。',
  },
  {
    code: 'D',
    title: '小小公益宣传官',
    subtitle: '小小设计师 · 受众洞察、视觉对比与走心口号',
    mode: 'image',
    targetAge: '8-11岁',
    guideChips: ['给四年级同学看', '深圳湾红树林与白鹭', '一半清澈一半塑料警示', '留出简洁标题区'],
    minRevisions: 1,
    promptGuardrail: '现代公益海报插画构图，主题正向、排版干净。',
  },
  {
    code: 'E',
    title: '用说话造一个可玩的互动小网页',
    subtitle: '进阶创客 · 产品思维、新手体验与沙箱迭代',
    mode: 'mini_web_app',
    targetAge: '10-12岁',
    guideChips: ['恐龙主题英语闯关', '加新手词根线索', '答错绝不直接报答案', '集满 5 颗蛋孵化'],
    minRevisions: 1,
    promptGuardrail: '仅输出纯静态自包含单页 HTML/CSS/JS，严禁外部网络请求、eval 或敏感权限调用。',
  },
] as const;

export function getCourseTemplate(code: string): CourseTemplate | undefined {
  return COURSE_TEMPLATES.find((t) => t.code === code.toUpperCase());
}
