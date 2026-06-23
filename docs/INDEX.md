# AI电商运营工作台文档索引

本索引只保留当前可靠、可长期使用的项目文档。后续 Agent 开始工作时，优先阅读本文件和对应模块文档。

## 当前状态

| 范围 | 状态 |
|---|---|
| 正式工程目录 | 以 `apps/`、`packages/`、`docs/`、`infra/` 为准 |
| 旧原型 | 根目录旧 `src/`、`server/` 已清理，不再作为项目入口 |
| 前端 | `apps/web` 已有统一工作台、左侧可折叠菜单、内容工厂子入口 |
| 后端 | `apps/api` 已有健康检查、文件、任务、日志、模型网关等轻量底座 |
| 数据存储 | 当前阶段部分模块仍使用内存或本地 JSON；数据库文档是正式落地目标 |
| AI-002 主图 | 已进入正式内容工厂，支持上传、抠图、多视角参考、生成、历史、放大查看 |
| AI-003 详情页 | 已有独立入口和可演示闭环，仍需补真实数据库和任务队列 |
| AI-007 图片翻译 | 已有独立入口和最小闭环，支持源图入库、OCR 兜底、翻译、校对、渲染和预览下载 |
| AI-004 短视频基础 | 已有脚本 + 分镜 MVP、真实素材入库和基础合成生产包，真实视频生成待 CPA 视频模型接入 |
| AI-005 短视频进阶 | 已有策划 MVP，支持参考分析、热点匹配、系列计划、单条脚本和 AI-004 脚本/分镜导入 |
| AI-001 客服 | 已有最小演示闭环，真实向量库和自动回复未接入 |

## 必读文档

1. `AGENTS.md`
   - 项目级工作规则。
   - 说明沟通方式、删除规则、模型网关硬规则、UI 规则和验收要求。

2. `README.md`
   - 项目当前启动方式和可验收范围。
   - 说明正式工程目录和启动方式。

3. `docs/rules/01-development-rules.md`
   - 长期开发硬规则。
   - 包含目录、API、数据库、模型调用、文件、任务、权限、日志和页面规则。

4. `docs/rules/02-ai-api-cost-security-rules.md`
   - AI API 成本、安全、失败处理和风险等级规则。

5. `docs/rules/03-model-gateway-commercial-standard.md`
   - 模型配置池、功能调用路由、CPA URL/API Key 保存和业务接入规范。

6. `docs/architecture/02-technical-architecture.md`
   - 总体目标架构。
   - 其中 NestJS、Prisma、MySQL、Redis 等属于正式演进目标；当前代码仍有轻量阶段实现。

7. `docs/architecture/03-module-implementation-map.md`
   - 各 AI-xxx 需求对应的页面、后端模块、数据表和外部能力。

8. `docs/architecture/06-module-independence-standard.md`
   - 每个大模块独立启用、停用、测试、验收的标准。

9. `docs/parallel-development/task-board.md`
   - 当前任务状态和优先级。
   - 后续可逐步收敛为唯一项目路线图。

10. `docs/requirements/00-requirements-master-plan.md`
    - 10 条 AI 需求总地图。
    - 创作类模块的开发规范、验收循环、模型路由和待确认事项。

11. `docs/requirements/01-creative-feature-requirements.md`
    - 创作类每个功能点的开发需求、规范、验收标准和优先级。
    - 后续 loop 开发、迭代、验收的总控清单。

## 设计系统

| 文档 | 用途 |
|---|---|
| `docs/design-system/00-design-principles.md` | 平台视觉调性和设计原则 |
| `docs/design-system/01-design-tokens.md` | 颜色、字号、间距、圆角、阴影、状态色 |
| `docs/design-system/02-components-page-templates.md` | 通用组件和页面模板 |
| `docs/design-system/03-ai-interaction-content-production.md` | AI 交互、人工确认、素材生产规范 |
| `docs/design-system/04-content-factory-image-workbench.md` | 内容工厂图片类页面硬规则 |

## 模块文档

| 模块 | 文档目录 | 当前重点 |
|---|---|---|
| 通用底座 | `docs/modules/common-foundation/` | 文件、模型、任务、日志、权限、数据库草案 |
| AI-001 智能客服 | `docs/modules/AI-001-customer-service/` | 客服辅助、知识资料、来源引用、转人工 |
| AI-002 主图生成 | `docs/modules/AI-002-main-image/` | 主图生成、抠图、多视角参考、历史和测试 |
| AI-003 详情页 | `docs/modules/AI-003-detail-page/` | 分屏结构、文案、图片生成、导出 |
| AI-004 短视频基础 | `docs/modules/AI-004-basic-video/` | 脚本、分镜、封面、字幕、配音、视频生成 |
| AI-005 短视频进阶 | `docs/modules/AI-005-advanced-video/` | 热点匹配、参考分析、系列脚本、视频矩阵 |
| AI-007 图片翻译 | `docs/modules/AI-007-image-translation/` | OCR、翻译、校对、擦除、重排版 |

创作类跨模块总控清单见 `docs/requirements/01-creative-feature-requirements.md`。开发 AI-002、AI-003、AI-004、AI-005、AI-007 前必须先核对该清单，再更新对应模块文档。

新增模块必须按同样结构补齐：

- `README.md`
- `prd.md`
- `api.md`
- `database.md`
- `tasks.md`
- `test-plan.md`

## 当前重要结论

- 最终交付物是统一的 `AI电商运营工作台`，不是一堆脚本，也不是 Dify、n8n、ComfyUI 本身。
- 正式功能必须继续落在 `apps/web`、`apps/api`、`packages/` 中。
- 根目录旧 `src/`、`server/` 已清理；后续只维护正式工程。
- 所有 AI 模型调用必须经过后端 `ModelGatewayModule`。
- 业务模块只能传 `modelConfigId`，不能传 API Key、CPA URL 或把模型名当配置 ID。
- 本地验收阶段允许后端把设置中心密钥保存到 `storage/model-gateway/settings.json`；生产阶段必须改为加密存储、环境变量或密钥管理服务。
- 当前后端仍有轻量实现：内存仓库、本地 JSON、本地 storage。商用前必须接入真实数据库、队列、权限和日志持久化。
- 内容工厂必须拆成独立子模块：AI-002 主图、AI-003 详情页、AI-007 图片翻译、AI-004 短视频基础、AI-005 短视频进阶。
- AI-007 当前已经跑通第一轮 MVP 验收；AI-004 当前已跑通脚本 + 分镜 MVP、AI-005 分镜导入、真实素材入库和基础合成生产包，但不能对外承诺真实成片；AI-005 当前已跑通策划 MVP，但真实热点源、参考视频解析和矩阵导出仍待接入。
- 图片类功能必须支持点击放大查看。
- 抠图、OCR、压缩、视频帧抽取等重计算不能阻塞页面主线程。
- 素材生成不需要审核；发布、投放、自动回复、改标题、外部平台自动填写才需要人工确认。
- 本地开发和正式环境使用同一套中文页面文案。
## 2026-06-18 索引更新

- AI-004 短视频基础已补 CPA 语音/视频适配基础，详见 `docs/modules/AI-004-basic-video/README.md`、`api.md`、`tasks.md`、`test-plan.md`。
- 模型网关语音/视频返回格式规范，详见 `docs/rules/03-model-gateway-commercial-standard.md`。
- 创作类总需求同步记录，详见 `docs/requirements/01-creative-feature-requirements.md`。

## 2026-06-23 Loop 验收更新

- 使用本机模拟 CPA 服务完成无付费全链路验收，未调用真实 CPA 生图、生视频、语音或 OCR 模型。
- 已覆盖 AI-001、AI-002、AI-003、AI-004、AI-005、AI-007 和设置中心：客服问答/转人工、主图双尺寸与多视角、详情页分屏与导出、图片翻译、基础短视频、进阶短视频转 AI-004、模型配置安全返回。
- 修复 `http://127.0.0.1:5173/` 默认入口：无 hash 时进入“首页工作台”，不再误进 AI-002 主图页。
- 修复 AI-003 导出包任务：MVP 阶段创建导出任务后返回 `succeeded` 和导出包 `fileId` 占位编号。
- 浏览器巡检覆盖 13 个页面、桌面端和 390px 移动端，共 26 个页面视口：无横向溢出、无破图、无 console error 或 pageerror。
- 已固化自动验收命令：`npm run qa:api` 覆盖无付费后端全链路，`npm run qa:ui` 覆盖 13 个页面的桌面端和手机端截图巡检，`npm run qa:all` 用于构建后完整回归。

## 2026-06-23 UI 基线更新

- 首页新增“创作生产线”区域，把 AI-002 主图、AI-003 详情页、AI-007 图片翻译、AI-004/005 短视频的生产状态集中展示，更贴近 AI 电商运营工作台。
- 首页首屏强化为“AI 电商内容指挥台”，把商品素材、模型网关、质量检查、多端输出放在同一个生产链路视觉里，减少普通后台看板感。
- 移动端折叠菜单从纯图标改为“图标 + 短标签”横向入口，390px 宽度下仍无横向溢出。
- 全页面回归覆盖 13 个入口、桌面端和 390px 移动端，共 26 个页面视口：无横向溢出、无破图、无 console error 或 pageerror。
- 页面自动巡检已增加常见中文乱码片段检查，避免中文文案损坏但页面仍误判通过。
