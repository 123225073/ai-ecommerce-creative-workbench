# AGENTS.md

本文件是本项目给后续 Codex/Agent 的项目级工作规则。用户不是程序员，沟通必须少讲技术细节，多给清晰结论、验收结果和风险提醒。

## 1. 沟通方式

- 默认用中文回复。
- 不把后台过程当成果，不展示大段代码，除非用户明确要求。
- 先自主排查、修改、验证；除非涉及删除、发布、付款、公开发送、不可逆操作，否则不要频繁反问。
- 完成后说清楚：做了什么、怎么验收、还有什么风险。

## 2. 当前产品范围

当前项目只保留 **AI 电商内容工厂**，显性功能范围只有：

- AI-002 主图设计：`content-factory/main-image`
- AI-003 详情页：`content-factory/detail-page`
- AI-004 短视频基础：`content-factory/basic-video`
- AI-005 短视频进阶：`content-factory/advanced-video`
- AI-007 图片翻译：`content-factory/image-translation`

以下功能已下线，不能恢复前端入口、后端接口、共享类型或独立文档：

- AI-001 智能客服/知识库。
- 数据增长、Excel 报表、自动化报表。
- 自动种草、自动发布、自动执行中心。
- 关键词优化、投放词建议。
- 独立风险预警中心。
- 独立素材中心页面。文件中心只能作为五个核心模块的底层能力保留。

## 3. 代码修改硬规则

- 当前正式工作台代码在 `apps/`、`packages/`、`docs/`、`infra/`。
- 根目录旧 `src/` 和 `server/` 原型已清理；正式功能只能继续维护在 `apps/`、`packages/`、`docs/`、`infra/`。
- 不要删除不理解的文件。
- 不要清理无关改动。
- 不要把生成图片、视频、大素材、真实密钥提交到 Git。
- 批量删除文件或目录前，必须先列清单并等用户确认。

## 4. 模型网关硬规则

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

## 5. 内容工厂模块规则

内容工厂必须拆独立子模块：

- AI-002 主图设计：`content-factory/main-image`
- AI-003 详情页：`content-factory/detail-page`
- AI-007 图片翻译：`content-factory/image-translation`
- AI-004/005 短视频：`content-factory/basic-video`、`content-factory/advanced-video`

每个子模块必须有独立页面、任务类型、历史记录、接口文档和验收标准。不能混成一个“大生成页面”。

## 6. UI 与体验规则

- 正式工作台必须继承 GitHub 部署版 AI-002 的浅色工作台风格。
- 正式视觉基准是“高级浅色电商运营工作台”：暖纸面背景、深青绿主操作、香槟金弱点缀、细边框、分层阴影、清楚对齐。
- 页面不要重叠、不要混乱，按钮、间距、留白、对齐必须清楚。
- 所有涉及图片的功能都必须支持点击放大查看。
- 图片处理、OCR、抠图、压缩、视频帧抽取等重计算不得阻塞页面主线程。
- 内容工厂图片类页面优先使用工作台式三段布局：左侧素材与参数，中间预览和任务进度，右侧历史与质量检查。
- 设置中心要能管理多个模型配置，每个配置可启用/关闭。
- 不同模块、不同功能要能单独选择模型配置。
- 素材生成不需要审核；发布、投放、自动回复、外部平台自动填写才需要人工确认。

## 7. 文档维护规则

改功能时必须同步相关文档：

- 总入口：`docs/INDEX.md`
- 总规则：`docs/rules/01-development-rules.md`
- AI API 安全：`docs/rules/02-ai-api-cost-security-rules.md`
- 模型网关商业规范：`docs/rules/03-model-gateway-commercial-standard.md`
- 图片工作台设计规范：`docs/design-system/04-content-factory-image-workbench.md`
- 对应模块：`docs/modules/{module}/README.md`、`api.md`、`tasks.md`、`test-plan.md`

发现旧文档和当前实现冲突时，必须优化或标注废弃；不要留下会误导后续开发的描述。

## 8. 验证规则

涉及前后端时，至少执行：

- `npm --prefix apps/api run build`
- `npm --prefix apps/web run build`

需要阶段验收时，启动：

- API：`http://127.0.0.1:3100/api/v1/health`
- Web：`http://127.0.0.1:5173/#`

验收设置中心时重点检查：

- 能看到多个模型配置。
- 能启用/关闭模型配置。
- 能保存 CPA URL、模型名、API Key。
- 读取配置后不显示明文 API Key，只显示已保存状态。
- AI-002 主图生成使用模型配置 ID，而不是模型名。
