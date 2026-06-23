# Common Foundation 数据库

数据库迁移草案：

```text
apps/api/db/migrations/001_common_foundation.sql
```

## 核心表

| 表 | 说明 | 是否预留 tenant_id |
|---|---|---|
| `tenants` | 租户/客户/店铺 | 自身为租户主表 |
| `users` | 用户 | 是 |
| `roles` | 角色 | 是 |
| `permissions` | 权限 | 是 |
| `user_roles` | 用户角色关系 | 是 |
| `role_permissions` | 角色权限关系 | 是 |
| `files` | 文件中心 | 是 |
| `model_providers` | 模型供应商 | 是 |
| `model_configs` | 模型配置 | 是 |
| `model_call_logs` | 模型调用日志 | 是 |
| `jobs` | 任务中心 | 是 |
| `audit_logs` | 审计日志 | 是 |

## 安全说明

- `model_configs` 只保存 `api_key_secret_ref`，不保存明文 API Key。
- 日志只保存摘要，不保存大段原始敏感内容。
- 文件表只记录路径和元数据，文件本体进入统一 storage，不提交 Git。

