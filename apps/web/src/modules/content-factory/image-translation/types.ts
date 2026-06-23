import type {
  ImageTranslationOutput,
  ImageTranslationProject,
  ImageTranslationProjectDetail,
  ImageTranslationRegion,
  ImageTranslationTask,
} from "@ai-ecommerce-workbench/shared";

export type {
  ImageTranslationOutput,
  ImageTranslationProject,
  ImageTranslationProjectDetail,
  ImageTranslationRegion,
  ImageTranslationTask,
};

export type ImageTranslationFile = {
  id: string;
  fileId?: string;
  originalName: string;
  mimeType?: string;
  sizeBytes?: number;
  previewUrl?: string;
  downloadUrl?: string;
};
