# AI-004 短视频基础数据库设计

所有核心表预留 `tenant_id`，视频、封面、音频、字幕文件只保存文件 ID，实际文件由文件中心管理。

## 1. basic_video_projects

| 字段 | 说明 |
|---|---|
| id | 视频项目 ID |
| tenant_id | 租户/店铺 ID |
| product_name | 商品名称 |
| status | draft/script_running/script_ready/storyboard_running/storyboard_ready/cover_running/cover_ready/voiceover_running/voiceover_ready/video_waiting/rendering/succeeded/failed |
| selling_points_json | 卖点列表 |
| design_requirement | 设计要求 |
| source_file_ids_json | 素材文件 ID |
| target_ratio | 输出比例 |
| target_duration_seconds | 目标时长 |
| target_platform | 目标平台 |
| video_type | 视频类型 |
| source_module | 来源模块，如 `content-factory/advanced-video` |
| source_project_id | 来源项目 ID，可空 |
| source_episode_id | 来源单条主题 ID，可空 |
| script_json | 脚本内容；也可拆独立脚本表保存版本 |
| cover_file_id | 封面文件 ID |
| voiceover_file_id | 配音文件 ID |
| subtitle_file_id | 字幕文件 ID |
| output_video_file_id | 输出视频文件 ID |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |
| error_message | 失败原因 |

## 2. basic_video_shots

| 字段 | 说明 |
|---|---|
| id | 镜头 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| shot_no | 镜头序号 |
| duration_seconds | 镜头时长 |
| visual_prompt | 画面说明 |
| subtitle_text | 字幕 |
| source_file_ids_json | 该镜头素材 |
| generated_video_file_id | AI 生成镜头视频文件 ID |
| status | draft/running/succeeded/failed |
| enabled | 是否参与合成 |
| risk_notes_json | 风险提示 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 3. basic_video_tasks

| 字段 | 说明 |
|---|---|
| id | 业务任务 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| shot_id | 镜头 ID，可空 |
| job_id | 任务中心任务 ID |
| task_type | script/storyboard/cover/voiceover/video_generation/composition |
| model_config_id | 模型配置 ID |
| model_name | 实际模型名 |
| status | pending/running/succeeded/failed/cancelled/retrying |
| input_summary | 输入摘要 |
| output_summary | 输出摘要 |
| error_message | 失败原因 |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## 4. basic_video_exports

| 字段 | 说明 |
|---|---|
| id | 导出记录 ID |
| tenant_id | 租户/店铺 ID |
| project_id | 项目 ID |
| file_id | 视频文件 ID |
| ratio | 输出比例 |
| duration_seconds | 实际时长 |
| size_bytes | 文件大小 |
| created_by | 创建人 |
| created_at | 创建时间 |
