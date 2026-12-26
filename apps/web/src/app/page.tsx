import { COURSE_TEMPLATES } from '@kid-director/shared';

const PORTALS = [
  { key: 'student', route: '/s/8429', product: 'Product A · Class', title: '学生沉浸创作端', desc: 'iPadOS 极简画室 · 纸面草图 → 语音核对 → 滑动幕布双版修改 → 三问复盘' },
  { key: 'teacher', route: '/t/demo', product: 'Product A · Class', title: '教师中控指挥台', desc: '一键冻结全场平板 · 严审拦截重绘 · 助教远程代打字 · 实时验收指标' },
  { key: 'screen', route: '/screen/demo', product: 'Product A · Class', title: '教室大屏展厅', desc: '暗夜美术馆三联进化展 · 破冰翻车找茬 · 单路 Qwen Live 识草图彩蛋' },
  { key: 'home', route: '/home', product: 'Product B · Home', title: '居家 1对1 Live 伴学端', desc: '基于 qwen-live-harness 安全裁剪 · 书桌摄像头识草图 · 费曼禁报答案白板' },
  { key: 'parent', route: '/p/SZ-028', product: 'Unified Archive', title: '家长微信成长档案', desc: '零注册零人脸隐私 · 滑动对比铁证 · 教室与居家双轨统一作品时间线' },
] as const;

export default function HomePage() {
  return (
    <main className="max-w-5xl mx-auto px-6 py-14 space-y-12">
      <header className="space-y-3">
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#E06D3B]/10 text-[#E06D3B]">
          Stage 1 Monorepo Skeleton · Ready
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">KidDirector · 小导演 AI 教室</h1>
        <p className="text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
          双产品线统一底座架构（Product A 线下多人教室 + Product B 居家 1 对 1 伴学）。默认内置零费用 Mock 模式，配置阿里云百炼单 Key 即可一键启用真实模型链路。
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {PORTALS.map((p) => (
          <div
            key={p.key}
            className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 space-y-2.5 shadow-[0_6px_24px_rgb(0,0,0,0.03)]"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#E06D3B]">{p.product}</span>
              <code className="text-[var(--muted)]">{p.route}</code>
            </div>
            <h2 className="text-base font-semibold">{p.title}</h2>
            <p className="text-xs text-[var(--muted)] leading-relaxed">{p.desc}</p>
          </div>
        ))}
      </section>

      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">已内置 6 套可热插拔课程主题 Schema</h2>
          <span className="text-xs text-[var(--muted)]">来源：@kid-director/shared</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {COURSE_TEMPLATES.map((tpl) => (
            <div key={tpl.code} className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-[#E06D3B]">模块 {tpl.code}</span>
                <span className="text-[var(--muted)]">{tpl.targetAge}</span>
              </div>
              <div className="text-sm font-medium">{tpl.title}</div>
              <div className="text-xs text-[var(--muted)]">{tpl.subtitle}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
