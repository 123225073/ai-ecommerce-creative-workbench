# Common Foundation 验收计划

## 必测项

| 检查项 | 验收方式 |
|---|---|
| 后端可构建 | 运行 `npm --prefix apps/api run build` |
| 健康检查 | 调用 `GET /api/v1/health` |
| 统一成功格式 | 返回 `success: true` 和 `requestId` |
| 统一错误格式 | 调用不存在接口，返回 `success: false` 和错误码 |
| 文件中心 | 能登记文件元数据 |
| 模型网关 | 能进行测试调用，且不暴露 API Key |
| 任务中心 | 能创建任务、查询任务、更新进度 |
| 日志中心 | 能写入和查询日志 |
| tenant_id | 数据库迁移核心表均有 `tenant_id` |

## 暂不验收

- 真实 MySQL 连接。
- 真实 Redis 队列。
- 真实模型供应商调用。
- 真实文件上传流。

这些由后续基础设施和业务线程接入。

