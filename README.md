# KidDirector · 小导演 AI 创造力互动教室

> 面向 **6–12 岁少儿** 的开源多模态 AI 创造力课堂与居家伴学系统：**「人机协同，人类主导」** —— 让孩子从被动搜题/刷屏的消费者，成长为敢想象、会表达、敢对 AI 说“不”的小小产品导演。

[![License](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/Node-%3E%3D22.13-green.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org)

---

## 一、核心理念与双产品线架构

本系统采用 **「共享核心底座（Shared Core Engine） + 双产品线交互壳」** 的长期演进架构：

```text
┌─────────────────────────── Shared Core Engine（共享核心底座）───────────────────────────┐
│  儿童 3 层安全护栏 · 费曼反偷懒 Prompt · 课程任务模板 (S/A/B/C/D/E)                     │
│  双通道模型适配层（百炼常规低成本通道 + Qwen Omni Live 实时通道 + Mock 离线模式）        │
│  统一跨期成长档案（匿名 growth_profile_id · 草图→V1→V2 演化树 · 轻量正向兴趣记忆）      │
└──────────────────┬──────────────────────────────────────────────┬──────────────────────┘
                   ▼                                              ▼
  【Product A：KidDirector Class】                【Product B：KidDirector Home】
  线下多人教室 Web 工作台（零安装多平板）          居家 1 对 1 实时音视频创作与费曼伴学端
  · 教室码匿名入座 · 导演 ↔ 质检官双人轮换        · 基于 qwen-live-harness (Apache-2.0) 安全裁剪
  · 耳麦按住说话 + 口语纠偏 + 双人核对门控        · 书桌摄像头直识纸面草图（零人脸、不落盘）
  · 全幅滑动幕布 / 左右并排双版对比修改           · 全双工实时语音打断 + 费曼禁报答案白板
  · 教师一键锁屏 / 严审拦截 / 暗夜美术馆大屏      · 白名单 4 项安全工具异步委派（禁本地 Shell）
  · 微信免登录艺术画册级个人成长档案              · 家长 PIN 锁与每日时长/费用熔断
```

---

## 二、仓库结构

```text
kid-director/
├── apps/
│   ├── web/                 # Next.js (App Router) + Tailwind CSS 五端统一前端
│   │                        #   /s/[code]      学生沉浸创作端（iPadOS 画室风）
│   │                        #   /t/[session]   教师中控指挥台（一键锁屏 / 严审 / 代打字）
│   │                        #   /screen/[id]   教室大屏展厅（暗夜美术馆三联画廊）
│   │                        #   /home          居家 1 对 1 Live 伴学端（Product B）
│   │                        #   /p/[profile]   家长微信 H5 艺术画册成长档案
│   └── server/              # Node 24 + Hono + WebSocket + SQLite + DashScope/Mock 适配层
├── packages/
│   └── shared/              # 前后端共享领域类型、6 大课程主题 Schema、安全护栏与状态机契约
├── docs/
│   ├── architecture/        # 双产品线 PRD 与技术架构方案 (v2.0)
│   ├── curriculum/          # 公益体验课总体方案 & 6 套可热插拔多主题 PPT 大纲
│   └── prototype/           # 五端完整可交互静态高保真原型 (index.html)
├── .env.example             # 阿里云百炼单 Key 配置与 Mock 模式开关
└── AGENTS.md                # AI 协作工程规范与儿童安全护栏红线
```

---

## 三、快速预览与本地开发

### 1. 立即预览五端高保真静态原型
直接在浏览器打开 [docs/prototype/index.html](./docs/prototype/index.html)，即可交互体验学生创作端、教师中控台、暗夜美术馆大屏、居家 1 对 1 伴学端与家长作品集全部核心流程。

### 2. 本地启动开发（Stage 1 Monorepo）

```bash
# 1. 安装依赖（需 Node >= 22.13 与 pnpm）
pnpm install

# 2. 复制环境变量（默认 AI_PROVIDER=mock，无需 API Key 即可跑通全流程）
cp .env.example .env

# 3. 并行启动后端服务 (3001) 与前端界面 (3000)
pnpm dev
```

配置真实的阿里云百炼（DashScope）单 Key 即可一键切到真实模型链路（Paraformer ASR + Qwen + 万相连续改图 + CosyVoice TTS + Qwen Omni Realtime）：

```bash
AI_PROVIDER=dashscope
DASHSCOPE_API_KEY=sk-your-key-here
```

---

## 四、关键文档索引

- 📐 **系统需求与技术架构（v2.0）**：[docs/architecture/prd-and-architecture-v2.md](./docs/architecture/prd-and-architecture-v2.md)
- 🎓 **少儿 AI 公益体验课总体方案**：[docs/curriculum/master-plan-v1.md](./docs/curriculum/master-plan-v1.md)
- 🖼️ **多主题可选版 PPT 大纲（6 大模块）**：[docs/curriculum/ppt-outline-v1.md](./docs/curriculum/ppt-outline-v1.md)
- 🤖 **AI 协作规范与儿童安全红线**：[AGENTS.md](./AGENTS.md)

---

## 五、开源协议与安全声明

本项目基于 **[Apache-2.0 License](./LICENSE)** 开源。  
面向未成年人场景，本系统默认坚持 **零注册匿名代号、音视频原始流不落盘、禁自由闲聊与禁直接报作业答案、教师一键熔断与临时数据 T+7 自动清理** 原则。
