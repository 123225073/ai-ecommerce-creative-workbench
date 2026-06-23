export const ROLE_NAMES = [
  "admin",
  "manager",
  "operator",
  "customer_service",
  "designer",
  "viewer",
] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

export const JOB_STATUSES = [
  "pending",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "retrying",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export const MODEL_TYPES = [
  "chat",
  "image",
  "video",
  "embedding",
  "ocr",
  "speech",
] as const;

export type ModelType = (typeof MODEL_TYPES)[number];

export const AUDIT_LOG_TYPES = [
  "operation",
  "model_call",
  "automation_execution",
] as const;

export type AuditLogType = (typeof AUDIT_LOG_TYPES)[number];

export type TenantScopedRecord = {
  id: string;
  tenantId: string;
  createdAt: string;
  updatedAt: string;
};

