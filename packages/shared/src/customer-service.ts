import type { JobStatus, TenantScopedRecord } from "./common-foundation";

export type CustomerServiceSourceType =
  | "faq"
  | "manual"
  | "detail_page"
  | "after_sales_policy"
  | "platform_rule"
  | "other";

export type CustomerServiceSourceStatus =
  | "uploaded"
  | "indexed"
  | "failed";

export interface CustomerServiceKnowledgeSource extends TenantScopedRecord {
  originalName: string;
  sourceType: CustomerServiceSourceType;
  contentText: string;
  status: CustomerServiceSourceStatus;
  chunkCount: number;
  createdBy: string;
  errorMessage?: string;
}

export interface CustomerServiceIngestTask extends TenantScopedRecord {
  sourceId: string;
  jobId: string;
  type: "customer_service.knowledge.ingest";
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
}

export interface CustomerServiceAnswerSource {
  sourceId: string;
  title: string;
  excerpt: string;
  matchScore: number;
}

export interface CustomerServiceAnswerSuggestion extends TenantScopedRecord {
  question: string;
  answer: string;
  sources: CustomerServiceAnswerSource[];
  confidence: "high" | "medium" | "low";
  shouldHandoff: boolean;
  riskFlags: string[];
  modelConfigId?: string;
  modelName?: string;
  createdBy: string;
}
