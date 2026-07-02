# AI 电商内容工厂技术架构

## 1. 架构定位

当前系统是一个 **模块化单体**：

- 一个前端工作台：`apps/web`
- 一个后端 API：`apps/api`
- 一套共享类型：`packages/shared`
- 一套公共 UI：`packages/ui`
- 一套公共底座：模型网关、文件中心、任务中心、设置中心、审计日志

第一阶段不拆微服务，不做非内容生产产品线。目标是让五个内容生产模块稳定可用。

## 2. 保留模块

```mermaid
flowchart TD
    User["电商运营 / 设计 / 内容人员"] --> Web["Web 工作台"]
    Web --> API["后端 API"]

    API --> ModelGateway["模型网关"]
    API --> FileCenter["文件中心"]
    API --> TaskCenter["任务中心"]
    API --> Settings["设置中心"]
    API --> Audit["审计日志"]

    API --> MainImage["AI-002 主图设计"]
    API --> DetailPage["AI-003 详情页"]
    API --> BasicVideo["AI-004 短视频基础"]
    API --> AdvancedVideo["AI-005 短视频进阶"]
    API --> ImageTranslation["AI-007 图片翻译"]

    ModelGateway --> ChatModel["语言模型"]
    ModelGateway --> ImageModel["图片模型"]
    ModelGateway --> VideoModel["视频模型"]
    ModelGateway --> SpeechModel["语音模型"]
    ModelGateway --> OcrModel["OCR 能力"]
```

## 3. 前端结构

| 目录 | 作用 |
|---|---|
| `apps/web/src/App.tsx` | 工作台壳子、路由和全局入口 |
| `apps/web/src/modules/content-factory/main-image` | AI-002 主图 |
| `apps/web/src/modules/content-factory/detail-page` | AI-003 详情页 |
| `apps/web/src/modules/content-factory/basic-video` | AI-004 短视频基础 |
| `apps/web/src/modules/content-factory/advanced-video` | AI-005 短视频进阶 |
| `apps/web/src/modules/content-factory/image-translation` | AI-007 图片翻译 |
| `apps/web/src/shared/workbench` | 工作台共享组件和布局能力 |

前端规则：

- 页面只传 `modelConfigId`，不传 API Key、CPA URL 或真实模型地址。
- 图片、视频、OCR 等耗时动作不能阻塞主线程。
- 所有上传图、参考图、生成图和历史图必须可点击放大。
- 内容工厂页面优先采用左侧素材参数、中间预览进度、右侧历史检查的三段布局。

## 4. 后端结构

| 目录 | 作用 |
|---|---|
| `apps/api/src/app.ts` | API 路由装配 |
| `apps/api/src/modules/model-gateway` | 模型配置、路由、调用、日志 |
| `apps/api/src/modules/content-factory/main-image` | AI-002 主图后端 |
| `apps/api/src/modules/content-factory/detail-page` | AI-003 详情页后端 |
| `apps/api/src/modules/content-factory/basic-video` | AI-004 短视频基础后端 |
| `apps/api/src/modules/content-factory/advanced-video` | AI-005 短视频进阶后端 |
| `apps/api/src/modules/content-factory/image-translation` | AI-007 图片翻译后端 |

后端规则：

- 所有模型调用必须进入 `ModelGatewayModule`。
- 业务模块只关心任务、素材、业务参数和模型配置 ID。
- 生成、OCR、配音、视频等耗时动作必须有任务状态。
- 本地阶段可以使用内存仓库和 JSON 文件；商用前需要接真实数据库和队列。

## 5. 数据与文件

第一阶段使用轻量存储跑通闭环：

| 类型 | 当前方式 | 商用前目标 |
|---|---|---|
| 业务数据 | 内存仓库 / 本地 JSON | MySQL 或等价业务库 |
| 文件 | 本地 `storage/` | MinIO、OSS、COS 或 S3 |
| 队列 | 轻量任务状态 | Redis + BullMQ 或等价队列 |
| 模型设置 | `storage/model-gateway/settings.json` | 加密存储或密钥管理服务 |

`storage/` 不进入 Git。

## 6. 模型网关

模型网关提供统一入口：

| 能力 | 入口 |
|---|---|
| 文案、结构、方案规划 | `ModelGatewayModule.chat()` |
| 主图、分屏图、翻译重绘 | `ModelGatewayModule.generateImage()` |
| 视频生成 | `ModelGatewayModule.generateVideo()` |
| OCR | `ModelGatewayModule.ocr()` |
| 配音 | `ModelGatewayModule.speech()` |

模型网关必须处理：

- 配置读取。
- 路由选择。
- 并发控制。
- 错误转换。
- 调用日志。
- 安全返回，不暴露明文 API Key。

## 7. AI-002 自动模式架构

```text
前端提交产品图、可选 brief、平台、数量和高级补充参数
-> 后端 agent-campaigns 接口
-> 先校验商品图/抠图/参考图是否真实有效
-> 模型网关 chat 规划多个候选方案
-> 规划模型超时时显式切换内置稳定方案；非超时错误、空候选、字段缺失和无效返回明确失败
-> 逐个创建并排队执行现有主图生成任务
-> 前端轮询每个任务状态
-> 用户放大对比、下载、继续生成
```

关键要求：

- 自动模式复用现有主图生成链路，不另造一套生图逻辑。
- 规划 Agent 只生成方案，不直接碰模型密钥。
- 每个候选必须有独立任务 ID 和状态。
- 人工稳定模式不被替换。

## 8. 部署路线

本地阶段：

```text
Web 本地服务
API 本地服务
storage 本地文件
外部模型 API
```

商用前补齐：

- 真实数据库。
- 真实任务队列。
- 加密密钥存储。
- 权限校验。
- 操作日志持久化。
- 文件对象存储。

## 9. 取舍

| 问题 | 当前选择 |
|---|---|
| 是否继续做大而全平台 | 不做，当前只做内容工厂 |
| 是否保留公共底座 | 保留，五个核心模块都依赖 |
| 是否前端直连模型 | 禁止 |
| 是否每个模块独立系统 | 第一阶段不拆，先模块化单体 |
| 是否继续保留旧下线代码 | 不保留 |
| 是否允许素材生成无审核下载 | 允许，外部执行动作才需要人工确认 |
