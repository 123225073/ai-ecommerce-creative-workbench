import { apiUrl } from "../../../../shared/api/apiBase";
import type {
  BasicVideoProject,
  BasicVideoAsset,
  BasicVideoProjectDetail,
  BasicVideoProjectInput,
  BasicVideoShot,
  BasicVideoTask,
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

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")));
    reader.addEventListener("error", () => reject(new Error("文件读取失败，请重试。")));
    reader.readAsDataURL(file);
  });
}

export async function createBasicVideoProject(input: BasicVideoProjectInput) {
  const response = await fetch(apiUrl("/api/v1/content-factory/basic-videos/projects"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return readApi<BasicVideoProject>(response);
}

export async function uploadBasicVideoSourceFile(file: File) {
  const dataUrl = await readFileAsDataUrl(file);
  const response = await fetch(apiUrl("/api/v1/content-factory/basic-videos/files"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      dataBase64: dataUrl,
    }),
  });
  return readApi<BasicVideoAsset>(response);
}

export async function getBasicVideoProject(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}`));
  return readApi<BasicVideoProjectDetail>(response);
}

export async function createBasicVideoScriptTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/script-tasks`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function createBasicVideoStoryboardTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/storyboard-tasks`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function createBasicVideoCoverTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/cover-tasks`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function createBasicVideoVoiceoverTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/voiceover-tasks`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function createBasicVideoCompositionTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/composition-tasks`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function createBasicVideoGenerationTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/video-generation-tasks`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "image_to_video" }),
  });
  return readApi<BasicVideoTask>(response);
}

export async function refreshBasicVideoGenerationTask(projectId: string, taskId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/video-generation-tasks/${taskId}/refresh`), {
    method: "POST",
  });
  return readApi<BasicVideoTask>(response);
}

export async function updateBasicVideoShot(projectId: string, shot: BasicVideoShot) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/basic-videos/projects/${projectId}/shots/${shot.id}`), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      durationSeconds: shot.durationSeconds,
      visualPrompt: shot.visualPrompt,
      subtitleText: shot.subtitleText,
      sourceFileIds: shot.sourceFileIds,
      enabled: shot.enabled,
    }),
  });
  return readApi<BasicVideoShot>(response);
}
