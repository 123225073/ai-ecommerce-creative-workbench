# AI-001 智能客服数据库说明

当前是数据库草案，正式落地时需要进入迁移文件。

## cs_knowledge_bases

| 字段 | 说明 |
|---|---|
| id | 知识库 ID |
| tenant_id | 租户 ID |
| name | 知识库名称 |
| status | draft、indexing、ready、failed |
| created_by | 创建人 |
| created_at | 创建时间 |
| updated_at | 更新时间 |
| deleted_at | 软删除时间 |

## cs_knowledge_sources

| 字段 | 说明 |
|---|---|
| id | 资料 ID |
| tenant_id | 租户 ID |
| knowledge_base_id | 知识库 ID |
| file_id | 文件中心文件 ID |
| source_type | FAQ、说明书、售后政策、详情页等 |
| product_id | 可选，关联商品 |
| status | uploaded、parsed、indexed、failed |
| created_at | 创建时间 |
| updated_at | 更新时间 |

## cs_knowledge_chunks

| 字段 | 说明 |
|---|---|
| id | 切片 ID |
| tenant_id | 租户 ID |
| source_id | 资料 ID |
| chunk_text | 知识片段文本 |
| metadata_json | 页码、标题、商品、来源等元数据 |
| vector_ref | 向量库引用 ID |
| created_at | 创建时间 |

## cs_answer_suggestions

| 字段 | 说明 |
|---|---|
| id | 推荐回复 ID |
| tenant_id | 租户 ID |
| question | 顾客问题 |
| answer | 推荐回复 |
| source_refs_json | 来源引用 |
| confidence | 置信提示 |
| should_handoff | 是否建议转人工 |
| risk_flags_json | 风险标签 |
| model_config_id | 模型配置 ID |
| model_name | 实际模型名 |
| created_by | 创建人 |
| created_at | 创建时间 |

## 规则

- 所有核心表必须有 `tenant_id`。
- 删除优先软删除。
- 原始文件必须存文件中心，知识库表只保存文件引用。
- 向量内容可存在 Qdrant，业务库保存向量引用和元数据。
