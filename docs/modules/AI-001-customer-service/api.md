# AI-001 智能客服 API

正式接口统一使用 `/api/v1/customer-service` 前缀。当前阶段已有最小演示接口，支持样例资料入库、推荐回复、来源引用和转人工提示；真实文件解析、Embedding、向量库和平台聊天接入仍未完成。

## 知识库资料上传

```text
POST /api/v1/customer-service/knowledge-sources
```

用途：上传 FAQ、说明书、详情页、售后政策等资料，并进入文件中心。

关键字段：

| 字段 | 说明 |
|---|---|
| tenantId | 租户 ID，由后端上下文注入 |
| fileId | 文件中心文件 ID |
| sourceType | FAQ、说明书、售后政策、详情页等 |
| productId | 可选，关联商品 |

## 创建知识入库任务

```text
POST /api/v1/customer-service/knowledge-bases/{id}/ingest-tasks
```

用途：解析文档、切片、Embedding、写入向量库。

要求：

- 必须进入任务中心。
- 必须记录输入文件、切片数量、模型配置 ID、处理状态。
- Embedding 调用必须经过模型网关。

## 推荐回复生成

```text
POST /api/v1/customer-service/answer-suggestions
```

请求字段：

| 字段 | 说明 |
|---|---|
| question | 顾客问题 |
| productId | 可选，关联商品 |
| sessionId | 可选，会话 ID |
| modelConfigId | 可选，语言模型配置 ID |

返回字段：

| 字段 | 说明 |
|---|---|
| answer | 推荐回复 |
| sources | 命中的资料来源 |
| confidence | 置信提示 |
| shouldHandoff | 是否建议转人工 |
| riskFlags | 风险标签，如赔付、投诉、平台纠纷 |

## 安全规则

- 前端不能传 API Key。
- 推荐回复只能给客服参考，不自动发送给顾客。
- 高风险问题必须 `shouldHandoff=true`。
- 所有模型调用必须记录模型调用日志。
