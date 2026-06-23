# AI电商运营工作台开发规则

本文件是项目长期开发的硬规则。后续多个会话并行开发时，所有会话都必须遵守。

## 1. 文档命名规范

### 1.1 总体文档

| 类型 | 路径 | 命名 |
|---|---|---|
| 架构文档 | `docs/architecture/` | `序号-英文主题.md` |
| 开发规则 | `docs/rules/` | `序号-英文主题.md` |
| 模块文档 | `docs/modules/模块编号-英文名/` | 固定文件名 |

示例：

```text
docs/architecture/02-technical-architecture.md
docs/architecture/03-module-implementation-map.md
docs/rules/01-development-rules.md
docs/modules/AI-001-customer-service/README.md
docs/modules/AI-001-customer-service/prd.md
docs/modules/AI-001-customer-service/api.md
docs/modules/AI-001-customer-service/database.md
docs/modules/AI-001-customer-service/tasks.md
```

### 1.2 单模块开发说明书

每个需求模块都要有独立文档目录：

```text
docs/modules/AI-001-customer-service/
  README.md          # 模块总说明
  prd.md             # 业务需求说明
  api.md             # API 说明
  database.md        # 数据库说明
  tasks.md           # 后台任务说明
  test-plan.md       # 测试验收说明
```

命名规则：

| 需求 | 文档目录 |
|---|---|
| AI-001 智能客服 | `docs/modules/AI-001-customer-service/` |
| AI-002 主图设计 | `docs/modules/AI-002-main-image/` |
| AI-003 详情页设计 | `docs/modules/AI-003-detail-page/` |
| AI-004 短视频基础 | `docs/modules/AI-004-basic-video/` |
| AI-005 短视频进阶 | `docs/modules/AI-005-advanced-video/` |
| AI-006 自动种草 | `docs/modules/AI-006-publishing-agent/` |
| AI-007 图片翻译 | `docs/modules/AI-007-image-translation/` |
| AI-008 关键词优化 | `docs/modules/AI-008-keyword-optimization/` |
| AI-009 自动化报表 | `docs/modules/AI-009-auto-report/` |
| AI-010 风险预警 | `docs/modules/AI-010-risk-alert/` |

## 2. 代码目录规范

正式架构建议：

```text
apps/web/
apps/api/
packages/shared/
packages/ui/
infra/
docs/
storage/
```

第一阶段采用 **模块化单体**：

- 一个前端应用。
- 一个后端 API 应用。
- 一个 MySQL 主业务库。
- 一个 Redis。
- 一个向量库。
- 一个统一文件中心。

不要一开始拆微服务或微前端。只有当某个模块已经稳定、边界清楚、性能或部署确实需要时，才讨论拆分。

### 2.1 前端模块目录

```text
apps/web/src/modules/customer-service/
apps/web/src/modules/content-factory/
apps/web/src/modules/report/
apps/web/src/modules/risk-alert/
apps/web/src/modules/keyword-optimization/
apps/web/src/modules/publishing-agent/
```

内容工厂下面必须继续拆独立子模块，不能把所有生成能力塞进一个页面：

```text
apps/web/src/modules/content-factory/main-image/          # AI-002 主图
apps/web/src/modules/content-factory/detail-page/         # AI-003 详情页
apps/web/src/modules/content-factory/image-translation/   # AI-007 图片翻译
apps/web/src/modules/content-factory/basic-video/         # AI-004 短视频基础
apps/web/src/modules/content-factory/advanced-video/      # AI-005 短视频进阶
```

每个子模块必须有自己的页面、路由、任务类型、历史记录和验收标准。

前端模块内建议：

```text
module-name/
  pages/
  components/
  api/
  hooks/
  types.ts
  routes.tsx
```

### 2.2 后端模块目录

```text
apps/api/src/modules/customer-service/
apps/api/src/modules/content-factory/
apps/api/src/modules/report/
apps/api/src/modules/risk-alert/
apps/api/src/modules/keyword-optimization/
apps/api/src/modules/publishing-agent/
```

后端内容工厂也必须按子模块拆开：

```text
apps/api/src/modules/content-factory/main-image/
apps/api/src/modules/content-factory/detail-page/
apps/api/src/modules/content-factory/image-translation/
apps/api/src/modules/content-factory/basic-video/
apps/api/src/modules/content-factory/advanced-video/
```

后端模块内建议：

```text
module-name/
  controllers/
  services/
  jobs/
  dto/
  repositories/
  policies/
  module.ts
```

## 3. API 调用规范

### 3.1 路径规范

所有业务 API 必须以 `/api/v1` 开头。

格式：

```text
/api/v1/{module}/{resource}
```

示例：

```text
GET    /api/v1/reports/templates
POST   /api/v1/reports/imports
POST   /api/v1/reports/runs
GET    /api/v1/risk-alerts
POST   /api/v1/customer-service/knowledge-bases
POST   /api/v1/content-factory/main-images/generate
```

### 3.2 返回格式

成功返回：

```json
{
  "success": true,
  "data": {},
  "requestId": "req_xxx"
}
```

失败返回：

```json
{
  "success": false,
  "error": {
    "code": "MODEL_TIMEOUT",
    "message": "模型调用超时，请稍后重试"
  },
  "requestId": "req_xxx"
}
```

分页返回：

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 100
    }
  },
  "requestId": "req_xxx"
}
```

### 3.3 API 设计规则

| 规则 | 说明 |
|---|---|
| 前端不能直接调模型 API | 必须走后端模型网关 |
| 前端不能直接连数据库 | 所有数据走后端 API |
| API 必须有版本号 | 使用 `/api/v1` |
| API 必须有 requestId | 方便排查问题 |
| 耗时操作必须异步 | 生成图片、视频、知识库入库等都走任务 |
| 删除必须软删除优先 | 不做随意物理删除 |
| 自动发布/投放必须留痕 | 记录操作者、时间、参数、结果 |
| 素材生成不走审核卡点 | 主图、详情页、翻译图、视频脚本等可生成后直接入库或下载 |
| 自动执行必须确认 | 发布、投放、改标题、自动回复、外部平台自动填写必须人工确认 |
| 模块 API 必须可独立测试 | 每个模块的 API 能用独立样例数据跑通 |
| API Key 不出现在请求体 | 前端只选择模型配置 ID，不传密钥 |

补充硬规则：

- 所有抠图、生图、生视频、AI 优化提示词等耗时动作，都不能用全页遮罩或全局 `disabled` 锁住页面。
- 点击耗时动作后，只能禁用当前动作按钮或当前图片卡片；其他上传、编辑、查看、设置、历史记录等功能必须继续可操作。
- 弹窗只用于确认和编辑输入，确认后应立即关闭或允许关闭；不得让用户卡在弹窗里等待模型返回。
- 图片融合默认只使用商品主体素材，优先使用抠图结果；没有抠图时才允许回退商品原图，不得把参考主图混入融合主体。
- AI 优化提示词默认必须要求输出纯正文，不输出 Markdown、代码块、标题层级或过程解释。
- 页面必须明确区分“设计要求”和“最终生图提示词”：设计要求只是最终提示词的一部分，最终提示词由系统提示词、商品信息、卖点、价格、风格、素材规则和合规约束拼接而成。

## 4. 数据库规范

### 4.1 数据库选择

| 类型 | 选择 |
|---|---|
| 主业务库 | MySQL 8 |
| 向量库 | Qdrant，或后续改 PostgreSQL + pgvector |
| 缓存/队列 | Redis |
| 文件 | 本地 storage，后续 MinIO/云 OSS |

### 4.2 表命名

使用小写英文和下划线。

通用表：

```text
users
roles
permissions
files
model_providers
model_configs
jobs
audit_logs
notification_channels
```

模块表建议加业务前缀：

```text
report_templates
report_runs
risk_alerts
cs_knowledge_bases
cs_documents
content_assets
content_generation_tasks
keyword_terms
publish_tasks
```

### 4.3 字段命名

统一使用小写英文和下划线：

```text
id
tenant_id
created_by
updated_by
created_at
updated_at
deleted_at
status
metadata_json
```

### 4.4 必备字段

大多数业务表建议包含：

| 字段 | 说明 |
|---|---|
| id | 主键 |
| tenant_id | 所属客户/店铺/组织 |
| status | 状态 |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |

面向未来卖给多商家的要求：

**所有核心业务表都必须预留 `tenant_id`。**

不允许后期再临时补租户隔离，否则数据库、权限、文件、任务、日志都会返工。

### 4.5 迁移规则

- 所有表结构变化必须走迁移文件。
- 不允许直接手动改数据库后不留记录。
- 生产数据不允许随意清空。
- 批量删除必须先列清单并确认。

## 5. 模型调用规范

### 5.1 统一入口

所有模型调用走：

```text
ModelGatewayModule
```

业务模块只能说：

- 我要生成文案。
- 我要生成图片。
- 我要做 OCR。
- 我要做 Embedding。

不能自己直接保存 API Key、拼接外部模型地址。

后续统一采用：

| 概念 | 说明 |
|---|---|
| 模型配置池 `configs` | 保存 CPA URL、模型名、模型类型、启用状态和后端密钥引用 |
| 功能调用路由 `routes` | 定义某个模块、某个用途默认调用哪个模型配置 |
| 配置 ID `modelConfigId` | 业务模块唯一允许保存或传递的模型引用 |

默认模型：

| 类型 | 默认模型 | 默认配置 |
|---|---|---|
| 语言 | `gpt-5.5` | `model_cpa_chat_default` |
| 图片 | `gpt-image-2` | `model_cpa_image_default` |
| 视频 | 空 | `model_cpa_video_default`，默认关闭 |

新 AI 功能必须先定义 `module + purpose + modelType`，再在设置中心或默认路由里绑定模型配置。详细规则见 `docs/rules/03-model-gateway-commercial-standard.md`。

创作类模块的功能点、迭代顺序、模型路由和验收循环见 `docs/requirements/00-requirements-master-plan.md`。后续开发 AI-002、AI-003、AI-004、AI-005、AI-007 时必须同步维护对应模块文档。

办公电脑开发约束：

- 不在本机部署大模型。
- 不下载大模型权重。
- 文本、图片、视频、Embedding、OCR 默认走 API。
- 本地只验证业务流程、数据流、错误处理和页面交互。

### 5.2 必须记录日志

每次模型调用记录：

| 字段 | 说明 |
|---|---|
| provider | 模型供应商 |
| model | 模型名称 |
| module | 调用模块 |
| purpose | 用途 |
| input_summary | 输入摘要 |
| output_summary | 输出摘要 |
| token_usage | token 用量，如有 |
| cost_estimate | 成本估算，如有 |
| duration_ms | 耗时 |
| status | 成功/失败 |
| error_message | 失败原因 |

### 5.3 安全规则

- API Key 不进入前端。
- API Key 不写死在代码。
- API Key 不提交 Git。
- 前端设置中心可以作为一次性录入入口，但不能本地持久保存 API Key。
- 后端返回配置时只能返回 `hasApiKey`，不能返回明文 API Key。
- 本地开发用 `.env.local`。
- 生产环境用服务器环境变量或密钥管理。

## 6. 后台任务规范

### 6.1 哪些必须走任务

| 场景 | 是否必须走任务 |
|---|---|
| 图片生成 | 必须 |
| 视频生成 | 必须 |
| 批量抠图 | 必须 |
| 知识库入库 | 必须 |
| Excel 大文件导入 | 必须 |
| 自动报表生成 | 必须 |
| 风险扫描 | 必须 |
| 自动发布草稿 | 必须 |

任务中心只负责让耗时动作可追踪，不等于审核中心。素材生成任务完成后可以直接进入“可用”状态；只有自动发布、自动投放、自动回复、自动填写外部平台这类动作，才需要额外的人工确认状态。

### 6.2 任务状态

统一状态：

```text
pending
running
succeeded
failed
cancelled
retrying
```

### 6.3 任务记录

任务表至少记录：

| 字段 | 说明 |
|---|---|
| id | 任务 ID |
| type | 任务类型 |
| module | 所属模块 |
| status | 状态 |
| progress | 进度 |
| input_json | 输入 |
| output_json | 输出 |
| error_message | 错误 |
| started_at | 开始时间 |
| finished_at | 完成时间 |

## 7. 文件和素材规范

### 7.1 文件必须统一进入文件中心

所有上传文件，包括：

- 商品图。
- 参考图。
- 详情页。
- 视频。
- Excel。
- PDF。
- Word。
- 说明书。

都必须进入 `FileModule` 管理。

### 7.2 文件元数据

至少记录：

| 字段 | 说明 |
|---|---|
| original_name | 原文件名 |
| storage_path | 存储路径 |
| mime_type | 文件类型 |
| size_bytes | 文件大小 |
| checksum | 文件指纹 |
| module | 来源模块 |
| purpose | 用途 |

## 8. 权限规范

第一版至少支持角色：

| 角色 | 权限 |
|---|---|
| admin | 全部权限 |
| manager | 查看报表、审核发布、管理规则 |
| operator | 使用报表、内容生成、关键词工具 |
| customer_service | 使用客服助手 |
| designer | 使用内容工厂 |
| viewer | 只读 |

所有高风险动作必须校验权限：

- 自动发布。
- 自动投放。
- 删除文件。
- 删除知识库。
- 修改模型配置。
- 修改平台连接。

## 9. 日志规范

必须记录三类日志：

| 日志 | 说明 |
|---|---|
| 操作日志 | 谁在什么时候做了什么 |
| 模型调用日志 | 哪个模块调用了什么模型，结果如何 |
| 自动化执行日志 | 自动抓取、自动填草稿、自动发布等执行过程 |

## 10. 页面、视觉和文案规则

### 10.1 继承旧版视觉

正式前端必须继承当前 AI-002 原型已经形成的视觉习惯，包括浅色工作台、清楚的上传区、生成结果区、设置抽屉、图片预览、下载操作和明确的失败提示。

可以把样式整理得更统一，但不能另起一套完全不同的视觉，也不能做成营销官网式页面。

正式视觉基准为“高级浅色电商运营工作台”：暖纸面背景、深青绿主操作、香槟金弱点缀、细边框、分层阴影、清楚对齐。不能退回普通后台模板，也不能为了装饰牺牲图片查看、任务状态和表单效率。

### 10.2 左侧大目录可折叠

正式工作台左侧一级目录必须可折叠：

- 展开时显示完整菜单名。
- 折叠时保留图标和悬浮提示。
- 内容工厂的 AI-002、AI-003、AI-007、AI-004、AI-005 必须能在展开和折叠状态下进入。
- 折叠状态不能挡住主内容区，也不能让页面横向滚动。

### 10.3 本地和正式文案不分两套

页面上的按钮、菜单、状态、错误提示、空状态文案，本地开发和正式环境使用同一套中文文案。

允许环境不同的是接口地址、密钥、开关和测试数据；不允许出现“本地一套说法、正式一套说法”，否则截图验收和用户培训都会混乱。

### 10.4 图片交互硬规则

- 所有上传图、抠图图、多视角参考图、生成图、历史图和缩略图都必须支持点击放大查看。
- 统一复用图片预览组件，不允许每个模块自己做一套不一致的放大弹窗。
- 图片缩略图必须有稳定宽高，不允许因为图片比例变化导致布局跳动或按钮错位。
- 透明抠图必须使用棋盘格背景，不能让用户误以为白底就是透明底。
- 图片工作台的页面会话缓存不得保存 `blob:` 临时地址作为刷新恢复来源；刷新后必须优先使用文件中心稳定地址，页面关闭后允许丢失本地缓存。
- 图片生成等长任务刷新恢复时，前端必须向后端核对任务最新状态；不能因为浏览器缓存里还是 `running` 就长期显示“正在生成”。
- 抠图、压缩、OCR、视频帧抽取等重计算必须放到 Web Worker、后端任务或异步队列，不能卡住页面主线程。
- 批量图片任务必须逐条回填结果，不能等全部完成后一次性刷新。

## 11. 多会话并行开发规则

多个会话并行开发时：

- 每个会话先读 `docs/INDEX.md`。
- 每个会话只负责一个模块或一个明确任务。
- 不要在没有说明的情况下改其他模块。
- 新增模块必须先建 `docs/modules/模块编号-英文名/` 文档。
- 先改文档，再做实现。
- 每次修改后更新对应模块 README。
- 不要删除不理解的文件。
- 不要把 API Key、账号密码写入文档或代码。

## 12. 验收规则

一个模块算完成，至少满足：

| 项目 | 要求 |
|---|---|
| 页面 | 能打开、能操作 |
| API | 有接口、有错误提示 |
| 数据库 | 数据能保存、能查询 |
| 任务 | 耗时任务有进度和结果 |
| 日志 | 关键动作可追踪 |
| 文档 | README、API、数据库说明齐全 |
| 测试 | 至少完成一次真实流程验证 |
| 视觉 | 继承旧版视觉并符合统一设计系统 |
| 导航 | 左侧大目录可折叠，模块入口清楚 |
| 文案 | 本地和正式环境显示同一套中文文案 |

内容工厂子模块还必须满足：

| 项目 | 要求 |
|---|---|
| 独立入口 | AI-002、AI-003、AI-007、AI-004、AI-005 不混在同一个页面 |
| 独立任务 | 每个子模块有自己的任务类型和历史记录 |
| 素材生成 | 生成、下载、入库不需要审核 |
| 自动执行 | 发布、投放、回复、外部平台填写必须人工确认 |

## 13. 禁止事项

- 禁止前端直接调用大模型 API。
- 禁止把 API Key 写在前端。
- 禁止每个模块各自乱建一套配置。
- 禁止只做静态 HTML 页面冒充功能。
- 禁止无日志自动发布或自动投放。
- 禁止把普通素材生成做成必须审核后才能下载或入库。
- 禁止本地环境和正式环境显示两套不一致的页面文案。
- 禁止不经确认批量删除文件、数据、表。
- 禁止把大素材、生成图片、视频提交到 Git。
