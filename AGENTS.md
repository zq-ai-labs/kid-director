# AGENTS.md — KidDirector AI 协作工程规范

本文件为所有参与 `kid-director` 开发的 AI Agent 与开发者提供全局架构边界、代码规范与儿童安全护栏红线。完整业务需求与双产品线设计见 `docs/architecture/prd-and-architecture-v2.md`。

## 1. 项目定位与技术栈

- **定位**：双产品线统一底座少儿 AI 创造力互动系统（`Product A: KidDirector Class` 线下多人教室 Web 三端 + `Product B: KidDirector Home` 基于 Apache-2.0 `qwen-live-harness` 裁剪的居家 1 对 1 实时伴学端）。
- **技术栈**：全栈 TypeScript Monorepo（`pnpm workspace` + `Node >= 22.13`）
  - `packages/shared`：前后端共享领域类型、6 大课程主题 Schema (`S/A/B/C/D/E`)、安全护栏与状态机常量。
  - `apps/server`：`Hono` + `WebSocket` + `SQLite`（MVP 零运维）+ 双通道模型适配层（`mock` 离线演示 / `dashscope` 阿里云百炼一站式）。
  - `apps/web`：`Next.js` (App Router) + `Tailwind CSS`，五端路由隔离（`/s/[code]`、`/t/[session]`、`/screen/[session]`、`/home`、`/p/[profileId]`）。

## 2. 不可违背的 5 条工程与安全红线

1. **严禁向公开仓库提交任何真实密钥或个人/儿童隐私数据**
   - `.env`、`data/*.db`、本地上传草图与测试录音一律通过 `.gitignore` 过滤；只维护脱敏的 `.env.example`。
   - 所有学生端与家长端实体只存匿名代号（如 `SZ-028` / `闪电猫`），禁止采集真实姓名、学校、手机号与人脸生物特征。
2. **所有模型调用必须经适配层（Adapter），默认零成本可 Mock 运行**
   - 业务路由与状态机严禁硬编码某个模型厂商 SDK；通过 `AI_PROVIDER=mock|dashscope` 无缝切换，保证无 Key 时也能完整本地联调与跑自动化测试。
3. **教学护栏必须在服务端硬执行（不可仅靠前端隐藏）**
   - 学生端禁用开放式自由闲聊；每次生成必须校验 `session_id` + `step` + `quota` + 全局锁屏状态 `status !== 'paused'`。
   - 模糊修改指令（如“不好看/改好看点”）必须触发思考向导启发追问；费曼讲题模式严禁直接吐出作业最终答案。
4. **Product B 集成 `qwen-live-harness` 时的硬安全裁剪**
   - 仅复用其 `realtime-session`、`notification-speech`、`Tool Preamble` 异步委派协议与轻量 `memory` 思路；
   - **绝对禁止**向儿童端暴露任何本地 Shell、文件读写、电脑操控或第三方编程 CLI 代理工具，仅允许注册白名单 4 项安全创作工具。
5. **视觉与交互一致性（v2.2 绘本轻游戏化体系 Game-Craft UI）**
   - 面向儿童的核心体验面（入座页、学生画室 `/s/[code]`、居家伴学 `/home`、家长画册 `/p/[profileId]` 与星光大屏 `/screen/[session]`）统一采用 **光感绘本天空/冒险渐变画布 + 3D 粘土皮克斯风专属 IP「闪电猫小导演」+ 立体果冻按压按钮（`.btn-game-*`）+ 闯关路径进度条 + 浮空微挑战 + 弹跳鼓励贴纸**；禁止堆砌杂乱系统原生 Emoji、氪金盲盒/换装成瘾或刺眼霓虹撞色。
   - 线下教室场景默认坚持 **耳麦 + 按住说话（Push-to-Talk）+ 文字核对门控**，避免多人教室全双工串音灾难；实时语音播报态严禁使用误导性四周呼吸光晕。

## 3. 常用开发命令

```bash
pnpm install        # 安装所有 workspace 依赖
pnpm dev            # 并行启动 apps/server 与 apps/web
pnpm typecheck      # 全仓 TypeScript 类型检查
pnpm build          # 构建 shared / server / web
```
