# AI 电商运营工作台

本项目当前正式开发与阶段验收以 `apps/` 工程为准：

```text
apps/web              # 正式前端工作台
apps/api              # 正式后端 API
packages/shared       # 共享类型
packages/ui           # 通用 UI 与工作台壳子
docs                  # 开发规范与模块文档
infra                 # 本地基础服务配置
storage               # 本地文件与模型配置存储，禁止提交 Git
```

根目录旧 `src/` 和 `server/` 原型已清理；正式功能只在 `apps/`、`packages/`、`docs/`、`infra/` 中维护。

## 当前可验收范围

- 系统设置中心：多个 CPA 模型配置，每个配置可启用/关闭。
- 功能调用路由：不同模块、不同功能可单独选择模型配置。
- 默认 CPA 地址：`https://cpa.fengsha.online/v1`。
- 默认语言模型：`gpt-5.5`；默认图片模型：`gpt-image-2`；默认视频模型为空且关闭。
- AI-002 主图设计：上传参考图、商品图、已有抠图图，生成 `1:1` 和 `3:4` 主图。
- AI-007 图片翻译：已有独立页面和最小闭环，支持源图入库、OCR 兜底区域、翻译、人工校对、渲染输出和预览下载。
- AI-004 短视频基础：已有脚本 + 分镜 MVP，支持项目、脚本、分镜、镜头编辑、封面草稿、真实素材入库和基础合成生产包；视频模型接入前不伪造成片。
- AI-005 短视频进阶：已有策划 MVP，支持参考分析、热点匹配、系列计划、单条脚本和 AI-004 脚本/分镜导入。
- AI-001 智能客服：已有客服知识前端演示页和模块文档；当前不自动回复真实用户。
- 商品图一键抠图：后台线程处理，批量时逐张回填。
- 多视角融合参考图：抠图完成后可继续生成融合参考图。
- 所有上传图、抠图图、多视角图、生成图、历史图都支持点击放大查看。
- 后端模型调用统一经过 `ModelGatewayModule`，业务模块只传 `modelConfigId`。

## 需求与开发规划

- 总入口：`docs/INDEX.md`
- 10 条需求总规划：`docs/requirements/00-requirements-master-plan.md`
- 创作类功能点总控清单：`docs/requirements/01-creative-feature-requirements.md`
- 创作类模块文档：`docs/modules/AI-002-main-image/`、`docs/modules/AI-003-detail-page/`、`docs/modules/AI-004-basic-video/`、`docs/modules/AI-005-advanced-video/`、`docs/modules/AI-007-image-translation/`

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

也可以分别启动。启动 API：

```powershell
npm --prefix apps/api start
```

启动 Web 工作台，默认端口 `5173`：

```powershell
npm run web
```

仅查看构建后的 Web 预览，默认端口 `4173`：

```powershell
npm run preview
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

启动 API 和 Web 后，可以运行：

```powershell
npm run qa:api
npm run qa:ui
```

完整回归：

```powershell
npm run qa:all
```

- `qa:api` 使用本机模拟 CPA 服务，不调用真实付费模型。
- `qa:ui` 自动检查 13 个页面的桌面端和手机端，并把截图保存到 `.codex/qa-screenshots/`。

## 本地基础服务

如需启动 MySQL、Redis、Qdrant、MinIO 等本地服务：

```powershell
Copy-Item .env.example .env.local
npm run infra:config
npm run infra:up
```

停止：

```powershell
npm run infra:down
```

不要把真实 API Key、平台账号、生产密码、生成素材或大文件提交到 Git。

## 长期硬规则

- 前端不能直接调用模型 API。
- API Key 不进入业务请求，不返回前端明文，不提交 Git。
- 图片、Excel、文档、视频必须进入文件中心。
- 图片生成、视频生成、批量抠图、知识库入库等耗时动作必须可追踪，不阻塞页面。
- 普通素材生成不需要审核；发布、投放、自动回复、外部平台自动填写才需要人工确认。
- 所有图片类 UI 必须支持点击放大查看。
- 正式工作台必须继承 GitHub 版 AI-002 的浅色工作台气质，但代码落点必须是 `apps/`。
