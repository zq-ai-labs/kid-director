# KidDirector 少儿 AI 教学互动系统｜需求与技术架构总体方案（v2.0）

> **版本升级说明（v1.0 → v2.0）**：确立 **「统一核心底座 + 双产品线交互壳」** 长期产品架构——
> - **Product A（`KidDirector Class`）**：面向深圳线下多人公益课/小班与未来进校场景的 **多平板 Web 教室工作台**；
> - **Product B（`KidDirector Home`）**：基于开源 **`qwen-live-harness`（Apache-2.0）** 深度裁剪定制的 **居家 1 对 1 实时音视频创作与费曼伴学端**；
> - 两者共享同一套儿童安全护栏、课程任务 Schema、多厂商模型适配层与 **个人跨期数字成长档案**，实现「线下破冰建信任 → 居家高频留存 → 同一档案长期沉淀」的完整飞轮。
>
> **关联基准**：课程总体设计见 [kids_ai_charity_master_plan.md](../curriculum/master-plan-v1.md) ｜ 多主题 PPT 大纲见 [kids_ai_course_ppt_outline.md](../curriculum/ppt-outline-v1.md) ｜ 高保真视觉原型见 [kid_director_prototype.html](../prototype/index.html)。

---

## 一、战略定位与双产品线飞轮

### 1. 为什么必须采用「双产品线 + 共享底座」？

| 维度 | Product A：`KidDirector Class`（线下多人教室版） | Product B：`KidDirector Home`（居家 1 对 1 伴学版） |
| :--- | :--- | :--- |
| **核心使命** | **破冰获客 + 同伴协作 + 现场信任转化** | **课后高频留存 + 居家防偷懒伴学 + 订阅规模化** |
| **物理与声学环境** | 8–10 名孩子同室，必须防串音、强控场、零安装借用平板 | 单孩在书桌前 1 对 1，**零串音**，天然发挥全双工音视频威力 |
| **交互范式** | 步进画布 + 耳麦按住说话（Push-to-Talk）+ 强制文字核对 + 教师一键锁屏 | 基于 `qwen-live-harness`：摄像头直看纸面草图/作业 + 自然实时对话 + 后台异步造作品 |
| **教学抓手** | 两人轮换（导演 ↔ 质检官）+ 滑动幕布双版对比 + 暗夜美术馆三联发布会 | 费曼反讲不给直接答案 + 日常兴趣微项目 + 实时视觉互动反馈 |
| **长期商业出口** | 线下精品小班 / 进校社团课 / 合作教培机构 SaaS 工作台 | 线下学员家庭伴学工具 / C 端家庭 AI 成长订阅服务 |

### 2. 系统总体架构图（统一底座 + 双交互壳）

```mermaid
flowchart TB
    subgraph ProductA["Product A · KidDirector Class（线下多人教室 Web 三端）"]
        A1["学生沉浸创作端\n(iPad/PC 浏览器 · 零安装)\n步进 4 屏 · 按住说话 · 幕布对比"]
        A2["教师中控指挥台\n(主讲电脑)\n一键锁屏 · 严审拦截 · 助教代打字"]
        A3["教室大屏展厅\n(暗夜美术馆三联画廊)\n破冰找茬 · 可选单路 Live 看草图"]
    end

    subgraph ProductB["Product B · KidDirector Home（居家 1 对 1 伴学端）"]
        B1["儿童实时伴学桌面/平板端\n(基于 qwen-live-harness 定制)\n摄像头识草图 · 全双工费曼对话"]
        B2["家长护栏设置\n时长/费用熔断 · PIN 锁 · 隐私清理"]
    end

    subgraph ParentHub["统一成果交付端（微信免登录 H5）"]
        P1["个人 AI 创造者成长档案\n(草图↔初稿↔终版滑动对比 · 童声 · 教室+居家双轨作品时间线)"]
    end

    subgraph Core["Shared Core Engine（共享核心中台）"]
        C1["教学状态机 & 任务模板 Schema\n(S春节 / A想象 / B故事 / C发明 / D海报 / E小网页)"]
        C2["3 层儿童安全与教育护栏\n(禁闲聊 · 费曼反偷懒 · 正向视觉约束 · 内容审核)"]
        C3["多厂商模型适配层\n(常规低成本通道: 百炼/火山/DeepSeek)\n(Live 实时通道: Qwen Omni Realtime)"]
        C4["统一成长档案 & 轻量记忆库\n(匿名 growth_profile_id · 版本演化树 · jieba 兴趣记忆)"]
    end

    ProductA <-->|WebSocket + REST| C1
    ProductB <-->|安全白名单工具 + WS| C1
    C1 --> C2 --> C3
    C1 --> C4 --> P1
```

---

## 二、Product A（线下多人教室三端）产品需求与已定型视觉规范

Product A 的核心目标是**彻底解决通用聊天软件（豆包/GPT）进少儿课堂的 6 大翻车痛点**（聊偏、儿童语音误发、版本难对比、安全不可控、账号注册违规、作品散落难沉淀）。

> **视觉设计基线（已在 [kid_director_prototype.html](../prototype/index.html) v2.0 确立）**：
> - 全面摒弃低幼 Emoji 与高饱和五颜六色卡片堆砌，采用**统一线宽线性矢量图标 + 温润中性画布 + 单一暖陶橙焦点色（`#E06D3B`）**；
> - 真实画作与草图占据 65%+ 视觉重心，四端各自拥有独立且高度专业的产品气质。

### 1. 学生沉浸创作端（Apple iPadOS 画室风）
严格遵循**「每屏只做一个决定」**，浏览器打开输入 4 位教室码即可匿名入座（如 `02组 · 闪电猫 & 火箭熊`）：
- **顶栏极简控制**：4 步圆点指示（`01 手绘草图` — `02 语音确认` — `03 对比打磨` — `04 复盘发布`）+ 导演/质检官一键互换胶囊 + 剩余配额。
- **Step 1（纸面草图录入）**：展示本场任务卡 3 要素，调用平板摄像头拍下纸面手绘草图，作为后续抓错对比基准。
- **Step 2（语音表达 + 双人确认门控）**：
  - 居中呼吸光晕录音圆盘（耳麦 + Push-to-Talk，支持多次分段补充防截断）+ 4 枚低龄友好灵感词块；
  - 语音识别后过一次轻量「儿童口语同音纠偏」（保留原意、不替孩子脑补，仅清晰标注修正处，如 `星师→醒狮`）；
  - **强制核对门控**：大字回显 +「读给我听」语音播报（可复用 `notification-speech`）+ 触屏微调 +「请助教帮打字」通道，必须孩子主动点击确认才生成。
- **Step 3（对比打磨核心画布）**：
  - **支持双视图切换**：默认**「全幅滑动幕布对比」**（拖拽中间手柄把 V1 初稿或草图丝滑拉开成 V2 终版），支持切换**「左右并排对照」**；
  - **版本时间轴**：随时可退回 `V1` / `V2` 任意历史版本；支持开关极简毛玻璃质检标点；
  - **底部悬浮 iPadOS 创作 Dock + 思考向导**：若检测到“不好看/改好看点”等笼统指令，拒绝盲目重绘，浮出苏格拉底引导气泡启发孩子说出**「保留 + 位置 + 替换」**的具体意见；达到最少修改次数（默认 ≥1 次）解锁定稿；
  - **模块 E（高年级造互动小网页）适配**：同一框架无缝切换，右侧画布渲染**独立 `iframe` 安全沙箱**，孩子可直接试玩自己说出来的小游戏/科普网页并语音迭代功能。
- **Step 4（三问复盘 & 15 秒童声宣言）**：填写/口述「我的原始想法 / AI 帮了什么 / 我抓到了什么错与修改」，录制 15 秒原声讲解，一键提交至大屏发布会。

### 2. 教师中控指挥台（Linear 级导演监视器）
- **课前一键建课**：从模板库选择 `S/A/B/C/D/E` 主题、设置席位数与单人配额（默认 6 次防刷爆费用）、选择安全审核模式（自动巡检 vs 严审先审后显）。
- **课中全局熔断**：
  - **一键冻结全场平板**：所有学生屏瞬间切为「请抬头看教室大屏」锁屏遮罩，彻底解决讲解时孩子低头玩平板的控场难题；
  - **全场角色互换广播**：一键向 4–5 台平板推送导演 ↔ 质检官切换提示；
  - **扁平 4 项实时验收指标条**：实时跟踪「≥1 次有效修改人数占比（目标 ≥85%）」「语音首轮通过率」「安全拦截数」「本场 API 实时成本」。
- **单组监视器与干预**：全画幅作品缩略流，直接处理异常图「拦截并安全重绘」以及响应某组「助教远程代打字并推送到该生屏幕核对」。

### 3. 教室大屏展厅（暗夜美术馆画廊风）
- **破冰示范模式（AI 翻车找茬）**：隐藏/一键揭晓预设翻车图的 3 处毛玻璃标点，瞬间立住“AI 会一本正经胡说，人类要敢说不”的第一认知。
- **作品进化三联展**：深邃黑曜石画展底色 + 聚光灯三联装裱（`01 纸面草图` → `02 AI 初稿挑错` → `03 小导演终稿 V2`）+ 杂志级底部三栏复盘手记 + 童声播放 + 同伴金点子贴纸实时计数 + 荣誉徽章颁发。
- **可选高光彩蛋（单路 Qwen Live 摄像头识草图）**：只在主讲电脑开 1 路实时多模态连接（零多人串音），让孩子把纸面草图举到主讲摄像头前与 AI 实时语音对话，作为深圳家长观摩环节的压轴亮点。

### 4. 统一家长微信 H5 作品集（艺术画册风）
- 零注册、全程匿名代号（无真名、无学校、无正脸），微信扫码即开；
- 顶部高定画册抬头 + 可左右拖拽的「初稿/草图 ↔ 终版」真实对比幕布 + 13 秒童声播放器 + 老师正向观察评语 + **持续生长的个人作品时间线（同时汇集线下教室课与未来居家作品）** + 一键保存朋友圈精装长图。

---

## 三、Product B（居家 1 对 1 伴学端）与 `qwen-live-harness` 深度集成方案

基于对开源项目 `qwen-live-harness v1.0.0`（Apache-2.0，Node.js Daemon + Electron macOS Host + DashScope `Qwen Omni Realtime` + ACP 后台委派）的源码结构评估，确立以下 **“分拆复用 + 安全魔改”** 工程规范：

### 1. 源码级模块复用清单（Stage 1 即可部分受益，Stage 2 全面激活）

| `qwen-live-harness` 开源模块 | 原生能力 | 在 KidDirector 中的具体落位 |
| :--- | :--- | :--- |
| `dist/realtime/realtime-session.js` & `recovering-session.js` | 断线自动重连的 DashScope Qwen Omni Realtime WebSocket 客户端 | 接入 Core Engine 作为 **Live 实时通道适配器**，支撑教室大屏单路看草图 & Product B 居家实时对话 |
| `dist/realtime/notification-speech.js` | **有界一次性安全语音合成**（无工具调用、完整生成且无协议错误才播报） | 复用于 Product A 学生端**「读给我听」**文字核对播报与**「思考向导温柔语音提醒」** |
| `dist/adaptor/` + `Tool Preamble` 异步委派机制 | 前台快脑 0.5 秒说一句自然口语安抚，后台慢脑凭 `jobRef` 异步执行耗时任务并流式回报 | 支撑 **模块 E（语音造/改互动小网页）** 及 Product B 居家异步出图/做绘本，彻底消灭儿童等待焦躁 |
| `dist/memory/`（含 `@node-rs/jieba`） | 本地中文分词轻量长期记忆检索 | 支撑跨期成长档案的**孩子兴趣偏好记忆**（如记住“闪电猫喜欢醒狮和恐龙”） |

### 2. Product B 居家版必须执行的 5 项硬安全裁剪（红线！）

由于 `qwen-live-harness` 原生面向成年开发者（默认挂接本地 Shell/编程 CLI 且 Prompt 为成人好友人设），改造为少儿居家版时**必须执行以下 5 项硬隔离**：

1. **彻底重写系统指令**：移除 `PERSONAL_ASSISTANT_INSTRUCTIONS`，替换为 **KidDirector 少儿费曼导师指令**——核心铁律：**禁止直接替孩子写作文/报作业答案**，强制采用“肯定想法 → 提出启发问题 → 引导孩子自己复述或挑错”的费曼闭环。
2. **清空高危本地执行工具**：100% 禁用本地 Shell、文件读写、系统操控、第三方编程 CLI 代理等 ACP 危险能力，防止儿童语音误触发删除或越权操作。
3. **白名单受控工具面（仅开放 4 个创作工具）**：
   - `create_or_revise_artwork`（受儿童安全 Prompt 包装的生图与连续改图）
   - `generate_sandbox_webapp`（仅输出纯静态 HTML/JS 并在隔离沙箱试玩）
   - `feynman_quiz_board`（白板涂鸦/分步追问卡，不直接给终极答案）
   - `publish_to_growth_archive`（经孩子三问复盘后写入统一成长档案）
4. **物理级隐私与时长护栏**：摄像头/麦克风开启时界面常驻醒目采集中指示灯；配置**家长 PIN 码**控制每日使用时长上限（如 30 分钟/天）与每日调用费用上限。
5. **音视频不落盘原则**：实时音视频流仅内存转发给模型，不永久存留家庭原始视频画面；云端/本地仅保存经孩子确认的作品图与文字复盘，且支持家长一键清空。

---

## 四、技术架构、模型适配层与工程攻关

### 1. 推荐技术栈（1 人 + AI 极速研发、双模部署）
- **统一 Web 前端（Product A 三端 + 家长 H5）**：**Next.js (App Router) + React + TypeScript + Tailwind CSS**（一套代码按路由隔离：`/s/[code]` 学生端、`/t/[session]` 教师端、`/screen/[session]` 大屏端、`/p/[profileId]` 家长成长档案）。
- **共享核心后端（Core Engine）**：**Python 3.12 + FastAPI + WebSocket**（或 TypeScript Node 22+ 统一栈，若希望直接 `import` `qwen-live-harness` 的 ESM 模块，**Node 22+ / TypeScript (Fastify/Hono + Next.js Monorepo)** 会让共享 `realtime-session`、`notification-speech`、`memory` 达到零跨语言胶水成本！——*建议在启动前确认偏好 Python 还是全栈 TypeScript*）。
- **数据存储**：MVP 阶段使用 **SQLite（零运维单文件）+ 对象存储（本地静态目录 / 阿里云 OSS）**，后续平滑切 PostgreSQL。
- **双模部署**：
  - **教室局域网模式（最稳）**：主讲 Mac 笔记本直接运行后端，教室 4–5 台平板连同一 Wi-Fi 直连主讲电脑局域网 IP（防公网波动），只由主讲电脑统一通过外网/5G 热点调云端模型 API；课后一键同步作品集到公网 OSS 供深圳家长微信扫码。
  - **华南云服务器模式（阿里云/腾讯云深圳节点）**：Docker Compose 一键部署，方便跨场地与课后随时回看。

### 2. 双通道多厂商模型适配层（绝不绑定单一厂商）

| 通道类型 | 能力域 | 推荐主选（国内直连稳定） | 备选 / 扩展 |
| :--- | :--- | :--- | :--- |
| **常规低成本通道**（Product A 4–5 组主力） | 儿童语音识别 ASR | 阿里云百炼 Paraformer / 火山引擎流式 ASR | 科大讯飞儿童语音 / 浏览器降级 |
| | 纠偏与思考向导 LLM | 通义千问 Qwen / DeepSeek（低延迟低成本） | 豆包 / Gemini |
| | 文生图 & 连续改图 | 即梦 / 豆包 Seedream / 通义万相（支持图生图保持主体连续） | Gemini Nano Banana |
| | 核对朗读 TTS | 百炼 CosyVoice / 火山童声 / `notification-speech` | 系统原生 Web Speech 兜底 |
| **Live 实时通道**（大屏彩蛋 & Product B 主力） | 实时语音 + 视觉识图 | DashScope `Qwen Omni Realtime`（复用 `qwen-live-harness` 协议模块） | Gemini Live API（海外备选） |

### 3. 教室多人串音与儿童安全 3 层护栏
- **声学防串音组合拳**：廉价有线指向耳麦（20–30 元/副，嘴边拾音）+ 4 组桌椅四角分散（间距 ≥ 2 米）+ Web Audio 降噪约束 + **Push-to-Talk 分段追加** + 助教远程代打字兜底。
- **3 层内容安全护栏**：
  - **L1 输入门控**：禁自由闲聊，强制绑定当前步骤与配额；敏感词与诱导词前置拦截。
  - **L2 Prompt 教育与安全包装**：自动注入儿童正向绘本/3D 风格与安全负向约束；思考向导硬约束禁止直接给答案。
  - **L3 输出审校与老师熔断**：云端内容安全 API 审核 + 教师端实时缩略巡检/一键撤回/严审先审后显 + 临时对话数据 **T+7 天自动清理**。

---

## 五、统一核心数据模型（Class + Home 一次建表打通）

| 核心表 | 关键字段 | 跨产品线复用意图 |
| :--- | :--- | :--- |
| `growth_profiles` | `id`, `anon_code (如 SZ-028)`, `nickname (如闪电猫)`, `parent_passcode_hash`, `interest_memory_json`, `created_at` | **核心资产表**：用匿名档案 ID 把同一孩子在**线下教室（Product A）**和**居家伴学（Product B）**的全部作品串成一条长期成长时间线 |
| `course_templates` | `id`, `code (S/A/B/C/D/E)`, `title`, `mode (image/comic/webapp)`, `guide_chips_json`, `system_guardrail`, `min_revisions` | 主题完全配置化，线下课和居家创作共用同一套模板库 |
| `class_sessions` | `id`, `join_code (4位)`, `template_id`, `status (waiting/active/paused/showcase/ended)`, `safe_mode`, `max_quota`, `expire_at` | 管理 Product A 每场线下课的生命周期、锁屏状态与 T+7 清理计划 |
| `student_seats` | `id`, `session_id`, `group_no`, `growth_profile_id`, `current_role (director/inspector)` | 将当场教室匿名席位绑定到长期成长档案 |
| `creations` & `creation_versions` | `creation_id`, `growth_profile_id`, `source_product (class/home)`, `sketch_url`, `version_no`, `raw_asr`, `confirmed_text`, `critique_reason`, `output_url / html_code`, `audit_status`, `is_final` | 记录完整 `草图 → V1 → V2 → 终版` 演化树与每次抓错修改理由 |
| `reflections` | `creation_id`, `idea_text`, `ai_help_text`, `my_change_text`, `voice_audio_url`, `stickers_count`, `teacher_badge`, `teacher_comment` | 沉淀三问复盘、童声与正向评语，直接渲染家长微信 H5 画册 |
| `home_live_sessions` *(Stage 2)* | `id`, `growth_profile_id`, `duration_sec`, `daily_cost_cents`, `summary_notes`, `created_at` | 管理 Product B 居家实时通话时长熔断、费用封顶与轻量摘要（不存原始音视频） |

---

## 六、分阶段实施路线图（设计一次到位，开发严格分步）

```mermaid
flowchart LR
    S1["Stage 1 · 2 周\nProduct A 教室 MVP 上线\n共享底座 + 4 端 Web + 常规通道\n+ 大屏单路 Qwen Live 彩蛋"] --> S2["Stage 2 · 第 3-5 周\nProduct B 居家内测版\n基于 qwen-live-harness 安全魔改\n邀首场 5-10 组深圳家庭内测"]
    S2 --> S3["Stage 3 · 后续扩展\n多模态完善（模块 B 三格故事 / E 网页）\n接入费曼知识地图 / OpenMAIC 伴学\n支持进校与机构轻量多租户"]
```

### Stage 1 严控范围（全力保障首场深圳公益课落地）
- **✅ Stage 1 必做**：
  1. 共享核心底座（统一库表、3 层安全护栏、多模型适配层、S/A/C/D 图片模板 + 模块 E 网页沙箱基础框架）；
  2. Product A 完整四端 Web（完全对齐 v2.0 原型视觉：学生步进 4 屏与滑动幕布、教师一键锁屏/严审/代打字、暗夜美术馆大屏三联展、家长微信 H5 作品集）；
  3. 常规低成本语音+改图通道跑通（支持 Mock 离线演示模式 + 真实百炼/火山 API 切换）；
  4. 大屏端预留 1 个单路 `Qwen Omni Realtime` 摄像头看草图彩蛋入口。
- **❌ Stage 1 坚决延后至 Stage 2**：
  - 打包分发 Product B 居家客户端（Electron/桌面安装器）、微信支付/订阅商城、多机构多教师复杂后台。

---

## 七、已锁定的 Stage 1 工程技术决策

1. **后端语言栈**：采用 **全栈 TypeScript Monorepo**（`Next.js + Hono / Node 22+` + `pnpm workspace`），与 `qwen-live-harness`（Node 22 ESM）同语言同运行时，最大化复用实时通信与记忆模块。
2. **Stage 1 默认主模型渠道**：**阿里云百炼（DashScope）单 Key 一站式**（Paraformer ASR + Qwen + 万相 + CosyVoice + Qwen Omni Realtime），同时默认内置 0 费用 `mock` 离线演示适配器。
3. **代码仓库落位**：公开开源仓库 `zq-ai-labs/kid-director`（Apache-2.0 License）。
