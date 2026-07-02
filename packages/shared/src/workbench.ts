export type WorkbenchModuleKey =
  | "dashboard"
  | "content-factory"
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
    description: "核心内容生产概览、待办和任务队列",
    enabled: true,
  },
  {
    key: "content-factory",
    label: "内容工厂",
    description: "主图、详情页、图片翻译和短视频素材入口",
    enabled: true,
  },
  {
    key: "settings",
    label: "系统设置",
    description: "模型网关、文件中心和任务中心设置",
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
