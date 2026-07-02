# AI 电商内容工厂文档索引

本项目已从“大而全运营工作台”收敛为 **AI 电商内容工厂**。当前只保留五个核心内容生产模块：

| 模块 | 代码位置 | 当前定位 |
|---|---|---|
| AI-002 主图设计 | `content-factory/main-image` | 保留人工稳定出图，AI 自动模式支持上传产品图后批量生成多方案候选 |
| AI-003 详情页 | `content-factory/detail-page` | 商品资料识别、分屏结构、分屏生图、导出 |
| AI-004 短视频基础 | `content-factory/basic-video` | 脚本、分镜、封面、字幕、配音、基础合成 |
| AI-005 短视频进阶 | `content-factory/advanced-video` | 参考分析、热点匹配、系列计划、导入 AI-004 |
| AI-007 图片翻译 | `content-factory/image-translation` | OCR、翻译、校对、设计反推、翻译重绘 |

## 已下线范围

以下产品线已从代码、导航、API 和模块文档中下线，不再作为后续开发范围：

| 已下线方向 | 处理口径 |
|---|---|
| 智能客服/知识库 | 不保留前端模块、后端接口和共享类型 |
| 自动种草/自动发布 | 不做外部平台无人值守发布 |
| 关键词优化 | 不做标题改写、投放词建议或投放自动化 |
| 自动化报表 | 不做经营报表、Excel 报表中心或 AI 报表总结 |
| 风险预警中心 | 不做独立售后/订单/评价预警产品线 |

注意：核心模块里的 `riskNotes`、`riskLevel`、`keywordScores` 只是内容生产过程中的质量提示或热点分析字段，不代表旧产品线恢复。

## 必读顺序

1. `AGENTS.md`：项目级工作规则，尤其是模型网关、删除、UI、验证规则。
2. `docs/AGENT-HANDOFF.md`：新 Agent 接手时的当前状态和验收口径。
3. `docs/requirements/00-requirements-master-plan.md`：当前产品范围和完成定义。
4. `docs/requirements/01-creative-feature-requirements.md`：五个创作模块的功能清单。
5. `docs/architecture/02-technical-architecture.md`：当前技术架构和保留底座。
6. `docs/architecture/03-module-implementation-map.md`：五个模块的页面、API、数据和验收地图。
7. `docs/design-system/04-content-factory-image-workbench.md`：图片类工作台硬规则。
8. 对应模块目录下的 `README.md`、`api.md`、`tasks.md`、`test-plan.md`。

## 保留底座

| 底座 | 保留原因 |
|---|---|
| 模型网关 | 所有 AI 调用必须经过后端，不允许前端直连模型 API |
| 文件中心 | 主图、详情页、图片翻译、短视频素材都依赖上传、预览、下载 |
| 任务中心 | 生图、OCR、配音、视频生成等耗时动作需要可追踪 |
| 审计日志 | 模型调用、文件生成、导出和关键操作需要留痕 |
| 设置中心 | 管理 CPA URL、模型名、API Key、模型路由和并发 |

## 当前重要状态

| 范围 | 状态 |
|---|---|
| 前端 | 已收窄导航，只保留首页、内容创作、系统设置；文件中心作为底层能力保留 |
| 后端 | 已移除客服知识库接口，保留五个内容工厂模块和公共底座 |
| AI-002 | AI 自动模式已调整为产品图驱动：上传产品图即可批量创建多套候选任务，标题、卖点和设计要求为可选补充 |
| 构建 | 修改后必须执行 `npm --prefix apps/api run build` 和 `npm --prefix apps/web run build` |
| UI 验收 | 必须检查旧模块入口不再出现，五个核心模块仍可进入 |

## 新功能开发原则

- 不再新增非内容生产模块。
- 不做“看起来大而全”的入口。
- 每个核心模块必须同时保留人工可控模式和 AI 自动模式。
- AI 自动模式必须走多 Agent 思路：商品理解、方案策划、生成执行、质检推荐。
- AI 自动模式不得把标题、卖点、设计要求作为启动门槛；缺省信息必须用合规默认提示词兜底，禁止编造参数。
- 自动化只负责生成候选素材，不负责外部平台发布、投放、自动回复或改标题。
- 所有图片和生成结果必须支持点击放大查看。
- 所有 AI 调用必须通过后端 `ModelGatewayModule`。
