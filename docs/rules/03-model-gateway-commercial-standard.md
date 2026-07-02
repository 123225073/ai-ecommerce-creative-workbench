# 模型网关商业落地规范

本文件是后续所有 AI 模块接模型时的唯一准则。旧的“页面里写模型名、每个模块自己填 URL/API Key、前端直接调模型”的做法全部废弃。

## 1. 核心目标

模型调用必须做到：

| 目标 | 要求 |
|---|---|
| 可替换 | 同一个功能可以切换不同模型配置 |
| 可复用 | AI-002、AI-003、AI-004、AI-005、AI-007 共用同一套模型网关 |
| 可控成本 | 每次调用记录模块、用途、模型、耗时和结果 |
| 可审计 | 失败原因、调用摘要、任务 ID 可追踪 |
| 不泄密 | API Key 不进入业务请求，不返回前端明文，不提交 Git |

## 2. 标准数据模型

### 2.1 模型配置池

`configs` 是可用模型配置列表。一个配置代表一个可调用模型。

| 字段 | 说明 |
|---|---|
| id | 模型配置 ID，业务模块只引用这个 ID |
| name | 页面展示名称 |
| provider | 供应商，当前默认 `cpa` |
| modelType | `chat`、`image`、`video`、`embedding`、`ocr`、`speech` |
| modelName | 真实模型名，例如 `gpt-5.5`、`gpt-image-2` |
| baseUrl | CPA 或其他模型服务地址 |
| apiKey | 只允许后端保存；接口返回时必须移除 |
| hasApiKey | 返回给前端的安全标记，表示是否已保存密钥 |
| enabled | 是否启用 |
| description | 使用场景说明 |

当前默认配置：

| 配置 ID | 类型 | 默认模型 | 默认状态 |
|---|---|---|---|
| `model_cpa_chat_default` | chat | `gpt-5.5` | 启用 |
| `model_cpa_image_default` | image | `gpt-image-2` | 启用 |
| `model_cpa_video_default` | video | 空 | 关闭 |

### 2.2 功能调用路由

`routes` 定义“哪个模块的哪个功能使用哪个模型配置”。

| 字段 | 说明 |
|---|---|
| module | 模块名，例如 `content-factory/main-image` |
| purpose | 功能用途，例如 `main_image_generation` |
| modelType | 需要的模型类型 |
| modelConfigId | 选中的模型配置 ID |

默认路由：

| 模块 | 用途 | 类型 | 默认配置 |
|---|---|---|---|
| `content-factory/main-image` | `agent_campaign_planning` | chat | CPA 默认语言模型 |
| `content-factory/main-image` | `prompt_optimize` | chat | CPA 默认语言模型 |
| `content-factory/main-image` | `main_image_prompt_generation` | chat | CPA 默认语言模型 |
| `content-factory/main-image` | `main_image_generation` | image | CPA 默认图片模型 |
| `content-factory/main-image` | `main_image_multiview_reference` | image | CPA 默认图片模型 |
| `content-factory/detail-page` | `structure_generation` | chat | CPA 默认语言模型 |
| `content-factory/detail-page` | `product_input_parse` | chat | CPA 默认语言模型 |
| `content-factory/detail-page` | `screen_image_prompt_generation` | chat | CPA 默认语言模型 |
| `content-factory/detail-page` | `screen_image_generation` | image | CPA 默认图片模型 |
| `content-factory/image-translation` | `ocr_text_extract` | ocr | 当前本地 `rapidocr-onnxruntime` OCR 已接入，`tesseract.js` 作为兜底，后续可替换为 CPA OCR |
| `content-factory/image-translation` | `translate_copy` | chat | CPA 默认语言模型 |
| `content-factory/image-translation` | `design_reverse_prompt` | chat | CPA 默认语言模型，需支持图片输入时才能做高质量视觉反推 |
| `content-factory/image-translation` | `generative_translate_render` | image | CPA 默认图片模型，使用源图参考生成高保真翻译图 |
| `content-factory/basic-video` | `script_generation` | chat | CPA 默认语言模型 |
| `content-factory/basic-video` | `storyboard_generation` | chat | CPA 默认语言模型 |
| `content-factory/basic-video` | `cover_image_generation` | image | CPA 默认图片模型 |
| `content-factory/basic-video` | `voiceover_generation` | speech | 语音模型预留 |
| `content-factory/basic-video` | `video_generation` | video | CPA 视频模型预留 |
| `content-factory/advanced-video` | `hotspot_analysis` | chat | CPA 默认语言模型 |
| `content-factory/advanced-video` | `series_plan_generation` | chat | CPA 默认语言模型 |
| `content-factory/advanced-video` | `advanced_video_generation` | video | CPA 视频模型预留 |

AI-002 自动模式即使只上传产品图，也必须继续通过 `agent_campaign_planning` 规划候选，再通过 `main_image_generation` 创建图片任务；不得在前端直连模型或绕过模型网关。

OCR 本地适配补充：

- AI-007 当前仍必须通过 `ModelGatewayModule.ocr()` 进入 OCR 能力，业务模块不能直接调用 OCR 脚本。
- AI-007 高保真重绘必须拆成 `design_reverse_prompt + chat` 与 `generative_translate_render + image` 两段，前端不得直接把图片发给外部模型。
- 本地适配优先运行 `scripts/ocr/rapidocr_runner.py`，使用 `rapidocr-onnxruntime` 返回文字、置信度和坐标。
- RapidOCR 不可用或无结果时，后端回退到 `tesseract.js`。
- 图片翻译模块可以在模型网关返回后做业务层筛选、合并和版面策略，但不能绕过模型网关读取密钥或直接调用外部模型。

## 3. API 规范

当前统一接口：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/model-gateway/settings` | 读取模型配置池、功能路由、系统提示词；不返回明文 API Key |
| POST | `/api/v1/model-gateway/settings` | 保存模型配置池和功能路由 |
| POST | `/api/v1/model-gateway/models/list` | 调 CPA `/v1/models` 获取远端模型列表 |
| POST | `/api/v1/model-gateway/test-call` | 测试某个配置是否能连通 CPA |
| GET | `/api/v1/model-gateway/call-logs` | 查看模型调用日志 |

兼容接口：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/model-gateway/configs` | 兼容旧调用，只返回安全配置列表；新页面不要继续使用 |

## 4. 业务模块接入规则

业务模块只能做两件事：

1. 传入可选的 `modelConfigId`。
2. 不传 `modelConfigId` 时，由后端按 `module + purpose + modelType` 查默认路由。

业务模块禁止：

- 自己保存 API Key。
- 自己拼 CPA URL。
- 自己决定 `/v1/chat/completions`、`/v1/images/generations` 等外部路径。
- 把模型名当成配置 ID。
- 在前端本地存储 API Key。

标准调用方式：

| 场景 | 后端入口 |
|---|---|
| 文案、结构、方案规划 | `ModelGatewayModule.chat()` |
| 图片/主图/详情页分屏图 | `ModelGatewayModule.generateImage()` |
| 视频 | `ModelGatewayModule.generateVideo()`，未接真实模型前允许返回清楚的未配置错误 |
| OCR | `ModelGatewayModule.ocr()`，当前 AI-007 使用后端本地 OCR 适配器；接 CPA OCR 时仍必须走该入口 |
| Embedding | 后续扩展 `ModelGatewayModule.embed()` |
| 语音/配音 | `ModelGatewayModule.speech()`，未接真实模型前允许返回清楚的未配置错误 |

图片生成补充：

- `settings.imageMaxConcurrency` 是全局图片模型最高并发数，默认 `3`，设置中心可在 `1~8` 之间调整。
- AI-002、AI-003、AI-007 和后续所有图片生成能力都必须通过 `ModelGatewayModule.generateImage()` 进入同一个并发闸门。
- 并发闸门必须支持排队：超过最高并发数的图片任务进入等待队列，不能丢弃任务，不能让用户点击后无反馈。
- 业务任务必须能接收模型网关的排队/开始运行状态，并把 `pending` 显示为“排队中”，把 `running` 显示为“生成中”。
- 带参考图、产品图或源图的图片生成必须由模型网关优先调用 CPA 图片编辑接口；接口失败时任务应明确失败并记录原因，不能静默退回无参考图生成，也不能伪造占位图为成功结果。

AI-002/AI-003 提示词补充：

- AI-002 主图生图必须先通过 `main_image_prompt_generation + chat` 路由按设置中心系统提示词生成最终生图提示词，再通过 `main_image_generation + image` 路由生图；提示词模型暂不可用时允许使用内置稳定最终提示词兜底继续排队。
- AI-003 分屏生图必须先通过 `screen_image_prompt_generation + chat` 路由生成最终生图提示词，再通过 `screen_image_generation + image` 路由生图。
- AI-003 高阶系统提示词必须在设置中心可配置，默认要求结构化输入、明确主体/场景/构图/光线/比例/禁止项，并只输出最终生图提示词正文。
- 最终生图提示词必须结合商品名称、类目、卖点、真实参数、产品图、参考图、当前分屏标题/文案/视觉要求和设计要求。
- 禁止把“生成画面描述”“结构规划”“设计要求优化”的系统提示词直接当最终图片 prompt 提交给图片模型。

## 5. 安全规则

本地验收阶段：

- 设置中心允许用户输入 CPA URL 和 API Key。
- 后端保存到 `storage/model-gateway/settings.json`。
- `storage/` 已在 `.gitignore` 中，不能提交。
- 前端重新读取配置时，只能看到 `hasApiKey=true`，不能看到明文 Key。

商业生产阶段：

- API Key 必须加密保存，或接入服务器密钥管理服务。
- 后端日志不得输出明文 Key。
- 业务请求、任务记录、截图、文档都不能包含真实 Key。
- 删除或轮换 Key 必须走设置中心或管理员流程，并记录审计日志。

## 6. 失败和日志规则

模型网关必须把供应商错误转成用户能看懂的中文提示：

| 场景 | 前端提示方向 |
|---|---|
| Key 错误 | 提示检查 API Key 或模型权限 |
| 地址错误 | 提示检查 CPA URL 和接口路径 |
| 余额不足 | 提示检查额度或账户余额 |
| 限流 | 提示稍后重试 |
| 超时 | 提示降低生成数量或重试 |
| 返回空结果 | 提示模型没有返回可用内容 |

每次调用必须记录：

| 字段 | 说明 |
|---|---|
| tenantId | 租户/店铺 |
| module | 调用模块 |
| purpose | 调用用途 |
| modelType | 模型类型 |
| modelConfigId | 模型配置 ID |
| modelName | 真实模型名 |
| status | 成功或失败 |
| durationMs | 耗时 |
| inputSummary | 输入摘要 |
| outputSummary | 输出摘要 |
| errorMessage | 失败原因 |
| jobId | 关联任务 ID |

## 7. 后续模块开发清单

任何新 AI 模块开工前，必须先补齐：

| 项目 | 必填 |
|---|---|
| 模块名 | 例如 `content-factory/image-translation` |
| 功能用途 | 例如 `ocr_text_extract`、`translate_copy` |
| 模型类型 | chat/image/video/ocr/embedding |
| 默认路由 | 写入模型网关默认配置或设置中心 |
| 任务类型 | 耗时操作必须进入任务中心 |
| 调用日志 | 必须能查到调用记录 |
| 文档 | 更新对应模块 `api.md`、`tasks.md`、`README.md` |

**一句话规则：页面只选配置，业务只传配置 ID，外部模型调用只由后端模型网关执行。**

## 8. 语音和视频 CPA 适配补充

`ModelGatewayModule.speech()` 当前按 CPA/OpenAI 兼容形态调用 `/v1/audio/speech`，支持解析：

- 二进制音频响应。
- JSON 中的 `url`、`audio_url`、`output_url`。
- JSON 中的 `b64_json`、`audio`、`audio_base64`。

`ModelGatewayModule.generateVideo()` 当前按 CPA 兼容形态调用 `/v1/videos/generations`，支持解析：

- 二进制视频响应。
- JSON 中的 `url`、`video_url`、`output_url`。
- JSON 中的 `b64_json`、`video`、`video_base64`。
- JSON 中的 `task_id`、`taskId`、`job_id`、`id` 和 `status`，用于异步视频任务。

业务边界：

- 返回音频/视频文件或 base64 时，业务模块可以保存到文件中心。
- 返回外部 URL 时，业务模块可以保存为外部资源链接。
- 只返回异步任务 ID 时，不能伪造成 MP4，必须标记为“已提交模型任务”，后续再接轮询或回调。
- 解析不到文件、URL 或任务 ID 时，模型网关必须失败并写入调用日志。
