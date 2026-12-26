# KidDirector 多端账号与认证体系架构设计方案（v1.0）

> **文档状态**：深度架构设计稿（**仅设计、不开发编码**，当前生产与演示环境继续保持零注册直通体验）  
> **适用范围**：KidDirector 双产品线（`Product A: Class` + `Product B: Home`）及 6 大独立隔离端口（`:3100–:3105` / `:80`）  
> **参考开源体系**：Better Auth（MIT）、Logto（MPL-2.0）、Casdoor（Apache-2.0）  
> **更新日期**：2026-12-27

---

## 一、设计目标与不可违背的儿童隐私红线

KidDirector 的用户群体具有鲜明的**双轨分层特征**：成年人（平台管理员、机构/校区教务、主讲/助教老师、家长监护人）需要便捷安全、可审计的身份认证；而 **6–12 岁未成年学生** 在课堂与居家场景下必须受到最高等级的隐私保护。

### 1.1 四大核心产品目标

1. **极致好用、零摩擦登录**：
   - 支持 **微信扫码登录**（主流国内教培/公益课教师与家长零学习成本）；
   - 支持 **绑定电脑微信后直接点击一键登录**（高频使用的主讲教师、助教与运维管理员无需每次掏手机反复扫码）；
   - 支持 **传统账号密码登录**（兜底无微信/内网离线教室/多助教值班交接场景）。
2. **严守儿童隐私红线（对齐 `AGENTS.md`）**：
   - **学生端（`:3101` / `/s/[code]`）永远不强制注册账号**：课中继续采用「4 位教室码 + 自动分配匿名代号（如 `SZ-028` / `闪电猫`）」零注册入座，严禁采集学生真实姓名、手机号、学校或人脸特征；
   - **家长认领绑定制**：家长使用微信登录后，通过课堂大屏/纸质卡片上的专属匿名认领码（如 `SZ-028` + 一次性认领校验码）将孩子的匿名成长档案绑定到自己名下，实现长期安全查看与居家 PIN 护眼管理。
3. **适配 6 端口物理隔离架构（`:3100–:3105`）**：
   - 登录一次即可在授权范围内无缝进入对应职责端口，同时在服务端 RBAC 层彻底阻断越权（例如家长账号绝不能访问 `:3100` 管理台或 `:3102` 教师中控台）。
4. **架构前瞻且轻运维**：
   - 借鉴成熟开源身份体系标准（OAuth 2.1 / OIDC / WebAuthn / RBAC），不造不安全轮子，单机 SQLite 可跑、未来扩展多校区 PostgreSQL / Redis 无缝演进。

### 1.2 角色与 6 大独立模块权限边界矩阵

| 角色（Role） | `:3100` 管理台 | `:3101` 学生端 | `:3102` 教师中控台 | `:3103` 教室大屏 | `:3104` 家长作品集 | `:3105` 居家伴学端 | 认证方式 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **学生（Anonymous Child）** | 禁止 | **免登录（4 位教室码）** | 禁止 | 仅观看 | 禁止 | 凭家长已授权设备/档案 | 无账号，仅匿名会话令牌 |
| **家长监护人（Parent）** | 禁止 | 禁止 | 禁止 | 禁止 | **仅本人绑定档案** | **可管理 PIN 与护眼限额** | 微信扫码 / 桌面微信一键 / 密码 |
| **助教（Teaching Assistant）** | 仅查看授权课堂 | 协助调试 | **限所分配课堂（代打字/审核）** | 配对投屏 | 禁止 | 禁止 | 微信扫码 / 桌面微信一键 / 密码 |
| **主讲教师（Teacher）** | 建课与本人课堂管理 | 演示预览 | **全控本人课堂（锁屏/重绘/报告）** | 配对控制 | 预览脱敏画册 | 禁止 | 微信扫码 / 桌面微信一键 / 密码 |
| **机构/平台管理员（Admin）** | **全局管理与多端口运维** | 演示预览 | 全校区巡检 | 配对控制 | 脱敏审计 | 系统配置 | 微信扫码 / 桌面微信一键 / 密码（建议开启 MFA） |

---

## 二、主流开源账号体系深度调研与选型方案

我们重点对比了当前业界口碑最佳、对微信生态与现代 Web 技术栈支持最完善的三款开源认证产品：**Better Auth**、**Logto**、**Casdoor**。

### 2.1 开源产品横向对比矩阵

| 维度 | Better Auth（推荐近期底座） | Logto（推荐 SaaS 扩展 IdP） | Casdoor（推荐集团/多系统 IAM） |
| :--- | :--- | :--- | :--- |
| **开源协议** | MIT | MPL-2.0 | Apache-2.0 |
| **核心形态** | TypeScript 进程内认证框架（直接嵌入 Hono / Next.js） | 独立 CIAM 认证服务（Node.js + Postgres） | 独立集中式 IAM 服务器（Go + MySQL/Postgres） |
| **微信扫码支持** | 支持社交 Provider 与自定义插件（开放平台 `qrconnect` + 公众号带参二维码扩展） | 官方内置微信开放平台 Web / Native 连接器 | 官方开箱即用支持微信、企业微信、钉钉等国内全生态 |
| **桌面一键登录 / Passkey** | **原生内置 `passkey`（WebAuthn）与 `deviceAuthorization`（RFC 8628）插件** | 支持 MFA / WebAuthn 与 OIDC Refresh Token | 支持 WebAuthn、LDAP、CAS、SAML、OIDC |
| **RBAC / 多租户组织** | 内置 `organization` 插件（校区/班级成员与角色直接落库，TS 全类型安全） | 原生多租户 Organizations + RBAC Scope 管理台 | 内置 **Casbin** 引擎，支持极细粒度 RBAC / ABAC / ACL |
| **与 KidDirector 契合度** | **极高**：全栈 TS + Hono + Next.js + SQLite 零新增容器，内存开销 < 20MB | 中高：需独立部署 Postgres + Logto 容器（内存约 400MB+） | 中：需独立 Go 服务 + DB，适合未来接入 5+ 套周边系统时做总 IdP |
| **自定义儿童匿名边界** | **极灵活**：可与现有 `growth_profiles`、`student_seats` 同库事务关联 | 需在业务库额外维护映射表 | 需通过 Webhook / Sync 同步用户表 |

### 2.2 推荐的分阶段架构选型结论

```mermaid
flowchart LR
  subgraph Phase12["阶段一 & 二：轻量化落地（Better Auth 架构模型）"]
    WEB["6 大独立模块前端 (:3100-:3105)"]
    AUTH["Hono 统一 Auth 模块 (Better Auth 设计规范)"]
    WX["微信适配层 (开放平台 / 公众号 / 桌面一键桥接)"]
    DB[("SQLite / PostgreSQL (同库事务)")]
    WEB --> AUTH
    AUTH --> WX
    AUTH --> DB
  end

  subgraph Phase3["阶段三：多机构/多产品生态（可选无缝对接 OIDC IdP）"]
    IDP["Casdoor / Logto 独立统一身份中心 (OIDC / OAuth 2.1)"]
    AUTH -. "标准 OIDC Federation" .-> IDP
  end
```

- **单机/中小机构阶段（当前火山云部署形态）**：完全参照 **Better Auth** 的模块化插件设计（`emailAndPassword` + `wechatSocial` + `trustedDesktopWechat` + `passkey` + `organization` + `deviceAuthorization`），直接集成在 `apps/server`（Hono）进程内，共享数据库、零额外容器与内存负担，且代码 100% TypeScript 类型安全。
- **多校区/外部学校集成阶段**：预留标准 **OIDC Client（Provider Adapter）** 抽象接口，未来客户若已部署 **Casdoor**、**Logto** 或学校统一身份认证（CAS/SAML），只需配置 OIDC Issuer 即可直接联邦登录，业务表结构零推翻。

---

## 三、三种登录方式详细架构与时序设计

### 3.1 总体账号识别基石：UnionID 为锚、多凭据可合并

遵循微信开放平台多端互通铁律：
- 将 **网站应用（PC 扫码）**、**微信服务号（带参二维码/电脑微信点击直连）**、**未来小程序** 绑定在同一个微信开放平台主体下，以全局唯一的 **`unionid`** 作为微信身份主锚点，同时记录各渠道的 `openid`。
- 本地核心模型严格分离 **`users`（平台自然人主体）** 与 **`user_identities`（登录凭据表）**：同一名老师可以同时绑定「微信（UnionID）+ 电脑微信可信设备 + 账号密码」，无论用哪种方式登录都指向同一个 `user_id`，绝不产生重复幽灵账号。

---

### 3.2 方式一：微信扫码登录（支持开放平台 & 公众号带参二维码双模式）

针对不同运营阶段设计**可配置双策略**：
- **策略 A（微信开放平台 `snsapi_login` — 体验最纯净，无需关注）**：适合标准 B 端教室老师与管理员，内嵌官方二维码组件，扫码点确认即完成 OAuth2 回调。
- **策略 B（微信服务号带参临时二维码 — 适合公益课家长沉淀与模板消息推送）**：家长扫码自动关注/进入服务号（顺便接收课后成长画册通知），后端监听微信 XML 事件推送并通过 **SSE（Server-Sent Events）** 毫秒级通知前端完成登录。

```mermaid
sequenceDiagram
  autonumber
  participant Browser as "PC 浏览器（管理台/中控台/家长端）"
  participant Auth as "KidDirector Auth 网关"
  participant Store as "状态存储（SQLite/Redis）"
  participant WeChat as "微信开放平台 / 公众平台"

  Browser->>Auth: POST /api/auth/wechat/qr（携带 targetPortal）
  Auth->>Store: 生成一次性 sceneTicket + csrfState（TTL=180s, status=PENDING）
  Auth->>WeChat: 申请带参临时二维码 / 构造 qrconnect URL
  WeChat-->>Auth: 返回 qrUrl / ticket
  Auth-->>Browser: 返回 qrImageUrl + sceneTicket
  Browser->>Auth: 建立 SSE 监听 GET /api/auth/wechat/qr/:ticket/events

  Note over WeChat: 用户使用手机微信扫描二维码
  WeChat->>Auth: Webhook / OAuth 回调（code / openid / unionid / sceneTicket）
  Auth->>Store: 校验 sceneTicket 存在且未消费，状态置为 SCANNED -> CONFIRMED
  Auth->>Auth: 按 unionid 查找 user_identities；未绑定则按策略自动建号或引导绑定
  Auth->>Store: 签发一次性 exchangeCode（TTL=30s）
  Auth-->>Browser: SSE 推送 { status: "CONFIRMED", exchangeCode }

  Browser->>Auth: POST /api/auth/session/exchange（exchangeCode + 可选 rememberDesktop）
  Auth-->>Browser: 下发 HttpOnly Secure Session Cookie +（可选）可信桌面微信绑定令牌
```

---

### 3.3 方式二：绑定电脑微信后直接点击一键登录（核心特色设计）

用户希望在常用办公/授课电脑上**免去反复掏手机扫码的麻烦**，绑定电脑微信后实现「**点一下直接进系统**」。我们在 **100% 合法合规（绝不采用 Hook/内存读取微信进程等违规手段）** 的前提下，设计 **三层协同的桌面微信一键登录体验**：

#### 路线 1（日常高频首选）：首次微信扫码绑定本机 →「已绑定电脑微信」卡片一键点击登录

1. **首次绑定**：老师在教室讲台电脑或个人 Mac/Windows 浏览器上完成一次微信扫码登录时，页面提供开关：**「绑定当前电脑微信账号，下次在此电脑直接点击登录（30 天有效）」**。
2. **安全绑定落盘**：
   - 服务端在 `trusted_devices` 表创建一条绑定记录（关联 `user_id`、`wechat_unionid`、脱敏展示昵称/头像、`device_fingerprint_hash`、浏览器硬件公钥 WebAuthn Credential ID 及过期时间）。
   - 向浏览器写入独立的 `HttpOnly + SameSite=Lax` 设备信任 Cookie（`kd_trusted_wx_device`），存储高熵随机 `device_token` 的密文引用（服务端仅存 `SHA-256(device_token)`）。
3. **二次回访体验（真正一点即登）**：
   - 即使主登录 Session 已退出或隔天重新打开浏览器，前端调用 `GET /api/auth/desktop-wechat/hint` 自动识别当前电脑已绑定的微信身份；
   - 登录页直接呈现一张精致的微信快捷卡片：**「电脑已绑定微信 · 张老师（点此一键登录）」**；
   - 点击按钮后：
     - **普通教师/家长**：直接触发 `POST /api/auth/desktop-wechat/one-click`，校验 `device_token` 哈希、设备指纹与未吊销状态 → **100ms 内完成轮换令牌并进入工作台！**
     - **高敏管理员（`:3100`）**：可选叠加本机 **Touch ID / Windows Hello（WebAuthn Passkey）** 生物一键确认，兼顾零手机扫码与金融级防盗！

```mermaid
sequenceDiagram
  autonumber
  participant PC as "讲台/办公电脑浏览器"
  participant Auth as "KidDirector Auth 网关"
  participant DB as "trusted_devices & sessions"

  Note over PC: 用户隔天再次打开教师中控台 :3102
  PC->>Auth: GET /api/auth/desktop-wechat/hint（自动携带 HttpOnly kd_trusted_wx_device）
  Auth->>DB: 校验 device_token 哈希、有效期与 revoked_at IS NULL
  DB-->>Auth: 命中已绑定微信账号（昵称/脱敏头像/绑定时间）
  Auth-->>PC: 返回可一键登录卡片信息（不暴露敏感 ID）

  Note over PC: 用户点击「使用已绑定微信一键登录」
  PC->>Auth: POST /api/auth/desktop-wechat/one-click（管理端可选附带 Passkey 签名）
  Auth->>DB: 原子轮换 device_token（防重放）+ 创建新 Session + 写入审计日志
  Auth-->>PC: Set-Cookie: kd_session（HttpOnly）+ 302 进入目标模块
```

#### 路线 2（电脑版微信直达联动）：电脑微信内点卡片 → 无扫码秒级授权并同步至默认浏览器

当老师或家长正在使用 **电脑版微信（macOS / Windows WeChat）**：
1. 在系统登录页点击 **「用电脑微信直接确认登录」**，或直接点击电脑微信服务号菜单 / 课前提醒卡片里的「进入教师中控台」链接；
2. 若在电脑微信内置浏览器打开：直接走微信网页静默/一键授权（`snsapi_userinfo`），**全程无需扫码、无需切手机，点击绿色的「允许」即登入**；
3. 若老师希望在 Chrome 浏览器里操作大屏/中控台，但通过电脑微信免扫码确认：
   - Chrome 页点击「向已绑定微信发送桌面确认通知」→ 后端通过服务号模板消息 / 客服消息向该用户微信发送一条带一次性 `confirm_ticket`（60 秒有效）的确认卡片；
   - 用户在**电脑微信聊天窗口里直接点一下「确认登录本机浏览器」** → 后端校验并激活 `confirm_ticket` → 原 Chrome 页面通过 SSE 瞬间完成登录！

#### 路线 3（机构多校区远期扩展）：企业微信桌面端原生免扫

面向学校/教培机构客户，借助 Better Auth / Casdoor 的企业微信连接器，老师登录电脑版企业微信后，在工作台点击 KidDirector 图标直接走企业微信 OAuth2 免密单点登录，自动同步校区部门与教师权限。

#### 公共电脑防误登保护（极其重要！）
- 教室公用主讲电脑支持勾选 **「公用讲台模式（仅本次课堂 4 小时有效，下课自动解除本机快捷绑定）」**；
- 个人账号中心与手机微信内随时可一键 **「管理已绑定电脑 / 一键踢下线」**，立即吊销 `trusted_devices` 记录。

---

### 3.4 方式三：传统账号密码登录（兜底与离线内网必备）

1. **适用场景**：无外网微信回调的校园内网离线部署、未绑定微信的临时助教、管理员紧急救援入口。
2. **密码安全规范**：
   - 优先使用 **Argon2id**（或 Node.js 原生零依赖 `crypto.scrypt`，延续项目现有 [parent-auth.ts](file:///Users/zhaoxiaoqiang/Developer/personal/projects/kid-director/apps/server/src/home/parent-auth.ts) 的高安全标准，每账号独立 16 字节随机盐）；
   - 登录防暴力破解：按 `IP + identifier` 维度实施阶梯限流（连续失败 5 次锁定 5 分钟，10 次触发图形/滑块风控或微信二次验证）；
   - 统一模糊错误提示（「账号或密码错误」），杜绝账号枚举漏洞。
3. **账号密码与微信的无缝合并规则**：
   - 已有密码账号的老师 → 在个人设置中扫码绑定微信（写入 `user_identities`），此后既可用密码也可微信扫码/桌面一键登录；
   - 首次微信扫码自动创建的账号 → 可随时补设登录名与密码，方便在离线内网教室使用；
   - 解绑最后一种登录方式时服务端硬拦截（「至少保留一种可用登录凭据」），防止账号锁死。

---

## 四、多端口（`:3100–:3105`）统一 SSO 与教室大屏设备配对设计

KidDirector 当前已落地 6 个物理隔离独立端口（`:3100–:3105`）与 `:80` 路径入口，账号体系必须与多端口隔离架构无缝协同：

### 4.1 同主域跨端口 vs 未来多子域 SSO 策略

| 部署形态 | 示例地址 | 会话共享机制 | 端口隔离执行层 |
| :--- | :--- | :--- | :--- |
| **当前 IP + 多端口形态** | `118.145.114.8:3100` ~ `:3105` | 依据 RFC 6265，浏览器 Cookie **不区分端口**，同一 IP 下签发的 `HttpOnly` Cookie `kd_session` 在 `:3100–:3105` 间天然共享 | 网关 `portal-gateway.mjs` 仍做路径 403 物理隔离；服务端校验 `session.role` 是否有权访问当前 `X-Kid-Portal` 模块 |
| **未来域名 + 多子域形态** | `admin.kd.cn`、`teacher.kd.cn`、`screen.kd.cn` | 将 Cookie 设置 `Domain=.kd.cn; Secure; HttpOnly; SameSite=Lax`，统一登录中心设在 `auth.kd.cn` | 每个子域仅开放自身模块路由 + 服务端 RBAC 强拦截 |

### 4.2 教室大屏（`:3103`）专属无密码配对机制（OAuth 2.0 Device Flow, RFC 8628）

教室投影大屏/希沃一体机通常不方便敲密码，也绝不应让老师在大屏上登录管理员微信（防止大屏残留个人登录态！）：
1. 打开大屏 `:3103` 未绑定课堂时，屏幕仅展示一个 **6 位大屏配对码**（如 `KD-7924`，5 分钟有效）及专属配对二维码；
2. 老师在自己的教师中控台（`:3102`）输入该配对码或用手机微信扫一下并点击「授权此大屏播放 8429 课堂」；
3. 服务端向大屏颁发一枚 **仅限单场课堂只读播放 + 现场彩蛋作用域（`scope=screen:session:sess_demo`）的短期设备 Token**；
4. 课堂结束或老师点击「断开大屏」后 Token 立即失效，**大屏永远不持有教师或管理员个人账号会话**！

### 4.3 家长认领孩子匿名成长档案机制（零儿童隐私泄露）

```mermaid
flowchart TD
  S["孩子在教室端 :3101 匿名创作（生成匿名代号 SZ-028）"]
  Q["大屏/中控台展示匿名成长二维码（含短期认领码 claimToken）"]
  P["家长使用微信扫码登录家长端 :3104"]
  B["服务端校验 claimToken，写入 guardian_profile_bindings（user_id <-> SZ-028）"]
  H["家长永久在微信查看孩子教室+居家全部作品，并免记 PIN 直接管理护眼限额"]
  S --> Q --> P --> B --> H
```

---

## 五、核心数据库模型设计（ER 图与标准 Schema）

以下 Schema 同时兼容 **SQLite（当前单机零运维）** 与 **PostgreSQL（未来多校区云库）**，与现有 `growth_profiles`、`class_sessions` 完全正交，零破坏性迁移。

```mermaid
erDiagram
  tenants ||--o{ tenant_memberships : "has"
  users ||--o{ tenant_memberships : "belongs_to"
  users ||--o{ user_identities : "authenticates_via"
  users ||--o{ trusted_devices : "binds_desktop"
  users ||--o{ auth_sessions : "holds"
  users ||--o{ guardian_profile_bindings : "claims"
  growth_profiles ||--o{ guardian_profile_bindings : "owned_by"
  users ||--o{ auth_audit_logs : "records"

  tenants {
    text id PK
    text name
    text plan_tier
    text status
    text created_at
  }
  users {
    text id PK
    text username UK
    text display_name
    text avatar_url
    text system_role
    text status
    text last_login_at
    text created_at
  }
  user_identities {
    text id PK
    text user_id FK
    text provider
    text provider_uid
    text wechat_unionid
    text wechat_openid
    text secret_hash
    text meta_json
    text created_at
  }
  trusted_devices {
    text id PK
    text user_id FK
    text wechat_unionid
    text device_name
    text token_hash UK
    text fingerprint_hash
    text passkey_cred_id
    integer public_kiosk_mode
    text expires_at
    text revoked_at
    text last_used_at
  }
  auth_sessions {
    text id PK
    text user_id FK
    text tenant_id
    text token_hash UK
    text login_method
    text allowed_portals
    text expires_at
    text revoked_at
  }
  login_tickets {
    text id PK
    text ticket_type
    text scene_code UK
    text status
    text user_id
    text exchange_code_hash
    text target_portal
    text expires_at
  }
  guardian_profile_bindings {
    text id PK
    text user_id FK
    text growth_profile_id FK
    text relation_label
    text verified_at
  }
  auth_audit_logs {
    text id PK
    text user_id
    text action
    text login_method
    text ip_addr
    text portal
    text result
    text detail
    text created_at
  }
```

### 关键表字段说明

- `user_identities.provider` 枚举值：
  - `password`（`provider_uid = lowercase(username/email)`，`secret_hash = scrypt/argon2id`）
  - `wechat_open`（开放平台网站扫码，`wechat_unionid` 全局唯一）
  - `wechat_mp`（服务号带参二维码/电脑微信直连，`wechat_unionid` + `wechat_openid`）
  - `wecom`（企业微信桌面端，远期机构版）
  - `oidc_external`（Casdoor / Logto / 校园统一认证联邦）
- `trusted_devices.public_kiosk_mode`：
  - `0` = 个人常用电脑（默认 30 天有效期，每次一键登录滚动轮换 `token_hash`）；
  - `1` = 教室公用讲台电脑（默认 4 小时有效期，课后自动失效，绝不留存下一节课风险）。
- `login_tickets.ticket_type` 枚举值：
  - `wechat_qr`（微信扫码登录票据）
  - `desktop_wechat_confirm`（向已绑定电脑微信推送一键确认票据）
  - `screen_device_pair`（`:3103` 教室大屏 RFC 8628 设备配对票据）

---

## 六、REST API 契约与 UI 交互规范（预留蓝图）

### 6.1 核心认证接口清单

| 分类 | 方法与路径 | 说明 |
| :--- | :--- | :--- |
| **会话态** | `GET /api/auth/me` | 返回当前登录人脱敏信息、角色、所属校区与有权限访问的端口列表 |
| **会话态** | `POST /api/auth/logout` | 吊销当前 Session（支持 `revokeDevice=true` 同时解绑本机电脑微信快捷登录） |
| **账号密码** | `POST /api/auth/password/login` | 用户名/邮箱 + 密码登录，内置阶梯限流 |
| **账号密码** | `POST /api/auth/password/change` | 已登录用户修改密码（修改后可选踢出其他设备） |
| **微信扫码** | `POST /api/auth/wechat/qr` | 创建扫码票据与二维码地址（支持 `mode=open\|mp`） |
| **微信扫码** | `GET /api/auth/wechat/qr/:ticket/events` | SSE 实时监听 `PENDING → SCANNED → CONFIRMED / EXPIRED` |
| **微信扫码** | `POST /api/auth/wechat/callback` | 微信开放平台/公众平台回调验签与 UnionID 绑定处理 |
| **电脑微信一键** | `GET /api/auth/desktop-wechat/hint` | 识别本机已绑定微信卡片（仅返回昵称、头像缩略图与到期时间） |
| **电脑微信一键** | `POST /api/auth/desktop-wechat/one-click` | 点击一键免扫登录（原子轮换 `device_token`，管理端可选叠加 Passkey） |
| **电脑微信一键** | `POST /api/auth/desktop-wechat/push-confirm` | 向电脑微信聊天窗推送一次性登录确认卡片（路线 2 跨浏览器桥接） |
| **设备与绑定** | `GET /api/auth/devices` / `DELETE /api/auth/devices/:id` | 查看与远程踢下线已绑定电脑，支持多凭据绑定/解绑 |
| **大屏配对** | `POST /api/auth/device-pair/init` & `POST /api/auth/device-pair/approve` | 教室大屏 `:3103` 免密单场课堂授权配对 |
| **家长认领** | `POST /api/auth/guardian/claim` | 家长账号认领孩子 `SZ-xxx` 匿名档案 |

### 6.2 登录界面视觉与交互设计规范（严格对齐 KidDirector v2.1 美学）

- **画布与配色**：温润米白画布 `#F6F5F2` + 纯白居中圆角卡片（`rounded-3xl`，宽度 `420px`）+ 唯一主强调色 `#E06D3B`（微信确认按钮克制使用语义绿 `#07C160` 仅作微信品牌识别，不堆砌彩色 Emoji）。
- **智能首屏分流逻辑**：
  1. **若检测到本机已绑定电脑微信（`hint` 命中）**：首屏置顶展示「已绑定微信快捷卡片（头像 + 昵称 + **一键进入中控台** 大按钮）」，下方折叠「切换其他微信扫码」与「使用账号密码登录」；
  2. **若为新设备**：首屏默认呈现干净的 **微信扫码区域**（支持一键切换「用电脑微信确认登录」），右侧/底部提供低调的 Tab 切换 **「账号密码登录」**；
  3. 卡片底部明确展示角色隔离徽章（如「当前入口：教师中控台 `:3102`」）及「公用讲台电脑请勾选 4 小时自动解绑」温馨提醒。

---

## 七、安全威胁建模（STRIDE）与防御清单

| 威胁场景 | 攻击手法 | 强制防御措施 |
| :--- | :--- | :--- |
| **扫码钓鱼（QRLJacking）** | 攻击者截屏登录二维码诱导受害者扫码 | 二维码 180 秒短效过期；扫码确认页明确显示登录端口、城市与设备名称；`exchangeCode` 绑定原浏览器 `csrfState` Cookie，跨设备无法消费 |
| **桌面一键令牌窃取/重放** | 恶意脚本或复制 Cookie 重放 `device_token` | `HttpOnly + SameSite=Lax` 防 JS 读取；服务端仅存哈希；**每次一键登录强制轮换新 Token**，若检测到旧 Token 二次重放立即吊销整条设备链并告警 |
| **公用讲台电脑残留登录态** | 上一节老师下课忘退出，下一节误操作 | 提供「公用讲台模式（4 小时自动失效）」与一键「下课安全离席（清会话 + 解绑本机）」按钮 |
| **跨端口越权访问** | 家长拿到有效 Cookie 尝试访问 `:3100` 管理台 | 网关层 403 路径隔离 + 服务端中间件校验 `session.role` 与目标端口白名单，双重硬拦截 |
| **微信 AccessToken 并发打爆** | 多实例并发刷新导致旧 Token 失效 | 后端单点分布式锁/单飞（Singleflight）缓存 `access_token`，提前 10 分钟异步续期 |
| **儿童身份信息泄露** | 绑定家长后误把家长真实信息暴露给学生端或大屏 | 数据库硬隔离：`growth_profiles` 永远只存匿名代号与昵称；大屏与导出报告绝不联查 `users` 表 |
| **离职教师权限残留** | 离职后仍持有 30 天桌面快捷登录权 | 管理员在 `:3100` 禁用账号时，服务端事务同步清空该用户全部 `auth_sessions` 与 `trusted_devices`，秒级全端踢下线 |

---

## 八、渐进式演进与实施排期建议（供后续立项评审）

> **重要说明**：根据当前要求，本设计方案**暂不进入编码开发阶段**，生产系统继续保持免登录零阻力演示态；待用户评审拍板后，可按以下三阶段平滑启用（通过环境变量 `AUTH_MODE=off|optional|enforced` 无缝灰度切换）：

1. **Phase A（约 2–3 天 · 最小闭环）**：引入 Better Auth 同构模块，落地「账号密码登录 + 管理员/教师/家长 RBAC + `AUTH_MODE=optional` 灰度开关 + 大屏配对码」，不依赖微信资质审批即可在内网与测试环境全通。
2. **Phase B（约 2 天 · 微信双通道与电脑微信一键登录）**：完成微信开放平台/服务号主体对接，上线「微信扫码 + UnionID 合并 + 绑定电脑微信可信设备一键点击登录（含 Touch ID / Windows Hello Passkey）+ 电脑微信确认卡片桥接」。
3. **Phase C（按需扩展 · 多机构 SaaS 与 OIDC 联邦）**：引入多校区 `tenants` 隔离，提供标准 OIDC 联邦接口以无缝对接 **Casdoor / Logto** 或合作学校既有统一身份认证系统。
