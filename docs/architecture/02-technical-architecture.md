# AI电商运营工作台总体技术架构说明

## 1. 产品定位

项目名称建议：

**AI电商运营工作台**

它不是单个页面工具，也不是 Dify、n8n、ComfyUI 这类底层工具的简单拼装，而是一个面向运营、客服、设计、管理者的统一业务系统。

最终用户只需要打开一个网页，就能完成：

- 自动报表。
- 风险预警。
- 客服知识库。
- 主图生成。
- 详情页生成。
- 短视频生成。
- 图片翻译。
- 关键词优化。
- 自动种草和发布辅助。

## 2. 总体原则

| 原则 | 说明 |
|---|---|
| 前后端分离 | 前端只负责页面和交互，后端负责数据、业务规则、模型调用 |
| 本地先跑通 | 所有数据库、文件、任务、API 调用先在本地闭环 |
| 模块化扩展 | 每个需求是独立业务模块，未来可新增模块 |
| 统一底座 | 用户、权限、文件、模型、通知、任务、日志统一管理 |
| AI 能力可替换 | 不把系统绑死在某一个模型或平台 |
| 模型 API-only | 公司办公电脑不部署大模型，文本、图片、视频、OCR、Embedding 默认走 API |
| 模块化单体优先 | 第一阶段不拆微服务，先在一个后端中保持强模块边界 |
| 业务模块可插拔 | 每个大模块可独立启用、停用、测试、验收 |
| 适配器隔离外部能力 | 模型、平台接口、通知、向量库、文件存储都通过适配器接入 |
| 租户隔离预留 | 从第一版起预留 `tenant_id`，便于未来卖给多商家 |
| 自动执行要谨慎 | 前期以“AI 生成建议 + 人工确认”为主 |
| 所有外部调用留痕 | 模型调用、平台调用、自动发布都要有日志 |
| 继承旧版视觉 | 正式工作台必须延续当前 AI-002 原型已验证的浅色工作台、上传区、生成结果区、设置抽屉和图片预览体验 |
| 素材生成不审核 | 主图、详情页、翻译图、视频脚本等素材生成后可直接下载或入库 |
| 自动执行才确认 | 发布、投放、自动回复、改标题、外部平台自动填写必须人工确认 |
| 文案不分本地/正式 | 本地开发和正式环境使用同一套中文页面文案 |

## 3. 当前技术栈与演进目标

### 3.1 前端

| 项目 | 当前采用 | 后续演进 |
|---|---|---|
| 框架 | React + Vite + TypeScript | 保持 |
| UI 组件 | `packages/ui` 自建轻量工作台组件 | 可按需补充成熟后台组件库，但不能破坏现有视觉系统 |
| 状态管理 | React 本地状态 + 模块 hooks | 复杂列表/缓存场景再引入 React Query |
| 路由 | 当前使用 hash 路由和模块入口 | 模块增多后可引入 React Router |
| 图表 | 暂未接入 | 报表和风险预警模块再接 ECharts |
| 文件上传 | 各模块已有上传封装 | 收敛为统一文件中心上传组件 |

选择理由：

- 当前项目已经是 React + Vite，正式代码位于 `apps/web`。
- 后台运营系统更适合稳定、清晰、表格密集的 UI。
- 不建议继续把所有功能堆在一个 `App.tsx`。

### 3.2 后端

| 项目 | 当前采用 | 后续演进 |
|---|---|---|
| 框架 | Node.js 原生 HTTP + 模块类 | 商用复杂度上来后再评估 NestJS |
| 语言 | TypeScript，部分内容工厂模块仍为 CommonJS JS | 新增正式模块优先 TypeScript |
| 数据访问 | 内存仓库、本地 JSON、本地 storage | MySQL + 迁移文件；需要时再接 Prisma 或轻量 SQL 层 |
| API 文档 | 模块 `api.md` 文档 | 后续补 OpenAPI/Swagger |
| 认证 | Auth/User/RBAC 骨架 | 商用前补真实登录、JWT、权限校验 |
| 权限 | RBAC 数据结构预留 | 商用前接真实权限判断 |
| 定时任务 | 模块内轻量异步任务 | Redis + BullMQ 或同类队列 |
| 队列 | 当前为轻量任务状态 | 商用前接 Redis 队列 |

选择理由：

- 当前轻量实现适合快速验证前后端闭环。
- 商用前必须补真实数据库、队列、权限、日志持久化和密钥管理。
- 如果模块继续增多，再评估是否迁到 NestJS/Prisma；不要在当前阶段为框架迁移打断业务闭环。

### 3.3 数据库和基础设施

| 类型 | 推荐 | 作用 |
|---|---|---|
| 业务数据库 | MySQL 8 | 用户、商品、任务、报表、预警、模块数据 |
| 缓存/队列 | Redis | 队列、任务状态、临时缓存 |
| 向量库 | Qdrant，或 PostgreSQL + pgvector | 客服知识库检索 |
| 文件存储 | 本地 storage，后续 MinIO/云 OSS | 图片、视频、Excel、文档 |
| 自动化浏览器 | Playwright | 平台后台抓取、自动填草稿 |
| 模型接口 | OpenAI 兼容接口 + 各模型供应商 API | 统一模型调用 |

### 3.4 架构模式

| 模式 | 本项目采用方式 |
|---|---|
| DDD 限界上下文 | 报表、风险预警、客服、内容工厂、关键词、自动执行分别作为业务上下文 |
| 模块化单体 | 第一阶段在一个后端项目内按 Module 隔离，不急着拆微服务 |
| 六边形架构 | 外部模型、平台 API、通知、文件存储、向量库都做成适配器 |
| 12-Factor | 配置走环境变量，MySQL/Redis/Qdrant/MinIO 都视为可替换服务 |
| API-First | 每个模块先定义 API，再并行开发前后端 |
| Strangler Fig 渐进迁移 | 当前 AI-002 原型不推倒重来，逐步迁到正式架构 |

关于 MySQL 和向量库：

- 主业务库建议用 MySQL，符合你的预期，也便于后续交付给传统企业。
- 客服知识库不建议硬塞进 MySQL，因为向量检索不是 MySQL 的强项。
- 建议单独加一个向量库，例如 Qdrant。
- 如果未来想减少组件，也可以改成 PostgreSQL + pgvector，但第一版不强制。

## 4. 总体架构图

```mermaid
flowchart TD
    User["运营/客服/管理者"] --> Web["前端 Web 工作台"]
    Web --> API["后端 API 网关"]

    API --> Auth["用户权限模块"]
    API --> Core["通用底座模块"]
    API --> Modules["业务模块层"]

    Core --> ModelGateway["模型网关"]
    Core --> FileCenter["文件/素材中心"]
    Core --> JobCenter["任务中心"]
    Core --> Notify["通知中心"]
    Core --> Audit["日志审计"]

    Modules --> Report["自动化报表"]
    Modules --> Alert["风险预警"]
    Modules --> CustomerService["客服知识库"]
    Modules --> ContentFactory["内容工厂"]
    Modules --> Keyword["关键词优化"]
    Modules --> Publish["自动种草/发布辅助"]

    API --> MySQL["MySQL 业务库"]
    API --> Redis["Redis 队列/缓存"]
    CustomerService --> VectorDB["Qdrant/向量库"]
    FileCenter --> Storage["本地 storage/MinIO/云 OSS"]

    ModelGateway --> LLM["大模型 API"]
    ModelGateway --> ImageModel["图片模型 API"]
    ModelGateway --> VideoModel["视频模型 API"]
    Publish --> Playwright["浏览器自动化"]
```

## 5. 推荐项目目录

正式项目建议改成 Monorepo：

```text
ai-ecommerce-workbench/
  apps/
    web/                         # 前端工作台
    api/                         # 后端 API
  packages/
    shared/                      # 前后端共享类型
    ui/                          # 可复用 UI 组件
  infra/
    docker-compose.local.yml     # 本地 MySQL/Redis/Qdrant/MinIO
    mysql/
    redis/
    qdrant/
  storage/                       # 本地上传文件，不进 Git
  docs/
    architecture/
    rules/
    modules/
  scripts/
    dev/
    migration/
```

当前已有原型项目可以迁移为：

```text
apps/web/src/modules/content-factory/main-image/
apps/api/src/modules/content-factory/main-image/
```

## 6. 后端模块分层

后端建议分成两类模块：

### 6.1 通用底座模块

| 模块 | 作用 |
|---|---|
| AuthModule | 登录、用户、角色、权限 |
| TenantModule | 店铺/客户/组织，多客户时使用 |
| FileModule | 文件上传、下载、素材管理 |
| ModelGatewayModule | 统一管理大模型、图片模型、视频模型 API |
| JobModule | 异步任务、进度、失败重试 |
| NotificationModule | 邮件、企业微信、飞书、短信、站内提醒 |
| AuditLogModule | 操作日志、模型调用日志、自动化执行日志 |
| PlatformConnectionModule | 京东、淘宝、拼多多等平台连接配置 |

### 6.2 业务大模块

| 模块 | 对应需求 |
|---|---|
| ReportModule | AI-009 自动化报表 |
| RiskAlertModule | AI-010 风险预警 |
| CustomerServiceModule | AI-001 智能客服 |
| ContentFactoryModule | AI-002、AI-003、AI-004、AI-005、AI-007 |
| KeywordOptimizationModule | AI-008 关键词智能优化 |
| PublishingAgentModule | AI-006 自动种草 |

特别说明：

`ContentFactoryModule` 不允许变成大杂烩。它下面必须继续拆子功能：

```text
content-factory/
  main-image/          # AI-002 主图
  detail-page/         # AI-003 详情页
  basic-video/         # AI-004 短视频基础
  advanced-video/      # AI-005 短视频进阶
  image-translation/   # AI-007 图片翻译
```

这些子功能共用素材中心、模型网关、任务中心，但业务页面、任务类型、数据表、验收标准要分开。

内容工厂的左侧菜单必须展示为独立子入口。左侧大目录折叠后，也要能通过图标或悬浮提示进入这些子模块。

验收标准：

| 子模块 | 必须独立 |
|---|---|
| AI-002 主图 | 页面、任务类型、历史记录、输出结果 |
| AI-003 详情页 | 页面、分屏结构、任务类型、历史记录 |
| AI-007 图片翻译 | 页面、OCR/翻译任务、校对记录 |
| AI-004 短视频基础 | 页面、脚本/分镜/字幕任务 |
| AI-005 短视频进阶 | 页面、矩阵计划、系列脚本记录 |

这些子模块可以复用同一个 `ContentFactoryModule`，但不能混成一个“大生成页面”。

每个业务模块内部统一拆成：

```text
module-name/
  controllers/       # 对外 API
  services/          # 业务逻辑
  jobs/              # 后台任务
  dto/               # 入参/出参定义
  repositories/      # 数据访问
  policies/          # 权限和业务规则
  module.ts
```

## 7. 模型网关设计

所有模型调用必须经过后端 `ModelGatewayModule`，前端不能直接调用模型。

公司办公电脑约束下，模型策略是：

**不本地部署大模型，默认全部走 API。**

### 7.1 为什么要统一模型网关

- API Key 不能暴露给前端。
- 不同模型供应商格式不同，需要统一。
- 需要记录调用日志和成本。
- 需要失败重试、超时控制、敏感词检查。
- 后续可以随时切换模型，不影响业务模块。

### 7.2 模型网关必须处理的通用问题

| 问题 | 统一处理方式 |
|---|---|
| 超时 | 设置每类模型默认超时时间，前端显示可重试 |
| 供应商故障 | 支持备用模型或提示切换 |
| 额度不足 | 返回明确错误，记录日志，不让业务模块自己兜底 |
| 成本失控 | 按租户、模块、任务记录用量和成本估算 |
| 失败重试 | 只对安全可重试任务自动重试，发布/投放类动作不自动重试 |
| 敏感信息 | 输入摘要入日志，原始敏感数据避免明文记录 |
| 输出审核 | 高风险输出进入人工确认流 |

这里的高风险输出主要指自动执行动作，不指普通素材生成。主图、详情页图片、图片翻译、视频脚本和分镜可以直接生成、下载、入库；发布、投放、自动回复、平台标题修改、外部平台自动填写才进入人工确认流。

### 7.3 模型类型

| 类型 | 用途 |
|---|---|
| Chat Model | 客服问答、文案生成、报表总结、关键词分析 |
| Embedding Model | 客服知识库向量化 |
| Image Model | 主图、详情页、图片修复 |
| Video Model | 短视频生成 |
| OCR Model | 图片文字识别 |
| Speech Model | 配音、口播、语音转文字 |

### 7.4 模型配置

模型配置采用“模型配置池 + 功能调用路由”：

| 字段 | 说明 |
|---|---|
| id | 模型配置 ID，业务模块只引用这个 ID |
| provider | 供应商，当前默认 CPA，后续可扩展 OpenAI、通义、火山、DeepSeek |
| base_url | API 地址 |
| api_key_secret_ref | 生产环境密钥引用；本地验收可由后端保存到 gitignore 的 `storage/` |
| model_name | 模型名 |
| model_type | chat、image、video、embedding、ocr |
| enabled | 是否启用 |
| has_api_key | 返回给前端的安全标记，不返回明文密钥 |

功能调用路由：

| 字段 | 说明 |
|---|---|
| module | 模块名，例如 `content-factory/main-image` |
| purpose | 用途，例如 `main_image_generation` |
| model_type | 模型类型 |
| model_config_id | 绑定的模型配置 ID |

业务模块只传 `modelConfigId`，或让后端按 `module + purpose + model_type` 自动选择默认路由。不能在业务模块中写死模型名、CPA URL 或 API Key。

### 7.5 模型适配器规范

每个模型供应商必须实现统一接口：

| 接口 | 用途 |
|---|---|
| `chat()` | 文案、客服、报表总结、关键词分析 |
| `embed()` | 知识库向量化 |
| `generateImage()` | 主图、详情页素材 |
| `generateVideo()` | 视频生成 |
| `ocr()` | 图片文字识别 |

业务模块只调用模型网关，不关心底层供应商是谁。

## 8. 客服知识库架构

```mermaid
flowchart TD
    Upload["上传文档/FAQ/说明书/详情页"] --> Parse["解析文本"]
    Parse --> Chunk["拆分知识片段"]
    Chunk --> Embed["生成向量"]
    Embed --> VectorDB["存入向量库"]
    Chunk --> MySQL["知识片段元数据存 MySQL"]

    Question["客服/用户提问"] --> Retrieve["向量检索相关资料"]
    Retrieve --> Prompt["组装问题和资料"]
    Prompt --> LLM["调用大模型"]
    LLM --> Answer["生成答案"]
    Answer --> Cite["展示答案来源"]
    Cite --> Human["人工确认或自动回复"]
```

第一版建议：

- 做“客服辅助模式”。
- 客服输入问题，AI 给推荐答案。
- 答案带来源。
- 人工确认后发送。

第二版再做：

- 高置信度自动回复。
- 低置信度转人工。
- 平台聊天窗口对接。

## 9. 数据采集方式

数据来源分三档：

| 方式 | 优先级 | 说明 |
|---|---|---|
| 官方 API | 最高 | 稳定，适合长期生产 |
| Excel 导入 | 第一版最推荐 | 快速跑通，避免卡在接口权限 |
| 浏览器自动化 | 补充 | 可用于无接口场景，但不稳定 |

第一版建议：

- 自动化报表先用 Excel 导入。
- 风险预警先用 Excel/手工导入数据跑规则。
- 客服知识库先用文档上传。
- 主图生成先用素材上传。
- 关键词优化先支持后台导出的关键词表。

## 10. 本地到云端部署路线

本地开发阶段：

```text
Web 本地开发服务
API 本地开发服务
Docker MySQL
Docker Redis
Docker Qdrant
本地 storage
外部模型 API
```

云端部署阶段：

```text
前端静态资源部署
后端 API 容器部署
云 MySQL 或自建 MySQL
云 Redis 或自建 Redis
Qdrant/向量库容器
对象存储 OSS/COS/S3
Nginx/网关
HTTPS 域名
```

本地和云端必须保持同一套环境变量规范，减少迁移成本。

## 11. 第一阶段搭建目标

第一阶段不要继续写单页功能，而是先搭完整骨架：

| 步骤 | 目标 |
|---|---|
| 1 | 建立正式目录结构 |
| 2 | 建立 Docker 本地基础服务 |
| 3 | 建立后端 API 骨架 |
| 4 | 建立前端工作台壳子 |
| 5 | 建立用户、文件、模型配置、任务、日志模块 |
| 6 | 把 AI-002 主图原型迁移成正式模块 |
| 7 | 新增自动化报表和风险预警模块骨架 |

前端工作台壳子的验收必须包含：继承旧版视觉、左侧大目录可折叠、内容工厂子入口独立、本地和正式文案一致。

## 12. 关键取舍

| 问题 | 建议 |
|---|---|
| 是否用 MySQL | 用，作为主业务库 |
| 是否用 PostgreSQL | 第一版不强制，除非想用 pgvector 一体化 |
| 是否用 Dify | 可以作为底层能力参考或早期接入，但不要让 Dify 成为最终用户入口 |
| 是否用 n8n | 可用于内部自动化流程，但核心业务数据仍在自己的系统 |
| 是否每个需求一个页面 | 是，但不是独立系统，而是同一个工作台的模块页面 |
| 是否每个模块独立数据库 | 不建议。一个 MySQL 实例，按模块划分表 |
| 是否前端直接调模型 | 不允许。必须后端统一代理 |
| 是否本地部署大模型 | 不建议。办公电脑只做轻量开发，模型能力走 API |
| 是否一开始微服务化 | 不建议。先模块化单体，边界清楚后再考虑拆分 |
| 是否一开始微前端 | 不建议。先统一前端壳子和设计系统，模块内部路由隔离即可 |

## 13. 官方参考资料

- NestJS 官方文档：https://docs.nestjs.com/
- Prisma 官方文档：https://www.prisma.io/docs
- React 官方文档：https://react.dev/learn
- Vite 官方文档：https://vite.dev/guide/
- Dify Docker Compose 自部署文档：https://docs.dify.ai/en/self-host/quick-start/docker-compose
- pgvector 官方仓库：https://github.com/pgvector/pgvector
- Qdrant 本地快速开始：https://qdrant.tech/documentation/quickstart/
