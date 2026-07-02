# AI 电商内容工厂开发规则

本文件是项目长期开发硬规则。当前项目不再按“大而全运营工作台”推进，只维护 **AI 电商内容工厂**。

## 1. 当前正式范围

只保留五个内容生产模块：

| 模块 | 前端路径 | 后端路径 | 文档目录 |
|---|---|---|---|
| AI-002 主图设计 | `apps/web/src/modules/content-factory/main-image/` | `apps/api/src/modules/content-factory/main-image/` | `docs/modules/AI-002-main-image/` |
| AI-003 详情页 | `apps/web/src/modules/content-factory/detail-page/` | `apps/api/src/modules/content-factory/detail-page/` | `docs/modules/AI-003-detail-page/` |
| AI-004 短视频基础 | `apps/web/src/modules/content-factory/basic-video/` | `apps/api/src/modules/content-factory/basic-video/` | `docs/modules/AI-004-basic-video/` |
| AI-005 短视频进阶 | `apps/web/src/modules/content-factory/advanced-video/` | `apps/api/src/modules/content-factory/advanced-video/` | `docs/modules/AI-005-advanced-video/` |
| AI-007 图片翻译 | `apps/web/src/modules/content-factory/image-translation/` | `apps/api/src/modules/content-factory/image-translation/` | `docs/modules/AI-007-image-translation/` |

公共底座继续维护：

- 模型网关。
- 文件中心。
- 任务中心。
- 设置中心。
- 审计日志。
- 工作台壳子和共享 UI。

## 2. 已下线范围

以下方向不再保留代码、导航、API、共享类型和模块文档：

- 智能客服/知识库。
- 自动种草/自动发布。
- 关键词优化/投放词建议。
- 自动化报表/经营看板。
- 独立风险预警中心。

后续不得从旧代码恢复这些产品线。如需重启，必须重新立项。

## 3. 目录规则

正式代码只维护在：

```text
apps/
packages/
docs/
infra/
```

不要恢复根目录旧 `src/`、`server/` 原型。

每个内容模块内建议保持：

```text
pages/
components/
api/
hooks/
types.ts
styles.css 或 module css
```

后端模块建议保持：

```text
controllers/
services/
jobs/
dto/
repositories/
```

## 4. API 规则

所有业务 API 必须以 `/api/v1` 开头。

内容工厂 API 统一使用：

```text
/api/v1/content-factory/{resource}
```

返回格式必须包含：

```json
{
  "success": true,
  "data": {},
  "requestId": "req_xxx"
}
```

失败格式：

```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "参数不正确"
  },
  "requestId": "req_xxx"
}
```

## 5. 模型网关硬规则

所有 AI 调用必须经过后端 `ModelGatewayModule`。

禁止：

- 前端直接调用模型 API。
- 前端保存或传递 API Key。
- 业务模块拼 CPA URL。
- 把模型名当配置 ID。
- 无模型网关时伪造成品成功。

允许：

- 业务模块传 `modelConfigId`。
- 不传时由后端按 `module + purpose + modelType` 选择默认路由。
- 规划类 Agent 在模型失败时使用本地确定性兜底方案，但不能伪造图片、视频或音频成品。

## 6. 任务规则

以下动作必须有任务状态：

| 场景 | 要求 |
|---|---|
| 图片生成 | 必须可追踪、可失败、可重试 |
| 视频生成 | 必须可追踪，不得伪造 MP4 |
| 配音 | 未配置语音模型时明确失败 |
| OCR/翻译重绘 | 必须展示步骤和失败原因 |
| 批量生成 | 每个候选或每屏单独显示状态 |

状态统一为：

```text
pending
running
succeeded
failed
cancelled
retrying
```

## 7. 文件规则

所有上传和生成文件都必须进入文件中心或至少拥有稳定文件记录：

- 商品图。
- 参考图。
- 抠图图。
- 多视角参考图。
- 生成主图。
- 详情页分屏图。
- 翻译图。
- 视频素材。
- 音频和导出包。

禁止把生成图片、视频、大素材、真实密钥提交到 Git。

AI-002 自动生成的启动门槛只能是商品图或抠图图；标题、卖点、设计要求和参考图属于可选补充，不得重新做成必填手工表单。

## 8. UI 规则

正式视觉是“高级浅色电商内容工作台”：

- 暖纸面背景。
- 深青绿主操作。
- 香槟金弱点缀。
- 细边框。
- 分层阴影。
- 清楚对齐。

内容工厂优先使用三段布局：

```text
左侧：素材与参数
中间：预览与任务进度
右侧：历史与质量检查
```

图片硬规则：

- 上传图、参考图、抠图图、生成图、历史图、缩略图必须可点击放大。
- 图片卡片有稳定宽高。
- 透明图使用棋盘格背景。
- 生成中状态显示在对应卡片，不只放顶部提示。
- 移动端不能重叠或横向溢出。

## 9. 人工确认边界

素材生成不需要审核：

- 主图生成。
- 详情页图片。
- 图片翻译。
- 视频脚本、分镜、封面。

涉及外部平台执行才需要人工确认：

- 发布。
- 投放。
- 改标题。
- 自动回复。
- 自动填写外部平台。

当前项目已不做这些外部执行产品线，但安全边界仍保留。

## 10. 文档维护

改功能时同步更新：

- `docs/INDEX.md`
- `docs/AGENT-HANDOFF.md`
- `docs/requirements/00-requirements-master-plan.md`
- `docs/requirements/01-creative-feature-requirements.md`
- `docs/rules/03-model-gateway-commercial-standard.md`
- `docs/design-system/04-content-factory-image-workbench.md`
- 对应模块 `README.md`、`api.md`、`tasks.md`、`test-plan.md`

发现旧文档和当前实现冲突，必须更新或标注废弃，不要留下误导后续 Agent 的描述。

## 11. 验收规则

涉及前后端时至少执行：

```powershell
npm --prefix apps/api run build
npm --prefix apps/web run build
```

建议继续执行：

```powershell
npm run qa:api
npm run qa:ui
```

完成前必须做对抗式检查：

- 旧模块入口是否还出现。
- 旧 API 是否还能被导航触发。
- AI 调用是否绕过模型网关。
- 人工稳定模式是否被自动模式破坏。
- 生成失败是否有清楚提示。
- 图片是否可放大。
- 移动端是否错位。
