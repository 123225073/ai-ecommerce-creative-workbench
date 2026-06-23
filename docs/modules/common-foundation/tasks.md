# Common Foundation 任务中心

## 统一任务状态

```text
pending
running
succeeded
failed
cancelled
retrying
```

## 必须进入任务中心的动作

| 场景 | 说明 |
|---|---|
| 图片生成 | 耗时、可能失败、可能产生费用 |
| 视频生成 | 耗时长、成本高 |
| 知识库入库 | 文件解析、分段、向量化 |
| Excel 导入和报表生成 | 文件解析和清洗耗时 |
| 风险扫描 | 批量规则计算 |
| OCR 和图片翻译 | 涉及模型调用和文件产物 |

## 第一版边界

当前只提供任务记录、状态和进度接口，不启动真实后台 worker。

后续接入 Redis/BullMQ 后，保留现有 API，不让业务模块直接绕过任务中心。

