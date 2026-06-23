# Common Foundation API

所有接口统一使用 `/api/v1`。

成功返回：

```json
{
  "success": true,
  "data": {},
  "requestId": "req_xxx"
}
```

失败返回：

```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "参数不正确"
  },
  "requestId": "req_xxx"
}
```

## 已预留接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/health` | 健康检查 |
| GET | `/api/v1/auth/me` | 当前用户 |
| GET | `/api/v1/auth/users` | 用户列表 |
| GET | `/api/v1/auth/roles` | 角色列表 |
| GET | `/api/v1/auth/permissions` | 权限列表 |
| GET | `/api/v1/files` | 文件记录列表 |
| POST | `/api/v1/files` | 登记文件元数据 |
| GET | `/api/v1/files/{id}` | 文件详情 |
| GET | `/api/v1/model-gateway/settings` | 模型配置池、功能路由、系统提示词；永不返回明文密钥 |
| POST | `/api/v1/model-gateway/settings` | 保存模型配置池和功能调用路由 |
| POST | `/api/v1/model-gateway/models/list` | 调 CPA `/v1/models` 获取远端模型列表 |
| POST | `/api/v1/model-gateway/test-call` | 测试某个模型配置能否连通 CPA，并记录模型调用日志 |
| GET | `/api/v1/model-gateway/configs` | 旧兼容接口，只返回安全配置列表；新页面不要继续使用 |
| GET | `/api/v1/model-gateway/call-logs` | 模型调用日志 |
| GET | `/api/v1/jobs` | 任务列表 |
| POST | `/api/v1/jobs` | 创建任务 |
| GET | `/api/v1/jobs/{id}` | 任务详情 |
| PATCH | `/api/v1/jobs/{id}/progress` | 更新任务进度 |
| GET | `/api/v1/audit-logs` | 审计日志列表 |
| POST | `/api/v1/audit-logs` | 写入审计日志 |

## 模型网关请求规则

- 设置中心可以提交 CPA URL、模型名和 API Key。
- 后端保存后，读取接口只返回 `hasApiKey`，不返回明文 API Key。
- 业务模块请求只能传 `modelConfigId`；不允许在业务请求里传 API Key 或外部模型 URL。
- 不传 `modelConfigId` 时，后端按 `module + purpose + modelType` 自动匹配功能调用路由。
