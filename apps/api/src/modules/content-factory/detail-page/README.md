# ContentFactory / detail-page

AI-003 详情页生成后端模块。

当前是已接入正式 API 路由的轻量模块化实现：

- Controller 使用 `/api/v1/content-factory/detail-pages/...` 路径。
- Service 只编排业务，不直接调用外部模型。
- Job 执行器通过 `modelGateway` 和 `fileCenter` 端口处理 AI 与文件。
- Repository 当前为内存实现，商用前必须替换为真实数据库实现，并接入统一任务队列和文件中心持久记录。

禁止在本目录写入 API Key、账号、密码。
