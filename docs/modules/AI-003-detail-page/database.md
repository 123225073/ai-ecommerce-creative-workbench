# AI-003 详情页生成数据库设计

第一版建议使用 MySQL，所有核心表都预留 `tenant_id`，删除优先软删除。

## 1. detail_page_projects

保存详情页项目。

| 字段 | 说明 |
|---|---|
| id | 项目 ID |
| tenant_id | 租户/店铺 ID |
| product_name | 商品名称 |
| category | 类目 |
| status | draft/running/reviewing/succeeded/failed |
| selling_points_json | 卖点列表 |
| parameters_json | 参数列表 |
| design_requirement | 设计要求 |
| reference_file_ids_json | 参考文件 ID |
| product_material_file_ids_json | 产品素材文件 ID |
| target_screen_count | 目标分屏数 |
| target_screen_width | 单屏目标宽度，默认 750 |
| target_screen_height | 单屏目标高度上限，默认 1500 |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |

## 2. detail_page_screens

保存每一屏结构、文案和图片结果。

| 字段 | 说明 |
|---|---|
| id | 分屏 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 所属项目 |
| screen_no | 第几屏 |
| role | hero/problem/selling_point/parameter/scene/trust/after_sale/cta |
| title | 分屏标题 |
| body_copy | 分屏正文 |
| visual_prompt | 图片生成提示 |
| source_file_ids_json | 该屏使用的素材文件 ID |
| image_file_id | 生成图片文件 ID |
| review_status | draft/reviewing/approved/rejected |
| risk_notes_json | 风险提醒 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |

## 3. detail_page_generation_tasks

保存详情页业务任务和任务中心任务的关系。

| 字段 | 说明 |
|---|---|
| id | 业务任务 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| screen_id | 分屏 ID，可空 |
| job_id | 任务中心任务 ID |
| task_type | structure/copy/screen_image/export_screens |
| status | pending/running/succeeded/failed/cancelled/retrying |
| input_summary | 输入摘要 |
| output_summary | 输出摘要 |
| error_message | 失败原因 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 4. detail_page_exports

保存导出结果。

| 字段 | 说明 |
|---|---|
| id | 导出 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| job_id | 任务中心任务 ID |
| export_type | screen_images_zip/long_image |
| file_id | 导出文件 ID |
| status | pending/running/succeeded/failed |
| screen_count | 导出分屏数量 |
| size_bytes | 导出文件大小 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
