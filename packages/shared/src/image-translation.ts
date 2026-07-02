import type { JobStatus } from "./common-foundation";

export type ImageTranslationStatus =
  | "draft"
  | "ocr_running"
  | "translation_running"
  | "designing"
  | "rendering"
  | "succeeded"
  | "failed";

export type ImageTranslationReviewStatus = "draft" | "needs_check" | "checked";

export type ImageTranslationProject = {
  id: string;
  tenantId: string;
  sourceFileId: string;
  sourceLanguage: string;
  targetLanguage: string;
  status: ImageTranslationStatus;
  preserveLayout: boolean;
  outputFileId?: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  errorMessage?: string;
};

export type ImageTranslationRegion = {
  id: string;
  tenantId: string;
  projectId: string;
  sourceText: string;
  translatedText: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  enabled: boolean;
  reviewStatus: ImageTranslationReviewStatus;
  riskNotes: string[];
  createdAt: string;
  updatedAt: string;
};

export type ImageTranslationTask = {
  id: string;
  tenantId: string;
  projectId: string;
  jobId: string;
  type: "ocr" | "translate" | "design_analysis" | "ai_redraw";
  status: JobStatus;
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  errorMessage?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type ImageTranslationOutput = {
  id: string;
  tenantId: string;
  projectId: string;
  fileId: string;
  versionNo: number;
  previewUrl: string;
  downloadUrl: string;
  renderSettings: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
};

export type ImageTranslationProjectDetail = {
  project: ImageTranslationProject;
  regions: ImageTranslationRegion[];
  tasks: ImageTranslationTask[];
  outputs: ImageTranslationOutput[];
};

export type ImageTranslationProjectInput = {
  sourceFileId: string;
  sourceLanguage?: string;
  targetLanguage: string;
  preserveLayout?: boolean;
};
