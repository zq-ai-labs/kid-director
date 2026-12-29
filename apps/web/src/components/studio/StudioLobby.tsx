'use client';

import {
  ArrowRight,
  Compass,
  Repeat,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  COURSE_TEMPLATES,
  type ClassSession,
  type CourseTemplate,
  type SeatDetail,
  type TemplateCode,
} from '@kid-director/shared';
import { FeatureWorldHub } from '@/components/FeatureWorldHub';
import { resolveMediaUrl } from '@/lib/api';

interface StudioLobbyProps {
  session: ClassSession;
  activeTemplate: CourseTemplate;
  seatDetail: SeatDetail;
  partnerSeat?: SeatDetail;
  peerWorks: SeatDetail[];
  quotaLeft: number;
  totalQuota: number;
  isRehearsal: boolean;
  isGalleryAccessible: boolean;
  relaying: boolean;
  onEnterStage: () => void;
  onEnterGallery: () => void;
  onOpenSeatPicker: () => void;
  onRelayPartner: () => void;
  onSelectTheme: (code: TemplateCode) => void;
}

const STEP_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: '第 1 关 · 拍草图',
  2: '第 2 关 · 喊创意',
  3: '第 3 关 · 抓破绽',
  4: '第 4 关 · 登舞台',
};

const LOBBY_THEMES: Array<{
  code: TemplateCode;
  shortTitle: string;
  badge: string;
  cover: string;
  accent: string;
}> = [
  { code: 'S', shortTitle: '新春超级礼物', badge: '视觉改图', cover: '/demo/v2.jpg', accent: 'from-orange-400 to-rose-400' },
  { code: 'B', shortTitle: '三格奇幻故事', badge: '连环画', cover: '/demo/comic-cat-sketch.svg', accent: 'from-sky-400 to-indigo-400' },
  { code: 'C', shortTitle: '小小发明家', badge: '生活解法', cover: '/demo/crab-v2.svg', accent: 'from-emerald-400 to-teal-400' },
  { code: 'E', shortTitle: '造互动小网页', badge: '可玩网页', cover: '/demo/home-cam.jpg', accent: 'from-violet-400 to-fuchsia-400' },
];

/**
 * 场景 1：俱乐部冒险大厅（Game Lobby / Hub）
 * 像进入任天堂/绘本游戏主营地一样：选工位、换搭档、挑副本主题、决定进入「创作舞台」还是「同伴画廊」。
 */
export function StudioLobby({
  session,
  activeTemplate,
  seatDetail,
  partnerSeat,
  peerWorks,
  quotaLeft,
  totalQuota,
  isRehearsal,
  isGalleryAccessible,
  relaying,
  onEnterStage,
  onEnterGallery,
  onOpenSeatPicker,
  onRelayPartner,
  onSelectTheme,
}: StudioLobbyProps) {
  const { seat, creation, reflection } = seatDetail;
  const stationNo = seat.stationNo || seat.groupNo;
  const approvedVersions = (creation?.versions ?? []).filter((v) => v.auditStatus === 'approved');
  const hasProgress = approvedVersions.length > 0 || seat.step > 1;

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 game-scene-enter">
      {/* 顶部 3D 闪电猫大营地迎宾区 */}
      <section className="game-card p-6 sm:p-7 flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
        <div className="relative shrink-0">
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] overflow-hidden border-[3px] border-white shadow-[0_14px_28px_rgba(30,58,108,0.16)] bg-sky-50 anim-float-slow">
            <img
              src="/mascots/director-hero.jpg"
              alt="闪电猫小导演"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="absolute -bottom-1.5 -right-2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-orange-400 to-orange-500 text-white text-[10px] font-black border-2 border-white shadow-sm">
            {String(stationNo).padStart(2, '0')}号工位 · {seat.turnSlot}轮
          </span>
        </div>

        <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
          <div className="inline-flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="px-3 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-xs font-extrabold">
              {session.title}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold inline-flex items-center gap-1">
              <Zap className="w-3 h-3 fill-amber-400 text-amber-500" />
              能量 {quotaLeft}/{totalQuota}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-800 text-balance">
            嗨，{seat.nickname}！准备好指挥 AI 了吗？
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed">
            本轮由 <strong className="text-orange-600">{seat.nickname}</strong> 当小导演，
            <strong className="text-sky-600">{seat.partnerNickname}</strong> 当火眼金睛质检官。
            挑好想去玩耍的场景出发吧，进入关卡后随时能点「回大厅」切换！
          </p>
        </div>

        {/* 工位切换与搭档接力（窄屏纵向铺满不折字） */}
        <div className="flex flex-col gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={onOpenSeatPicker}
            className="btn-game btn-game-white px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1.5"
          >
            <Compass className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>切换工位 / 组号</span>
          </button>
          <button
            type="button"
            disabled={relaying}
            onClick={onRelayPartner}
            className="btn-game btn-game-sky px-4 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Repeat className="w-3.5 h-3.5 shrink-0" />
            <span>
              {relaying
                ? '接力切换中...'
                : partnerSeat
                  ? `切到${partnerSeat.seat.nickname}（${partnerSeat.seat.turnSlot}轮）`
                  : `换${seat.partnerNickname}接力开拍`}
            </span>
          </button>
        </div>
      </section>

      {/* 双游戏场景大入口卡 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 场景入口 A：创作冒险舞台 */}
        <div className="lg:col-span-7 game-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-extrabold">
                <Wand2 className="w-3.5 h-3.5" />
                场景一 · 沉浸创作舞台
              </span>
              <span className="text-xs font-bold text-slate-400">
                {reflection?.submittedToShowcase
                  ? '已登台 · 可继续精修'
                  : hasProgress
                    ? `当前进度：${STEP_NAMES[seat.step]}`
                    : '4 关轻松通关'}
              </span>
            </div>

            <div>
              <h2 className="text-xl font-black text-slate-800">{activeTemplate.title}</h2>
              <p className="text-xs font-medium text-slate-500 mt-1 leading-relaxed">
                {activeTemplate.subtitle} · 先画草图，再让 AI 生成初稿，和质检官一起挑破绽改出终稿！
              </p>
            </div>

            {/* 演示/排练模式下，主题选择作为带封面的实体绘本贴纸卡呈现 */}
            {isRehearsal ? (
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold text-slate-500">
                  挑选今天想挑战的主题岛屿
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {LOBBY_THEMES.map((item) => {
                    const selected = activeTemplate.code === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => onSelectTheme(item.code)}
                        className={`rounded-2xl overflow-hidden border-2 text-left transition group ${
                          selected
                            ? 'bg-orange-50 border-orange-400 shadow-[0_4px_0_#fb923c] -translate-y-0.5'
                            : 'bg-white border-sky-100 hover:border-sky-300 hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="relative h-14 w-full overflow-hidden bg-slate-100">
                          <img
                            src={item.cover}
                            alt={item.shortTitle}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <span
                            className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r ${item.accent} text-white text-[9px] font-black shadow-xs`}
                          >
                            {item.badge}
                          </span>
                        </div>
                        <div className="px-2 py-2">
                          <div className="text-[11px] sm:text-xs font-black text-slate-800 leading-snug">
                            {item.shortTitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-sky-50/75 border border-sky-200/80 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-sky-900">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>本场挑战已开启：{activeTemplate.tag} · 自己指挥 AI 完成大作</span>
                </div>
                <span className="font-mono text-[11px] font-bold text-sky-700 shrink-0">
                  小导演号 {seat.anonCode}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onEnterStage}
            className="btn-game btn-game-orange w-full h-14 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2"
          >
            <Sparkles className="w-5 h-5" />
            <span>
              {hasProgress ? `进入创作舞台 · 继续${STEP_NAMES[seat.step]}` : '进入创作舞台 · 开启第 1 关'}
            </span>
            <ArrowRight className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>

        {/* 场景入口 B：全班同伴画廊 */}
        <div className="lg:col-span-5 game-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-extrabold">
                <Users className="w-3.5 h-3.5" />
                场景二 · 同伴画廊
              </span>
              <span
                className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                  isGalleryAccessible
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {isGalleryAccessible ? `已开馆 · ${peerWorks.length} 件作品` : '等待老师开馆'}
              </span>
            </div>

            <div>
              <h2 className="text-xl font-black text-slate-800">逛逛全班小伙伴的脑洞</h2>
              <p className="text-xs font-medium text-slate-500 mt-1 leading-relaxed">
                看看大家怎样指挥 AI 改作品，挑 1 枚鼓励贴纸和 1 个好奇小问题送给小伙伴！
              </p>
            </div>

            {/* 轻量预览拼贴 */}
            {peerWorks.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {peerWorks.slice(0, 2).map((item) => {
                  const approved = (item.creation?.versions ?? []).filter(
                    (v) => v.auditStatus === 'approved'
                  );
                  const cover =
                    approved[approved.length - 1]?.outputUrl ||
                    COURSE_TEMPLATES.find((t) => t.code === item.creation?.templateCode)?.demoFinalUrl ||
                    '/demo/v2.jpg';
                  return (
                    <div
                      key={item.seat.id}
                      className="rounded-2xl overflow-hidden border-2 border-white shadow-sm bg-slate-100 relative aspect-[4/3]"
                    >
                      <img
                        src={resolveMediaUrl(cover)}
                        alt={item.seat.workTitle}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold">
                        {item.seat.nickname}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 rounded-2xl bg-amber-50/60 border-2 border-dashed border-amber-200 text-center text-xs font-bold text-amber-800/70">
                小伙伴们正在打磨作品，完成后就会陆续挂上画廊！
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onEnterGallery}
            className={`btn-game w-full h-14 rounded-2xl text-base font-black inline-flex items-center justify-center gap-2 ${
              isGalleryAccessible ? 'btn-game-gold' : 'btn-game-white opacity-75'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>{isGalleryAccessible ? `走进同伴画廊 (${peerWorks.length})` : '等待老师开启画廊'}</span>
            <ArrowRight className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      </section>

      {/* 剧场拓展角：即将解锁的俱乐部新副本（锁定预告） */}
      <FeatureWorldHub preset="club" />
    </div>
  );
}
