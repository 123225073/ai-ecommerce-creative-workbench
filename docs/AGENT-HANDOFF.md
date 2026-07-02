# 新线程 / 新 Agent 交接文档

本文档用于新开的 Codex 线程、子 Agent 或后续接手者快速理解项目现状。

## 1. 推荐开场提示

```text
请先阅读 AGENTS.md、docs/AGENT-HANDOFF.md、docs/INDEX.md。
如果本次处理具体模块，请继续阅读对应 docs/modules/{模块}/README.md、api.md、tasks.md、test-plan.md。

我不是程序员，请默认用中文沟通，不要展示大段代码。
请先理解项目现状，再自主排查、修改、验证。
涉及前后端功能时，完成后至少执行：
npm --prefix apps/api run build
npm --prefix apps/web run build
并尽量执行相关 smoke / QA 测试。
```

## 2. 项目一句话说明

本项目现在是 **AI 电商内容工厂**。

目标是：保留人工稳定出图能力，同时加入 AI 自动多方案候选能力，帮助电商运营快速生成主图、详情页、图片翻译和短视频素材。

## 3. 正式代码位置

| 目录 | 用途 |
|---|---|
| `apps/web` | 正式前端工作台 |
| `apps/api` | 正式后端 API |
| `packages/shared` | 共享类型和数据结构 |
| `packages/ui` | 通用 UI 与工作台壳子 |
| `docs` | 规则、架构、模块说明和验收文档 |
| `infra` | 本地基础服务配置 |
| `storage` | 本地文件和模型配置存储，禁止提交 Git |

硬规则：

- 正式功能只能维护在 `apps/`、`packages/`、`docs/`、`infra/`。
- 不要恢复旧原型目录。
- 不要提交真实密钥、生成大图、视频、大素材。
- 批量删除前必须按项目规则确认。

## 4. 当前产品范围

只保留五个模块：

| 模块 | 状态 | 重点文档 |
|---|---|---|
| AI-002 主图设计 | 重点优化中；已有人工稳定模式和 AI 自动模式 | `docs/modules/AI-002-main-image/` |
| AI-003 详情页 | 有独立入口和演示闭环，仍需增强导出和持久化 | `docs/modules/AI-003-detail-page/` |
| AI-004 短视频基础 | 脚本、分镜、素材生产包已有；真实 MP4 待接入 | `docs/modules/AI-004-basic-video/` |
| AI-005 短视频进阶 | 参考分析、热点匹配、系列计划已有 | `docs/modules/AI-005-advanced-video/` |
| AI-007 图片翻译 | OCR、翻译、校对、设计反推和翻译重绘链路已有 | `docs/modules/AI-007-image-translation/` |

公共底座保留：

- 模型网关。
- 文件中心。
- 任务中心。
- 设置中心。
- 审计日志。

## 5. 已下线范围

以下方向已从代码、导航、API、共享类型和模块文档中下线：

- 智能客服/知识库。
- 自动种草/自动发布。
- 关键词优化。
- 自动化报表。
- 独立风险预警中心。

后续不要从旧残留恢复这些模块。

## 6. 模型网关硬规则

所有 AI 调用必须经过后端 `ModelGatewayModule`。

禁止：

- 前端直接调用模型 API。
- 业务模块自己保存或传递 API Key。
- 业务模块自己拼 CPA URL。
- 把模型名当配置 ID。
- 模型未接入时伪造成品成功。

默认配置：

| 类型 | 默认模型 | 默认配置 ID |
|---|---|---|
| 语言 | `gpt-5.5` | `model_cpa_chat_default` |
| 图片 | `gpt-image-2` | `model_cpa_image_default` |
| 视频 | 空 | `model_cpa_video_default` |

本地验收阶段允许用户在设置中心保存 CPA URL 和 API Key，后端保存到 `storage/model-gateway/settings.json`，该目录已被 `.gitignore` 忽略。

## 7. AI-002 当前关键结论

AI-002 同时保留两种模式：

| 模式 | 说明 |
|---|---|
| 人工稳定模式 | 用户上传素材、填写卖点和设计要求，创建指定尺寸主图任务 |
| AI 自动模式 | 用户上传产品图即可启动，目标描述和卖点信息可选补充；系统规划多套候选并批量创建主图任务 |

AI 自动模式接口：

```text
POST /api/v1/content-factory/main-images/agent-campaigns
```

关键要求：

- 方案策划走 `agent_campaign_planning + chat`。
- 图片生成走 `main_image_generation + image`。
- 前端只传 `modelConfigId` 或 `plannerModelConfigId`。
- 不能传 API Key。
- 自动模式运行时人工生成按钮要禁用。
- 方案策划失败可用本地候选方案兜底，但图片不能伪造成品。

## 8. UI 和体验硬规则

- 默认中文页面文案。
- 内容工厂图片类页面使用三段布局：左侧素材与参数，中间预览和任务进度，右侧历史或检查中心。
- 图片必须能点击放大查看。
- 页面不能重叠、混乱、横向溢出。
- 错误信息要放在合理位置，核心结论直接可见。
- 生成、OCR、抠图、压缩、视频帧抽取等重计算不能阻塞页面主线程。
- 生成类任务必须支持切换页面后恢复状态。
- 排队中、生成中、重试中必须在对应卡片显示状态。

## 9. 常用命令

构建：

```powershell
npm --prefix apps/api run build
npm --prefix apps/web run build
```

启动 API：

```powershell
npm --prefix apps/api start
```

启动 Web 预览：

```powershell
npm run preview
```

QA：

```powershell
npm run qa:api
npm run qa:ui
npm run qa:all
```

常用地址：

| 页面 | 地址 |
|---|---|
| API 健康检查 | `http://127.0.0.1:3100/api/v1/health` |
| Web 预览 | `http://127.0.0.1:4173/#` |
| AI-002 主图 | `http://127.0.0.1:4173/#content-factory/main-image` |
| AI-003 详情页 | `http://127.0.0.1:4173/#content-factory/detail-page` |
| AI-004 短视频基础 | `http://127.0.0.1:4173/#content-factory/basic-video` |
| AI-005 短视频进阶 | `http://127.0.0.1:4173/#content-factory/advanced-video` |
| AI-007 图片翻译 | `http://127.0.0.1:4173/#content-factory/image-translation` |

## 10. 完成任务前最低验收

涉及前后端时至少执行：

```powershell
npm --prefix apps/api run build
npm --prefix apps/web run build
```

推荐继续执行：

```powershell
npm run qa:api
npm run qa:ui
```

还要检查：

- 旧模块入口不再出现。
- AI-002 人工稳定模式没有被自动模式破坏。
- AI-002 自动模式能创建多个候选任务。
- 设置中心不出现已下线模块路由。
- 图片可放大。
- 移动端无重叠。

## 11. 当前已知风险

- 仍有轻量存储：内存仓库、本地 JSON、本地 storage。商用前需要接数据库、队列、权限和日志持久化。
- 图片和视频质量依赖真实模型能力；兜底流程只能证明业务链路，不能代表最终商业质量。
- AI-004 真实视频生成待 CPA 视频模型接入，不能对外承诺真实成片。

## 12. 文档维护要求

改功能时同步相关文档：

- `docs/INDEX.md`
- `docs/AGENT-HANDOFF.md`
- `docs/rules/01-development-rules.md`
- `docs/rules/02-ai-api-cost-security-rules.md`
- `docs/rules/03-model-gateway-commercial-standard.md`
- `docs/design-system/04-content-factory-image-workbench.md`
- 对应模块的 `README.md`、`api.md`、`tasks.md`、`test-plan.md`
