# AI-003 详情页生成 API

所有接口必须以 `/api/v1` 开头，返回统一格式：

```json
{
  "success": true,
  "data": {},
  "requestId": "req_xxx"
}
```

## 1. 上传详情页素材

```text
POST /api/v1/content-factory/detail-pages/files
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| originalName | 原文件名 |
| mimeType | 文件类型 |
| sizeBytes | 文件大小 |
| purpose | `reference_detail`、`reference_image` 或 `product_material` |
| dataUrl | 文件 base64 data URL |

返回 `asset`，包含 `id/fileId`、`previewUrl`、`downloadUrl`。上传后的图片必须能点击放大查看。

说明：

- AI-003 使用该接口保存真实素材文件，不再只登记 `memory://` 占位路径。
- 用户在当前页面移除素材时，只移除本次详情页项目引用，不物理删除文件中心原文件。

## 2. AI 识别商品资料

```text
POST /api/v1/content-factory/detail-pages/product-input/parse
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| text | 用户粘贴的商品标题、卖点、参数、运营备注 |

返回字段：

| 字段 | 说明 |
|---|---|
| productName | 商品名称 |
| category | 类目 |
| sellingPoints | 卖点列表 |
| parameters | 参数列表 |
| designRequirement | 设计要求 |

说明：

- 该接口通过后端模型网关调用 `content-factory/detail-page + product_input_parse + chat`。
- 模型不可用时允许本地规则兜底识别，保证页面可继续填写。
- 本地规则兜底要从用户文本中识别容量、功率、尺寸、重量、材质、颜色、接口/充电方式、档位等真实参数，并随输入内容变化。
- 不允许编造没有在用户资料中出现的参数、认证、功效和承诺。

## 3. 创建详情页项目

```text
POST /api/v1/content-factory/detail-pages/projects
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| tenantId | 租户/店铺 ID |
| productName | 商品名称 |
| category | 商品类目，可选 |
| sellingPoints | 卖点列表 |
| parameters | 参数列表 |
| designRequirement | 设计要求 |
| referenceFileIds | 参考详情页/参考图文件 ID |
| productMaterialFileIds | 产品素材文件 ID |
| targetScreenCount | 目标分屏数，MVP 为 3 到 5，商用目标为 8 到 15 |
| targetImageRatio | 分屏图片生成比例，默认 `3:4`，支持 `1:1`、`3:4`、`4:5`、`9:16` |

说明：

- 文件必须先通过文件中心上传，业务接口只接收文件 ID。
- 不允许在请求里传 API Key、CPA URL 或外部模型地址。

## 4. 查询项目详情

```text
GET /api/v1/content-factory/detail-pages/projects/:projectId
```

返回项目基础信息、素材文件 ID、分屏文案、生成任务、历史生成图和导出结果。当前本地验收版会把 AI-003 项目、分屏、任务、导出和文件引用持久化到 `storage/detail-page/detail-page-store.json`，用于页面刷新、切换模块和本地 API 重启后的状态恢复。

历史生成图字段：

| 字段 | 说明 |
|---|---|
| generatedImageHistory | 当前项目全部分屏历史生成图，按时间倒序 |
| generatedImageHistory[].fileId | 历史图文件 ID |
| generatedImageHistory[].screenNo | 所属分屏序号 |
| generatedImageHistory[].prompt | 该图实际提交给图片模型的最终生图提示词 |
| generatedImageHistory[].isCurrent | 是否为当前分屏正在使用的图片 |
| generatedImageHistory[].previewUrl/downloadUrl | 预览和下载地址 |

## 5. 创建结构和文案生成任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/structure-tasks
```

说明：

- 后端创建任务中心任务。
- 任务执行时通过模型网关调用 `content-factory/detail-page + structure_generation + chat` 路由。
- MVP 输出 3 到 5 个分屏；商用增强阶段输出 8 到 15 个分屏。
- 如果模型返回分屏数量少于目标数量，后端必须用本地规则补齐，不能让页面只显示少量空结果。
- 同一项目已有进行中的结构任务时，接口返回已有任务，不重复创建。

## 6. 修改单屏文案

```text
PATCH /api/v1/content-factory/detail-pages/projects/:projectId/screens/:screenId/copy
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| title | 分屏标题 |
| bodyCopy | 分屏正文 |
| visualPrompt | 分屏图片生成提示 |

说明：

- 修改前后都要留审计日志。
- 修改后该屏状态回到待校对或草稿。
- 这不是审核流程，只是提醒用户可继续人工修改。

## 7. 创建单屏图片生成任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/screens/:screenId/image-tasks
```

请求体：

| 字段 | 说明 |
|---|---|
| targetImageRatio | 可选，当前生成比例；传入后会写回项目并用于该屏生成 |

说明：

- 图片生成必须进入任务中心。
- 任务执行时先通过模型网关调用 `content-factory/detail-page + screen_image_prompt_generation + chat` 路由生成最终生图提示词，再调用 `content-factory/detail-page + screen_image_generation + image` 路由。
- 参考详情页、参考图和产品素材会作为源文件传入模型网关，由图片编辑/图生图能力参与生成。
- 输出尺寸由项目 `targetImageRatio` 决定：`1:1=1200x1200`、`3:4=1200x1600`、`4:5=1200x1500`、`9:16=1080x1920`。
- 生图提示词必须约束为独立电商商品素材图，不允许生成多宫格、分栏、拼贴或长详情页截图。
- 最终生图提示词必须结合商品名称、类目、卖点、真实参数、产品素材、参考图、分屏标题、分屏文案、视觉要求和设计要求；不能把结构规划系统提示词或画面描述提示词当成最终图片 prompt。
- 最终生图提示词必须保存到生成文件元数据，并通过项目详情返回给前端，用于页面完整展示和历史追溯。
- 图片模型最高并发数由模型网关统一控制；超出并发数的任务保持 `pending` 并在页面显示为“排队中”，进入并发名额后更新为 `running`。
- 生成图片保存到文件中心，再把文件 ID 写回分屏记录。
- 页面的一键生成全部分屏图片，当前通过批量创建该单屏图片任务实现，后端异步并发执行，并逐屏回填预览状态。
- 创建新的图片任务时，应立即清空该分屏旧 `imageFileId`，让前端显示生成中状态；任务成功后再写入新图片文件 ID。
- 创建新的图片任务不能物理删除旧生成文件；旧图应继续出现在 `generatedImageHistory` 中，并由 `isCurrent` 区分当前图和历史图。
- 图片模型失败、图片编辑接口失败或返回空图时，任务返回 `failed`，不保存占位图、不回填 `imageFileId`。
- 同一分屏已有进行中的图片任务时，接口返回已有任务，不重复创建。

## 8. 创建导出任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/export-tasks
```

MVP 只导出分屏图片包；商用增强阶段增加多屏拼成长图。单屏图片尺寸不超过 `750x1500`，单图建议控制在 3MB 内。

当前 MVP 行为：

- 至少已有 1 个分屏图片文件 ID 时，接口才允许创建导出任务。
- 导出任务会直接返回 `succeeded` 状态，并返回导出包记录。
- 导出包记录包含 `fileId` 占位编号，供页面展示和后续真实文件中心 ZIP 产物替换。
- 商用阶段必须把该占位编号替换为真实文件中心 ZIP 文件 ID，并提供预览/下载地址。
