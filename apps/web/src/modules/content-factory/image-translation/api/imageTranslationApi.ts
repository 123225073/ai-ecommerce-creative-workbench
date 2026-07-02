import { apiUrl } from "../../../../shared/api/apiBase";
import type {
  ImageTranslationFile,
  ImageTranslationProject,
  ImageTranslationProjectDetail,
  ImageTranslationRegion,
  ImageTranslationTask,
} from "../types";

type ApiResponse<T> = {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  requestId: string;
};

async function readApi<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as ApiResponse<T>;
  if (!response.ok || body.success === false) {
    throw new Error(body.error?.message || "请求失败，请稍后再试。");
  }
  return body.data as T;
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取图片失败，请重新选择文件。"));
    reader.readAsDataURL(file);
  });
}

export async function uploadImageTranslationFile(file: File) {
  const dataUrl = await fileToDataUrl(file);
  const response = await fetch(apiUrl("/api/v1/content-factory/image-translations/files"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      originalName: file.name,
      dataUrl,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
    }),
  });
  return readApi<ImageTranslationFile>(response);
}

export async function createImageTranslationProject(input: {
  sourceFileId: string;
  sourceLanguage?: string;
  targetLanguage: string;
  preserveLayout?: boolean;
}) {
  const response = await fetch(apiUrl("/api/v1/content-factory/image-translations/projects"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return readApi<ImageTranslationProject>(response);
}

export async function getImageTranslationProject(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}`));
  return readApi<ImageTranslationProjectDetail>(response);
}

export async function createOcrTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/ocr-tasks`), {
    method: "POST",
  });
  return readApi<ImageTranslationTask>(response);
}

export async function updateImageTranslationRegion(projectId: string, region: ImageTranslationRegion) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/regions/${region.id}`), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sourceText: region.sourceText,
      translatedText: region.translatedText,
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
      fontSize: region.fontSize,
      color: region.color,
      align: region.align,
      enabled: region.enabled,
    }),
  });
  return readApi<ImageTranslationRegion>(response);
}

export async function createImageTranslationRegion(projectId: string, input: Partial<ImageTranslationRegion>) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/regions`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sourceText: input.sourceText,
      translatedText: input.translatedText,
      x: input.x,
      y: input.y,
      width: input.width,
      height: input.height,
      fontSize: input.fontSize,
      color: input.color,
      align: input.align,
      enabled: input.enabled,
    }),
  });
  return readApi<ImageTranslationRegion>(response);
}

export async function createTranslationTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/translation-tasks`), {
    method: "POST",
  });
  return readApi<ImageTranslationTask>(response);
}

export async function createDesignAnalysisTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/design-analysis-tasks`), {
    method: "POST",
  });
  return readApi<ImageTranslationTask>(response);
}

export async function createAiRedrawTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/image-translations/projects/${projectId}/ai-redraw-tasks`), {
    method: "POST",
  });
  return readApi<ImageTranslationTask>(response);
}
