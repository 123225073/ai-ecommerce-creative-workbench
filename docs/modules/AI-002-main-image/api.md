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
- 后端统一通过 `ModelGatewayModule.generateImage()` 调用 `content-factory/main-image + main_image_generation + image` 路由。
- 生成图建议控制在单张 3MB 内；超出时应压缩、记录压缩信息或给出清楚提示。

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
- “设计要求”不是最终完整生图提示词；最终生图提示词会继续拼接系统提示词、商品标题、卖点、价格、风格、素材使用规则和合规约束。
- 前端体验必须按异步方式处理：确认后允许立即关闭弹窗，后台完成后自动回填优化结果。
- 默认系统提示词必须要求模型只输出纯正文，不输出 Markdown、代码块、标题层级或过程解释。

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

## 下载生成图

```text
GET /api/v1/files/:fileId/download
```

实际文件由文件中心输出，主图模块只保存引用。
