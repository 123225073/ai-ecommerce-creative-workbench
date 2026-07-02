import type {
  DetailPageFilePurpose,
  DetailPageProject,
  DetailPageProjectDetail,
  DetailPageProjectInput,
  DetailPageScreen,
} from "../types";
import { apiAssetUrl, apiUrl } from "../../../../shared/api/apiBase";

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
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadDetailPageFile(file: File, purpose: DetailPageFilePurpose) {
  const dataUrl = await fileToDataUrl(file);
  const response = await fetch(apiUrl("/api/v1/content-factory/detail-pages/files"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      purpose,
      dataUrl,
    }),
  });
  const data = await readApi<{ asset: { id: string; fileId?: string; originalName: string; mimeType?: string; sizeBytes?: number; previewUrl?: string; downloadUrl?: string } }>(response);
  return {
    ...data.asset,
    id: data.asset.fileId || data.asset.id,
    previewUrl: apiAssetUrl(data.asset.previewUrl || `/api/v1/files/${data.asset.fileId || data.asset.id}/preview`),
    downloadUrl: apiAssetUrl(data.asset.downloadUrl || `/api/v1/files/${data.asset.fileId || data.asset.id}/download`),
  };
}

export async function parseDetailPageProductInput(text: string) {
  const response = await fetch(apiUrl("/api/v1/content-factory/detail-pages/product-input/parse"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return readApi<{
    productName?: string;
    category?: string;
    sellingPoints?: string[];
    parameters?: Array<{ name: string; value: string; sourceNote?: string }>;
    designRequirement?: string;
    modelName?: string;
    modelConfigId?: string;
  }>(response);
}

export async function createDetailPageProject(input: DetailPageProjectInput) {
  const response = await fetch(apiUrl("/api/v1/content-factory/detail-pages/projects"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return readApi<DetailPageProject>(response);
}

export async function getDetailPageProject(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}`));
  return readApi<DetailPageProjectDetail>(response);
}

export async function createStructureTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/structure-tasks`), {
    method: "POST",
  });
  return readApi(response);
}

export async function updateScreenCopy(projectId: string, screen: DetailPageScreen) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/screens/${screen.id}/copy`), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: screen.title,
      bodyCopy: screen.bodyCopy,
      visualPrompt: screen.visualPrompt,
    }),
  });
  return readApi<DetailPageScreen>(response);
}

export async function createScreenImageTask(projectId: string, screenId: string, targetImageRatio?: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/screens/${screenId}/image-tasks`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetImageRatio }),
  });
  return readApi(response);
}

export async function createExportTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/export-tasks`), {
    method: "POST",
  });
  return readApi(response);
}
