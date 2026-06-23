# AI-007 图片翻译模块说明

AI-007 是 `内容工厂 / 图片翻译` 子模块，用于把主图、详情页分屏图等图片中的文字识别出来，翻译成目标语言，并尽量按原位置重新排版输出新图片。

## 当前目标

当前第一轮 MVP 已完成阶段验收，能力包括：

- 上传图片。
- 源图保存到图片翻译文件中心。
- OCR 识别图片文字。
- 选择目标语言，默认先支持英文。
- 翻译识别出的文字。
- 人工校对原文和译文。
- 擦除原文字区域。
- 按原位置重新排版译文。
- 输出翻译后图片，可放大查看、下载、入库。

当前限制：

- 真实 OCR 模型未接入时，系统会返回可编辑兜底文字区域。
- 真实擦除/无痕重绘还未接入，当前输出是可验收流程用的 SVG 预览图。
- 项目记录仍是内存仓库，商用前需要接数据库和任务队列。

## 不做范围

- 不改变商品主体、背景和非文字内容。
- 不重新设计整张主图或详情页。
- 不自动发布到任何平台。
- 不承诺复杂背景下 100% 无痕擦除，第一版必须保留人工校对和重试。

## 模块目录

```text
apps/web/src/modules/content-factory/image-translation/
apps/api/src/modules/content-factory/image-translation/
docs/modules/AI-007-image-translation/
```

## 接入要求

| 项目 | 要求 |
|---|---|
| 页面入口 | `内容工厂 / 图片翻译` |
| 后端前缀 | `/api/v1/content-factory/image-translations` |
| 文件用途 | `image_translation_source`、`image_translation_output`、`image_translation_mask` |
| 任务类型 | `content_factory.image_translation.ocr`、`content_factory.image_translation.translate`、`content_factory.image_translation.render` |
| OCR 路由 | `content-factory/image-translation + ocr_text_extract + ocr` |
| 翻译路由 | `content-factory/image-translation + translate_copy + chat` |
| 修补路由 | `content-factory/image-translation + text_inpaint + image` |

## 页面体验

- 使用内容工厂三段式工作台：左侧上传和语言设置，中间图片预览与文字框定位，右侧 OCR/译文列表和历史记录。
- 源图、识别框、输出图都必须支持点击放大查看。
- OCR、批量翻译、擦除和重排版不能阻塞页面主线程。
- 每个文字区域必须能单独修改原文、译文、字号、颜色、对齐方式和是否参与导出。
- 翻译图生成后默认是可用素材，不需要审核卡点。

## 质量底线

- 参数、认证、规格、价格、保修等关键信息必须保守翻译，不允许自由发挥。
- 译文不能遮挡商品主体、价格、参数表格和平台要求保留的信息。
- 如果译文超出原文字区域，页面必须提示用户缩小字号、换行或手动调整区域。
- OCR 置信度低的文字必须标记为“需校对”。
