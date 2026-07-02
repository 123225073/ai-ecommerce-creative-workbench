# AI-007 图片翻译数据库设计

正式库建议使用独立业务表，不和主图、详情页表混用。所有核心表预留 `tenant_id`，删除优先软删除。

## 1. image_translation_projects

| 字段 | 说明 |
|---|---|
| id | 翻译项目 ID |
| tenant_id | 租户/店铺 ID |
| source_file_id | 源图片文件 ID |
| source_language | 源语言 |
| target_language | 目标语言 |
| status | draft/ocr_running/translation_running/rendering/succeeded/failed |
| preserve_layout | 是否保持原排版 |
| output_file_id | 最新输出图文件 ID |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |
| error_message | 失败原因 |

## 2. image_translation_regions

| 字段 | 说明 |
|---|---|
| id | 文字区域 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| source_text | OCR 原文 |
| translated_text | 译文 |
| confidence | OCR 置信度 |
| x | 区域左上角 X |
| y | 区域左上角 Y |
| width | 区域宽度 |
| height | 区域高度 |
| font_size | 字号 |
| color | 文字颜色 |
| align | 对齐方式 |
| enabled | 是否作为高保真重绘的文字约束 |
| review_status | draft/needs_check/checked |
| risk_notes_json | 风险提示 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 3. image_translation_tasks

| 字段 | 说明 |
|---|---|
| id | 业务任务 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| job_id | 任务中心任务 ID |
| task_type | ocr/translate/render |
| model_config_id | 模型配置 ID |
| model_name | 实际模型名 |
| status | pending/running/succeeded/failed/cancelled/retrying |
| input_summary | 输入摘要 |
| output_summary | 输出摘要 |
| error_message | 失败原因 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 4. image_translation_outputs

| 字段 | 说明 |
|---|---|
| id | 输出版本 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| file_id | 输出图片文件 ID |
| version_no | 版本号 |
| render_settings_json | 渲染设置 |
| created_by | 创建人 |
| created_at | 创建时间 |
