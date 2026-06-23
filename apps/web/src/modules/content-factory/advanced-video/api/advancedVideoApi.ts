import { apiUrl } from "../../../../shared/api/apiBase";
import type {
  AdvancedVideoProject,
  AdvancedVideoProjectDetail,
  AdvancedVideoProjectInput,
  AdvancedVideoSendToBasicVideoResult,
  AdvancedVideoTask,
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

export async function uploadAdvancedVideoReferenceFile(file: File) {
  const response = await fetch(apiUrl("/api/v1/files"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      originalName: file.name,
      storagePath: `memory://content-factory/advanced-video/${Date.now()}-${file.name}`,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      module: "content-factory/advanced-video",
      purpose: "advanced_video_reference",
    }),
  });
  return readApi<{ id: string; originalName: string }>(response);
}

export async function createAdvancedVideoProject(input: AdvancedVideoProjectInput) {
  const response = await fetch(apiUrl("/api/v1/content-factory/advanced-videos/projects"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return readApi<AdvancedVideoProject>(response);
}

export async function getAdvancedVideoProject(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}`));
  return readApi<AdvancedVideoProjectDetail>(response);
}

export async function createReferenceAnalysisTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}/reference-analysis-tasks`), {
    method: "POST",
  });
  return readApi<AdvancedVideoTask>(response);
}

export async function createHotspotAnalysisTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}/hotspot-analysis-tasks`), {
    method: "POST",
  });
  return readApi<AdvancedVideoTask>(response);
}

export async function createSeriesPlanTask(projectId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}/series-plan-tasks`), {
    method: "POST",
  });
  return readApi<AdvancedVideoTask>(response);
}

export async function createEpisodeScriptTask(projectId: string, episodeId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}/episodes/${episodeId}/script-tasks`), {
    method: "POST",
  });
  return readApi<AdvancedVideoTask>(response);
}

export async function sendEpisodeToBasicVideo(projectId: string, episodeId: string) {
  const response = await fetch(apiUrl(`/api/v1/content-factory/advanced-videos/projects/${projectId}/episodes/${episodeId}/send-to-basic-video`), {
    method: "POST",
  });
  return readApi<AdvancedVideoSendToBasicVideoResult>(response);
}
