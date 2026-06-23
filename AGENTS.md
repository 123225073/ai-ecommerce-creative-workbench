# AGENTS.md

本文件是本项目给后续 Codex/Agent 的项目级工作规则。用户不是程序员，沟通必须少讲技术细节，多给清晰结论、验收结果和风险提醒。

## 1. 沟通方式

- 默认用中文回复。
- 不把后台过程当成果，不展示大段代码，除非用户明确要求。
- 先自主排查、修改、验证；除非涉及删除、发布、付款、公开发送、不可逆操作，否则不要频繁反问。
- 完成后说清楚：做了什么、怎么验收、还有什么风险。

## 2. 代码修改硬规则

- 当前正式工作台代码在 `apps/`、`packages/`、`docs/`、`infra/`。
- 根目录旧 `src/` 和 `server/` 原型已清理；正式功能只能继续维护在 `apps/`、`packages/`、`docs/`、`infra/`。
- 不要删除不理解的文件。
- 不要清理无关改动。
- 不要把生成图片、视频、大素材、真实密钥提交到 Git。
- 批量删除文件或目录前，必须先列清单并等用户确认。

## 3. 模型网关硬规则

所有 AI 模型调用必须经过后端 `ModelGatewayModule`。

项目已采用：

- 模型配置池 `configs`。
- 功能调用路由 `routes`。
- 业务模块只传 `modelConfigId`。

禁止：

- 前端直接调用模型 API。
- 业务模块自己拼 CPA URL。
- 业务模块保存或传递 API Key。
- 把模型名当配置 ID。
- 写死 `gpt-5.5`、`gpt-image-2` 到具体业务逻辑里作为不可替换配置。

默认配置：

| 类型 | 默认模型 | 默认配置 ID |
|---|---|---|
| 语言 | `gpt-5.5` | `model_cpa_chat_default` |
| 图片 | `gpt-image-2` | `model_cpa_image_default` |
| 视频 | 空 | `model_cpa_video_default` |

本地验收阶段允许用户在设置中心输入 CPA URL 和 API Key。后端保存到 `storage/model-gateway/settings.json`，该目录已被 `.gitignore` 忽略。生产阶段必须改为加密存储、服务器环境变量或密钥管理服务。

详细规范见：`docs/rules/03-model-gateway-commercial-standard.md`。

## 4. 内容工厂模块规则

内容工厂必须拆独立子模块：

- AI-002 主图设计：`content-factory/main-image`
- AI-003 详情页：`content-factory/detail-page`
- AI-007 图片翻译：`content-factory/image-translation`
- AI-004/005 短视频：`content-factory/basic-video`、`content-factory/advanced-video`

每个子模块必须有独立页面、任务类型、历史记录、接口文档和验收标准。不能混成一个“大生成页面”。

AI-001 智能客服属于 `customer-service` 模块。第一版只能做知识库、推荐回复、来源引用和转人工提醒；不允许默认自动回复真实客户。涉及真实聊天窗口发送、赔付、投诉、退款和平台纠纷处理时，必须人工确认。

## 5. UI 与体验规则

- 正式工作台必须继承 GitHub 部署版 AI-002 的浅色工作台风格。
- 正式视觉基准是“高级浅色电商运营工作台”：暖纸面背景、深青绿主操作、香槟金弱点缀、细边框、分层阴影、清楚对齐；不能做成普通后台模板，也不能做成营销官网。
- 页面不要重叠、不要混乱，按钮、间距、留白、对齐必须清楚。
- 所有涉及图片的功能，不管是用户上传图、抠图图、多视角参考图、生成图、历史图、缩略图，都必须支持点击放大查看；优先复用统一图片预览组件，不允许只显示不可点击小图。
- 内容工厂图片类页面必须遵守 `docs/design-system/04-content-factory-image-workbench.md`；上传后的关键图片必须能直接看清，不允许只露小缩略图或文件名。
- 图片处理、OCR、抠图、压缩、视频帧抽取等重计算不得阻塞页面主线程；前端必须使用 Web Worker、后端任务或异步队列承载，页面只展示进度和结果。
- 前端抠图 Worker 必须复用或排队处理，不能每张图重复加载一次模型；批量抠图必须逐张回填并在对应卡片显示失败原因。
- 内容工厂页面必须优先使用工作台式三段布局：左侧素材与参数，中间预览和任务进度，右侧历史与质量检查；窄屏时允许堆叠，但素材卡片必须保持紧凑、对齐、可扫读。
- 设置中心要能管理多个模型配置，每个配置可启用/关闭。
- 不同模块、不同功能要能单独选择模型配置。
- 素材生成不需要审核；发布、投放、自动回复、外部平台自动填写才需要人工确认。

## 6. 文档维护规则

改功能时必须同步相关文档：

- 总入口：`docs/INDEX.md`
- 总规则：`docs/rules/01-development-rules.md`
- AI API 安全：`docs/rules/02-ai-api-cost-security-rules.md`
- 模型网关商业规范：`docs/rules/03-model-gateway-commercial-standard.md`
- 图片工作台设计规范：`docs/design-system/04-content-factory-image-workbench.md`
- 对应模块：`docs/modules/{module}/README.md`、`api.md`、`tasks.md`、`test-plan.md`

发现旧文档和当前实现冲突时，必须优化或标注废弃；不要留下会误导后续开发的描述。

## 7. 验证规则

涉及前后端时，至少执行：

- `npm --prefix apps/api run build`
- `npm --prefix apps/web run build`

需要阶段验收时，启动：

- API：`http://127.0.0.1:3100/api/v1/health`
- Web：`http://127.0.0.1:4173/#`

验收设置中心时重点检查：

- 能看到多个模型配置。
- 能启用/关闭模型配置。
- 能保存 CPA URL、模型名、API Key。
- 读取配置后不显示明文 API Key，只显示已保存状态。
- AI-002 主图生成使用模型配置 ID，而不是模型名。
