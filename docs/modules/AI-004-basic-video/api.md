# AI-004 短视频基础 API

统一前缀：

```text
/api/v1/content-factory/basic-videos
```

业务请求不得携带 API Key、CPA URL 或外部模型地址。

## 1. 创建视频项目

```text
POST /api/v1/content-factory/basic-videos/projects
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| productName | 商品名称 |
| sellingPoints | 卖点列表 |
| designRequirement | 设计要求 |
| sourceFileIds | 参考素材文件 ID |
| targetRatio | `1:1`、`3:4`、`9:16`、`16:9` |
| targetDurationSeconds | 15 到 30 |
| targetPlatform | 目标平台，可选 |
| videoType | product_showcase/explainer/scenario/talking_head |

## 1.1 上传短视频素材

```text
POST /api/v1/content-factory/basic-videos/files
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| originalName | 原始文件名 |
| mimeType | 文件类型 |
| dataBase64 | 文件内容，支持 data URL 或纯 base64 |

说明：

- 文件真实落盘到 AI-004 文件中心目录。
- 返回 `fileId`、`previewUrl`、`downloadUrl`。
- 创建项目时把返回的 `fileId` 放入 `sourceFileIds`，即可关联到项目。

## 2. 创建脚本任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/script-tasks
```

说明：

- 通过模型网关调用 `content-factory/basic-video + script_generation + chat`。
- 输出脚本结构、字幕草稿和风险提示。

## 3. 创建分镜任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/storyboard-tasks
```

说明：

- 通过模型网关调用 `content-factory/basic-video + storyboard_generation + chat`。
- 输出镜头列表，每个镜头包含时长、画面说明、字幕和素材建议。

## 4. 修改镜头

```text
PATCH /api/v1/content-factory/basic-videos/projects/:projectId/shots/:shotId
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| durationSeconds | 镜头时长 |
| visualPrompt | 画面说明 |
| subtitleText | 字幕 |
| sourceFileIds | 该镜头使用的素材 |
| enabled | 是否参与合成 |

## 5. 创建封面任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/cover-tasks
```

说明：

- 通过模型网关调用 `content-factory/basic-video + cover_image_generation + image`。
- 输出封面图进入文件中心。

## 6. 创建配音任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/voiceover-tasks
```

说明：

- 第一版可先只生成配音文案。
- 接语音模型后通过 `content-factory/basic-video + voiceover_generation + speech`。

## 7. 创建视频生成任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/video-generation-tasks
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| modelConfigId | 视频模型配置 ID，可选 |
| shotIds | 参与生成的镜头 |
| mode | text_to_video/image_to_video/video_enhance |

说明：

- 通过模型网关调用 `content-factory/basic-video + video_generation + video`。
- `modelConfigId` 不传时使用设置中心绑定的视频路由。

## 8. 创建基础合成任务

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/composition-tasks
```

说明：

- 当前阶段导出基础视频生产包，包含脚本、分镜、素材引用和 SRT 字幕。
- 生产包以 `basic_video_output` 文件保存，可下载。
- 真实 MP4 合成后续接 ffmpeg 合成服务或 CPA 视频模型，不在当前接口中伪造成片。
- 合成任务也必须进入任务中心。

## 9. 查询项目详情

```text
GET /api/v1/content-factory/basic-videos/projects/:projectId
```

返回项目、素材、脚本、分镜、任务、封面、音频和输出视频。

## 10. 接收 AI-005 进阶短视频

AI-005 通过自身接口：

```text
POST /api/v1/content-factory/advanced-videos/projects/:projectId/episodes/:episodeId/send-to-basic-video
```

把单条主题导入 AI-004。导入后：

- AI-004 新建基础短视频项目。
- 写入 AI-005 生成的脚本。
- 写入 AI-005 生成的分镜镜头。
- 项目记录来源 `sourceModule`、`sourceProjectId`、`sourceEpisodeId`。
- 项目状态进入 `storyboard_ready`，用户可继续生成封面、配音和视频。
- 不直接生成 MP4，不自动发布。
## 11. CPA 语音/视频返回处理

配音任务：

- 接口仍为 `POST /api/v1/content-factory/basic-videos/projects/:projectId/voiceover-tasks`。
- 如果 CPA 返回音频文件或 base64，系统保存 `basic_video_voiceover` 文件。
- 如果 CPA 返回外部音频 URL，系统保存为外部音频资源。
- 如果语音模型未启用或失败，任务仍保留配音文案，并在任务说明里写明原因。

视频生成任务：

- 接口仍为 `POST /api/v1/content-factory/basic-videos/projects/:projectId/video-generation-tasks`。
- 如果 CPA 返回视频文件、base64 或视频 URL，系统保存 `basic_video_output`。
- 如果 CPA 只返回异步任务号，项目保持 `video_waiting`，任务说明写入任务号。
- 如果 CPA 未配置、未启用或返回无法解析的结果，任务失败，不生成假 MP4。

## 12. 刷新视频生成任务状态

```text
POST /api/v1/content-factory/basic-videos/projects/:projectId/video-generation-tasks/:taskId/refresh
```

用途：

- 当 CPA 视频模型只返回异步任务号时，用该接口继续查询模型任务状态。
- 查询仍然通过后端 `ModelGatewayModule.pollVideo()`，前端不直接访问 CPA。
- 如果 CPA 返回视频文件、base64 或视频 URL，系统保存为 `basic_video_output`。
- 如果 CPA 返回处理中状态，AI-004 项目保持 `video_waiting`。
- 如果 CPA 返回失败状态，AI-004 视频任务失败，不生成假 MP4。

任务字段：

| 字段 | 说明 |
|---|---|
| modelTaskId | CPA 视频模型返回的异步任务号 |
| modelStatus | CPA 视频模型任务状态 |
| modelConfigId | 本次调用使用的模型配置 ID |
| lastModelPollAt | 最近一次查询模型状态的时间 |
