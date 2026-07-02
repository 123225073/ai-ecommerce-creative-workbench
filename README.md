# AI 电商内容工厂

本项目当前正式范围是 **AI 电商内容工厂**。代码以 `apps/` 工程为准：

```text
apps/web              # 正式前端工作台
apps/api              # 正式后端 API
packages/shared       # 共享类型
packages/ui           # 通用 UI 与工作台外壳
docs                  # 开发规范与模块文档
infra                 # 本地基础服务配置
storage               # 本地文件与模型配置存储，禁止提交 Git
```

根目录旧 `src/` 和 `server/` 原型已清理；正式功能只在 `apps/`、`packages/`、`docs/`、`infra/` 中维护。

## 当前可验收范围

只保留五个核心内容生产模块：

- **AI-002 主图设计**：人工稳定模式、AI 自动方案、参考图、商品图、抠图、多视角融合参考、1:1 / 3:4 主图生成、历史图查看和删除。
- **AI-003 详情页**：结构、文案、分屏图和导出。
- **AI-004 短视频基础**：脚本、分镜、封面、配音文案、真实素材入库和基础合成生产包；视频模型接入前不伪造成片。
- **AI-005 短视频进阶**：参考分析、热点匹配、系列计划、单条脚本和导入 AI-004。
- **AI-007 图片翻译**：源图入库、OCR、翻译、人工校对、重绘输出和预览下载。

以下能力已下线，不再保留独立入口或代码：

- AI-001 智能客服/知识库。
- 数据增长、Excel 报表、自动化报表。
- 自动种草、自动发布、自动执行中心。
- 关键词优化、投放词建议。
- 独立风险预警中心。
- 独立素材中心页面。文件中心只作为核心模块的底层能力保留。

## 模型网关

- 所有模型调用统一经过后端 `ModelGatewayModule`。
- 前端不直接调用模型 API，不保存 API Key。
- 业务模块只传 `modelConfigId`，不要把模型名当配置 ID。
- 设置中心可管理多个 CPA 模型配置，并按功能路由选择配置。

默认配置：

| 类型 | 默认模型 | 默认配置 ID |
|---|---|---|
| 语言 | `gpt-5.5` | `model_cpa_chat_default` |
| 图片 | `gpt-image-2` | `model_cpa_image_default` |
| 视频 | 空 | `model_cpa_video_default` |

## 本地启动

先安装依赖：

```powershell
npm install
```

构建前后端：

```powershell
npm run build
```

一次性启动 API 和 Web：

```powershell
npm run dev
```

也可以分开启动。

```powershell
npm --prefix apps/api start
npm run web
```

验收地址：

```text
API 健康检查：http://127.0.0.1:3100/api/v1/health
Web 工作台：http://127.0.0.1:5173/
主图设计：http://127.0.0.1:5173/#content-factory/main-image
详情页：http://127.0.0.1:5173/#content-factory/detail-page
图片翻译：http://127.0.0.1:5173/#content-factory/image-translation
短视频基础：http://127.0.0.1:5173/#content-factory/basic-video
短视频进阶：http://127.0.0.1:5173/#content-factory/advanced-video
```

## 本地自动验收

启动 API 和 Web 后运行：

```powershell
npm run qa:api
npm run qa:ui
```

完整回归：

```powershell
npm run qa:all
```

- `qa:api` 使用本机模拟 CPA 服务，不调用真实付费模型。
- `qa:ui` 自动检查桌面端和手机端页面，并把截图保存到 `.codex/qa-screenshots/`。

## 长期硬规则

- 不要把真实 API Key、平台账号、生产密码、生成素材或大文件提交到 Git。
- 图片、文档、视频等素材必须进入文件中心。
- 图片生成、视频生成、批量抠图、OCR 等耗时动作必须可追踪，不能阻塞页面。
- 普通素材生成不需要审核；发布、投放、自动回复、外部平台自动填写才需要人工确认。
- 所有图片类 UI 必须支持点击放大查看。
