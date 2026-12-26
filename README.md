# KidDirector · 小导演 AI 创造力互动教室

> 面向 **6–12 岁少儿** 的开源多模态 AI 创造力课堂与居家伴学系统：**「人机协同，人类主导」** —— 让孩子从被动搜题/刷屏的消费者，成长为敢想象、会表达、敢对 AI 说“不”的小小产品导演。

[![License](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/Node-%3E%3D22.13-green.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org)

---

## 一、核心理念与双产品线架构

本系统采用 **「共享核心底座（Shared Core Engine） + 双产品线交互壳」** 架构，已完整实现 **Stage 1（Product A 线下多人教室）+ Stage 2（Product B 居家 1 对 1 伴学）+ 双模一键部署**：

```text
┌─────────────────────────── Shared Core Engine（共享核心底座）───────────────────────────┐
│  儿童 3 层安全护栏 · 费曼反偷懒引擎 · 6 套全形态课程主题 (单图 S/A/C/D · 三格故事 B · 网页 E) │
│  双通道模型适配层（阿里云百炼一站式：Qwen/万相生图&改图/ASR/TTS/Omni Realtime + Mock 零费用） │
│  统一跨期成长档案（SQLite 持久化 · 匿名 growth_profile_id · 轻量中文正向兴趣记忆检索）    │
└──────────────────┬──────────────────────────────────────────────┬──────────────────────┘
                   ▼                                              ▼
  【Product A：KidDirector Class】                【Product B：KidDirector Home】
  线下多人教室 Web 工作台（零安装多平板）          居家 1 对 1 实时音视频创作与费曼伴学端
  · 4 位教室码 / 局域网二维码零注册入座           · /ws/home Qwen Omni Realtime 安全代理（Key 零暴露）
  · 导演 ↔ 质检官轮换 · iPad/桌面双轨语音纠偏     · Tool Preamble 双脑异步委派 + AbortController 打断
  · 滑动幕布 / 左右并排 / 三格故事 / 安全网页沙箱  · 物理硬隔离 Shell/CLI（严格白名单 4 项安全工具）
  · 教师一键冻结锁屏(423) / 严审重绘 / 助教代打字 · 家长 PIN (scrypt) 鉴权 + 每日时长/费用硬熔断(429)
  · 暗夜美术馆大屏 + 破冰找茬 + 单路 Live 彩蛋    · 书桌摄像头帧内存推理零落盘 + 动态费曼反讲白板
  · 微信免登录画册 + Canvas 无隐私朋友圈长图导出  · 一键将居家作品同步至同一跨期个人成长档案
```

---

## 二、仓库结构

```text
kid-director/
├── apps/
│   ├── web/                 # Next.js (App Router) + Tailwind CSS + Lucide 五端统一前端
│   │   ├── /                # 总控台（健康监测 · 教室码入座 · 10 秒建新课）
│   │   ├── /s/[code]        # 学生沉浸创作端（iPadOS 4 步画室 · 单图/三格故事/网页沙箱）
│   │   ├── /t/[session]     # 教师中控指挥台（一键锁屏 · 严审 · 代打字 · 扫码 · 复盘报告 · 重置）
│   │   ├── /screen/[id]     # 教室大屏展厅（暗夜美术馆三联展 · 找茬 · 单路 Live · 家长扫码）
│   │   ├── /home            # Product B 居家 1 对 1 Live 伴学端（/ws/home · PIN 熔断 · 费曼白板）
│   │   └── /p/[profile]     # 家长微信 H5 艺术画册成长档案（双轨时间线 · Canvas 长图导出）
│   └── server/              # Node 24 + Hono + 原生 SQLite + 双路径 WS (/ws & /ws/home) + 适配层
├── packages/
│   └── shared/              # 共享领域模型、6 大课程 Schema、3 层安全护栏、双端 WS 契约
├── scripts/
│   └── start-classroom.mjs  # 线下教室局域网一键启动助手（自动探测 Wi-Fi IP 并输出扫码链接）
├── Dockerfile               # Node 24 多阶段生产镜像
├── docker-compose.yml       # 华南云 / 本地主机一键编排部署
├── docs/                    # PRD v2.0 架构方案、6 大主题课程大纲、高保真原型 v2.1
├── .env.example             # 环境变量模板（严禁提交 .env）
└── AGENTS.md                # AI 协作工程规范与儿童安全护栏红线
```

---

## 三、快速启动与双模部署

### 模式 1：线下教室局域网一键启动（推荐首场公益课）

```bash
# 1. 安装依赖并构建（需 Node >= 22.13 / 推荐 Node 24 与 pnpm）
pnpm install && pnpm build

# 2. 一键拉起教室服务（自动探测本机局域网 IP，默认 AI_PROVIDER=mock 零费用运行）
pnpm classroom
```

启动后终端将打印所有端入口地址：
- **演示课堂教室码**：`8429`（学生端 `/s/8429`，教师端 `/t/sess_demo`，大屏端 `/screen/sess_demo`）
- **演示匿名成长档案**：`SZ-028`（家长画册 `/p/SZ-028`，居家 1 对 1 端 `/home`，默认演示家长 PIN：`1234`）
- 教室内多台 iPad 连接同一 Wi-Fi 后，直接在教师中控台点击 **「扫码入座 / 家长码」** 扫屏幕二维码即可直连入座。

### 模式 2：本地开发与自动化测试

```bash
# 并行启动热重载开发服务（后端 3001 + 前端 3000）
pnpm dev

# 全仓类型检查、服务端安全护栏自动化测试与生产构建
pnpm typecheck && pnpm test && pnpm build
```

### 模式 3：多端口模块隔离网关（独立地址 / 端口部署）

每个子系统均支持通过**专属独立端口（严格 403 跨模块物理隔离）**或**主端口独立路径**进入，互不混排：

| 模块 | 独立隔离端口 | 主端口隔离入口 | 默认路由 |
| :--- | :--- | :--- | :--- |
| 系统管理台（Admin） | `:3100` | `/admin` | `/admin` |
| 学生沉浸创作端（Student） | `:3101` | `/student` | `/s/8429` |
| 教师中控指挥台（Teacher） | `:3102` | `/teacher` | `/t/sess_demo` |
| 教室大屏展厅（Screen） | `:3103` | `/screen` | `/screen/sess_demo` |
| 家长成长作品集（Parent） | `:3104` | `/parent` | `/p/SZ-028` |
| 居家 1对1 伴学端（Home） | `:3105` | `/home` | `/home` |

```bash
# 构建后启动多端口隔离反代网关（透传 /api 与 /ws，零 CORS）
pnpm build
GATEWAY_MAIN_PORT=80 pnpm gateway
```

### 模式 4：模型通道切换（Mock / sub2api / DashScope）

```bash
# 1) OpenAI 兼容聚合代理（如 sub2api -> DeepSeek V4.1）
AI_PROVIDER=sub2api
SUB2API_BASE_URL=http://127.0.0.1:8320/v1
SUB2API_API_KEY=sk-your-key-here
SUB2API_LLM_MODEL=deepseek-v4.1-flash-1017

# 2) 阿里云百炼（DashScope）单 Key 一站式
AI_PROVIDER=dashscope
DASHSCOPE_API_KEY=sk-your-key-here
```

或使用 Docker Compose 一键部署：

```bash
cp .env.example .env
docker compose up -d --build
```

---

## 四、关键文档索引

- 📐 **系统需求与技术架构（v2.0）**：[docs/architecture/prd-and-architecture-v2.md](./docs/architecture/prd-and-architecture-v2.md)
- 🎓 **少儿 AI 公益体验课总体方案**：[docs/curriculum/master-plan-v1.md](./docs/curriculum/master-plan-v1.md)
- 🖼️ **多主题可选版 PPT 大纲（6 大模块）**：[docs/curriculum/ppt-outline-v1.md](./docs/curriculum/ppt-outline-v1.md)
- 🎨 **五端高保真静态原型**：[docs/prototype/index.html](./docs/prototype/index.html)
- 🤖 **AI 协作规范与儿童安全红线**：[AGENTS.md](./AGENTS.md)

---

## 五、开源协议与儿童安全声明

本项目基于 **[Apache-2.0 License](./LICENSE)** 开源。  
面向未成年人场景，本系统在服务端硬执行以下安全红线：**零注册匿名代号、音视频原始流内存推理绝不落盘、禁自由闲聊与禁直接报作业答案、Product B 物理移除本地 Shell/CLI 代理（仅白名单 4 项创作工具）、家长 PIN 鉴权与每日时长/费用硬熔断、教师一键全局锁屏及临时课堂数据 T+7 自动清理**。
