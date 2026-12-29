# KidDirector V3 竞品优点融合改造路线图（衔接 V2 `N1–N16`）

> **制定依据**：基于步步高学习机 S10 Air 线下实地调研报告与 **Gemini Carbon High + Gemini Neon XHigh + 本机 Codex (`gpt-6.3-astra persistent`)** 三轮盲测与匿名交叉评审终版共识编制，与 [`docs/architecture/prd-and-architecture-v2.md`](../architecture/prd-and-architecture-v2.md)（v2.1）及 [`docs/roadmap/overnight-sprint-v2-plan.md`](./overnight-sprint-v2-plan.md)（`N1–N16`）严格对齐。  
> **执行前提**：必须先确认 V2 基线（`N1–N16`）已按接力账本、提交记录与测试证据真实合入，**绝不重复开发 V2 已覆盖项**，所有 V3 里程碑以增量、可开关、零破坏 17+ 既有单测的方式滚动落地。

---

## 一、不可违背的工程红线与本轮评审否决项

1. **五条儿童安全与美学红线（对齐 `AGENTS.md`）**：
   - 严禁提交 `.env`、`data/*.db` 或采集真名/手机号/人脸特征/声纹；Home 实时音视频流严禁落盘，Step 4 15 秒童声复盘保留并走 `/uploads/*` `private, no-store` + T+7 物理文件联删 + 可选静音开关。
   - **Mock 隔离铁律**：`AI_PROVIDER=mock` 时（即使本地配置了真实 `DASHSCOPE_API_KEY`）**绝不允许连接付费百炼上游**，保证全链路零成本离线可测。
   - **视觉克制铁律**：温润中性画布 `#F6F5F2` + 纯白卡片 `#FFFFFF` + 唯一暖陶橙强调 `#E06D3B`（小字按钮高对比 `#C85A28` 或 `#18181B` 白字）+ Lucide 线性图标；**严禁播报态采用森林绿 `#059669` 或屏幕四周呼吸光晕**。
   - **工具白名单铁律**：Home 维持 `HOME_ALLOWED_TOOLS` 4 项白名单，不将板书提示注册为第 5 个模型工具，永久禁用 Shell/文件/电脑操控。
2. **三方交叉评审明确否决的高危/过设计项（严禁引入）**：
   - ❌ 否决校内同步题库、拍搜代答、`DeepSeek` 伪思考链套壳、3D 骨骼执笔手与阻塞式预制微课包；
   - ❌ 否决闪电值货币、小布换装商城、盲盒、周榜 PK、断签惩罚及常开前摄测坐姿/视距/伪造 Lux 读数；
   - ❌ 否决一刀切废除 Step 4 15 秒真实童声复盘、全接口强加教师/席位/画册登录 Token 或禁止局域网 HTTP 系统相机传纸面草图；
   - ❌ 否决在 V3 拆分 `student_seats` 双行席位或一次性新建 5 张重关系表（保持「1 人 + AI」轻量 `ensureColumn` 演进）；
   - ❌ 否决在 `CompareCurtain` 外的自由文本使用脆弱 `Range.getClientRects()` 匹配、依赖不存在的音频 `fromFrameSeq`、采用易误报儿童暖色画的纯 `YCbCr > 28%` 肤色拒拍，以及将不稳定软提醒 `low_light_warn_count` 落库呈报家长。

---

## 二、与 V2 路线图（`N1–N16`）的精确去重衔接表

| V2 已有里程碑 | V2 交付内容（V3 直接复用，零重复） | V3 增量叠加点 |
| :--- | :--- | :--- |
| `N1–N4` | 锁屏同步、严审防泄图、原子配额、消 `home.dispatch_tool` 双发、PTT 去重、纪元冻结、僵尸 GC、私有缓存、WS 换票重连 | `V3-1` 补 `mock` 隔离、`barge_in` 单次权威递增、`captureSeq` 取消清缓冲与教室双麦互斥 |
| `N5` | 403 死链修复、锚点补齐、`GuideOverlay` `ResizeObserver` | `V3-3` 在其测量基础上叠加独立 `<15KB` 纯 SVG `BoardActionLayer` 与归一化 `(u,v)` 标点 |
| `N6–N8` | 48px 儿童极简胶囊、`/home` 双语音区合一、Worklet 重采样 + 真 RMS + 纯 HTTP 解锁播报 | `V3-1` 叠加正交声学状态、墨黑播报/陶橙倾听、物理取消/停止键、三级控制词与双轨胶囊 |
| `N9` | iPad Safari 纸面确认守卫、6 主题纠偏示例、`editRev` 补齐 | `V3-4` 修空白纸 0.45 漏洞与 `targetSeatId` 校验，补 500ms 复用画布软体检与淡线放行阀 |
| `N10` | 费曼 4 学科证据机 + 4 套双色动态 `FeynmanBoardSvg` | `V3-2` 收敛 4 入口单一领域写入 + 真·零泄答受控合成播报；`V3-3` 叠加声明式 `CueMap` 跨区高亮 |
| `N11–N15` | 提示词瘦身、`sub2api` 加固、家长 390px 精修、SQLite 消 N+1、网关加固 | `V3-2` 修居家计时虚高/清缓存洗限额/费率；`V3-6` 挂接公开/PIN 分层家长信任面板 |

---

## 三、V3 融合改造 6 大可执行里程碑（严格按安全一致性 → 体验高光排序）

### `V3-1`（P0）· 语音底盘纠偏、零误导声学交互与双层取消/控制词
- **前置依赖**：`N1–N4, N6–N8`
- **核心改动**：
  1. **Mock 硬隔离与 `barge_in` 单一权威**：`apps/server/src/rt-voice/coordinator.ts` 判定 `hasDashScopeRealtime` 必须显式检查 `config.aiProvider !== 'mock'`；取消 `useRtVoice.ts` 本地先 `+1` `audioEpoch`，统一由服务端凭 `bargeInId` 幂等递增一次并回送 `audio.stop` + `epochs.updated`。
  2. **教室双麦全局互斥锁**：协调 `apps/web/src/app/s/[code]/page.tsx` Step 2 `VoiceDictationDisc` 与顶部 `RtVoiceControlBar`，任一开麦前强制释放另一路麦克风轨道（覆盖 `pointercancel` / 失焦 / 退后台）。
  3. **正交声学状态与零误导 UI**：`useRtVoice.ts` 保留正交 `micActive / thinking / aiSpeaking / activeJob` 状态；`RtVoiceControlBar.tsx` 派生儿童端主视觉——`listening` 独占暖陶橙 `#E06D3B/#C85A28` + 24px 线性侧耳 SVG + 真实 RMS + 物理取消/停止键；`speaking` 沉稳墨黑 `#18181B` 白字 + 显性「打断」键（**零呼吸光晕、零森林绿**）。
  4. **按模式诚实取消（`captureSeq` + `audio.abort`）**：每次按麦递增 `captureSeq`；`PTT` 未提交时发 `audio.abort` 调百炼 `input_audio_buffer.clear` 实现真「取消这句（不发送）」；`server_vad` 流式模式诚实标注「停止本轮」，立即静音、发 `response.cancel` 并丢弃迟到回包。
  5. **三级控制词双通路拦截 & 双轨快捷胶囊**：`packages/shared/src/guardrails.ts` 新增 `matchVoiceControlIntent`（剥离标点/称呼，区分①撤句 `取消/重说` ②仅停播与临时板书 `停一下/别说了` **绝不误杀后台 `generate_sandbox_webapp` 慢任务** ③让权 `退出/我自己来` → `control.handoff`），在 `utterance.text` 与百炼上行转写回调双挂载，且严格豁免“停止动画/退出比赛/清空背景”等正常创作表达；快捷胶囊标 `data-rt-voice-control="true"`，**Class 端点击仅填入草稿框供双人核对，绝不直发扣配额**。
- **涉及文件**：`packages/shared/src/{rt-voice,guardrails}.ts`、`apps/server/src/rt-voice/{coordinator,upstream-adapter,ws-transport,rt-voice.test}.ts`、`apps/web/src/lib/rt-voice/{audio-engine,useRtVoice}.ts`、`apps/web/src/components/{RtVoiceControlBar,VoiceControls}.tsx`、`apps/web/src/app/s/[code]/page.tsx`。
- **验收标准**：百轮 PTT 零双提交；取消不污染下一轮且不误杀后台慢任务；`AI_PROVIDER=mock` 有 Key 时 0 外连；控制词拦截测试覆盖重复呼叫（如“退出，小布退出”）且正常创作短句误杀率 0%。

### `V3-2`（P0）· 费曼统一权威、真·零泄答播报与计量/审计校准
- **前置依赖**：`N1, N3, N10`
- **核心改动**：
  1. **四入口收敛单一费曼领域函数**：将 REST `/api/home/feynman`、`/ws/home`、`tool-engine.ts` 与 `rt-voice` 统一路由到同一个带 `boardId + boardRev` 乐观锁与 `turnId` 幂等去重的费曼裁决函数；持久化白板进度至 `home_live_sessions.board_state_json` 防热重启丢状态。
  2. **堵死费曼流式音频泄答口**：费曼受限模式不再让 `upstream-adapter.ts` 的 `requestSpeakSummary()` 直接自由转述流式输出音频——改为服务端先过证据机 + 扩充版 `sanitizeFeynmanResponse()`（覆盖中文数字如“五分钟/三只兔”），审校通过后走**无工具逐字 TTS 合成适配器**播报（不可用时安全回退文字 + 静态板书）；创意伴学模式保留百炼 `<1.5s` 全双工流式与 Barge-in。
  3. **统一 `CoachTurnEnvelope` 先扬后抑信封**：在 `packages/shared/src/types.ts`、`apps/web/src/lib/api.ts`（贯通 `ApiError` 解析）与 `feynman-engine.ts` / `guardrails.ts` 合并输出 `{ praiseBadge, praiseText, microHint, exampleChips, goalLabel, stepPassed }`（兼容既有 `isSpecific/coachPrompt/checklist`），宽容儿童口语漏标点，证据未过硬锁当前步。
  4. **单源准确计量、清缓存解耦与审计归属**：统一 `/home` 活动计时为单源前台可见心跳租约（每步封顶 20s，移除 `ws-gateway.ts` +20s 与 `tool-engine.ts` +60s 重复累加）；按百炼北京区实际价格（`qwen-audio-3.1-realtime-flash` 音频输入 ¥6/1M tokens @ ~12.5 tok/s）校准成本预估；修复 `clearHomeDailyUsageAndCache()` 仅清记忆与对话缓存、**严禁删行洗掉当日熔断限额**；用 `ensureColumn` 补齐 `audit_logs.profile_id`（加联合索引）与 `creation_versions.origin ('student' | 'teacher_safe_regen' | 'demo')`；`cleanupExpiredSessions()` 补齐过期课堂关联本地上传文件物理删除。
- **涉及文件**：`packages/shared/src/{types,home,guardrails}.ts`、`apps/server/src/db/database.ts`、`apps/server/src/home/{feynman-engine,tool-engine,ws-gateway}.ts`、`apps/server/src/rt-voice/{coordinator,upstream-adapter}.ts`、`apps/server/src/{app,services/storage}.ts`、`apps/web/src/lib/api.ts`。
- **验收标准**：4 道费曼题覆盖正确/无关/诱答/缺标点/切题/重复包用例，0% 误跳、0% 文本或音频泄答；清记忆缓存后当日限额纹丝不动；教师安全重绘绝不计入学生自主改稿率；过期课堂清理后本地关联媒体文件数 = 0。

### `V3-3`（P0/P1）· 声明式跨区高亮与轻矢量板书（`BoardActionLayer`）
- **前置依赖**：`N5, V3-2`
- **核心改动**：
  1. **单一回合协议下发**：在 `CoachTurnEnvelope` 附带精简声明式 `boardCues`（单轮最多 5 项，不拆 3 条竞态消息），4 题维护 `CueMap<1 | 2 | 3>` 锚点表（`[data-cue-span]` ↔ `FeynmanBoardSvg` 步骤节点），自述自由题退化整卡高亮；强制经 `sanitizeBoardCue()` 校验杜绝视觉层泄答（未通关前不亮正确电路、鸡兔数量或相遇点比例）。
  2. **纯 SVG `BoardActionLayer.tsx`（`<15KB`）**：`pointer-events: none` 居于 `GuideOverlay` 下层；280ms 暖黄荧光底纹 + 轻矢量光标；右下角提供零网络「重看本步板书」（显式标 `data-rt-voice-control="true"` 防误触 `HandOff`）；监听 `visualViewport` 与 `prefers-reduced-motion`，390px 窄屏/软键盘弹起自动降级为原位静态描边。
  3. **`CompareCurtain.tsx` 归一化标点与可反驳质检**：标点按原图归一化 `(u, v)` + `object-cover` 公式 `k = max(W/w, H/h)` 投影，感知幕布裁剪遮挡（被遮时提示拉开幕布或切并排）；将标点定位为“待验证线索”，允许孩子点击「这里没错」推翻提示；改稿后支持点击「改到了 / 没改到」闭环验收。
- **涉及文件**：`packages/shared/src/{rt-voice,templates,guardrails}.ts`、`apps/server/src/rt-voice/coordinator.ts`、`apps/server/src/home/feynman-engine.ts`、`apps/web/src/components/{BoardActionLayer,CompareCurtain,FeynmanBoardSvg}.tsx`、`apps/web/src/app/{home,s/[code]}/page.tsx`。
- **验收标准**：1440/1024/390px 横竖屏及不同图片比例下标点对齐无偏移；锁屏/打断/换席/删敏时旧板书 100% 清空；关闭动画模式下全部教学任务可完整通关。

### `V3-4`（P1）· C1 拍前实检修复、非强制护眼节律与合规微标识
- **前置依赖**：`N9`
- **核心改动**：
  1. **修复空白纸假高分与越席漏洞**：重构 `apps/web/src/lib/rt-voice/camera-hub.ts` 评分公式为「亮度 + 有效边缘覆盖率 / 拉普拉斯方差」联合门限（堵住纯灰/纯白空白纸拿 0.45 混过）；明确区分 `faceDetected / noFace / detectorUnavailable`（iPad Safari 无 API 时绝不显示“已通过人脸检测”，走人工裁切+勾选纸面确认）；`coordinator.ts` `handleCaptureUpload` 强制校验 `targetSeatId === session.seatId` 且取消 `qualityScore ?? 0.9` 缺省放行。
  2. **500ms 复用画布软体检 + 淡线放行阀**：预览期每 500ms 复用 `160×120` 离屏 Canvas 评估亮度（`<18` 全黑硬拒、`<45` 偏暗柔提示、`>235` 反光提示）、帧间差分防抖与边缘覆盖率；浅铅笔草图提供「线条较淡，确认使用」二次放行按钮，**绝不落库 `low_light_warn_count` 当护眼统计**；关窗/切页/失焦强制 `releaseAll()` 零活跃轨。
  3. **20-20-20 护眼微休息 & 合规标识**：`/home` 连续前台活跃满 20 分钟弹非强制 20 秒远眺提示卡；`CompareCurtain`、沙箱、大屏展厅与家长长图统一加克制 `内容由 AI 生成 · 人类导演把关` 显式标识。
- **涉及文件**：`apps/web/src/lib/rt-voice/camera-hub.ts`、`apps/server/src/rt-voice/coordinator.ts`、`apps/web/src/components/{RtVoiceControlBar,CompareCurtain,EyeCareBreakModal}.tsx`、`apps/web/src/app/{home,p/[profileId],screen/[session]}/page.tsx`。
- **验收标准**：空白灰/白图拦截率 100%，清晰手绘淡线误卡死率 0%，单帧采样 `<5ms`，关窗后活跃摄像头轨道与定时器数 = 0。

### `V3-5`（P1）· 两档轻分龄与克制创客实绩徽章
- **前置依赖**：`N14, V3-2`
- **核心改动**：
  1. **无损轻分龄（`ageBand: 'senior' | 'junior'`）**：`growth_profiles` 通过 `ensureColumn` 增 `age_band TEXT NOT NULL DEFAULT 'senior'`（保护 8–10 岁 `8429 / SZ-028` 现有体验基线）与 `badges_json TEXT NOT NULL DEFAULT '[]'`；切换 `'junior'` 自动放大引导字号、开启伴读建议、提供 Step 4 半句填空模板，跨 Class/Home 随档案继承，不问生日年龄。
  2. **可选微挑战与证据实绩印章**：`/home` 顶部提供 1–3 枚可隐藏/可换题的 2–5 分钟创客微挑战卡；仅在真实证据成立时幂等授章（`初稿质检官` 排除 `teacher_safe_regen`、`费曼小讲师` 要求独立通关、`连创记录` 按北京时间统计近 7 天不惩罚断签、`独立思考守卫者`），全可隐藏，零货币、零换装、零周榜。
- **涉及文件**：`packages/shared/src/{types,home}.ts`、`apps/server/src/db/database.ts`、`apps/server/src/app.ts`、`apps/web/src/app/{s/[code],home,t/[session]}/page.tsx`。
- **验收标准**：旧 SQLite 无损迁移通过；教师安全重绘不触发质检官徽章；关闭轻激励开关后全部核心创作流程 100% 可用。

### `V3-6`（P1/P2）· 分层家长信任面板、真机兼容与基准封板
- **前置依赖**：`N12, N16, V3-1–V3-5`
- **核心改动**：
  1. **公开画册 vs. PIN 私密家长信任面板**：保持 `/p/[profileId]` 免登录纯净画册 + 15s 私有童声 + 克制徽章，**导出长图剔除私密账单/偷懒数与可检索敏感标识**；新增 `GET /api/home/trust/:code` 复用现有 `ParentAuthTokenStore` 15 分钟 PIN 授权（生产禁演示 PIN、加失败限速），呈现前台活动估时、费用封顶与分类保护汇总（缺记录诚实显示“未统计”）。
  2. **微信真机导出加固 & 全量故障注入回归**：家长长图下载增加失败回退与长按保存预览（覆盖微信 iOS/Android）；在 `apps/server/src/rt-voice/rt-voice.test.ts` 与 `app.test.ts` 补齐**真实回调路径故障注入测试**（非绕过生产回调的直调测试），覆盖锁屏旧回包、双次 PTT、取消清缓冲、费曼四题零泄答、清缓存保限额与 `mock` 零外连。
- **涉及文件**：`apps/server/src/{app,db/database,app.test}.ts`、`apps/server/src/rt-voice/rt-voice.test.ts`、`apps/web/src/app/p/[profileId]/page.tsx`、`apps/web/src/lib/api.ts`。
- **验收标准（Go / No-Go 门禁）**：
  - 全仓 `pnpm --filter @kid-director/shared build && pnpm typecheck && pnpm test && pnpm build` 全绿（新增 `>=18` 项 V3 专项单测，含真实回调故障注入）；
  - `AI_PROVIDER=mock` 零 Key / 零外连全端畅通；
  - HTTPS 暖连接实测（RTT `<=80ms`）：居家创意首音 P50 `<=1.5s`（P95 `<=3.0s`）、Barge-in 停播 P95 `<=250ms`、Tool Preamble `<=500ms`；
  - 1440px / 1024px / 390px 视口与 iPad Safari / 微信真机降级验收全绿，零未审泄图、零费曼泄答、零原音视频流落盘。
