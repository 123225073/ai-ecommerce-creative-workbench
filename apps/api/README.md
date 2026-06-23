# API 后端通用底座

这是 `AI电商运营工作台` 正式后端的第一版通用底座。

当前已跑通：

- 健康检查。
- Auth/User/RBAC 基础结构。
- FileModule 文件中心骨架。
- ModelGatewayModule 模型网关骨架。
- JobModule 任务中心骨架。
- AuditLogModule 日志中心骨架。
- 统一 API 返回格式和错误格式。
- 核心表 `tenant_id` 预留。

## 本地启动

```powershell
npm --prefix apps/api run build
$env:API_PORT=3100
npm --prefix apps/api run start
```

健康检查：

```text
GET http://127.0.0.1:3100/api/v1/health
```

## 当前边界

- 第一版暂时使用内存仓库、本地 JSON 和本地 storage 验证接口与页面闭环。
- 正式数据库结构在 `apps/api/db/migrations/001_common_foundation.sql`。
- 模型网关已支持多个 CPA 模型配置和功能调用路由。
- 本地验收阶段，设置中心录入的 API Key 由后端保存到 `storage/model-gateway/settings.json`，该目录不进 Git。
- 接口返回模型配置时只返回 `hasApiKey`，不会返回明文 API Key。
- 商业生产阶段必须接入真实数据库、队列、权限校验和日志持久化。
- 商业生产阶段必须把本地 JSON 密钥存储替换为加密存储、服务器环境变量或密钥管理服务。
