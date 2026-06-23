export type WorkbenchModuleKey =
  | "dashboard"
  | "content-factory"
  | "data-center"
  | "risk-alert"
  | "customer-service"
  | "automation-center"
  | "asset-center"
  | "settings";

export type WorkbenchStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "retrying"
  | "reviewing"
  | "draft"
  | "enabled"
  | "disabled";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface WorkbenchModule {
  key: WorkbenchModuleKey;
  label: string;
  description: string;
  enabled: boolean;
}

export const workbenchModules: WorkbenchModule[] = [
  {
    key: "dashboard",
    label: "首页工作台",
    description: "今日概览、待办、风险和任务队列",
    enabled: true,
  },
  {
    key: "content-factory",
    label: "内容工厂",
    description: "主图、详情页、图片翻译和短视频素材入口",
    enabled: true,
  },
  {
    key: "data-center",
    label: "数据中心",
    description: "Excel 导入、指标、报表和 AI 总结入口",
    enabled: true,
  },
  {
    key: "risk-alert",
    label: "风险预警",
    description: "差评、售后、退款和订单异常预警",
    enabled: true,
  },
  {
    key: "customer-service",
    label: "客服助手",
    description: "知识库、问答测试和人工接管规则",
    enabled: true,
  },
  {
    key: "automation-center",
    label: "自动执行中心",
    description: "草稿生成、自动填写、人工确认和执行日志",
    enabled: true,
  },
  {
    key: "asset-center",
    label: "素材中心",
    description: "图片、Excel、文档和视频统一文件入口",
    enabled: true,
  },
  {
    key: "settings",
    label: "系统设置",
    description: "模型网关、文件中心、任务中心和模块开关",
    enabled: true,
  },
];

export const statusText: Record<WorkbenchStatus, string> = {
  pending: "等待中",
  running: "处理中",
  succeeded: "已完成",
  failed: "失败",
  cancelled: "已取消",
  retrying: "重试中",
  reviewing: "待人工确认",
  draft: "草稿",
  enabled: "已启用",
  disabled: "已停用",
};

export const riskText: Record<RiskLevel, string> = {
  low: "低风险",
  medium: "中风险",
  high: "高风险",
  critical: "严重",
};
