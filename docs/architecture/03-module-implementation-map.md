# 内容工厂模块实现地图

本文档说明当前保留模块由哪些页面、后端能力、数据和模型路由承接。

## 1. 总体入口

| 工作台入口 | 承接模块 |
|---|---|
| 首页 | 最近任务、素材状态、快捷进入五个内容模块 |
| 内容创作 | AI-002、AI-003、AI-004、AI-005、AI-007 |
| 文件中心底座 | 作为五个内容工厂模块的上传、预览、下载底层能力，不提供独立一级入口 |
| 系统设置 | 模型配置、模型路由、并发、提示词 |

不再提供非内容生产模块入口。

## 2. 模块总表

| 模块 | 前端页面 | 后端路径 | 主要输出 |
|---|---|---|---|
| AI-002 主图设计 | `content-factory/main-image` | `/api/v1/content-factory/main-images` | 主图、候选方案、任务和历史 |
| AI-003 详情页 | `content-factory/detail-page` | `/api/v1/content-factory/detail-pages` | 分屏结构、分屏图、导出包 |
| AI-004 短视频基础 | `content-factory/basic-video` | `/api/v1/content-factory/basic-videos` | 脚本、分镜、封面、配音、生产包 |
| AI-005 短视频进阶 | `content-factory/advanced-video` | `/api/v1/content-factory/advanced-videos` | 参考分析、热点匹配、系列计划 |
| AI-007 图片翻译 | `content-factory/image-translation` | `/api/v1/content-factory/image-translations` | OCR、译文、翻译重绘图 |

## 3. AI-002 主图设计

### 页面能力

- 人工稳定模式。
- AI 自动模式。
- 商品图、参考图、抠图图、多视角参考图上传和预览。
- 1:1、3:4、双尺寸生成。
- 任务进度、历史记录、图片放大、下载和继续生成。

### API

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/v1/content-factory/main-images/generations` | 人工稳定模式创建主图任务 |
| POST | `/api/v1/content-factory/main-images/agent-campaigns` | AI 自动模式创建多候选任务 |
| GET | `/api/v1/content-factory/main-images/tasks/:taskId` | 查询任务状态 |
| GET | `/api/v1/content-factory/main-images/records` | 查询历史 |

### 模型路由

| 用途 | 类型 |
|---|---|
| `agent_campaign_planning` | chat |
| `prompt_optimize` | chat |
| `main_image_generation` | image |
| `main_image_multiview_reference` | image |

## 4. AI-003 详情页

### 页面能力

- 商品资料和参考图上传。
- 商品信息识别。
- 详情页分屏结构生成。
- 每屏文案编辑。
- 每屏最终图片提示词生成。
- 单屏或批量生图。
- 历史结果和导出。

### 模型路由

| 用途 | 类型 |
|---|---|
| `product_input_parse` | chat |
| `structure_generation` | chat |
| `screen_image_prompt_generation` | chat |
| `screen_image_generation` | image |

## 5. AI-004 短视频基础

### 页面能力

- 创建视频项目。
- 生成脚本。
- 生成分镜。
- 编辑字幕和镜头。
- 生成封面。
- 生成配音。
- 提交视频生成或导出生产包。

### 模型路由

| 用途 | 类型 |
|---|---|
| `script_generation` | chat |
| `storyboard_generation` | chat |
| `cover_image_generation` | image |
| `voiceover_generation` | speech |
| `video_generation` | video |

## 6. AI-005 短视频进阶

### 页面能力

- 参考视频结构分析。
- 热点和卖点匹配。
- 系列内容方向。
- 单条脚本生成。
- 导入 AI-004 继续制作。
- 后续导出矩阵计划。

### 模型路由

| 用途 | 类型 |
|---|---|
| `hotspot_analysis` | chat |
| `series_plan_generation` | chat |
| `advanced_video_generation` | video |

## 7. AI-007 图片翻译

### 页面能力

- 上传图片。
- OCR 识别文字和位置。
- 译文生成和人工校对。
- 原图设计反推。
- 高保真翻译重绘。
- 预览、放大、下载。

### 模型路由

| 用途 | 类型 |
|---|---|
| `ocr_text_extract` | ocr |
| `translate_copy` | chat |
| `design_reverse_prompt` | chat |
| `generative_translate_render` | image |

## 8. 通用底座依赖

| 模块 | 文件中心 | 模型网关 | 任务中心 | 审计日志 | 设置中心 |
|---|---|---|---|---|---|
| AI-002 主图设计 | 必须 | 必须 | 必须 | 必须 | 必须 |
| AI-003 详情页 | 必须 | 必须 | 必须 | 必须 | 必须 |
| AI-004 短视频基础 | 必须 | 必须 | 必须 | 必须 | 必须 |
| AI-005 短视频进阶 | 必须 | 必须 | 必须 | 必须 | 必须 |
| AI-007 图片翻译 | 必须 | 必须 | 必须 | 必须 | 必须 |

## 9. 验收标准

| 检查项 | 标准 |
|---|---|
| 路由 | 五个模块可打开，旧入口不可进入 |
| API | 保留模块 API 有统一成功/失败格式 |
| 模型 | 所有 AI 调用经模型网关 |
| 文件 | 上传和生成结果进入文件中心或有稳定地址 |
| 任务 | 耗时动作有状态、进度和失败原因 |
| UI | 不重叠、不横向溢出、图片可放大 |
| 文档 | 不再描述旧的大平台路线 |
