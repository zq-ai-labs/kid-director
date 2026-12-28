# KidDirector 跨夜迭代接力日志（2026-12-26 20:15 — 2026-12-27 12:00）

> 本文件由定时任务每半小时自动更新，作为每一轮迭代的进度接力账本与可验证交付记录。

## 初始基线（2026-12-26 19:26 +08:00）

- **基线 Commit**：`8091165`（已推送至 `origin/main`）
- **火山云部署基线**：`118.145.114.8`（`volc-gw-114.8`）
  - `systemd` 服务：`kid-director-server` / `kid-director-web` / `kid-director-gateway` 全部 `active`
  - 大模型通道：`sub2api` 专用账号 `kiddirector@sub2api.local` → `topenrouter` → `deepseek-v4.1-flash-1017`
  - 多端口隔离网关：`:80` 主隔离入口 + `:3100–:3105` 6 模块 403 物理隔离端口
- **当前待启动里程碑**：**M1.1**（账号与认证体系深度架构设计 — 仅设计不开发）

---

## 迭代执行记录

（每轮完成后按倒序或时间顺序追加 `### [YYYY-MM-DD HH:MM] 轮次 #N — <里程碑编号与标题>`）

### [2026-12-27 06:58] 轮次 #1（试跑验收）— M1.1 账号与认证体系深度架构设计（仅设计不开发）

- **执行性质**：定时任务首次试跑与权限核验（纯架构设计，严格遵守不开发登录代码红线，未改动运行时代码与火山云 `.env`）
- **核心产出**：
  - 新增架构设计文档 `docs/architecture/account-system-design-v1.md`（约 260 行完整架构设计稿）
  - 调研并横向对比了主流开源认证体系 **Better Auth（MIT）**、**Logto（MPL-2.0）** 与 **Casdoor（Apache-2.0）**，提出「近期同构 Better Auth 插件化底座 + 远期标准 OIDC 无缝对接 Casdoor/Logto」的渐进式选型
  - 完整设计 3 种登录方式及 Mermaid 时序图：**微信扫码登录**（开放平台 & 服务号带参二维码双模式 + UnionID 统一锚点）、**绑定电脑微信直接点击一键登录**（合规三路线：首次扫码可信设备+WebAuthn Passkey 一键卡片、电脑微信内点击确认回填 Chrome、企业微信桌面端联动）、**传统账号密码登录**（Argon2id/scrypt + 限流 + 多凭据合并）
  - 明确儿童零隐私匿名代号边界、6 端口隔离（`:3100–:3105`）SSO 与大屏 RFC 8628 设备配对方案、完整 ER 数据库 Schema、API 契约与 STRIDE 安全威胁建模
- **环境巡检**：火山云 `http://118.145.114.8/api/health` 正常在线（`provider=sub2api`, `llmModel=deepseek-v4.1-flash-1017`）
- **下一轮建议**：推进 **M2.1**（语音预留界面与双通道顺滑交互升级）与 **M2.2**（管理台能力通道就绪面板），随后依次推进 **M3–M9**（注意：当前时间距 12:00 剩余约 10 轮，每轮高效聚焦 1 个完整全栈闭环）。

### [2026-12-28 10:25] 轮次 #2 — M2（全端语音预留态 + 管理台能力面板）& M3.1/M3.2（DeepSeek 灵感/改稿向导 + 在线手绘画板）

- **改动概要**：
  - **语音能力预留升级（M2）**：`/api/health` 新增 `capabilities`（`llm`、`speechAsr`、`speechTts`、`realtimeVoice`）就绪元数据；`VoiceDictationDisc`、学生端 Step 2/3、居家端 `/home` 统一升级为诚实温和的「语音接口已预留 · 文本/灵感直出」双态交互，完整保留语音 UI 与契约且零报错；管理台 `/admin` 新增 3 栏「系统能力通道就绪矩阵」。
  - **DeepSeek V4.1 学生端智能化（M3.1）**：后端新增 `POST /api/ai/inspiration`（AI 灵感小灯塔：围绕主题给 3 个提问式创意细节维度，只启发不代劳）与 `POST /api/ai/critique-helper`（批判性改稿句式帮手：结合当前画面与笼统吐槽生成 3 条「保留+位置+替换」示范句式），双接口均过 L1 儿童安全护栏并由 `Sub2ApiModelAdapter` 接入 `deepseek-v4.1-flash-1017`。
  - **在线手绘草图画板（M3.2）**：新建 `apps/web/src/components/SketchPad.tsx`（Pointer Events 触屏/鼠标涂鸦、5 色画笔、3 档粗细、橡皮擦、撤销、清空、一键保存为纸面草图），学生端 Step 1 支持「拍照 / 传草图」与「在线画草图」自由切换。
- **验证结果**：`pnpm typecheck && pnpm test`（8/8 通过）`&& pnpm build` 全绿，推送至 `origin/main` 并同步热部署验证火山云生产服务。
- **下一轮建议**：推进 **M4（教师中控台 AI 学情洞察与高效控场升级）** 与 **M5（教室大屏展厅演播快捷键与 AI 彩蛋视角增强）**。

### [2026-12-28 10:33] 轮次 #3 — M4 教师中控指挥台智能化与高效控场升级

- **改动概要**：
  - **DeepSeek V4.1 AI 课中教学洞察**：新增后端 `POST /api/sessions/:idOrCode/ai-insights`（全脱敏匿名学情分析，走 `Sub2ApiModelAdapter` 实时调用 `deepseek-v4.1-flash-1017`），在教师中控台一键展示全班节奏总评、优先巡场 1–2 个小组与干预动作、主讲口播参考话术（支持一键复制）与推荐大屏示范小组。
  - **高效率课中控场 UI**：新增全班 4 步进度漏斗条（草图/核对/改稿/复盘人数与进度可视化）、紧急待办智能置顶排序（`待严审 > 助教代打字 > 创作中 > 已定稿`）与分组状态筛选胶囊、助教代打字 3 枚高频一键快捷短语胶囊，以及二维码弹窗内「一键复制本场全套分发链接包」。
  - **修复多端口投屏隔离缺陷**：点击「投至大屏」改为实时 WS 推送并高亮「大屏展示中」而不强跳走教师中控台，另提供「独立窗口开大屏」（自动适配 `:3103` 独立端口与 80 路径），彻底杜绝 `:3102` 触发跨端口 403。
- **验证结果**：`pnpm typecheck && pnpm test`（8/8 通过，覆盖 `/api/sessions/8429/ai-insights`）`&& pnpm build` 全绿，推送至 `origin/main` 并同步热部署验证火山云线上环境。
- **下一轮建议**：推进 **M5（教室大屏展厅演播快捷键、自动轮播与 AI 彩蛋多视角点评）**。

### [2026-12-28 11:05] 轮次 #4 — M5 教室大屏展厅演播级体验升级

- **改动概要**：
  - **演播级键盘遥控 & 自动轮播**：[screen/[session]/page.tsx](apps/web/src/app/screen/[session]/page.tsx) 新增键盘快捷键（`←/→` 切换小组、`Space` 开启/暂停每 8 秒美术馆自动轮播、`1/2/3` 切换三联展/破冰找茬/AI 彩蛋、`B` 开关翻车标点、`Q` 开关家长画册码、`F` 全屏沉浸），输入框聚焦时自动忽略不误触；顶栏增加轮播/全屏/快捷键提示控件，底部增加可折叠快捷键条。
  - **AI 现场彩蛋多视角点评 & 语音预留态**：新增「夸夸创意构图 / 追问故事彩蛋 / 防翻车小挑战」3 枚一键视角点评胶囊，实时调用 `deepseek-v4.1-flash-1017` 生成展厅大字点评与反问；修正 `sub2api` 通道标签误显为 Mock 的显示问题，并清晰标注「单路语音通道已预留」。
- **验证结果**：`pnpm typecheck && pnpm test`（8/8 通过）`&& pnpm build` 全绿，推送至 `origin/main` 并同步热部署验证火山云 `:3103` 教室大屏。
- **下一轮建议**：推进 **M6（管理台 `:3100` 汇总运营指标驾驶舱、一键复制课堂分发包与课堂复制/重置便捷操作）**。

### [2026-12-28 11:42] 轮次 #5 — M6 系统管理台运维驾驶舱与课堂调度升级

- **改动概要**：
  - **全局运营汇总与安全归档接口**：在 `packages/shared/src/types.ts`、`apps/server/src/db/database.ts` 与 `apps/server/src/app.ts` 新增 `GET /api/admin/summary`（活跃/累计课堂、匿名席位/成长档案、累计创作版本/同音纠偏、护栏拦截次数、估算费用及近期脱敏审计事件）及 `DELETE /api/sessions/:id`（安全清理测试课堂，内置硬保护禁止删除默认演示课堂 `sess_demo`）。
  - **管理台运维体验升级**：[admin/page.tsx](apps/web/src/app/admin/page.tsx) 顶部新增 4 格全局运营指标驾驶舱条、一键刷新与「还原 8429 演示场」按钮；活跃课堂卡片新增「一键复制本场全套分发清单」「复用模板配置开新课」与「归档清理测试课」；底部新增近期脱敏安全审计动态面板。
- **验证结果**：`pnpm --filter @kid-director/shared build && pnpm typecheck && pnpm test`（8/8 通过，覆盖汇总统计与演示课防误删保护）`&& pnpm build` 全绿，推送至 `origin/main` 并热部署验收火山云 `:3100` 管理台。
- **下一轮建议**：推进 **M7（家长端 AI 成长评语摘要 + 可打印成长纪念卡 & 居家端费曼多题库与正向记忆胶囊管理）**。

### [2026-12-28 11:46] 轮次 #6 — M7（家长端 & 居家端智能化升级）& M8（SQLite WAL 索引与安全单测加固）& M9（终期全端验收）

- **改动概要**：
  - **家长成长档案智能化（M7.1）**：新增 `POST /api/profiles/:codeOrId/ai-growth-summary`（DeepSeek V4.1 基于孩子教室+居家全量作品迭代记录生成温暖成长观察、3 枚核心优势标签与今晚 5 分钟亲子对话建议），前端 [p/[profileId]/page.tsx](apps/web/src/app/p/[profileId]/page.tsx) 接入「AI 生成成长观察」卡片与 `@media print` 优雅「打印 / 存 PDF 卡」。
  - **居家伴学端多学科费曼题库与记忆管理（M7.2）**：[feynman-engine.ts](apps/server/src/home/feynman-engine.ts) 升级支持 4 道小学跨学科费曼题库（数学行程相遇 / 数学鸡兔同笼 / 科学串联与并联 / 语文春风又绿），通过 `/ws/home` 毫秒级切换；前端 [home/page.tsx](apps/web/src/app/home/page.tsx) 增加跨学科题库切换胶囊与正向兴趣记忆新增/删除管理条。
  - **全栈性能与安全加固（M8）**：SQLite 启用 `WAL + synchronous=NORMAL + busy_timeout=5000` 并新增 6 个高频并发索引；`PUT /api/profiles/:codeOrId/memory` 增加 L1 内容安全与手机号隐私拦截；`evaluateFeynmanGuardrail` 增强泛化反偷懒正则；自动化测试扩展至 **9/9 全通过**。
  - **终期总结与上线（M9）**：产出终期交付报告 `docs/roadmap/overnight-sprint-summary.md`，推送 `origin/main` 并完成火山云热部署与 6 大独立端口全端回归验收。
- **状态**：M1–M9 全部里程碑圆满闭环！
