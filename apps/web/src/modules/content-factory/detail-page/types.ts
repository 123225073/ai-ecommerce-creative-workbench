export type DetailPageFilePurpose =
  | "reference_detail"
  | "reference_image"
  | "product_material";

export type DetailPageTaskStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "retrying";

export type DetailPageTargetImageRatio = "1:1" | "3:4" | "4:5" | "9:16";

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

export interface DetailPageProject {
  id: string;
  tenantId: string;
  productName: string;
  category?: string;
  sellingPoints: string[];
  parameters: DetailPageParameter[];
  designRequirement: string;
  referenceFileIds: string[];
  productMaterialFileIds: string[];
  targetScreenCount: number;
  targetImageRatio: DetailPageTargetImageRatio;
  status: "draft" | "running" | "reviewing" | "succeeded" | "failed";
  createdAt: string;
  updatedAt: string;
}

export interface DetailPageScreen {
  id: string;
  tenantId: string;
  projectId: string;
  screenNo: number;
  role: DetailPageScreenRole;
  title: string;
  bodyCopy: string;
  visualPrompt: string;
  sourceFileIds: string[];
  imageFileId?: string;
  reviewStatus: "draft" | "reviewing" | "approved" | "rejected";
  riskNotes: string[];
  updatedAt: string;
}

export interface DetailPageGenerationTask {
  id: string;
  tenantId: string;
  projectId: string;
  screenId?: string;
  jobId: string;
  type: "detail_page_structure" | "detail_page_screen_image" | "detail_page_export_screens";
  status: DetailPageTaskStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
}

export interface DetailPageGeneratedImageHistoryItem {
  id: string;
  fileId: string;
  screenId: string;
  screenNo: number;
  title: string;
  prompt?: string;
  modelName?: string;
  modelConfigId?: string;
  taskId?: string;
  isCurrent?: boolean;
  previewUrl?: string;
  downloadUrl?: string;
  createdAt?: string;
}

export interface DetailPageProjectDetail {
  project: DetailPageProject;
  screens: DetailPageScreen[];
  tasks: DetailPageGenerationTask[];
  generatedImageHistory?: DetailPageGeneratedImageHistoryItem[];
}

export interface UploadedFileRef {
  id: string;
  name: string;
  purpose: DetailPageFilePurpose;
  sizeBytes?: number;
  mimeType?: string;
  previewUrl?: string;
  downloadUrl?: string;
}
