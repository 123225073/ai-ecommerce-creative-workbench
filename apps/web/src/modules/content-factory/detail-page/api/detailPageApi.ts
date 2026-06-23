import type {
  DetailPageFilePurpose,
  DetailPageProject,
  DetailPageProjectDetail,
  DetailPageProjectInput,
  DetailPageScreen,
} from "../types";
import { apiUrl } from "../../../../shared/api/apiBase";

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

export async function uploadDetailPageFile(file: File, purpose: DetailPageFilePurpose) {
  const response = await fetch(apiUrl("/api/v1/files"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      originalName: file.name,
      storagePath: `memory://content-factory/detail-page/${Date.now()}-${file.name}`,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      module: "content-factory/detail-page",
      purpose,
    }),
  });
  return readApi<{ id: string; originalName: string }>(response);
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

export async function createScreenImageTask(projectId: string, screenId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/screens/${screenId}/image-tasks`), {
    method: "POST",
  });
  return readApi(response);
}

export async function createExportTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/detail-pages/projects/${projectId}/export-tasks`), {
    method: "POST",
  });
  return readApi(response);
}
