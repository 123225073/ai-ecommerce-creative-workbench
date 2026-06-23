# AI-004 短视频基础任务说明

## 1. 任务类型

```text
content_factory.basic_video.script
content_factory.basic_video.storyboard
content_factory.basic_video.cover
content_factory.basic_video.voiceover
content_factory.basic_video.video_generation
content_factory.basic_video.composition
```

## 2. 脚本任务

输入：

- 商品名称。
- 卖点。
- 设计要求。
- 目标平台。
- 目标时长和比例。

执行：

1. 生成 15 到 30 秒脚本结构。
2. 输出开头、卖点展开、场景说明和行动引导。
3. 标记夸大宣传、绝对化表达和平台风险。

输出：

- 脚本 JSON。
- 字幕草稿。
- 风险提示。

## 3. 分镜任务

输入：

- 脚本。
- 素材文件 ID。
- 目标比例和时长。

执行：

1. 拆成多个镜头。
2. 为每个镜头生成画面说明、字幕、时长和素材建议。
3. 总时长控制在 15 到 30 秒。

输出：

- 镜头列表。
- 每个镜头的可编辑字幕和画面提示。

## 4. 封面任务

输入：

- 商品素材。
- 标题和卖点。
- 目标比例。

执行：

- 通过图片模型或模板生成封面图。
- 输出进入文件中心。

## 5. 配音任务

输入：

- 脚本或字幕。
- 语音风格。

执行：

- 第一版可只生成配音文本。
- 接入语音模型后输出音频文件。

## 6. 视频生成任务

输入：

- 镜头画面提示。
- 商品图片或参考视频。
- 视频模型配置 ID。

执行：

1. 通过模型网关调用 CPA 视频模型。
2. 生成镜头视频或完整视频。
3. 保存到文件中心。
4. 写入模型调用日志。

说明：

- CPA 视频模型可能是异步任务，模型网关需要适配轮询或回调。
- 业务模块只关心任务状态和输出文件 ID。

## 7. 基础合成任务

输入：

- 镜头素材。
- 字幕。
- 配音。
- 封面。
- 输出比例和时长。

执行：

1. 当前阶段按分镜顺序导出基础合成生产包。
2. 生产包包含项目参数、脚本、镜头、素材引用和 SRT 字幕。
3. 生产包进入文件中心，可下载。
4. 后续接入 ffmpeg 合成服务或 CPA 视频模型后，再输出 MP4。

## 8. 失败处理

| 场景 | 处理 |
|---|---|
| 素材不足 | 提示补充图片或视频素材 |
| 总时长超出 | 提示调整镜头时长或自动压缩 |
| 视频模型未启用 | 提示到设置中心启用视频模型配置 |
| 视频生成超时 | 任务失败，可重试 |
| 商品明显变形 | 标记质检风险，允许重新生成镜头 |
| 输出超过 50MB | 提示降低分辨率、码率或时长 |
## 9. CPA 语音/视频适配任务状态

本轮补齐的任务边界：

- `voiceover` 任务可以接收 CPA 语音模型返回的音频文件、base64 或外部 URL。
- `video_generation` 任务可以接收 CPA 视频模型返回的视频文件、base64、外部 URL 或异步任务 ID。
- 音频和视频文件数据进入文件中心；外部 URL 作为外部资源保存。
- 异步任务 ID 只代表“已提交模型任务”，不代表 MP4 已生成。

下一轮任务：

- 为视频异步任务增加轮询或回调。
- 为本地生产包接入 ffmpeg 或等价合成服务。
- 用真实 CPA 视频模型做商品素材验收，检查画面稳定、字幕、读音和合规风险。

## 10. CPA 视频异步刷新任务流

当 `video_generation` 返回 `modelTaskId` 时：

1. 本地任务保持 `running`，项目保持 `video_waiting`。
2. 任务记录 `modelTaskId`、`modelStatus`、`modelConfigId`、`lastModelPollAt`。
3. 页面刷新或自动轮询调用 `video-generation-tasks/:taskId/refresh`。
4. 后端通过 `ModelGatewayModule.pollVideo()` 查询 CPA。
5. CPA 返回视频文件或 URL 后，保存 `basic_video_output`，任务改为 `succeeded`，项目改为 `succeeded`。
6. CPA 返回失败状态时，任务改为 `failed`，项目退回 `storyboard_ready`，不伪造成片。
