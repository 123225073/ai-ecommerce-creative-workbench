# AI 电商内容工厂需求总纲

本项目已经从“大而全运营工作台”收敛为 **AI 电商内容工厂**。当前目标不是继续堆很多看起来厉害但实际不好用的功能，而是把最有价值、最高频、最容易产生直接结果的内容生产链路做扎实。

## 1. 当前产品定位

一句话定位：

**给电商运营提供一个能稳定人工出图，也能一句话自动生成多套候选素材的内容生产工具。**

当前只保留五个核心模块：

| 模块 | 子模块路径 | 核心价值 |
|---|---|---|
| AI-002 主图设计 | `content-factory/main-image` | 上传商品图和参考图，稳定生成 1:1、3:4 主图；新增 AI 自动多方案候选 |
| AI-003 详情页 | `content-factory/detail-page` | 生成详情页结构、分屏文案、分屏图片和导出结果 |
| AI-004 短视频基础 | `content-factory/basic-video` | 生成脚本、分镜、封面、字幕、配音和基础合成生产包 |
| AI-005 短视频进阶 | `content-factory/advanced-video` | 做参考分析、热点匹配、系列计划，并把脚本导入 AI-004 |
| AI-007 图片翻译 | `content-factory/image-translation` | OCR、翻译、校对、设计反推、高保真翻译重绘 |

公共底座继续保留：

| 底座 | 用途 |
|---|---|
| 模型网关 | 所有 AI 调用统一从后端走，不让前端碰 API Key |
| 文件中心 | 保存上传图、生成图、视频、导出包和可复用素材 |
| 任务中心 | 承载生图、OCR、配音、视频生成等耗时动作 |
| 设置中心 | 管理模型配置、模型路由、并发和系统提示词 |
| 审计日志 | 记录模型调用、文件生成、导出和关键操作 |

## 2. 已下线范围

非内容生产方向已经从正式产品范围中移除，不再作为页面、API、共享类型或模块文档继续开发。后续如果重新启动，必须作为新需求重新立项，不能从旧残留代码恢复。

内容工厂只负责生成素材，不负责外部平台发布、投放、自动回复、经营报表或售后预警。

## 3. 第一性原理判断

当前阶段用户真正要的不是“功能很多”，而是：

| 用户真实目标 | 产品必须满足 |
|---|---|
| 快速拿到可挑选的高质量素材 | AI 自动模式一次生成多套候选 |
| 结果不稳定时还能人工控制 | 保留人工稳定模式，参数、素材、提示词可控 |
| 不懂模型也能用 | 页面只问业务问题，不暴露 API 细节 |
| 不浪费时间等黑盒结果 | 每个任务有进度、失败原因、可重试 |
| 不担心密钥和成本失控 | 所有模型调用走模型网关和任务中心 |
| 能看清图、对比图、下载图 | 所有上传图和生成图可放大、可下载、可追溯 |

因此，重构方向是：

1. 删除低价值非核心模块。
2. 强化主图、详情页、图片翻译、短视频四条真实内容链路。
3. 每个核心模块都保留人工模式，并逐步增加 AI 自动模式。
4. AI 自动模式不是单次黑盒生成，而是“理解商品 -> 规划多方案 -> 批量生成 -> 质检推荐”的多 Agent 思路。

## 4. AI-002 主图设计当前目标

AI-002 是最高优先级模块，必须同时满足两种模式：

| 模式 | 目标 |
|---|---|
| 人工稳定模式 | 用户上传素材、填写卖点和设计要求，稳定生成指定尺寸主图 |
| AI 自动模式 | 用户上传产品图即可启动；一句话目标、标题、卖点和设计要求作为可选补充，系统自动规划多个主图方向并批量创建候选任务 |

AI 自动模式的链路：

```text
商品和素材理解
-> 方案 Agent 生成多个方向
-> 生成 Agent 批量创建主图任务
-> 质检 Agent 给出风险和推荐理由
-> 用户放大对比、下载、继续生成
```

第一版不要求模型一定出商业完美图，但必须做到：

- 能生成多个明确不同的候选方向。
- 每个候选都走现有主图任务体系。
- 失败时能看到原因，不能让用户卡住。
- 不绕过模型网关。
- 不破坏人工稳定模式。

## 5. 统一模型路由

| 模块 | 用途 | 类型 | 默认配置 |
|---|---|---|---|
| AI-002 主图 | `agent_campaign_planning` | chat | `model_cpa_chat_default` |
| AI-002 主图 | `prompt_optimize` | chat | `model_cpa_chat_default` |
| AI-002 主图 | `main_image_generation` | image | `model_cpa_image_default` |
| AI-003 详情页 | `structure_generation` | chat | `model_cpa_chat_default` |
| AI-003 详情页 | `screen_image_prompt_generation` | chat | `model_cpa_chat_default` |
| AI-003 详情页 | `screen_image_generation` | image | `model_cpa_image_default` |
| AI-004 短视频基础 | `script_generation` | chat | `model_cpa_chat_default` |
| AI-004 短视频基础 | `storyboard_generation` | chat | `model_cpa_chat_default` |
| AI-004 短视频基础 | `cover_image_generation` | image | `model_cpa_image_default` |
| AI-004 短视频基础 | `voiceover_generation` | speech | 语音模型配置 |
| AI-004 短视频基础 | `video_generation` | video | `model_cpa_video_default` |
| AI-005 短视频进阶 | `hotspot_analysis` | chat | `model_cpa_chat_default` |
| AI-005 短视频进阶 | `series_plan_generation` | chat | `model_cpa_chat_default` |
| AI-007 图片翻译 | `ocr_text_extract` | ocr | OCR 配置或本地 OCR 适配 |
| AI-007 图片翻译 | `translate_copy` | chat | `model_cpa_chat_default` |
| AI-007 图片翻译 | `design_reverse_prompt` | chat | `model_cpa_chat_default` |
| AI-007 图片翻译 | `generative_translate_render` | image | `model_cpa_image_default` |

## 6. 开发和验收循环

每轮只做一个明确目标，按下面顺序推进：

1. 明确本轮做什么、不做什么。
2. 同步更新模块文档。
3. 实现最小可用闭环。
4. 跑 API 和 Web 构建。
5. 跑接口冒烟和页面冒烟。
6. 做对抗式审查：旧入口是否残留、模型网关是否绕过、人工模式是否被破坏、移动端是否错位。
7. 记录未完成风险。

## 7. 完成定义

一个内容工厂模块达到可交付，必须同时满足：

- 有独立入口。
- 有独立 API 和任务类型。
- 上传素材进入文件中心。
- 耗时动作进入任务中心。
- AI 调用经过模型网关。
- 结果可预览、可放大、可下载、可追溯。
- 失败能看到原因并重试。
- 页面不重叠、不横向溢出、不阻塞主线程。
- 通过 `npm --prefix apps/api run build`。
- 通过 `npm --prefix apps/web run build`。
- 通过相关 QA 或人工验收。
