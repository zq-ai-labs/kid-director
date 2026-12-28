# KidDirector 跨夜持续迭代 V2 路线图（2026-12-28 20:00 — 2026-12-29 08:00）

> 本路线图基于 **Gemini Carbon High + Gemini Neon XHigh + 本机 Codex (`gpt-6.3-astra`)** 三方盲测与匿名交叉评审终版共识制定，指导每 30 分钟一轮的跨夜无人值守持续迭代。  
> **截止时间硬门禁**：超过 **2026-12-29 08:00（Asia/Shanghai）** 后自动跳过迭代并退出；`07:30–08:00` 窗口仅执行终期回归与晨间总结报告（`docs/roadmap/overnight-sprint-v2-summary.md`），严禁继续加新功能。

---

## 一、不可违背的红线与本轮共识裁决

1. **五条儿童安全红线（对齐 `AGENTS.md`）**：
   - 严禁提交 `.env`、`data/*.db` 或任何密钥/隐私数据；绝不覆盖或打印火山云 `/opt/kid-director/.env`。
   - 严禁采儿童真实姓名、手机号、人脸向量与声纹；少儿硬禁 `C3` 视频上云与 `I4` 外部动作；线下教室硬锁 `PTT`。
   - **严禁做三方互评已否决的高危变更**：
     - ❌ 禁止“无 `FaceDetector` 一律物理拒拍”（会瘫痪 iPad Safari / 微信）；
     - ❌ 禁止从 `snapshot.sync` 移除 `editRev`（会导致 G0-2 永久误杀语音工具）；
     - ❌ 禁止给 `/uploads/*` 设 `public` 缓存（会泄漏童声与草图）；
     - ❌ 禁止新增登录拦截或全接口强加席位/教师 token（破坏零注册体验与单测契约）；
     - ❌ 禁止在家长端/大屏新增任意 HTML 试玩面，或默认开启未对齐的 1:1 纯文生图；
     - ❌ 禁止橙底黑字配色、堆砌彩色系统 Emoji 或混排 6 端跨端口导航。
2. **视觉设计系统红线**：温润画布 `#F6F5F2`、纯白卡片 `#FFFFFF`、暖陶橙主强调色 `#E06D3B`（小字按钮高对比可用微沉陶橙 `#C85A28` 或墨黑 `#18181B` 配白字）、Lucide 线性图标。
3. **每轮标准闭环（控制在 10–18 分钟内，避免与下一轮重叠）**：
   - 读 `docs/roadmap/overnight-sprint-v2-plan.md` 与 `docs/roadmap/overnight-sprint-v2-log.md` → 取下一未完成项 `N#`；
   - 实施改动 + 补齐对应自动化单测；
   - 执行 `pnpm --filter @kid-director/shared build && pnpm typecheck && pnpm test && pnpm build` 全绿；
   - 脱敏检查无 `.env` 后 `git commit && git push origin main`；
   - 通过 `git bundle` + `ssh-vault scp` 热同步至火山云 `volc-gw-114.8:/opt/kid-director`，构建并 `systemctl restart kid-director-server kid-director-web kid-director-gateway`，探活 `http://118.145.114.8/api/health`；
   - 在 `docs/roadmap/overnight-sprint-v2-log.md` 追加结构化接力记录并随 commit 同步（或提交日志）。

---

## 二、16 轮分阶段可执行 Backlog（严格按 P0 → P1 → P2 顺序推进）

### 第一阶段：P0 安全合规与双脑实时底盘止血（N1 — N5）

- **N1 · 课堂锁屏统一、严审防泄图与并发配额原子预留**
  - 修复 `apps/server/src/app.ts` 旧路由 `PATCH /api/sessions/:id/status` 漏调 `rtVoiceCoordinator.syncClassSessionLock()`；
  - 严审 `pending/rejected` 版本在非教师端查询及生成响应中剥离 `outputUrl / htmlCode / comicPanels`，`s/[code]/page.tsx` 待审态仅渲染等待保护卡不提前泄图；
  - 修复 `reviewVersion` 拒绝重绘分支按 `template.mode`（单图/漫画/网页）分流并清空旧 `html_code`；`home-sync` 补齐 `validateSandboxHtml` 校验；
  - `database.ts` + `app.ts` 改为短事务 `BEGIN IMMEDIATE` 原子预留配额防同席并发超额，补单测验证。
- **N2 · 根治双派发、PTT 双提交、异步纪元假防御与换席串档**
  - `coordinator.ts` + `home/page.tsx`：消除 `home.dispatch_tool` 在 Coordinator 与 `/ws/home` 双重派发自打断，服务端独占 `server_write` 并关联 `operationId → rtjobId → homeJobRef` 写终态，前端仅订阅 `job.update`；
  - `audio-engine.ts` + `useRtVoice.ts` + `coordinator.ts`：PTT 松手去重单源提交（移除重复 `audio.commit`）并在服务端按 `audioEpoch` 幂等去重；
  - `coordinator.ts`：在发起推理回合时冻结 `{ policyRev, privacyRev, principalEpoch, editRev, listOrderHash }` 快照供异步 `onToolCallsReady` 校验；
  - `s/[code]/page.tsx`：等真实 `seatId` 加载完成后再启动 `useRtVoice`，切换席位时销毁旧会话并重新绑定防止跨席串档；补单测验证。
- **N3 · 消除 `session.update` 风暴、单阶段僵尸 GC 与 `/uploads` 隐私缓存修复**
  - `useRtVoice.ts`：保留 `snapshot.sync` 中 `editRev` 并加 250ms 防抖；`upstream-adapter.ts` 对 `sendSessionUpdate` 做序列化 payload 指纹去重（新连/换连清指纹必发首次更新）；
  - `coordinator.ts`：拆分 `lastHeartbeatMs` 与 `lastBusinessActivityMs`，落地定时僵尸会话单阶段 TTL GC（断连 3 分钟或无业务交互 20 分钟销毁会话与上游百炼 WS，`unref()` 定时器）+ 前端 `pagehide` 尽力 `sendBeacon` 清理；
  - `app.ts`：`/uploads/:filename` 改为异步流式读取 + `Cache-Control: private, no-store`，绝不公共缓存儿童草图与童声录音。
- **N4 · V2 断线弱网心跳保活、换票重连与操作对账闭环**
  - `ws-transport.ts`：服务端 30s `ws.ping()` 存活探测踢除半开连接，且处理上行帧前复核当前 `sink` 归属防旧连接残余帧；
  - `useRtVoice.ts`：客户端 20s 心跳、指数退避调 `POST /api/rt-voice/v1/sessions/:id/tickets` 换一次性票据重连（遇 `4001 LEASE_SUPERSEDED` / 主动关闭不重连防互踢）；
  - 客户端保留未获服务端终态回执的 `pendingOps`，重连后自动查 `GET /api/rt-voice/v1/operations/:id` 对账且绝不盲目重放副作用；补单测验证。
- **N5 · 403 跨端口死链清零 + 幽灵锚点补齐 + `GuideOverlay` 视口精修**
  - 修复 `s/[code]/page.tsx`（去跳出学生端死链，改为留在画室完成确认或复用 `buildPortalUrl`）与 `home/page.tsx`（用 `buildPortalUrl('parent', '/p/SZ-028')` 新窗口打开，告别 `:3101`/`:3105` 撞 403）；
  - 补齐 `home/page.tsx` 缺失的 `data-rt-anchor="home.sandboxPanel"`，修正 `capture_sketch_c1` 锚点指向真实拍照按钮；
  - 升级 `GuideOverlay.tsx`：`ResizeObserver` 替代轮询、目标在屏外时平滑 `scrollIntoView({ block: 'center' })`、工具提示避让吸顶 `AppHeader`（`top >= 64`）与左右边界。

### 第二阶段：UI/UX 去工程化、双语音区融合与 AI 体验跃升（N6 — N11）

- **N6 · `RtVoiceControlBar` 去工程化重塑（48px 儿童极简胶囊 + 折叠家长/助教控制台）**
  - 将 `RtVoiceControlBar.tsx` 默认收紧为 **48px 温润单行儿童胶囊**：仅展示大触控按钮（「按住说话」/「开始语音通话」）、动态音浪、三态白话切换（「一起做 / 仅高亮引导 / 我自己来」）与「拍纸面草图」；
  - 把 `pol/aud/预算%/I0–I3/P0–P2/时间线回溯/换席洗忆` 全部收纳进可折叠的「家长 / 助教控制台」抽屉，儿童首屏零工程黑话；
  - 主 CTA 按钮色彩微调为高对比温润陶橙 `#C85A28` 或墨黑 `#18181B` 配白字（兼顾 WCAG AA 与温润质感）。
- **N7 · `/home` 双语音区彻底融合 + 摄像头合规收口 + 安全演示囊收纳**
  - 移除 `home/page.tsx` 左栏旧假麦占位栏与多套重叠发送入口，统一为单一清晰的多模态对话与快捷芯片输入舱（同时明确 `[data-rt-voice-control="true"]` 边界防止打字发送误触 `HandOff`）；
  - 移除绕过 `CameraHub` 的原生 `toggleRealDeskCamera`（根治假关镜不调 `track.stop()` 致镜头灯常亮 Bug），全部拍照收口到 `CameraHub` C1 短租弹窗；
  - 将「测 Shell 拦截」「测试偷懒」从儿童主视野收纳进可折叠「安全护栏演示囊」（保留公益课现场演示能力，清零日常干扰）。
- **N8 · 纯 HTTP 解锁百炼真童声 + Worklet 无缝重采样与真实 RMS 波形**
  - `audio-engine.ts`：修复 Worklet 跨块重采样保留上一块末尾样本消除爆音；导出实时上下行 RMS 音量回调驱动 `RtVoiceControlBar` 真实温润音浪条；
  - 新增手势触发 `unlockPlayback()`：即便在公网纯 `http://118.145.114.8`（上行麦克风受限），点击发送指令或“开启语音播报”手势后立刻唤醒 `AudioContext`，流式播放百炼 `qwen-audio-3.1-realtime-flash` 的 **`longpaopao_v3.6` 真实暖萌童声**！
- **N9 · C1 拍照全设备兼容守卫（iPad Safari 友好）+ 学生端 4 步画室体验精修**
  - `camera-hub.ts` & `routes.ts`：保留原生 `FaceDetector` 硬检拒拍；在 iPadOS Safari / 微信等无原生 API 设备上采用 **Canvas 中心肤色/纸面白底启发式预警 + 显式“我确认仅拍纸面画作、无人脸”勾选确认门控**，并让学生端 Step 1 普通传图同样过 EXIF 清除与安全质检；
  - `s/[code]/page.tsx`：仅 V1 初稿时自动锁草图对照避免左右同图自对比；为 S/A/B/C/D/E 6 套主题分别配置专属儿童口语纠偏示例（解决切主题串台醒狮）；Step 2 / Step 4 文本框补 `setEditRev`；全局关键区域补 `scroll-mt-16` 防吸顶遮挡。
- **N10 · 费曼 4 学科独立证据状态机 + 4 套温润双色动态 SVG + 零泄答原音色**
  - `apps/server/src/home/feynman-engine.ts`：根治无关发言也推进与串词“500 米”，为 4 道题（行程相遇 / 鸡兔同笼 / 串联并联 / 春风又绿）分别实现独立证据校验与推进状态机，补齐 4 题单测；
  - `apps/web/src/components/FeynmanBoardSvg.tsx`：新建 4 套温润双色动态 SVG 可视化白板（仅用 `#E06D3B` + `#18181B` + `#10B981` + 中性灰，随 `step 1→2→3` 动效演进）；
  - `upstream-adapter.ts` + `coordinator.ts`：费曼模式下走「先审安全启发句 → 百炼原音色受控播报」+ 下行 `audio_transcript.delta` 流式答案截断哨兵，兼得 0% 泄答与真童声。
- **N11 · 百炼提示词瘦身降延迟 + `Sub2ApiModelAdapter` 鲁棒性与 `gpt-image-2` 可控就绪**
  - 精简 `upstream-adapter.ts` 的 `buildSystemInstructions` 降低首包延迟与 Token 消耗；
  - 加固 `sub2api.ts`：为所有接口补齐 `AbortSignal.timeout` 分级超时、健壮 JSON 抽取兜底（不泄露 `reasoning_content`）；
  - 升级 `sub2api.ts` 生图方法：支持 16:9 横图（遇渠道不支持自动降级重试 `1024x1024`）、下载外链后本地转存 `/uploads` 彻底避免家长端 Canvas 导出 CORS 污染、加单场生图配额上限，默认保持关闭开关（待用户明早按需启用）。

### 第三阶段：六端精修、系统性能提速与终期全端验收（N12 — N16）

- **N12 · 家长画册 390px 移动端精修 + `VoiceDeclarationBar` 切作品串音修复**
  - `p/[profileId]/page.tsx`：手机端（`< md`）去掉多余假 iPhone 黑边框与刘海实现全宽清爽阅读，桌面端（`>= lg`）保留精致高定展示框；
  - `VoiceControls.tsx`：修复 `VoiceDeclarationBar` 切换不同作品时 `audioRef` 不重置旧音轨的串音 Bug，优化播放进度与语音波形反馈。
- **N13 · 教师中控台、教室大屏与管理台体验精修**
  - `t/[session]/page.tsx`：顶栏操作按“课中高频（锁屏/AI 洞察/扫码）vs 课后次级（导出/重置/角色互换）”分层排布；高频 WS 事件（贴纸、席位更新）优先局部合并减少整场 HTTP 抖动，重连时再全量对账；
  - `screen/[session]/page.tsx`：修复自动轮播 `useEffect` 依赖 `overview` 导致频繁重置计时器的 Bug；全屏沉浸模式自动隐藏顶栏；
  - `admin/page.tsx`：为「归档清理测试课」与「还原 8429 演示场」补优雅的二次确认弹窗防误触。
- **N14 · 前端首屏减重与 SQLite 批读消 N+1**
  - `SketchPad.tsx` 撤销栈上限从 15 帧减至 6 帧并释放历史内存；`s/[code]/page.tsx`、`t/[session]/page.tsx`、`screen/[session]/page.tsx` 对 `SketchPad` 与 `QrCodeCard` 使用 `next/dynamic` 懒加载；
  - 优化 `apps/web/public/demo/*.jpg` 体积与 `decoding="async"`；
  - `database.ts` 重构 `getSessionOverview()` 为 3–4 条批量 `IN (...)` 查询彻底消灭 20 席 82 次 N+1 查询，补齐等价性单测。
- **N15 · `portal-gateway.mjs` 工程健壮性加固（超时、连接清理与防重 Gzip）**
  - `scripts/portal-gateway.mjs`：为上游代理引入共享 Keep-Alive `http.Agent`、分层请求超时、客户端提前断开销毁上游防泄漏；仅对 `/demo/*`、`_next/static/*` 与无 `Content-Encoding` 的小体量可压缩响应提供安全 Gzip 与规范 `Cache-Control`（严格排除 `/uploads/*` 与流式响应）。
- **N16 · 终期封板全量回归验收与晨间交付报告（目标窗口：2026-12-29 07:00–08:00）**
  - **严禁新增功能**；执行全仓 `pnpm typecheck && pnpm test && pnpm build`（目标 25+ 项单测 100% PASS）；
  - 确认火山云 `118.145.114.8` 最新代码部署完成且三项 systemd 服务 `active`、`sub2api` + 百炼 `qwen-audio-3.1-realtime-flash` 双通道健康；
  - 使用 `ego-browser` 在 1440px / 1024px / 390px 视口全端回归 6 大模块，复位 `8429` 演示场；
  - 撰写《KidDirector 跨夜 V2 迭代晨间交付总结报告》（`docs/roadmap/overnight-sprint-v2-summary.md`），列出整晚全部 Commit、改动前后对比、实测性能/测试结果与明早建议操作。
