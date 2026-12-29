'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Compass,
  FlaskConical,
  Globe,
  Heart,
  Lightbulb,
  Lock,
  Mic,
  SearchCheck,
  Sparkles,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react';

export type WorldCategory = 'all' | 'team' | 'stem' | 'story' | 'campus';

export interface LockedWorldModule {
  id: string;
  title: string;
  subtitle: string;
  category: Exclude<WorldCategory, 'all'>;
  categoryLabel: string;
  unlockTag: string;
  ageTag: string;
  icon: LucideIcon;
  accentGradient: string;
  iconBg: string;
  skills: string[];
  highlights: string[];
  baseWishes: number;
  readinessPct: number;
}

const ENGLISH_ISLAND_MODULE: LockedWorldModule = {
  id: 'english_island',
  title: '英语情景冒险对话岛',
  subtitle: '在魔法商店、太空站和动物园里和闪电猫沉浸式闯关练口语',
  category: 'story',
  categoryLabel: '声音故事',
  unlockTag: '连续创作 5 天解锁',
  ageTag: '6–12 岁 · 情景口语',
  icon: Globe,
  accentGradient: 'from-sky-400 via-blue-400 to-indigo-400',
  iconBg: 'bg-sky-100 text-sky-600',
  skills: ['自然听说', '场景词汇', '勇敢开口'],
  highlights: [
    '不再死记硬背单词，而是在点餐、问路、解谜任务中开口对话通关',
    '闪电猫温柔慢速引导，听不懂随时给画面和双语小线索',
    '每次冒险结束自动收集 3 张今日情景词卡进成长画册',
  ],
  baseWishes: 52,
  readinessPct: 78,
};

const SCIENCE_LAB_MODULE: LockedWorldModule = {
  id: 'science_lab',
  title: '科学奇思妙想实验室',
  subtitle: '动手调配光影、齿轮与生态瓶，安全可视化玩懂科学原理',
  category: 'stem',
  categoryLabel: '学科探究',
  unlockTag: '获 200 灵感星解锁',
  ageTag: '7–12 岁 · 探究实验',
  icon: FlaskConical,
  accentGradient: 'from-emerald-400 via-teal-400 to-cyan-400',
  iconBg: 'bg-emerald-100 text-emerald-600',
  skills: ['提出假设', '变量观察', '动手验证'],
  highlights: [
    '先猜一猜“如果把齿轮变大一倍会怎样”，再点运行立刻看动画结果',
    '闪电猫用费曼提问陪你总结规律，绝不直接背诵枯燥结论',
    '支持把实验发现画成科普小海报分享给同学和爸妈',
  ],
  baseWishes: 47,
  readinessPct: 72,
};

const PORTAL_LOCKED_MODULES: LockedWorldModule[] = [
  {
    id: 'movie_studio',
    title: 'AI 迷你动画电影工坊',
    subtitle: '8 人剧组共创世界观、角色、分镜配音与首映海报',
    category: 'team',
    categoryLabel: '团队共创',
    unlockTag: '第 2 期开放',
    ageTag: '7–12 岁 · 剧组协作',
    icon: Clapperboard,
    accentGradient: 'from-rose-400 via-orange-400 to-amber-400',
    iconBg: 'bg-orange-100 text-orange-600',
    skills: ['团队分工', '剧本导演', '角色配音'],
    highlights: [
      '每人认领剧组角色：世界观设计师、主角美术、配音导演与海报大师',
      'AI 辅助串联分镜，小朋友轮流指挥修改每一帧情绪与场景',
      '结营举办迷你电影首映礼，一键生成全家可看的首映纪念页',
    ],
    baseWishes: 48,
    readinessPct: 82,
  },
  {
    id: 'future_city',
    title: '未来城市设计局 2050',
    subtitle: '分组设计未来交通、绿色能源与机器人，化解城市冲突',
    category: 'team',
    categoryLabel: '团队共创',
    unlockTag: '敬请期待',
    ageTag: '8–12 岁 · 项目制',
    icon: Building2,
    accentGradient: 'from-sky-400 via-cyan-400 to-teal-400',
    iconBg: 'bg-sky-100 text-sky-600',
    skills: ['系统思维', '方案博弈', '环保科普'],
    highlights: [
      '小组分别负责空中巴士、零碳校园、海绵公园与助老服务机器人',
      '把所有人方案拼进同一座 2050 城市，一起讨论并解决道路与能源冲突',
      '由大屏实时合成全班共建的未来城市全景沙盘',
    ],
    baseWishes: 39,
    readinessPct: 68,
  },
  {
    id: 'detective_ai',
    title: '挑战 AI 侦探社',
    subtitle: '组队给“爱犯糊涂的 AI”找物理与逻辑破绽',
    category: 'stem',
    categoryLabel: '学科探究',
    unlockTag: '即将上线',
    ageTag: '6–12 岁 · 批判思维',
    icon: SearchCheck,
    accentGradient: 'from-amber-400 via-yellow-400 to-orange-400',
    iconBg: 'bg-amber-100 text-amber-700',
    skills: ['独立验证', '逻辑找茬', '科学素养'],
    highlights: [
      'AI 故意藏入违背常识的画面、前后矛盾的推理与编造的动物冷知识',
      '小侦探们组队举证、圈出破绽，并亲口教 AI 怎么改才科学合理',
      '从小建立“AI 也会犯错、必须自己查证判断”的核心数字素养',
    ],
    baseWishes: 56,
    readinessPct: 88,
  },
  {
    id: 'little_inventor',
    title: '小小发明家公司',
    subtitle: '围绕真实生活难题做产品原型、用户答辩与新品发布会',
    category: 'team',
    categoryLabel: '团队共创',
    unlockTag: '敬请期待',
    ageTag: '7–12 岁 · 工程创客',
    icon: Lightbulb,
    accentGradient: 'from-emerald-400 via-teal-400 to-sky-400',
    iconBg: 'bg-emerald-100 text-emerald-600',
    skills: ['同理心洞察', '原型设计', '路演答辩'],
    highlights: [
      '从真实难题出发：比如“帮爷爷奶奶轻松提菜上楼的智能小车”',
      '用草图 + AI 生成产品外观与使用场景，同学扮演真实用户提问挑刺',
      '完成 3 分钟小小新品发布会，锻炼自信表达与临场应变',
    ],
    baseWishes: 42,
    readinessPct: 74,
  },
  {
    id: 'audio_storybook',
    title: 'AI 有声绘本剧场',
    subtitle: '孩子自编童话 + 亲自给主角配音，生成可翻页互动绘本',
    category: 'story',
    categoryLabel: '声音故事',
    unlockTag: '第 2 期开放',
    ageTag: '5–9 岁 · 语言表达',
    icon: BookOpen,
    accentGradient: 'from-violet-400 via-indigo-400 to-sky-400',
    iconBg: 'bg-indigo-100 text-indigo-600',
    skills: ['看图讲故事', '情感朗读', '想象延伸'],
    highlights: [
      '把孩子的奇思妙想变成 6 页精美水彩绘本，支持一页页指挥微调',
      '保留小朋友自己的纯真配音与角色对话，生成可扫码听的有声故事书',
      '睡前全家一起翻看，成为独一无二的童年纪念册',
    ],
    baseWishes: 61,
    readinessPct: 85,
  },
  ENGLISH_ISLAND_MODULE,
  SCIENCE_LAB_MODULE,
  {
    id: 'campus_festival',
    title: '校园 AI 科技节社团中心',
    subtitle: '面向中小学社团的一键开营、教师备课包与校园作品展',
    category: 'campus',
    categoryLabel: '校园社团',
    unlockTag: '校园合作版',
    ageTag: '学校 / 社团 · 12–24人',
    icon: Trophy,
    accentGradient: 'from-blue-500 via-indigo-500 to-violet-500',
    iconBg: 'bg-violet-100 text-violet-600',
    skills: ['社团课程包', '教师零门槛备课', '校园成果展'],
    highlights: [
      '内置 8 节完整阶梯式 AI 创造力社团教案与大屏一键控场脚本',
      '支持班级分组共创与全校扫码观展，零部署直接在学校机房/平板运行',
      '全程匿名护栏，符合校园未成年人信息保护要求',
    ],
    baseWishes: 33,
    readinessPct: 65,
  },
];

const CLUB_LOCKED_MODULES: LockedWorldModule[] = [
  PORTAL_LOCKED_MODULES[0]!,
  PORTAL_LOCKED_MODULES[1]!,
  PORTAL_LOCKED_MODULES[2]!,
  {
    id: 'voice_dubbing',
    title: '角色配音录音棚',
    subtitle: '给你的作品主角录一段专属台词与音效，登台自动播放',
    category: 'story',
    categoryLabel: '声音故事',
    unlockTag: '即将解锁',
    ageTag: '全龄 · 声音创作',
    icon: Mic,
    accentGradient: 'from-fuchsia-400 via-pink-400 to-orange-400',
    iconBg: 'bg-pink-100 text-pink-600',
    skills: ['声音表演', '节奏表达', '情绪演绎'],
    highlights: [
      '自由选择童话旁白、勇敢冒险家或搞笑机器人等表演剧本线索',
      '结合作品主角自动对齐开场字幕，星光发布会大屏一键有声展演',
      '教室内同样坚持按住说话与单麦隔离，清晰不串音',
    ],
    baseWishes: 44,
    readinessPct: 80,
  },
];

const HOME_LOCKED_MODULES: LockedWorldModule[] = [
  ENGLISH_ISLAND_MODULE,
  SCIENCE_LAB_MODULE,
  PORTAL_LOCKED_MODULES[4]!,
  {
    id: 'daily_thinking',
    title: '每日 5 分钟 AI 思维挑战',
    subtitle: '每天一道观察找茬与脑洞小谜题，轻松打卡练出独立判断力',
    category: 'stem',
    categoryLabel: '学科探究',
    unlockTag: '即将登岛',
    ageTag: '全龄 · 思维微挑战',
    icon: Compass,
    accentGradient: 'from-amber-400 via-orange-400 to-rose-400',
    iconBg: 'bg-amber-100 text-amber-700',
    skills: ['观察细节', '因果推理', '清晰复述'],
    highlights: [
      '严格控制在 5 分钟护眼节奏内，不刷题、不排名、不制造焦虑',
      '每天给 AI 作品找 1 个小破绽，或用 3 句话讲清楚一个生活现象',
      '点亮连创徽章，逐步解锁新的探索岛屿主题皮肤',
    ],
    baseWishes: 38,
    readinessPct: 76,
  },
];

const CATEGORY_TABS: Array<{ key: WorldCategory; label: string }> = [
  { key: 'all', label: '全部世界' },
  { key: 'team', label: '团队共创' },
  { key: 'stem', label: '学科探究' },
  { key: 'story', label: '声音故事' },
  { key: 'campus', label: '校园社团' },
];

const WISH_STORAGE_KEY = 'kd_locked_module_wishes_v1';

interface FeatureWorldHubProps {
  preset: 'portal' | 'club' | 'home';
  title?: string;
  subtitle?: string;
}

/**
 * 游戏化「未来探索世界（锁定预告模块）」共享矩阵：
 * - 以柔和云雾锁定卡片展现长期产品生态蓝图，绝不与当前已解锁主路径争抢焦点
 * - 支持门户端分类筛选、预告弹窗内左右翻阅（支持方向键与 Esc）与本地想玩心愿统计，零假后端膨胀
 */
export function FeatureWorldHub({ preset, title, subtitle }: FeatureWorldHubProps) {
  const allModules =
    preset === 'portal'
      ? PORTAL_LOCKED_MODULES
      : preset === 'club'
        ? CLUB_LOCKED_MODULES
        : HOME_LOCKED_MODULES;

  const [category, setCategory] = useState<WorldCategory>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wishedIds, setWishedIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const visibleModules = useMemo(
    () =>
      preset === 'portal' && category !== 'all'
        ? allModules.filter((m) => m.category === category)
        : allModules,
    [preset, category, allModules]
  );

  const selectedIndex = selectedId ? visibleModules.findIndex((m) => m.id === selectedId) : -1;
  const selected = selectedIndex >= 0 ? visibleModules[selectedIndex]! : null;

  const heading =
    title ??
    (preset === 'portal'
      ? '更多探索世界 · 即将陆续解锁'
      : preset === 'club'
        ? '剧场拓展角 · 俱乐部即将解锁的新副本'
        : '远方的神秘冒险岛 · 即将登岛');

  const desc =
    subtitle ??
    (preset === 'portal'
      ? '点击任意锁定世界预览未来玩法，点亮心愿告诉我们你最想先玩哪一个'
      : '先玩转上面已点亮的主舞台，更多趣味主题世界正在筹备上线中');

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WISH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setWishedIds(parsed.filter((v): v is string => typeof v === 'string'));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedId(null);
      } else if (e.key === 'ArrowLeft' && visibleModules.length > 1) {
        const prevIdx = (selectedIndex - 1 + visibleModules.length) % visibleModules.length;
        setSelectedId(visibleModules[prevIdx]!.id);
      } else if (e.key === 'ArrowRight' && visibleModules.length > 1) {
        const nextIdx = (selectedIndex + 1) % visibleModules.length;
        setSelectedId(visibleModules[nextIdx]!.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, selectedIndex, visibleModules]);

  const toggleWish = (id: string) => {
    setWishedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(WISH_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const wishedInSetCount = allModules.filter((m) => wishedIds.includes(m.id)).length;

  return (
    <section id={preset === 'portal' ? 'future-worlds' : undefined} className="space-y-3.5 scroll-mt-16">
      <div className="flex flex-wrap items-end justify-between gap-2.5 px-1">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-sky-700">
            <Lock className="w-3.5 h-3.5 text-amber-500" />
            <span>{heading}</span>
          </div>
          <p className="text-xs font-medium text-slate-500 mt-0.5">{desc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {wishedInSetCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-extrabold text-rose-600">
              <Heart className="w-3 h-3 fill-rose-500" />
              <span>已点亮 {wishedInSetCount} 个心愿</span>
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-white/80 border border-sky-200/80 text-[11px] font-bold text-slate-500">
            已锁定预览 · {allModules.length} 个未来模块
          </span>
        </div>
      </div>

      {/* 门户首页专属分类筛选胶囊（快速按方向浏览 8 大未来生态世界） */}
      {preset === 'portal' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 px-1">
          {CATEGORY_TABS.map((tab) => {
            const count =
              tab.key === 'all'
                ? allModules.length
                : allModules.filter((m) => m.category === tab.key).length;
            const active = category === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 border-2 transition ${
                  active
                    ? 'bg-sky-600 border-sky-700 text-white shadow-[0_2px_0_#0369a1]'
                    : 'bg-white/85 border-sky-100 text-slate-600 hover:border-sky-300'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div
        className={`grid gap-3.5 ${
          preset === 'portal'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {visibleModules.map((mod) => {
          const Icon = mod.icon;
          const wished = wishedIds.includes(mod.id);
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedId(mod.id)}
              className="game-card-locked p-4 text-left flex flex-col justify-between gap-3 group relative overflow-hidden"
            >
              {/* 顶部柔光装饰丝带 */}
              <div
                className={`pointer-events-none absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${mod.accentGradient} opacity-65 group-hover:opacity-100 transition`}
              />

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-10 h-10 rounded-2xl ${mod.iconBg} flex items-center justify-center shadow-xs group-hover:scale-105 transition`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200/90 text-[10px] font-black text-amber-800 whitespace-nowrap">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>{mod.unlockTag}</span>
                  </span>
                </div>

                <div>
                  <div className="text-sm font-black text-slate-800 group-hover:text-sky-700 transition">
                    {mod.title}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 mt-1 leading-relaxed line-clamp-2">
                    {mod.subtitle}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-400 truncate pr-2">{mod.ageTag}</span>
                <span
                  className={`inline-flex items-center gap-1 font-extrabold whitespace-nowrap shrink-0 ${
                    wished ? 'text-rose-500' : 'text-sky-600 group-hover:text-orange-600'
                  }`}
                >
                  {wished ? (
                    <>
                      <Heart className="w-3 h-3 fill-rose-500" />
                      <span>已许愿</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3" />
                      <span>看预告</span>
                    </>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 锁定模块探索预告弹窗（Portal 挂载至 body 彻底脱离祖先 transform，支持小屏滚动与左右连翻） */}
      {mounted &&
        selected &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
            className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setSelectedId(null)}
          >
            <div
              className="game-card max-w-md w-full max-h-[88dvh] overflow-y-auto anim-pop"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`h-2.5 bg-gradient-to-r ${selected.accentGradient}`} />
              <div className="p-5 sm:p-6 space-y-3.5 sm:space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl ${selected.iconBg} flex items-center justify-center shadow-sm shrink-0`}
                    >
                      <selected.icon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black">
                        <Lock className="w-2.5 h-2.5" />
                        <span>{selected.unlockTag} · {selected.categoryLabel}</span>
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-slate-800 mt-1 truncate">{selected.title}</h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="关闭预告弹窗"
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                  {selected.subtitle}
                </p>

                {/* 筹备进度感微条 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-500">教研与互动筹备进度</span>
                    <span className="font-mono text-sky-700">{selected.readinessPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-sky-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${selected.accentGradient} transition-all duration-300`}
                      style={{ width: `${selected.readinessPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-extrabold text-sky-700">
                    {selected.ageTag}
                  </span>
                  {selected.skills.map((sk) => (
                    <span
                      key={sk}
                      className="px-2.5 py-1 rounded-full bg-slate-100 text-[11px] font-bold text-slate-600"
                    >
                      #{sk}
                    </span>
                  ))}
                </div>

                <div className="rounded-2xl bg-sky-50/70 border border-sky-100 p-3.5 space-y-2">
                  <div className="text-[11px] font-black text-sky-800">解锁后你将这样玩：</div>
                  <ul className="space-y-1.5">
                    {selected.highlights.map((h) => (
                      <li key={h} className="text-xs font-medium text-slate-700 flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5 stroke-[3]" />
                        <span className="leading-relaxed">{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleWish(selected.id)}
                    className={`btn-game flex-1 h-11 px-3 sm:px-4 rounded-2xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${
                      wishedIds.includes(selected.id) ? 'btn-game-orange' : 'btn-game-cream'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 shrink-0 ${wishedIds.includes(selected.id) ? 'fill-white' : 'text-orange-500'}`}
                    />
                    <span className="whitespace-nowrap">
                      {wishedIds.includes(selected.id)
                        ? `已点亮心愿 (${selected.baseWishes + 1})`
                        : `我想先玩这个 (${selected.baseWishes})`}
                    </span>
                  </button>
                  {visibleModules.length > 1 && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-1 rounded-xl bg-sky-50 border border-sky-200/80 text-[11px] font-mono font-extrabold text-sky-700 tabular-nums">
                        {selectedIndex + 1}/{visibleModules.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const prevIdx = (selectedIndex - 1 + visibleModules.length) % visibleModules.length;
                          setSelectedId(visibleModules[prevIdx]!.id);
                        }}
                        aria-label="上一个锁定世界"
                        className="btn-game btn-game-white w-10 h-11 rounded-2xl flex items-center justify-center"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = (selectedIndex + 1) % visibleModules.length;
                          setSelectedId(visibleModules[nextIdx]!.id);
                        }}
                        aria-label="下一个锁定世界"
                        className="btn-game btn-game-white w-10 h-11 rounded-2xl flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
