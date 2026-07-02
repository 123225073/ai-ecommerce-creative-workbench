import type { JobStatus, TenantScopedRecord } from "./common-foundation";

export type MainImageAspectRatio = "1:1" | "3:4";

export type MainImageAssetPurpose =
  | "main_image_reference"
  | "main_image_product_original"
  | "main_image_product_cutout"
  | "main_image_multiview_reference"
  | "main_image_generated";

export type MainImageRecordStatus =
  | "draft"
  | "running"
  | "reviewing"
  | "succeeded"
  | "failed";

export type MainImageReviewStatus = "pending" | "approved" | "rejected";

export interface MainImageFileAsset {
  fileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  purpose: MainImageAssetPurpose;
  previewUrl?: string;
  downloadUrl?: string;
  localPreviewUrl?: string;
  cachedPreviewDataUrl?: string;
  localFile?: unknown;
  sourceProductFileId?: string;
}

export interface MainImageGenerateInput {
  tenantId: string;
  createdBy: string;
  productTitle: string;
  sellingPoints: string[];
  priceText?: string;
  stylePreset: string;
  requirements: string;
  outputRatios: MainImageAspectRatio[];
  referenceFileIds: string[];
  productFileIds: string[];
  cutoutFileIds?: string[];
  modelConfigId?: string;
  promptModelConfigId?: string;
  systemPrompt?: string;
  generationMode?: "manual" | "agent_variant";
}

export type MainImageAgentStepStatus = "queued" | "running" | "done" | "blocked";

export interface MainImageAgentStep {
  id: string;
  agent: string;
  status: MainImageAgentStepStatus;
  summary: string;
  evidence: string[];
}

export interface MainImageAgentVariant {
  id: string;
  name: string;
  angle: string;
  requirements: string;
  outputRatios: MainImageAspectRatio[];
  score: number;
  recommendation: string;
  qualityChecks: string[];
  taskId?: string;
  recordId?: string | null;
  status?: JobStatus;
}

export interface MainImageAgentCampaignInput extends Omit<MainImageGenerateInput, "productTitle" | "sellingPoints" | "requirements"> {
  productTitle?: string;
  sellingPoints?: string[];
  requirements?: string;
  brief?: string;
  targetPlatform?: string;
  variantCount?: number;
  plannerModelConfigId?: string;
}

export interface MainImageAgentCampaignResponse {
  campaignId: string;
  productSummary: string;
  constraints: string[];
  steps: MainImageAgentStep[];
  variants: MainImageAgentVariant[];
  tasks: MainImageTaskSnapshot[];
}

export interface MainImageGeneratedAsset {
  id: string;
  fileId: string;
  ratio: MainImageAspectRatio;
  width: number;
  height: number;
  previewUrl?: string;
  downloadUrl?: string;
}

export interface MainImageRecord extends TenantScopedRecord {
  taskId: string;
  status: MainImageRecordStatus;
  reviewStatus: MainImageReviewStatus;
  productTitle: string;
  sellingPoints: string[];
  priceText?: string;
  stylePreset: string;
  requirements: string;
  outputRatios: MainImageAspectRatio[];
  sourceFileIds: string[];
  generatedAssets: MainImageGeneratedAsset[];
  prompt: string;
  modelConfigId?: string;
  modelName?: string;
  createdBy: string;
  updatedBy?: string;
  errorMessage?: string;
}

export interface MainImageTaskSnapshot {
  taskId: string;
  recordId?: string | null;
  status: JobStatus;
  progress: number;
  message: string;
  result?: MainImageRecord;
  asset?: MainImageFileAsset;
  taskType?: string;
  errorMessage?: string;
}

export interface MainImageTask extends TenantScopedRecord {
  recordId: string;
  jobId: string;
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
}

export interface MainImageUploadResponse {
  asset: MainImageFileAsset;
}

export interface MainImageGenerateResponse {
  recordId?: string | null;
  taskId: string;
  status: JobStatus;
  progress?: number;
  message?: string;
}
