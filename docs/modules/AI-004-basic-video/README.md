# AI-004 短视频基础模块说明

AI-004 是 `内容工厂 / 短视频基础` 子模块，用于把商品素材、参考素材和设计要求转成可下载的视频生产包，后续接入合成工具或 CPA 视频模型后输出成片。

## 当前目标

当前已完成第一轮脚本 + 分镜 MVP 阶段验收。第一版不承诺“输入素材直接生成完美短视频”。更稳的落地方式是：

1. 生成短视频脚本。
2. 生成分镜。
3. 编辑镜头时长、画面说明和字幕。
4. 生成封面草稿。
5. 生成配音或口播文案。
6. 导出基础合成生产包，包含脚本、分镜、素材引用和字幕。
7. 后续接入 CPA 视频模型生成或增强镜头。
8. 接收 AI-005 推送的单条脚本和分镜，直接进入分镜确认状态。

当前限制：

- 后端项目、脚本任务、分镜任务、镜头编辑和封面草稿已可跑通。
- 短视频素材可通过 AI-004 专属接口真实落盘，并可预览或下载。
- 基础合成任务当前导出生产包，不伪造成片。
- AI-005 单条脚本和分镜可导入 AI-004 项目继续编辑。
- 视频模型接入前，视频任务会明确失败并提示配置原因，不能对外承诺成片。
- MP4 合成、真实语音音频和真实视频生成还未完成。
- 真实成片必须通过 `ModelGatewayModule.generateVideo()` 和 `model_cpa_video_default` 接入。

## 硬性规格

| 项目 | 要求 |
|---|---|
| 时长 | 15 到 30 秒 |
| 分辨率 | 至少 720P |
| 格式 | MP4 优先，预留其它主流格式 |
| 文件大小 | 输出视频 50MB 以内 |
| 比例 | `1:1`、`3:4`、`9:16`、`16:9` 可选 |
| 视频类型 | 商品展示、卖点讲解、场景演示、口播草稿 |
| 数字人 | 第一版只预留配置，不默认接真实数字人 |

## 不做范围

- 不做热点矩阵和进阶系列策划，归 AI-005。
- 不做无人值守发布；当前版本不支持外部平台自动发布。
- 不承诺 AI 生成视频中商品外观 100% 不变形，必须保留预览和重试。
- 不自动使用无授权音乐、人物、品牌、平台标识。

## 模块目录

```text
apps/web/src/modules/content-factory/basic-video/
apps/api/src/modules/content-factory/basic-video/
docs/modules/AI-004-basic-video/
```

## 接入要求

| 项目 | 要求 |
|---|---|
| 页面入口 | `内容工厂 / 短视频基础` |
| 后端前缀 | `/api/v1/content-factory/basic-videos` |
| 文件用途 | `basic_video_source`、`basic_video_cover`、`basic_video_voiceover`、`basic_video_subtitle`、`basic_video_output` |
| 任务类型 | `script`、`storyboard`、`cover`、`voiceover`、`video_generation`、`composition` |
| 文案路由 | `content-factory/basic-video + script_generation + chat` |
| 分镜路由 | `content-factory/basic-video + storyboard_generation + chat` |
| 封面路由 | `content-factory/basic-video + cover_image_generation + image` |
| 配音路由 | `content-factory/basic-video + voiceover_generation + speech` |
| 视频路由 | `content-factory/basic-video + video_generation + video` |

## 页面体验

- 使用工作台式三段布局：左侧素材与视频参数，中间分镜和视频预览，右侧脚本、字幕、历史和质检。
- 视频生成、配音、合成都必须异步执行，页面不能被全局锁死。
- 每个镜头要能看到素材、画面说明、字幕、时长和状态。
- 当前基础合成生产包必须可下载；真实 MP4 接入后必须能在线播放预览和下载。
- 素材生成和成片导出不需要审核；发布到外部平台时才需要人工确认。

## 阶段补充：CPA 语音/视频适配

AI-004 已接入模型网关的语音和视频适配基础：

- 配音任务走 `content-factory/basic-video + voiceover_generation + speech`。
- 视频任务走 `content-factory/basic-video + video_generation + video`。
- CPA 返回音频或视频文件数据时，保存为文件中心资源，可预览或下载。
- CPA 返回外部音频或视频 URL 时，保存为可打开的外部资源。
- CPA 只返回异步任务号时，只记录“已提交视频模型任务”，不伪造成片。

仍需后续补齐：

- 视频异步任务的轮询或回调。
- ffmpeg 或等价合成服务。
- 用真实 CPA 视频模型跑商品素材，验收画面稳定性、字幕、读音和合规风险。
