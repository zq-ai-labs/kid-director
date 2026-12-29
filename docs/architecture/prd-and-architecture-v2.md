# KidDirector 少儿 AI 教学互动系统｜需求与技术架构总体方案（v2.1）

> **版本升级说明**：
> - **v1.0 → v2.0**：确立 **「统一核心底座 + 双产品线交互壳」** 长期架构（`Product A: KidDirector Class` 线下多人教室 Web 三端 + `Product B: KidDirector Home` 居家 1 对 1 实时伴学端 + 统一匿名成长档案）；
> - **v2.0 → v2.1（2026-12-29，经三模型深度交叉评审定稿）**：基于步步高学习机 S10 Air 线下实测调研（[参考图库](../../research/20261229-bbg/reference-screens/INDEX.md)），在严守创造力基因与 5 条儿童安全红线前提下，正式融入**跨区声明式视觉板书联动、零误导正交声学与双层控制词拦截、语音+快捷胶囊双轨输入、先扬后抑正向纠错、费曼真·零泄答受控播报、纯 Web C1 拍前软质检、两档轻分龄与公开/私密分层家长信任面板**；同时修正与代码现状对齐的两项交互基线（Step 3/家长端默认左右并排对照；教室双麦全局互斥收口）。具体研发排期见 [kid-director-v3-fusion-plan.md](../roadmap/kid-director-v3-fusion-plan.md)。
>
> **关联基准**：课程总体设计见 [kids_ai_charity_master_plan.md](../curriculum/master-plan-v1.md) ｜ 多主题 PPT 大纲见 [kids_ai_course_ppt_outline.md](../curriculum/ppt-outline-v1.md) ｜ 高保真视觉原型见 [kid_director_prototype.html](../prototype/index.html) ｜ V2 跨夜基线计划见 [overnight-sprint-v2-plan.md](../roadmap/overnight-sprint-v2-plan.md) ｜ V3 融合改造计划见 [kid-director-v3-fusion-plan.md](../roadmap/kid-director-v3-fusion-plan.md)。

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

> **视觉设计基线（v2.2 绘本轻游戏化升级 · Game-Craft UI）**：
> - 吸收步步高学习机经线下实测验证的“游戏化吸引力与低门槛亲和力”，面向儿童的界面全面升级为 **柔和光感绘本天空渐变画布 + 立体圆润卡片（`.game-card`）+ 3D 果冻按压按钮（`.btn-game-*`）+ 专属 3D 皮克斯风伴学 IP「闪电猫小导演」（迎宾 / 侧耳倾听 / 欢呼庆祝三态联动）+ 4 关闯关路线图 + 浮空微挑战能量球 + 弹跳鼓励贴纸**；
> - 严守克制底线：禁止堆砌杂乱系统原生 Emoji、禁止氪金盲盒/换装商城/排行榜，作品与画布始终保持 60%+ 视觉重心，教师中控台保持高可读效率仪表盘气质。

### 1. 学生沉浸创作端（Apple iPadOS 画室风）
严格遵循**「每屏只做一个决定」**，浏览器打开输入 4 位教室码即可匿名入座（如 `02组 · 闪电猫 & 火箭熊`）：
- **顶栏极简控制**：4 步圆点指示（`01 手绘草图` — `02 语音确认` — `03 对比打磨` — `04 复盘发布`）+ 导演/质检官一键互换胶囊 + 剩余配额。
- **Step 1（纸面草图录入）**：展示本场任务卡 3 要素，调用平板摄像头（或局域网 HTTP 下原生 `<input type="file" capture="environment">`）拍下纸面手绘草图，经端侧轻量画质与防人脸体检、Canvas 剥离 EXIF 后作为后续抓错对比基准。
- **Step 2（语音表达 + 双人确认门控）**：
  - 居中呼吸光晕录音圆盘（耳麦 + Push-to-Talk，支持多次分段补充防截断，并与顶部 `RtVoiceControlBar` 共享**前端全局麦克风互斥锁**避免 iPadOS Safari 双抢麦）+ 4 枚低龄友好灵感词块；
  - 语音识别后过一次轻量「儿童口语同音纠偏」（保留原意、不替孩子脑补，仅清晰标注修正处，如 `星师→醒狮`，并支持一键还原原文）；
  - **强制核对门控**：大字回显 +「读给我听」语音播报（可复用 `notification-speech`）+ 触屏微调 +「请助教帮打字」通道，必须孩子主动点击确认才生成；所有快捷胶囊在教室端**仅填入草稿框供核对，绝不绕过核对直接扣配额生图**。
- **Step 3（对比打磨核心画布）**：
  - **支持双视图切换**：默认**「左右并排对照」**（附 `changeNote` 改动说明横幅，初稿态直观对比草图与 V1），一键可切**「全幅滑动幕布对比」**；画布角落常驻极简合规微签 `内容由 AI 生成 · 人类导演把关`；
  - **版本时间轴与可反驳质检标点**：随时可退回 `V1` / `V2` 任意历史版本；标点按原图归一化坐标 `(u, v)` 投影（适配不同平板比例与幕布遮挡提示），且定位为**“待验证线索”**——允许孩子点击「这里没错」推翻提示，强化独立批判判断；改稿后可选择「改到了 / 没改到」完成闭环验收；
  - **底部悬浮 iPadOS 创作 Dock + 先扬后抑思考向导**：若检测到“不好看/改好看点”等笼统指令，拒绝盲目重绘且不扣配额，统一返回 `CoachTurnEnvelope`（先 `<250ms` 肯定尝试 → 仅抛 1 条最小微提示 + 2–3 枚仅填草稿的破冰胶囊，启发说出**「保留 + 位置 + 替换」**）；仅学生本人提交并获批的有效改稿计入改稿目标（严格排除教师安全重绘 `origin = 'teacher_safe_regen'`）；
  - **模块 E（高年级造互动小网页）适配**：同一框架无缝切换，右侧画布渲染**独立 `iframe` 安全沙箱**（禁用同源权限与外联 CSP），孩子可直接试玩自己说出来的小游戏/科普网页并语音迭代功能；跨区引导仅指向沙箱外框，不穿透控制内部页面。
- **Step 4（三问复盘 & 15 秒童声宣言）**：填写/口述「我的原始想法 / AI 帮了什么 / 我抓到了什么错与修改」（`junior` 档提供半句填空辅助），主动录制 **15 秒作品童声宣言**（作为家长分享头号情感锚点，严格走 `/uploads/*` `private, no-store` 私有流式访问 + 过期课堂 T+7 物理文件联删 + 可选静音开关），一键提交至大屏发布会。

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

### 4. 统一家长微信 H5 作品集（艺术画册风 + 公开/私密隐私分层）
- **公开画册层（零注册扫码即看，适合朋友圈转发）**：
  - 全程匿名代号（无真名、无学校、无正脸），手机端清爽全宽布局、桌面端高定展示框；
  - 顶部高定画册抬头 + 默认「左右并排对照」（可切滑动幕布）的获批作品演化 + 15 秒私有童声播放器（切换作品自动重置音轨防串音）+ 老师正向观察评语 + 基于真实创作证据的克制荣誉印章 + **持续生长的个人作品时间线（同时汇集线下教室课与居家作品）** + 一键保存朋友圈精装长图（长图标注 AI 辅助生成标识，**严禁暴露偷懒拦截次数、家庭费用或可用于反向检索私密账单的敏感信息**）。
- **私密家长信任面板（复用既有 15 分钟 PIN 授权 `ParentAuthTokenStore`）**：
  - 仅家长输入档案 PIN 后解锁查看，直击家庭核心关切：① 本产品前台活动估时（单源心跳租约，绝不虚报为硬件视力监测）与 20-20-20 护眼休息提示记录；② 今日费用估算与每日封顶进度（清除记忆缓存绝不重置当日熔断限额）；③ 安全护栏分类汇总（费曼反偷懒引导、Shell/文件 100% 物理隔离、0 广告 0 第三方游戏、实时音视频零落盘承诺）；④ 一键切换孩子认知脚手架档位（`senior` / `junior`）。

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
5. **音视频不落盘原则**：Home 端实时音视频流仅内存转发给模型，不永久存留家庭原始音视频画面（与 Step 4 孩子主动录制的 15 秒私有作品复盘宣言区分边界：后者走 `private, no-store` 且随 T+7 课堂清理物理删除）；云端/本地仅保存经孩子确认的作品图与文字复盘，且支持家长一键清空记忆（且清理记忆**绝不重置当日时长/费用熔断账本**）。

### 3. 竞品实测融合升级契约（v2.1 吸收步步高 S10 Air 精华与红线裁决）

基于深圳罗湖线下步步高 S10 Air 深度体验与三模型匿名交叉评审，确立 **「吸收视听空间锚定、防冷场脚手架、先扬后抑纠偏与家长可核实信任，坚决否决应试刷题、伪 AI 思考链、低幼换装商城、3D 骨骼手微课与硬件传感器伪造」** 的 v2.1 融合设计规范：

1. **声明式跨区高亮与轻矢量板书（`BoardActionLayer`）**：
   - 借鉴步步高 `AI作文领写`「弃人脸、留空间笔迹锚定注意力」的精髓，摒弃其 9.5–10s 阻塞式微课与重 3D 执笔手模型，改用 **`<15KB` 纯 SVG 声明式跨区板书**：
   - 费曼 4 学科预置题干通过 `[data-cue-span]` + 服务端 `CueMap` 映射右侧 `FeynmanBoardSvg` 步骤动画（自述新题退化整卡聚焦）；所有视觉板书必经 `sanitizeBoardCue()` 校验（未独立通关前严禁以图标数、电路状态或线段比例泄露答案）；
   - 右下角提供零网络「重看本步板书」（连同快捷胶囊显式标 `data-rt-voice-control="true"` 防误触 `HandOff`）；支持 390px 软键盘与 `prefers-reduced-motion` 自动降级；受 V2.3 `audioEpoch / policyRev / generation` 门控，锁屏/打断/换席/删敏时毫秒级清屏。
2. **零误导正交声学交互、诚实取消与三级控制词路由**：
   - 根治步步高「播报闪蓝光误导开口、无取消键、喊“退出”漏进 LLM、18s 播报不可打断」四大痛点：
   - 前端内部保持**正交状态**（`micActive / thinking / aiSpeaking / activeJob` 绝不互相覆盖），儿童端主胶囊严守唯一暖陶橙红线：**倾听态独占暖陶橙 `#E06D3B/#C85A28` + 24px 线性侧耳 SVG + 实时 RMS + 物理取消/停止键；播报态采用沉稳墨黑 `#18181B` 白字 + 显性「打断」键（严禁屏幕四周呼吸光晕与森林绿撞色）**；
   - **按模式诚实取消**：每次按麦配 `captureSeq`；`PTT` 未提交时发 `audio.abort` 调百炼 `input_audio_buffer.clear` 实现真「取消这句（不发送）」；`server_vad` 流式态诚实标「停止本轮」（立即停播 + `response.cancel` + 拒收迟到结果）；
   - **三级控制词分流**（文本入口与上行转写双挂载，严格规避误杀“停止动画/清空背景”等正常创作句）：① 撤句（`取消/重说`）② 仅停播与临时板书（`停一下/别说了`，**绝不误杀后台运行中的 `generate_sandbox_webapp` 慢任务**）③ 让权手动（`退出/我自己来` → `control.handoff`）；
   - **Home 延迟代差目标**：创意伴学维持 `single_turn_15s` 默认 + 一键切 `duplex_60s`（HTTPS 暖连接首音 P50 `<=1.5s`、Barge-in `<=250ms`、Tool Preamble `<=500ms`），形成相对传统串联学习机（8–10s）的代际体验差。
3. **费曼统一证据裁决与真·零泄答受控播报**：
   - REST、`/ws/home`、`tool-engine` 与 `rt-voice` 四入口全部收敛至同一个带 `boardId + boardRev` 乐观锁的费曼领域函数，防止双通道竞争推进与误通关；
   - **堵死音频抢跑泄答**：费曼模式严禁让未受控生成式音频流直接播报——必须先经服务端证据机裁决 + `sanitizeFeynmanResponse()`（覆盖中文数字与等义答案表述）审完文本，再交由**无工具、逐字合成 TTS 适配器**播报（不可用时安全回退文字 + 静态板书）；
   - **先扬后抑统一信封（`CoachTurnEnvelope`）**：合并正向徽标 + 单条最小微提示 + 2–3 枚快捷胶囊 + 宽容儿童口语缺标点；未过证据硬锁原步。
4. **纯 Web C1 拍前软质检与非强制护眼关怀**：
   - 修复 `CameraHub` 空白纸假高分与越席风险：C1 预览内每 500ms 复用 `160×120` 离屏 Canvas 联合校验亮度、有效边缘覆盖率与帧间防抖；**仅明确检出人脸或全黑废帧硬阻断**，其余（偏暗/微糊/浅铅笔淡线）提供柔光软提示与「确认使用」放行阀，绝不伪造硬件 Lux 读数，绝不常开前摄测坐姿/视距；
   - `/home` 连续活跃满 20 分钟轻柔弹出非强制 20-20-20 远眺休息提示卡。
5. **两档轻分龄与去氪金化实绩激励**：
   - 摒弃三套换肤桌面与货币/换装商城/周榜；通过 `growth_profiles.age_band`（默认 `'senior'` 适配 8–12 岁，一键切 `'junior'` 适配 6–8 岁放大字号、开启伴读与复盘填空）在统一美学下调节脚手架密度，跨 Class/Home 自动继承且不采集生日年龄；
   - `/home` 提供可选 2–5 分钟创客微挑战卡，沉淀可隐藏的 4 枚真实证据印章（`质检官 / 费曼小讲师 / 连创探索家 / 独立思考守卫者`，严格排除教师安全重绘）。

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
| `growth_profiles` | `id`, `anon_code (如 SZ-028)`, `nickname (如闪电猫)`, `parent_passcode_hash`, `interest_memory_json`, `age_band ('senior'/'junior')`, `badges_json`, `created_at` | **核心资产表**：用匿名档案 ID 把同一孩子在**线下教室（Product A）**和**居家伴学（Product B）**的全部作品、轻分龄脚手架与实绩徽章串成一条长期成长时间线 |
| `course_templates` | `id`, `code (S/A/B/C/D/E)`, `title`, `mode (image/comic/webapp)`, `guide_chips_json`, `system_guardrail`, `min_revisions` | 主题完全配置化，线下课和居家创作共用同一套模板库 |
| `class_sessions` | `id`, `join_code (4位)`, `template_id`, `status (waiting/active/paused/showcase/ended)`, `safe_mode`, `max_quota`, `expire_at` | 管理 Product A 每场线下课的生命周期、锁屏状态与 T+7 清理计划（清理时联删对应本地媒体物理文件） |
| `student_seats` | `id`, `session_id`, `group_no`, `growth_profile_id`, `current_role (director/inspector)` | 将当场教室匿名席位绑定到长期成长档案（Stage 3 规模化后再按需评估双人独立席位拆表） |
| `creations` & `creation_versions` | `creation_id`, `growth_profile_id`, `source_product (class/home)`, `sketch_url`, `version_no`, `origin ('student'/'teacher_safe_regen'/'demo')`, `raw_asr`, `confirmed_text`, `critique_reason`, `output_url / html_code`, `audit_status`, `is_final` | 记录完整 `草图 → V1 → V2 → 终版` 演化树与每次抓错修改理由；通过 `origin` 严格区分学生自主改稿与教师安全重绘 |
| `reflections` | `creation_id`, `idea_text`, `ai_help_text`, `my_change_text`, `voice_audio_url`, `stickers_count`, `teacher_badge`, `teacher_comment` | 沉淀三问复盘、私有 15 秒童声与正向评语，直接渲染家长微信 H5 画册 |
| `home_live_sessions` *(Stage 2/v2.1)* | `id`, `growth_profile_id`, `duration_sec`, `daily_cost_cents`, `summary_notes`, `board_state_json`, `created_at` | 管理 Product B 居家前台活动估时（单源心跳租约，步长封顶 20s）、准确音频费率与费用封顶、费曼白板持久化；**清记忆缓存严禁删除当日熔断用量行** |
| `audit_logs` *(v2.1 增强)* | `id`, `session_id`, `seat_id`, `profile_id` *(新增+索引)*, `event_type`, `detail`, `created_at` | 支撑安全护栏审计与 PIN 保护家长信任面板的分类保护汇总（只输出聚合计数，不向家长暴露儿童原话），不受 T+7 清理丢失归属 |

---

## 六、分阶段实施路线图（设计一次到位，开发严格分步）

```mermaid
flowchart LR
    S1["Stage 1 · MVP 上线\nProduct A 教室四端 + 共享底座\n+ V2.3 流式实时语音集成"] --> S2["Stage 2 · V2 稳态巩固\novernight-sprint-v2-plan\n(N1–N16 安全/UI/性能止血)"]
    S2 --> S3["Stage 3 · V3 竞品优点融合\nkid-director-v3-fusion-plan\n(V3-1~V3-6 跨区板书/零误导声学/家长信任卡)"]
    S3 --> S4["Stage 4 · 规模化扩展\n多端 HTTPS 生产化 / 双人独立席位\n进校与机构轻量多租户"]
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
