# AI-005 短视频进阶 API

统一前缀：

```text
/api/v1/content-factory/advanced-videos
```

业务请求不得携带 API Key、CPA URL 或外部模型地址。

## 1. 创建策划项目

```text
POST /api/v1/content-factory/advanced-videos/projects
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| productName | 商品名称 |
| sellingPoints | 卖点列表 |
| targetAudience | 目标人群 |
| forbiddenClaims | 禁用表达 |
| referenceFileIds | 参考视频或图片文件 ID |
| hotspotKeywords | 热点词或主题 |
| seriesGoal | 系列目标，如拉新、转化、种草 |

## 2. 查询项目列表

```text
GET /api/v1/content-factory/advanced-videos/projects?page=1&pageSize=20
```

返回历史策划项目列表。

## 3. 创建参考视频分析任务

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/reference-analysis-tasks
```

说明：

- 分析参考视频结构，不复制具体内容。
- 输出结构标签、节奏、镜头类型、可借鉴点和不可复刻风险。

## 4. 创建热点匹配任务

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/hotspot-analysis-tasks
```

说明：

- 通过模型网关调用 `content-factory/advanced-video + hotspot_analysis + chat`。
- 判断热点和商品卖点是否适配。

## 5. 创建系列计划任务

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/series-plan-tasks
```

说明：

- 通过模型网关调用 `content-factory/advanced-video + series_plan_generation + chat`。
- 输出系列方向、视频主题、排期和素材需求。

## 6. 创建单条脚本任务

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/episodes/:episodeId/script-tasks
```

说明：

- 为单条视频生成脚本、分镜和字幕方向。
- 输出可交给 AI-004 的脚本和分镜结构。

## 7. 推送到 AI-004

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/episodes/:episodeId/send-to-basic-video
```

说明：

- 创建或关联 AI-004 基础短视频项目。
- 写入 AI-004 的项目、脚本、分镜镜头、素材文件 ID 和来源信息。
- 推送后 AI-004 项目状态为 `storyboard_ready`，可继续生成封面、配音和视频。
- 本接口不直接生成 MP4，不发布到外部平台。

返回重点字段：

| 字段 | 说明 |
|---|---|
| episode | 已标记 `sent_to_basic_video` 的 AI-005 单条主题 |
| basicVideoProject | 新建的 AI-004 基础短视频项目 |
| script | 写入 AI-004 的脚本 |
| shots | 写入 AI-004 的分镜镜头列表 |

## 8. 查询项目详情

```text
GET /api/v1/content-factory/advanced-videos/projects/:projectId
```

返回项目、参考分析、热点分析、系列计划、单条脚本、风险提示和导出记录。
