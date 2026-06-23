# AI-003 详情页生成 API

所有接口必须以 `/api/v1` 开头，返回统一格式：

```json
{
  "success": true,
  "data": {},
  "requestId": "req_xxx"
}
```

## 1. 创建详情页项目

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

说明：

- 文件必须先通过文件中心上传，业务接口只接收文件 ID。
- 不允许在请求里传 API Key、CPA URL 或外部模型地址。

## 2. 查询项目详情

```text
GET /api/v1/content-factory/detail-pages/projects/:projectId
```

返回项目基础信息、素材文件 ID、分屏文案、生成任务和导出结果。

## 3. 创建结构和文案生成任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/structure-tasks
```

说明：

- 后端创建任务中心任务。
- 任务执行时通过模型网关调用 `content-factory/detail-page + structure_generation + chat` 路由。
- MVP 输出 3 到 5 个分屏；商用增强阶段输出 8 到 15 个分屏。
- 如果模型返回分屏数量少于目标数量，后端必须用本地规则补齐，不能让页面只显示少量空结果。

## 4. 修改单屏文案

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

## 5. 创建单屏图片生成任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/screens/:screenId/image-tasks
```

说明：

- 图片生成必须进入任务中心。
- 任务执行时通过模型网关调用 `content-factory/detail-page + screen_image_generation + image` 路由。
- 生成图片保存到文件中心，再把文件 ID 写回分屏记录。

## 6. 创建导出任务

```text
POST /api/v1/content-factory/detail-pages/projects/:projectId/export-tasks
```

MVP 只导出分屏图片包；商用增强阶段增加多屏拼成长图。单屏图片尺寸不超过 `750x1500`，单图建议控制在 3MB 内。

当前 MVP 行为：

- 至少已有 1 个分屏图片文件 ID 时，接口才允许创建导出任务。
- 导出任务会直接返回 `succeeded` 状态，并返回导出包记录。
- 导出包记录包含 `fileId` 占位编号，供页面展示和后续真实文件中心 ZIP 产物替换。
- 商用阶段必须把该占位编号替换为真实文件中心 ZIP 文件 ID，并提供预览/下载地址。
