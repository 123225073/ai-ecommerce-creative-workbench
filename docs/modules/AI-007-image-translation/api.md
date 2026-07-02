# AI-007 图片翻译 API

统一前缀：

```text
/api/v1/content-factory/image-translations
```

所有接口返回统一格式，业务请求不得携带 API Key、CPA URL 或外部模型地址。

## 1. 上传源图片

```text
POST /api/v1/content-factory/image-translations/files
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| originalName | 原始文件名 |
| dataUrl | 图片 base64 dataUrl |
| dataBase64 | 兼容字段，可传纯 base64 或 data URL；与 `dataUrl` 二选一 |
| mimeType | 图片类型 |
| sizeBytes | 文件大小 |

说明：

- 后端保存到 `storage/file-center/content-factory/image-translation`。
- 返回稳定的 `fileId`、`previewUrl` 和 `downloadUrl`。
- 文件用途为 `image_translation_source`。
- 缺少图片数据或格式不正确时返回 400 业务错误，不返回 500。

## 2. 创建翻译项目

```text
POST /api/v1/content-factory/image-translations/projects
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| sourceFileId | 源图片文件 ID |
| sourceLanguage | 源语言，可选，默认自动识别 |
| targetLanguage | 目标语言，第一版默认 `en` |
| preserveLayout | 是否尽量保持原排版 |

说明：

- 图片必须先通过文件中心上传。
- 后端校验文件用途、租户归属和图片类型。

## 3. 创建 OCR 任务

```text
POST /api/v1/content-factory/image-translations/projects/:projectId/ocr-tasks
```

说明：

- 创建任务中心任务。
- 通过模型网关调用 `content-factory/image-translation + ocr_text_extract + ocr`。
- 输出文字区域、坐标、置信度和原文。

## 4. 创建文字区域（兼容接口）

```text
POST /api/v1/content-factory/image-translations/projects/:projectId/regions
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| sourceText | 漏识别原文，必填 |
| translatedText | 译文，可选 |
| x/y/width/height | 初始位置，可选；未传时默认放在左上大标题区域 |
| fontSize/color/align | 初始样式参考 |
| enabled | 是否参与下一次高保真重绘 |

说明：

- 该接口保留给历史兼容和内部调试；新版 AI-007 页面不再把“补充漏识别文字”作为常驻用户功能。
- 漏识别问题优先通过模型/OCR识别能力提升、译文校对弹窗和后续图片标注重绘处理。

## 5. 修改文字区域

```text
PATCH /api/v1/content-factory/image-translations/projects/:projectId/regions/:regionId
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| sourceText | 原文 |
| translatedText | 译文 |
| x/y/width/height | 文字区域位置 |
| fontSize | 字号 |
| color | 文字颜色 |
| align | left/center/right |
| enabled | 是否作为最终重绘的文字替换约束 |

说明：

- 修改前后记录审计日志。
- 修改区域不是审核流程，只是人工校对；保存后的译文会参与下一次高保真重绘。

## 6. 创建翻译任务

```text
POST /api/v1/content-factory/image-translations/projects/:projectId/translation-tasks
```

请求重点字段：

| 字段 | 说明 |
|---|---|
| targetLanguage | 目标语言 |
| glossary | 术语表，可选 |
| modelConfigId | 语言模型配置 ID，可选 |

说明：

- 通过模型网关调用 `content-factory/image-translation + translate_copy + chat`。
- 返回译文和风险提示，不直接生成图片。
- 只翻译缺少译文的启用文字块，不覆盖已人工保存的译文。
- 如果模型没有返回完整译文，任务失败并提示检查语言模型配置或手动填写译文，不再写入 `[English draft]` 伪译文。

## 7. 创建翻译图生成任务

```text
POST /api/v1/content-factory/image-translations/projects/:projectId/ai-redraw-tasks
```

说明：

- 通过模型网关调用 `content-factory/image-translation + generative_translate_render + image`。
- 如项目尚未完成 OCR、翻译或设计反推，应由前端单一按钮自动依次创建后台任务；用户不需要逐个选择。
- 输出 `renderSettings.mode = "ai_redraw"`。
- 输出文件用途为 `image_translation_output`。
- 旧接口 `POST /projects/:projectId/render-tasks` 只作为兼容入口保留，后端也应走高保真生成，不再输出普通贴字版。

## 8. 创建设计反推任务

```text
POST /api/v1/content-factory/image-translations/projects/:projectId/design-analysis-tasks
```

说明：

- 通过模型网关调用 `content-factory/image-translation + design_reverse_prompt + chat`。
- 输入包含源图、OCR 文字区域、目标语言和画布尺寸。
- 输出结构化设计说明、文字层级、排版建议和完整反推提示词，保存在任务 `metadata.designAnalysis` 中。
- 该任务不直接生成图片，可被高保真重绘任务复用。

## 9. 查询项目详情

```text
GET /api/v1/content-factory/image-translations/projects/:projectId
```

返回项目、源图、文字区域、任务状态、输出图和历史版本。

## 10. 查询历史记录

```text
GET /api/v1/content-factory/image-translations/projects?page=1&pageSize=20
```

返回翻译项目列表。
