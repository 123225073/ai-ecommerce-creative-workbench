# AI-005 短视频进阶数据库设计

所有核心表预留 `tenant_id`。参考视频和导出文件只保存文件 ID，实际文件由文件中心管理。

## 1. advanced_video_projects

| 字段 | 说明 |
|---|---|
| id | 策划项目 ID |
| tenant_id | 租户/店铺 ID |
| product_name | 商品名称 |
| status | draft/analyzing/planning/succeeded/failed |
| selling_points_json | 卖点列表 |
| target_audience | 目标人群 |
| forbidden_claims_json | 禁用表达 |
| reference_file_ids_json | 参考文件 ID |
| hotspot_keywords_json | 热点词 |
| series_goal | 系列目标 |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |
| error_message | 失败原因 |

## 2. advanced_video_reference_analyses

| 字段 | 说明 |
|---|---|
| id | 分析记录 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| reference_file_id | 参考文件 ID |
| structure_json | 结构拆解 |
| inspiration_points_json | 可借鉴点 |
| risk_notes_json | 不可复刻风险 |
| created_at | 创建时间 |

## 3. advanced_video_series_plans

| 字段 | 说明 |
|---|---|
| id | 系列计划 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| title | 系列标题 |
| strategy | 策略说明 |
| target_audience | 目标人群 |
| risk_level | low/medium/high |
| risk_notes_json | 风险提示 |
| schedule_json | 排期 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 4. advanced_video_episodes

| 字段 | 说明 |
|---|---|
| id | 单条视频 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| series_plan_id | 系列计划 ID |
| episode_no | 序号 |
| title | 主题 |
| script_json | 脚本 |
| storyboard_json | 分镜 |
| asset_requirements_json | 素材要求 |
| risk_notes_json | 风险提示 |
| basic_video_project_id | 关联 AI-004 项目 ID |
| status | draft/ready/sent_to_basic_video |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 5. advanced_video_tasks

| 字段 | 说明 |
|---|---|
| id | 业务任务 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| job_id | 任务中心任务 ID |
| task_type | reference_analysis/hotspot_analysis/series_plan/episode_script/advanced_video_generation |
| model_config_id | 模型配置 ID |
| model_name | 实际模型名 |
| status | pending/running/succeeded/failed/cancelled/retrying |
| input_summary | 输入摘要 |
| output_summary | 输出摘要 |
| error_message | 失败原因 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
