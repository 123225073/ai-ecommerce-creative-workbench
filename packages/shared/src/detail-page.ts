import type { JobStatus, TenantScopedRecord } from "./common-foundation";

export type DetailPageAssetPurpose =
  | "reference_detail"
  | "reference_image"
  | "product_material"
  | "generated_screen"
  | "export_bundle";

export type DetailPageProjectStatus =
  | "draft"
  | "running"
  | "reviewing"
  | "succeeded"
  | "failed";

export type DetailPageScreenRole =
  | "hero"
  | "problem"
  | "selling_point"
  | "parameter"
  | "scene"
  | "comparison"
  | "trust"
  | "after_sale"
  | "cta";

export type DetailPageReviewStatus =
  | "draft"
  | "reviewing"
  | "approved"
  | "rejected";

export type DetailPageTaskType =
  | "detail_page_structure"
  | "detail_page_screen_image"
  | "detail_page_export_screens";

export type DetailPageExportType = "screen_images_zip";

export type DetailPageTargetImageRatio = "1:1" | "3:4" | "4:5" | "9:16";

export interface DetailPageParameter {
  name: string;
  value: string;
  sourceNote?: string;
}

export interface DetailPageProjectInput {
  tenantId: string;
  createdBy: string;
  productName: string;
  category?: string;
  sellingPoints: string[];
  parameters: DetailPageParameter[];
  designRequirement: string;
  referenceFileIds: string[];
  productMaterialFileIds: string[];
  targetScreenCount: number;
  targetImageRatio?: DetailPageTargetImageRatio;
}

export interface DetailPageProject extends TenantScopedRecord {
  productName: string;
  category?: string;
  sellingPoints: string[];
  parameters: DetailPageParameter[];
  designRequirement: string;
  referenceFileIds: string[];
  productMaterialFileIds: string[];
  targetScreenCount: number;
  targetImageRatio: DetailPageTargetImageRatio;
  status: DetailPageProjectStatus;
  createdBy: string;
  updatedBy?: string;
}

export interface DetailPageScreen extends TenantScopedRecord {
  projectId: string;
  screenNo: number;
  role: DetailPageScreenRole;
  title: string;
  bodyCopy: string;
  visualPrompt: string;
  sourceFileIds: string[];
  imageFileId?: string;
  reviewStatus: DetailPageReviewStatus;
  riskNotes: string[];
}

export interface DetailPageGenerationTask extends TenantScopedRecord {
  projectId: string;
  screenId?: string;
  jobId: string;
  type: DetailPageTaskType;
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
}

export interface DetailPageProjectDetail {
  project: DetailPageProject;
  screens: DetailPageScreen[];
  tasks: DetailPageGenerationTask[];
}

export interface UpdateDetailPageScreenCopyInput {
  title: string;
  bodyCopy: string;
  visualPrompt: string;
}

export interface CreateDetailPageImageTaskInput {
  forceRegenerate?: boolean;
}

export interface DetailPageExport extends TenantScopedRecord {
  projectId: string;
  jobId: string;
  exportType: DetailPageExportType;
  fileId?: string;
  status: JobStatus;
}
