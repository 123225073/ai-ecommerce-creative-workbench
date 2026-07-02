# AI-002 主图生成 API

统一前缀：

```text
/api/v1/content-factory/main-images
```

## 上传素材

```text
POST /api/v1/content-factory/main-images/files
```

用途必须是：

- `main_image_reference`
- `main_image_product_original`
- `main_image_product_cutout`
- `main_image_multiview_reference`
- `main_image_generated`

要求：

- 文件必须进入文件中心。
- 单张图片不能超过 10MB。
- 记录 `module=content-factory/main-image`。
- 记录 `purpose`、原文件名、大小、类型、存储位置。

## 创建生成任务

```text
POST /api/v1/content-factory/main-images/generations
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| productTitle | 商品标题 |
| sellingPoints | 卖点列表 |
| priceText | 价格/活动文案，可选 |
| stylePreset | 风格模板 |
| requirements | 设计要求 |
| outputRatios | `1:1`、`3:4`；对应 `1440x1440`、`1440x1920` |
| referenceFileIds | 参考图文件 ID |
| productFileIds | 商品原图文件 ID，可为空；为空时必须提供抠图文件 |
| cutoutFileIds | 抠图文件 ID，可选 |
| modelConfigId | 图片模型配置 ID，可选；为空时走设置中心的 AI-002 主图生成路由 |
| promptModelConfigId | 最终生图提示词生成语言模型配置 ID，可选；为空时走设置中心的 AI-002 生图提示词生成路由 |
| systemPrompt | 最终生图提示词生成规则，可选；通常来自设置中心 AI-002 系统提示词 |

返回：

```json
{
  "success": true,
  "data": {
    "recordId": "mi_xxx",
    "taskId": "job_xxx",
    "status": "pending"
  },
  "requestId": "req_xxx"
}
```

说明：

- `modelConfigId` 是模型配置 ID，不是模型名；不传时后端按设置中心的功能路由选择模型。
- 后端会校验文件真实存在、属于当前租户，并且用途正确。
- 前端不得在本接口传 API Key、CPA URL 或外部模型地址。
- 后端后台任务先通过 `ModelGatewayModule.chat()` 调用 `content-factory/main-image + main_image_prompt_generation + chat` 路由生成最终生图提示词，再通过 `ModelGatewayModule.generateImage()` 调用 `content-factory/main-image + main_image_generation + image` 路由生图。
- 如果提示词生成模型暂不可用，后端使用内置稳定最终提示词兜底并继续排队生图；最终记录的 `prompt` 只能保存最终生图提示词正文，不能保存 `# Role`、`Profile`、`Rules`、`Workflow` 等系统规则全文。
- 生成图建议控制在单张 3MB 内；超出时应压缩、记录压缩信息或给出清楚提示。
- 重新生成或基于历史图优化时，前端必须先弹窗收集本次补充提示词，再作为 `requirements` 的补充内容提交。

## 创建 AI 自动候选任务

```text
POST /api/v1/content-factory/main-images/agent-campaigns
```

用途：

- 用户上传产品图后即可启动；一句话目标、标题、卖点和设计要求都是可选补充。系统先规划多套主图方向，再批量创建现有主图生成任务。
- 自动候选用于“先探索方向”，不是单张精修；锁定某张候选图后应进入人工稳定模式继续重生成或基于图优化。
- 本接口只负责内容工厂内部候选图生成，不做外部平台发布、投放或自动填写。

请求重点字段：

| 字段 | 说明 |
|---|---|
| brief | 一句话目标，可选；为空时使用系统默认目标 |
| targetPlatform | 目标平台或使用场景 |
| variantCount | 候选方案数量，限制为 2 到 6 |
| productTitle | 商品标题，可选；为空时按“商品图中的商品”处理，不编造品牌/型号 |
| sellingPoints | 卖点列表，可选；为空时不生成具体参数、功效、认证或价格 |
| requirements | 基础设计要求，可选；为空时使用自动模式内置合规提示词 |
| outputRatios | 输出尺寸，默认 `1:1` 和 `3:4` |
| referenceFileIds | 参考图文件 ID |
| productFileIds | 商品原图文件 ID |
| cutoutFileIds | 抠图文件 ID |
| modelConfigId | 图片模型配置 ID |
| promptModelConfigId | 最终生图提示词生成语言模型配置 ID |
| plannerModelConfigId | 方案策划语言模型配置 ID |

返回：

```json
{
  "success": true,
  "data": {
    "campaignId": "miagent_xxx",
    "productSummary": "商品理解摘要",
    "constraints": ["商品主体以商品图为准"],
    "steps": [],
    "variants": [
      {
        "id": "mivar_xxx",
        "name": "平台爆款白底",
        "taskId": "job_xxx",
        "recordId": "mi_xxx",
        "status": "pending"
      }
    ],
    "tasks": []
  },
  "requestId": "req_xxx"
}
```

说明：

- 方案策划必须通过 `ModelGatewayModule.chat()` 调用 `content-factory/main-image + agent_campaign_planning + chat` 路由。
- 图片生成仍复用 `POST /generations` 的主图任务链路，并通过 `ModelGatewayModule.generateImage()`。
- 自动候选接口只强制要求商品图或抠图图；不得把标题、卖点、设计要求作为自动模式启动门槛。
- 方案策划必须输出差异化策略，不允许只换颜色/背景；候选方案应覆盖搜索首图、棚拍质感、卖点标签、轻活动转化、真实场景或细节特写等不同方向。
- 每套候选必须带 `qualityChecks`，至少覆盖商品完整、文字可读、价格参数真实、主体裁切安全等质检点。
- 如果方案策划模型超时，后端必须显式标记已切换内置稳定方案，并继续创建排队生成任务；非超时错误、空返回、空候选、字段缺失或无效 JSON 不得假装成功。
- 后端先创建完整候选任务列表，再按队列启动后台生成，避免接口失败但已有部分任务在后台运行。
- 前端不得传 API Key、CPA URL 或真实模型地址。

## 创建多视角融合参考图任务

```text
POST /api/v1/content-factory/main-images/multiview-references
```

用途：

- 基于商品原图、抠图图和参考图创建一张多角度商品融合参考图任务。
- 生成结果保存为 `main_image_multiview_reference` 文件，可继续作为主图生成参考源。
- 当前默认使用后端固定画布排版生成清晰参考板，避免图片模型重绘导致裁切、变色、过曝或细节丢失。

请求重点字段：

| 字段 | 说明 |
|---|---|
| productFileIds | 商品原图文件 ID |
| cutoutFileIds | 抠图文件 ID，可选，优先使用 |
| referenceFileIds | 兼容字段；不参与主体融合，参考主图只用于最终主图生成 |
| modelConfigId | 图片模型配置 ID，可选 |
| prompt | 融合提示词，可选；用于记录用户意图，未来接入 AI 重绘模式时使用 |

返回：

```json
{
  "success": true,
  "data": {
    "taskId": "miv_xxx",
    "status": "pending",
    "progress": 0,
    "message": "融合图任务已创建，后台生成中。"
  },
  "requestId": "req_xxx"
}
```

说明：

- 本接口必须异步返回任务，不能等待融合图实际生成完成。
- 默认融合参考图优先保真：优先直接排版抠图图，不重绘商品，不改变颜色和透明度。
- 融合主体不得混入 `main_image_reference` 参考主图；参考主图只用于后续主图生成时学习构图、背景、光感和排版。
- 没有抠图图时，才允许回退使用商品原图生成主体参考板。
- 如果后续增加 AI 重绘式融合，也必须通过 `ModelGatewayModule.generateImage()`，并且仍然作为后台任务执行。
- 前端不得直接调用图片模型，也不得在弹窗里等待长时间生成完成。
- 生成结果必须可点击放大查看，并可进入后续主图生成参考源。

## AI 优化设计要求

```text
POST /api/v1/content-factory/main-images/requirements/optimize
```

说明：

- 本接口用于优化页面里的“设计要求”，不是直接生成图片。
- “设计要求”不是最终完整生图提示词；主图生成任务会先用设置中心 AI-002 系统提示词生成最终生图提示词，再把最终提示词交给图片模型。
- 前端体验必须按异步方式处理：确认后允许立即关闭弹窗，后台完成后自动回填优化结果。
- AI-002 系统提示词必须要求模型只输出最终生图提示词纯正文，不输出 Markdown、代码块、标题层级、JSON 或分析过程。

## 查询任务进度

```text
GET /api/v1/content-factory/main-images/tasks/:taskId
```

返回任务状态、进度、提示文案和结果。主图生成任务返回 `result` 记录；多视角融合任务返回 `asset` 文件。

## 查询历史记录

```text
GET /api/v1/content-factory/main-images/records?page=1&pageSize=20
```

返回生成记录列表。

## 删除历史图

```text
DELETE /api/v1/content-factory/main-images/records/:recordId/assets/:assetId
```

说明：

- 删除的是右侧历史里的单张生成图展示记录。
- 文件中心底层文件和历史任务不做物理删除。
- 删除后该图不再出现在主图历史列表；如果一条生成记录下没有剩余图片，该记录不再进入默认历史列表。

## 下载生成图

```text
GET /api/v1/files/:fileId/download
```

实际文件由文件中心输出，主图模块只保存引用。
