# AI-005 短视频进阶模块说明

AI-005 是 `内容工厂 / 短视频进阶` 子模块，用于把商品卖点、参考视频、热点方向和内容主题整理成系列短视频方案和视频矩阵计划。

## 当前目标

当前已完成第一轮策划 MVP 阶段验收。第一版先做“策划和脚本”，不做无人值守仿爆款：

- 参考视频结构分析。
- 热点方向和商品卖点匹配。
- 系列短视频主题规划。
- 单条视频脚本和分镜。
- 视频矩阵排期。
- 侵权、夸大宣传和平台违规风险提示。
- 单条脚本和分镜可推送到 AI-004 基础短视频继续成片流程。

当前限制：

- 参考分析、热点匹配、系列计划、单条脚本和 AI-004 脚本/分镜导入已可跑通。
- 没有接真实热点数据或平台规则前，热点匹配以用户输入和通用规则为准。
- 参考视频文件第一版只做结构说明和风险提示，尚未接真实视频内容解析。
- AI-005 输出脚本后应交给 AI-004 成片，不直接无人值守发布。

## 不做范围

- 不自动照搬或复刻他人爆款视频。
- 不自动使用无授权音乐、人物、品牌、口播文案和镜头。
- 不无人值守发布。
- 不替代平台规则和版权审核。
- 不直接改 AI-004 的基础成片流程，AI-005 只输出进阶策划和可交给 AI-004 使用的脚本/分镜。

## 模块目录

```text
apps/web/src/modules/content-factory/advanced-video/
apps/api/src/modules/content-factory/advanced-video/
docs/modules/AI-005-advanced-video/
```

## 接入要求

| 项目 | 要求 |
|---|---|
| 页面入口 | `内容工厂 / 短视频进阶` |
| 后端前缀 | `/api/v1/content-factory/advanced-videos` |
| 文件用途 | `advanced_video_reference`、`advanced_video_plan_export` |
| 任务类型 | `reference_analysis`、`hotspot_analysis`、`series_plan`、`episode_script`、`advanced_video_generation` |
| 热点分析路由 | `content-factory/advanced-video + hotspot_analysis + chat` |
| 系列策划路由 | `content-factory/advanced-video + series_plan_generation + chat` |
| 进阶视频路由 | `content-factory/advanced-video + advanced_video_generation + video` |

## 页面体验

- 左侧输入商品信息、参考视频、热点词和系列方向。
- 中间展示系列计划、单条脚本和分镜。
- 右侧展示风险检查、历史计划和导出。
- 参考视频只能用于结构分析和灵感记录，必须显示“不可直接复刻”的风险提示。
- 输出计划可导出，也可把单条脚本推送到 AI-004 基础短视频模块继续成片。
