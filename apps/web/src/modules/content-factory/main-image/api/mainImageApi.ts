import type {
  MainImageAgentCampaignInput,
  MainImageAgentCampaignResponse,
  MainImageFileAsset,
  MainImageGenerateInput,
  MainImageGenerateResponse,
  MainImageRecord,
  MainImageTaskSnapshot,
} from "../types";
import { apiAssetUrl, apiUrl } from "../../../../shared/api/apiBase";

const API_PREFIX = "/api/v1/content-factory/main-images";

type ApiEnvelope<T> =
  | { success: true; data: T; requestId: string }
  | { success: false; error: { code: string; message: string }; requestId: string };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(url), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const payload = await response.json() as ApiEnvelope<T>;
  if (!payload.success) throw new Error(payload.error.message);
  return payload.data;
}

function normalizeFileAsset(asset: MainImageFileAsset): MainImageFileAsset {
  return {
    ...asset,
    previewUrl: apiAssetUrl(asset.previewUrl),
    downloadUrl: apiAssetUrl(asset.downloadUrl),
  };
}

function normalizeRecord(record: MainImageRecord): MainImageRecord {
  return {
    ...record,
    generatedAssets: record.generatedAssets.map((asset) => ({
      ...asset,
      previewUrl: apiAssetUrl(asset.previewUrl),
      downloadUrl: apiAssetUrl(asset.downloadUrl),
    })),
  };
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadMainImageFile(params: {
  file: File;
  purpose: MainImageFileAsset["purpose"];
  tenantId: string;
  createdBy: string;
}) {
  const dataUrl = await fileToDataUrl(params.file);
  const data = await requestJson<{ asset: MainImageFileAsset }>(`${API_PREFIX}/files`, {
    method: "POST",
    body: JSON.stringify({
      tenantId: params.tenantId,
      createdBy: params.createdBy,
      originalName: params.file.name,
      mimeType: params.file.type,
      sizeBytes: params.file.size,
      purpose: params.purpose,
      dataUrl,
    }),
  });
  return { asset: normalizeFileAsset(data.asset) };
}

export function createMainImageGeneration(input: MainImageGenerateInput) {
  return requestJson<MainImageGenerateResponse>(`${API_PREFIX}/generations`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createMainImageAgentCampaign(input: MainImageAgentCampaignInput) {
  return requestJson<MainImageAgentCampaignResponse>(`${API_PREFIX}/agent-campaigns`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteMainImageGeneratedAsset(recordId: string, assetId: string) {
  return requestJson<{ record: MainImageRecord | null }>(
    `${API_PREFIX}/records/${recordId}/assets/${assetId}`,
    { method: "DELETE" },
  ).then((data) => ({
    record: data.record ? normalizeRecord(data.record) : null,
  }));
}

export function deleteMainImageGeneratedAssets(assets: Array<{ recordId: string; assetId: string }>) {
  return requestJson<{ deletedCount: number; records: MainImageRecord[] }>(
    `${API_PREFIX}/records/assets`,
    {
      method: "DELETE",
      body: JSON.stringify({ assets }),
    },
  ).then((data) => ({
    deletedCount: data.deletedCount,
    records: data.records.map(normalizeRecord),
  }));
}

export function optimizeMainImageRequirements(input: {
  tenantId: string;
  createdBy: string;
  systemPrompt: string;
  productTitle: string;
  sellingPoints: string[];
  priceText?: string;
  stylePreset: string;
  requirements: string;
  modelConfigId?: string;
}) {
  return requestJson<{ optimizedRequirements: string; modelName?: string; modelConfigId?: string }>(
    `${API_PREFIX}/requirements/optimize`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function createMainImageMultiViewReference(input: {
  tenantId: string;
  createdBy: string;
  productFileIds: string[];
  cutoutFileIds?: string[];
  referenceFileIds?: string[];
  modelConfigId?: string;
  prompt?: string;
}) {
  return requestJson<MainImageGenerateResponse>(
    `${API_PREFIX}/multiview-references`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function getMainImageTask(taskId: string) {
  return requestJson<MainImageTaskSnapshot>(`${API_PREFIX}/tasks/${taskId}`).then((snapshot) => ({
    ...snapshot,
    result: snapshot.result ? normalizeRecord(snapshot.result) : snapshot.result,
    asset: snapshot.asset ? normalizeFileAsset(snapshot.asset) : snapshot.asset,
  }));
}

export function listMainImageRecords() {
  return requestJson<{ items: MainImageRecord[]; pagination: { page: number; pageSize: number; total: number } }>(
    `${API_PREFIX}/records`
  ).then((data) => ({ ...data, items: data.items.map(normalizeRecord) }));
}
