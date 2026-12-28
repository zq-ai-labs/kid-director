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
