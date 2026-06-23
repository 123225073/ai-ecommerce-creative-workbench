# AI-002 主图生成数据库说明

正式库建议使用独立业务表，不和其他内容工厂子模块混用。

## main_image_records

| 字段 | 说明 |
|---|---|
| id | 主图生成记录 ID |
| tenant_id | 租户 ID |
| task_id | 任务中心任务 ID |
| status | `draft`、`running`、`succeeded`、`failed`；`reviewing` 只保留给后续外部自动执行场景 |
| review_status | 主图素材生成默认 `approved`；`pending`、`rejected` 只保留给后续发布/投放确认场景 |
| product_title | 商品标题 |
| selling_points_json | 卖点列表 |
| price_text | 价格或活动文案 |
| style_preset | 风格模板 |
| requirements | 用户设计要求 |
| output_ratios_json | 输出尺寸，支持 `1:1`、`3:4` |
| source_file_ids_json | 参考图、商品图、抠图图、多视角融合参考图文件 ID |
| generated_assets_json | 生成图文件 ID 和尺寸 |
| prompt | 发送给模型网关的最终提示词 |
| model_config_id | 使用的模型配置 ID |
| model_name | 实际模型名 |
| created_by | 创建人 |
| updated_by | 更新人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |
| error_message | 失败原因 |

## 文件记录

图片文件不直接存在主图表，必须进入文件中心。主图表只保存文件 ID。

## 任务记录

生图任务不直接存在主图表，必须进入任务中心。主图表只保存任务 ID 和业务状态。
