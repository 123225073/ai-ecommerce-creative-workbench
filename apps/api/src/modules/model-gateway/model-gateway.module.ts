import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, type RequestContext } from "../../common/http";
import { ApiError, badRequest } from "../../common/errors";
import { InMemoryStore } from "../../common/in-memory-store";
import type { IncomingMessage } from "node:http";
import type {
  ModelType,
  TenantScopedRecord,
} from "../../../../../packages/shared/src";

const sharp = require("sharp") as typeof import("sharp");
const { createWorker, PSM } = require("tesseract.js") as typeof import("tesseract.js");
const execFileAsync = promisify(execFile);

const DEFAULT_CPA_BASE_URL = "https://cpa.fengsha.online/v1";
const DEFAULT_TEXT_MODEL = "gpt-5.5";
const DEFAULT_IMAGE_MODEL = "gpt-image-2";
const DEFAULT_VIDEO_MODEL = "";
const DEFAULT_OCR_MODEL = "rapidocr-onnxruntime+fallback:tesseract.js";
const DEFAULT_SPEECH_MODEL = "";
const DEFAULT_TENANT_ID = "tenant_demo";

type ModelGatewayConfig = {
  id: string;
  name: string;
  provider: "cpa";
  modelType: ModelType;
  modelName: string;
  baseUrl: string;
  apiKey?: string;
  enabled: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
};

type SafeModelGatewayConfig = Omit<ModelGatewayConfig, "apiKey"> & {
  hasApiKey: boolean;
};

type ModelRoute = {
  id: string;
  module: string;
  purpose: string;
  label: string;
  modelType: ModelType;
  modelConfigId: string;
};

type ModelGatewaySettings = {
  configs: ModelGatewayConfig[];
  routes: ModelRoute[];
  designPrompt: string;
  detailPageImagePrompt: string;
  imageMaxConcurrency: number;
  updatedAt: string;
};

type SafeModelGatewaySettings = {
  configs: SafeModelGatewayConfig[];
  routes: ModelRoute[];
  designPrompt: string;
  detailPageImagePrompt: string;
  imageMaxConcurrency: number;
  updatedAt: string;
};

type ModelCallLogRecord = TenantScopedRecord & {
  module: string;
  purpose: string;
  provider: string;
  modelName: string;
  modelType: ModelType;
  modelConfigId?: string;
  status: "skipped" | "succeeded" | "failed";
  durationMs: number;
  inputSummary?: string;
  outputSummary?: string;
  estimatedUnits?: number;
  estimatedCost?: number;
  errorMessage?: string;
  userId: string;
  jobId?: string;
};

type GenerateImageInput = {
  module: string;
  purpose: string;
  tenantId: string;
  taskId?: string;
  ratio?: "1:1" | "3:4" | "4:5" | "9:16";
  width: number;
  height: number;
  prompt: string;
  sourceFiles?: Array<{
    storagePath: string;
    originalName?: string;
    mimeType?: string;
  }>;
  modelConfigId?: string;
  onQueue?: () => void | Promise<void>;
  onStart?: () => void | Promise<void>;
};

type ChatInput = {
  module: string;
  purpose: string;
  tenantId: string;
  taskId?: string;
  systemPrompt?: string;
  userText: string;
  sourceFiles?: Array<{
    storagePath: string;
    originalName?: string;
    mimeType?: string;
  }>;
  modelConfigId?: string;
  maxTokens?: number;
  temperature?: number;
};

type CapabilityInput = {
  module: string;
  purpose: string;
  tenantId: string;
  taskId?: string;
  inputSummary?: string;
  modelConfigId?: string;
  sourceFileId?: string;
  sourceFile?: {
    storagePath: string;
    originalName?: string;
    mimeType?: string;
  };
  prompt?: string;
  voice?: string;
  responseFormat?: string;
  targetRatio?: string;
  targetDurationSeconds?: number;
  sourceFileIds?: string[];
};

type OcrRegion = {
  sourceText: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  align: "left" | "center" | "right";
};

type OcrResult = {
  regions: OcrRegion[];
  rawText: string;
  modelName: string;
  modelConfigId?: string;
};

type OcrCandidate = {
  text: string;
  confidence: number;
  box: { x0: number; y0: number; x1: number; y1: number };
};

type SpeechResult = {
  audioDataUrl?: string;
  audioUrl?: string;
  mimeType: string;
  modelName: string;
  modelConfigId: string;
  raw?: unknown;
};

type VideoResult = {
  videoDataUrl?: string;
  videoUrl?: string;
  taskId?: string;
  status?: string;
  mimeType?: string;
  modelName: string;
  modelConfigId: string;
  raw?: unknown;
};

type PollVideoInput = CapabilityInput & {
  providerTaskId: string;
};

function now() {
  return new Date().toISOString();
}

function findWorkspaceRoot() {
  let current = __dirname;
  for (let index = 0; index < 12; index += 1) {
    if (existsSync(path.join(current, "pnpm-lock.yaml"))) return current;
    const packagePath = path.join(current, "package.json");
    if (existsSync(packagePath)) {
      try {
        const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
        if (pkg.name === "ai-ecommerce-creative-workbench") return current;
      } catch {
        // Continue walking up.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

function modelRouteId(moduleName: string, purpose: string, modelType: ModelType) {
  return `${moduleName}:${purpose}:${modelType}`;
}

function normalizeBaseUrl(value: unknown) {
  let base = String(value || "").trim();
  if (!base) throw badRequest("请先填写 CPA 服务 URL。");
  base = base.replace(/\/+$/, "");
  if (/github\.com\/router-for-me\/CLIProxyAPI/i.test(base)) {
    throw badRequest("这里要填部署后的 CPA API 服务地址，不是 GitHub 仓库地址。");
  }
  if (!/^https?:\/\//i.test(base)) {
    throw badRequest("CPA 服务 URL 必须以 http:// 或 https:// 开头。");
  }
  return base;
}

function joinApiUrl(baseUrl: string, endpoint: string) {
  let cleanBase = normalizeBaseUrl(baseUrl);
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  if (cleanBase.endsWith("/v1") && cleanEndpoint.startsWith("/v1/")) {
    cleanBase = cleanBase.slice(0, -3);
  }
  return cleanBase + cleanEndpoint;
}

function buildHeaders(apiKey?: string, withJson = false) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (withJson) headers["Content-Type"] = "application/json";
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function readJsonOrText(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { text };
  }
}

function parseModelList(data: unknown) {
  const value = data as { data?: unknown[]; models?: unknown[] };
  const rows = Array.isArray(value?.data)
    ? value.data
    : Array.isArray(value?.models)
      ? value.models
      : Array.isArray(data)
        ? data
        : [];
  return [...new Set(rows.map((item) => {
    if (typeof item === "string") return item;
    const row = item as Record<string, unknown>;
    return String(row?.id || row?.name || row?.model || row?.alias || "");
  }).filter(Boolean))];
}

function parseImageResults(data: unknown) {
  const value = data as { data?: unknown[]; images?: unknown[] };
  const rows = Array.isArray(value?.data)
    ? value.data
    : Array.isArray(value?.images)
      ? value.images
      : [];
  return rows.map((item) => {
    if (typeof item === "string") return item;
    const row = item as Record<string, unknown>;
    const image = row.image as Record<string, unknown> | undefined;
    const imageUrl = row.image_url as Record<string, unknown> | undefined;
    if (row.url) return String(row.url);
    if (row.b64_json) return `data:image/png;base64,${row.b64_json}`;
    if (imageUrl?.url) return String(imageUrl.url);
    if (image?.url) return String(image.url);
    if (image?.b64_json) return `data:image/png;base64,${image.b64_json}`;
    return "";
  }).filter(Boolean);
}

function firstNonEmptyString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function mimeFromContentType(contentType: string | null, fallback: string) {
  const clean = String(contentType || "").split(";")[0]?.trim();
  return clean && !/application\/json|text\//i.test(clean) ? clean : fallback;
}

function dataUrlFromPossibleBase64(value: unknown, mimeType: string, allowShort = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (/^data:/i.test(text)) return text;
  if (/^https?:\/\//i.test(text)) return "";
  const clean = text.replace(/\s+/g, "");
  if ((!allowShort && clean.length < 32) || (allowShort && clean.length < 4) || !/^[A-Za-z0-9+/=]+$/.test(clean)) return "";
  return `data:${mimeType};base64,${clean}`;
}

function mediaCandidates(data: unknown) {
  const rows: unknown[] = [data];
  const queue: unknown[] = [data];
  const keys = ["data", "audio", "video", "output", "result", "file", "content"];
  while (queue.length && rows.length < 24) {
    const item = queue.shift();
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    for (const key of keys) {
      const child = row[key];
      if (Array.isArray(child)) {
        for (const entry of child.slice(0, 8)) {
          rows.push(entry);
          queue.push(entry);
        }
      } else if (child && typeof child === "object") {
        rows.push(child);
        queue.push(child);
      } else if (typeof child === "string") {
        rows.push(child);
      }
    }
  }
  return rows;
}

function parseSpeechResult(data: unknown): Omit<SpeechResult, "modelName" | "modelConfigId"> {
  const fallbackMime = "audio/mpeg";
  for (const candidate of mediaCandidates(data)) {
    if (typeof candidate === "string") {
      if (/^https?:\/\//i.test(candidate)) return { audioUrl: candidate, mimeType: fallbackMime, raw: data };
      const audioDataUrl = dataUrlFromPossibleBase64(candidate, fallbackMime);
      if (audioDataUrl) return { audioDataUrl, mimeType: fallbackMime, raw: data };
      continue;
    }
    if (!candidate || typeof candidate !== "object") continue;
    const row = candidate as Record<string, unknown>;
    const mimeType = firstNonEmptyString(row.mimeType, row.mime_type, row.contentType, row.content_type) || fallbackMime;
    const url = firstNonEmptyString(row.url, row.audioUrl, row.audio_url, row.outputUrl, row.output_url, row.fileUrl, row.file_url, row.downloadUrl, row.download_url);
    if (url) {
      if (/^data:/i.test(url)) return { audioDataUrl: url, mimeType, raw: data };
      return { audioUrl: url, mimeType, raw: data };
    }
    const audioDataUrl = dataUrlFromPossibleBase64(
      firstNonEmptyString(row.b64_json, row.audio, row.audioBase64, row.audio_base64, row.base64),
      mimeType,
      true,
    );
    if (audioDataUrl) return { audioDataUrl, mimeType, raw: data };
  }
  return { mimeType: fallbackMime, raw: data };
}

function parseVideoResult(data: unknown): Omit<VideoResult, "modelName" | "modelConfigId"> {
  const fallbackMime = "video/mp4";
  let taskId = "";
  let status = "";
  for (const candidate of mediaCandidates(data)) {
    if (typeof candidate === "string") {
      if (/^https?:\/\//i.test(candidate)) return { videoUrl: candidate, mimeType: fallbackMime, raw: data };
      const videoDataUrl = dataUrlFromPossibleBase64(candidate, fallbackMime);
      if (videoDataUrl) return { videoDataUrl, mimeType: fallbackMime, raw: data };
      continue;
    }
    if (!candidate || typeof candidate !== "object") continue;
    const row = candidate as Record<string, unknown>;
    const mimeType = firstNonEmptyString(row.mimeType, row.mime_type, row.contentType, row.content_type) || fallbackMime;
    const url = firstNonEmptyString(
      row.url,
      row.videoUrl,
      row.video_url,
      row.outputUrl,
      row.output_url,
      row.fileUrl,
      row.file_url,
      row.downloadUrl,
      row.download_url,
    );
    if (url) {
      if (/^data:/i.test(url)) return { videoDataUrl: url, mimeType, raw: data };
      return { videoUrl: url, mimeType, raw: data };
    }
    const videoDataUrl = dataUrlFromPossibleBase64(
      firstNonEmptyString(row.b64_json, row.video, row.videoBase64, row.video_base64, row.base64),
      mimeType,
      true,
    );
    if (videoDataUrl) return { videoDataUrl, mimeType, raw: data };
    taskId ||= firstNonEmptyString(row.taskId, row.task_id, row.jobId, row.job_id, row.generationId, row.generation_id, row.id);
    status ||= firstNonEmptyString(row.status, row.state);
  }
  return { taskId, status, mimeType: fallbackMime, raw: data };
}

function mediaOutputSummary(result: { audioUrl?: string; audioDataUrl?: string; videoUrl?: string; videoDataUrl?: string; taskId?: string; status?: string }) {
  if (result.audioDataUrl) return "audio data returned";
  if (result.audioUrl) return `audio url: ${result.audioUrl.slice(0, 120)}`;
  if (result.videoDataUrl) return "video data returned";
  if (result.videoUrl) return `video url: ${result.videoUrl.slice(0, 120)}`;
  if (result.taskId) return `async task: ${result.taskId}${result.status ? ` / ${result.status}` : ""}`;
  return result.status ? `status: ${result.status}` : "no media output";
}

function toSafeModelError(error: unknown) {
  const raw = String((error as Error)?.message || error || "模型调用失败");
  if (/401|unauthorized|api key/i.test(raw)) return "API Key 不正确，或该 Key 没有权限访问所选模型。";
  if (/429|rate limit/i.test(raw)) return "CPA 模型服务触发限流，请稍后重试。";
  if (/quota|balance|insufficient/i.test(raw)) return "CPA 额度不足或账户余额不足，请检查服务配置。";
  if (/404|not found/i.test(raw)) return "CPA 地址、接口路径或模型名称不正确，请检查 URL 和模型配置。";
  if (/408|504|524|gateway timeout|cloudflare timeout/i.test(raw)) return "模型调用超时，请稍后重试或降低生成数量。";
  if (/timeout|timed out|aborted/i.test(raw)) return "模型调用超时，请稍后重试或降低生成数量。";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(raw)) return "当前后端无法连接 CPA 服务，请检查网络、代理或 URL。";
  return raw.replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer <已隐藏>");
}

function isRawTimeoutError(error: unknown) {
  const raw = String((error as Error)?.message || error || "");
  const name = String((error as Error)?.name || "");
  return /TimeoutError|AbortError/i.test(name)
    || /408|504|524|gateway timeout|cloudflare timeout|timeout|timed out|aborted/i.test(raw);
}

function dataUrlToBuffer(dataUrl: string) {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!match) throw new Error("图片数据格式不正确。");
  return { mimeType: match[1], buffer: Buffer.from(match[2], "base64") };
}

function bufferToDataUrl(buffer: Buffer, mimeType = "image/png") {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

async function imageSourceToDataUrl(source: string) {
  if (/^data:/i.test(source)) return source;
  const response = await fetch(source);
  if (!response.ok) throw new Error(`图片下载失败：${response.status}`);
  const contentType = response.headers.get("content-type") || "image/png";
  return bufferToDataUrl(Buffer.from(await response.arrayBuffer()), contentType);
}

function upstreamImageSize(input: GenerateImageInput) {
  if (input.ratio === "3:4" || input.height > input.width) return "1024x1536";
  return "1024x1024";
}

async function resizeForCommerce(dataUrl: string, width: number, height: number) {
  const { buffer } = dataUrlToBuffer(dataUrl);
  const output = await sharp(buffer)
    .rotate()
    .resize(width, height, {
      fit: "contain",
      position: "center",
      background: { r: 250, g: 248, b: 242, alpha: 1 },
    })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return bufferToDataUrl(output, "image/jpeg");
}

async function prepareImageEditReference(file: { storagePath: string; mimeType?: string }) {
  const input = await readFile(file.storagePath);
  try {
    const output = await sharp(input)
      .rotate()
      .resize({ width: 1024, height: 1536, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    return { buffer: output, mimeType: "image/jpeg" };
  } catch {
    return { buffer: input, mimeType: file.mimeType || "image/png" };
  }
}

async function buildChatMessages(input: ChatInput) {
  const messages: Array<Record<string, unknown>> = [
    ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
  ];
  const sourceFiles = input.sourceFiles?.filter((file) => file?.storagePath).slice(0, 4) || [];
  if (!sourceFiles.length) {
    messages.push({ role: "user", content: input.userText });
    return messages;
  }

  const content: Array<Record<string, unknown>> = [{ type: "text", text: input.userText }];
  for (const [index, file] of sourceFiles.entries()) {
    const buffer = await readFile(file.storagePath);
    content.push({
      type: "image_url",
      image_url: {
        url: bufferToDataUrl(buffer, file.mimeType || "image/png"),
        detail: index === 0 ? "high" : "low",
      },
    });
  }
  messages.push({ role: "user", content });
  return messages;
}

function clampNumber(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeImageMaxConcurrency(value: unknown) {
  return Math.round(clampNumber(Number(value), 1, 8));
}

function cleanOcrText(value: unknown) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/[|]+/g, "")
    .trim();
}

function isUsefulOcrText(value: string) {
  const text = cleanOcrText(value);
  if (text.length < 2) return false;
  if (!/[A-Za-z0-9\u4e00-\u9fff]/.test(text)) return false;
  if (/^[^\u4e00-\u9fffA-Za-z0-9]+$/.test(text)) return false;
  return true;
}

function normalizeOcrBox(line: any) {
  const bbox = line?.bbox || {};
  const x0 = Number(bbox.x0);
  const y0 = Number(bbox.y0);
  const x1 = Number(bbox.x1);
  const y1 = Number(bbox.y1);
  if ([x0, y0, x1, y1].some((value) => !Number.isFinite(value))) return null;
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

function ocrLineCandidates(data: any): OcrCandidate[] {
  const rows: OcrCandidate[] = [];
  const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
  for (const block of blocks) {
    const paragraphs = Array.isArray(block?.paragraphs) ? block.paragraphs : [];
    for (const paragraph of paragraphs) {
      const lines = Array.isArray(paragraph?.lines) ? paragraph.lines : [];
      for (const line of lines) {
        const text = cleanOcrText(line?.text);
        const box = normalizeOcrBox(line);
        if (!box || !isUsefulOcrText(text)) continue;
        rows.push({
          text,
          confidence: clampNumber(Number(line?.confidence ?? paragraph?.confidence ?? block?.confidence ?? 0), 0, 100),
          box,
        });
      }
    }
  }
  const seen = new Set<string>();
  return rows
    .sort((left, right) => (left.box.y0 - right.box.y0) || (left.box.x0 - right.box.x0))
    .filter((row) => {
      const key = `${row.text}|${Math.round(row.box.x0 / 8)}|${Math.round(row.box.y0 / 8)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function textHasMeaning(value: string) {
  return /[\u4e00-\u9fffA-Za-z]/.test(value);
}

function shouldSkipPosterCandidate(row: OcrCandidate, imageWidth: number, imageHeight: number) {
  const text = cleanOcrText(row.text);
  const width = row.box.x1 - row.box.x0;
  const height = row.box.y1 - row.box.y0;
  const areaRatio = (width * height) / Math.max(1, imageWidth * imageHeight);
  const compact = text.replace(/\s+/g, "");

  if (!textHasMeaning(text) && !/[¥￥$]/.test(text)) return true;
  if (row.confidence < 62) return true;
  if (/^1\d{10}$/.test(compact)) return true;
  if (/^[¥￥$]?\d+([.,]\d+)?(元|次|家|份|%)?$/.test(compact)) return true;
  if (/^[\d.,/\\-]+$/.test(compact)) return true;
  if (compact.length <= 1 && (row.confidence < 92 || areaRatio > 0.006 || height > imageHeight * 0.08)) return true;
  if (compact.length <= 2 && areaRatio > 0.035) return true;
  return false;
}

function startsNewPosterBlock(text: string) {
  return /^★/.test(text) ||
    /^活动规则/.test(text) ||
    /^地址/.test(text) ||
    /^适合你的三种方式/.test(text) ||
    /^地区元气店合伙人/.test(text) ||
    /^城市开创合伙人/.test(text) ||
    /^招健康管理师/.test(text) ||
    /^时间[:：]/.test(text) ||
    /^地点[:：]/.test(text);
}

function horizontalOverlap(left: OcrCandidate, right: OcrCandidate) {
  const overlap = Math.max(0, Math.min(left.box.x1, right.box.x1) - Math.max(left.box.x0, right.box.x0));
  const minWidth = Math.max(1, Math.min(left.box.x1 - left.box.x0, right.box.x1 - right.box.x0));
  return overlap / minWidth;
}

function isVerticalPosterCandidate(row: OcrCandidate) {
  const width = Math.max(1, row.box.x1 - row.box.x0);
  const height = Math.max(1, row.box.y1 - row.box.y0);
  return height > width * 2.3;
}

function blockHasVerticalPosterCandidate(block: OcrCandidate[]) {
  return block.some((row) => isVerticalPosterCandidate(row));
}

function blockBox(block: OcrCandidate[]) {
  return {
    x0: Math.min(...block.map((row) => row.box.x0)),
    y0: Math.min(...block.map((row) => row.box.y0)),
    x1: Math.max(...block.map((row) => row.box.x1)),
    y1: Math.max(...block.map((row) => row.box.y1)),
  };
}

function canJoinPosterBlock(block: OcrCandidate[], row: OcrCandidate, imageWidth: number) {
  if (blockHasVerticalPosterCandidate(block) !== isVerticalPosterCandidate(row)) return false;

  const box = blockBox(block);
  const previous = block[block.length - 1];
  const rowHeight = Math.max(1, row.box.y1 - row.box.y0);
  const previousHeight = Math.max(1, previous.box.y1 - previous.box.y0);
  const verticalGap = row.box.y0 - box.y1;
  const leftClose = Math.abs(row.box.x0 - box.x0) <= Math.max(55, rowHeight * 2.6);
  const centerClose = Math.abs((row.box.x0 + row.box.x1) / 2 - (box.x0 + box.x1) / 2) <= Math.max(70, rowHeight * 3);
  const overlap = horizontalOverlap({ ...previous, box }, row);
  const blockWidth = box.x1 - box.x0;
  const rowWidth = row.box.x1 - row.box.x0;

  if (verticalGap < -rowHeight * 0.35) return false;
  if (verticalGap > Math.max(24, (rowHeight + previousHeight) * 0.7)) return false;
  if (blockWidth > imageWidth * 0.45 && rowWidth < blockWidth * 0.45 && verticalGap > 6) return false;
  return overlap > 0.3 || leftClose || centerClose;
}

function groupPosterCandidates(candidates: OcrCandidate[], imageWidth: number) {
  const blocks: OcrCandidate[][] = [];
  const sorted = [...candidates].sort((left, right) => (left.box.y0 - right.box.y0) || (left.box.x0 - right.box.x0));

  for (const row of sorted) {
    const text = cleanOcrText(row.text);
    const latest = blocks[blocks.length - 1];
    if (!latest || startsNewPosterBlock(text) || !canJoinPosterBlock(latest, row, imageWidth)) {
      blocks.push([row]);
    } else {
      latest.push(row);
    }
  }

  return blocks;
}

function isNumberedPosterListBlock(block: OcrCandidate[]) {
  return block.length > 0 && block.every((row) => /^\d+[\.\u3001]/.test(cleanOcrText(row.text)));
}

function canMergeSeparatedNumberedListBlock(target: OcrCandidate[], incoming: OcrCandidate[], imageWidth: number) {
  if (!isNumberedPosterListBlock(target) || !isNumberedPosterListBlock(incoming)) return false;
  const targetBox = blockBox(target);
  const incomingBox = blockBox(incoming);
  const verticalGap = incomingBox.y0 - targetBox.y1;
  const leftClose = Math.abs(incomingBox.x0 - targetBox.x0) <= Math.max(45, imageWidth * 0.05);
  const overlap = Math.max(0, Math.min(targetBox.x1, incomingBox.x1) - Math.max(targetBox.x0, incomingBox.x0));
  const minWidth = Math.max(1, Math.min(targetBox.x1 - targetBox.x0, incomingBox.x1 - incomingBox.x0));
  return verticalGap >= -8 && verticalGap <= 90 && (leftClose || overlap / minWidth > 0.45);
}

function mergeSeparatedNumberedListBlocks(blocks: OcrCandidate[][], imageWidth: number) {
  const merged: OcrCandidate[][] = [];
  for (const block of blocks) {
    const target = [...merged].reverse().find((candidate) => canMergeSeparatedNumberedListBlock(candidate, block, imageWidth));
    if (target) {
      target.push(...block);
      target.sort((left, right) => (left.box.y0 - right.box.y0) || (left.box.x0 - right.box.x0));
    } else {
      merged.push([...block]);
    }
  }
  return merged.sort((left, right) => {
    const leftBox = blockBox(left);
    const rightBox = blockBox(right);
    return (leftBox.y0 - rightBox.y0) || (leftBox.x0 - rightBox.x0);
  });
}

function buildPosterOcrRegions(candidates: OcrCandidate[], imageWidth: number, imageHeight: number, resizeScale = 1): OcrRegion[] {
  const filtered = candidates
    .map((row) => ({ ...row, text: cleanOcrText(row.text) }))
    .filter((row) => !shouldSkipPosterCandidate(row, imageWidth, imageHeight));
  const blocks = mergeSeparatedNumberedListBlocks(groupPosterCandidates(filtered, imageWidth), imageWidth);

  return blocks.map((block) => {
    const box = blockBox(block);
    const lineHeights = block.map((row) => Math.max(1, row.box.y1 - row.box.y0));
    const averageLineHeight = lineHeights.reduce((sum, value) => sum + value, 0) / Math.max(1, lineHeights.length);
    const confidence = block.reduce((sum, row) => sum + row.confidence, 0) / Math.max(1, block.length);
    const text = block.map((row) => cleanOcrText(row.text)).filter(Boolean).join("\n");
    return {
      sourceText: text,
      confidence: Number((confidence / 100).toFixed(2)),
      x: Number(clampNumber((box.x0 / imageWidth) * 100, 0, 98).toFixed(2)),
      y: Number(clampNumber((box.y0 / imageHeight) * 100, 0, 98).toFixed(2)),
      width: Number(clampNumber(((box.x1 - box.x0) / imageWidth) * 100, 4, 100).toFixed(2)),
      height: Number(clampNumber(((box.y1 - box.y0) / imageHeight) * 100, 3, 60).toFixed(2)),
      fontSize: Math.round(clampNumber((averageLineHeight / resizeScale) * 0.82, 10, 54)),
      align: "left" as const,
    };
  });
}

function maskConfig(config: ModelGatewayConfig): SafeModelGatewayConfig {
  const { apiKey, ...safe } = config;
  return {
    ...safe,
    hasApiKey: Boolean(apiKey),
  };
}

function defaultDesignPrompt() {
  return [
    "你是电商产品图提示词生成专家，请把用户上传的产品图片、文字需求、平台/场景和候选方向整理成可直接用于 gpt-image-2 的最终中文生图提示词。",
    "只输出最终生图提示词正文，不要 Markdown，不要 JSON，不要解释，不要输出系统分析过程。",
    "最终提示词必须包含产品主体、画面目标、背景环境、构图方式、光线效果、画面风格、细节要求和负面限制。",
    "必须强调保持产品主体外观、颜色、材质、比例、结构和关键细节与参考图一致。",
    "不得编造产品功能、部件、用途、认证标识、销量、价格或夸大效果。",
    "当用户要求较简单时，可以补充合适背景、构图、灯光、质感、景深和氛围，但不得改变产品本身。",
  ].join("\n");
}

function defaultDetailPageImagePrompt() {
  return [
    "你是资深京东/天猫商品详情页视觉总监，任务是把商品资料、真实参考、分屏文案和设计要求，整理成一条可直接交给图片模型生成的最终提示词。",
    "最终图片应像电商详情页中的单屏商品卖点图：干净高级、商品居中突出、留白清楚、信息层级明确，每一屏突出不同重点，例如首屏卖点、场景痛点、核心功能、参数细节、使用场景或信任背书。",
    "输入会包含商品名称、类目、真实卖点、真实参数、用户上传的产品图/参考图、当前分屏标题、分屏文案、视觉要求、目标比例和输出尺寸。",
    "产品图是商品主体依据：必须保持商品颜色、结构、材质、比例和核心细节一致；参考图只用于学习风格、光感、场景氛围、详情页质感和可信感，不能复制参考图里的商品、品牌、平台标识、版式或虚假认证。",
    "输出必须描述一张独立完整的电商详情页单屏素材图：一个主场景、一个清晰商品主体、商品完整可见、可有少量标题/卖点文字，但不能是长详情页截图、拼贴、多宫格、分栏、前后对比拼接、很多小图或明显分割线。",
    "请在最终提示词中明确主体、场景、构图、镜头/视角、光线、背景、材质质感、信息层级、文字限制、比例尺寸和质量要求。",
    "禁止编造输入中没有的参数、功效、认证、医疗效果、绝对化承诺和未授权品牌；如需要画面文字，只允许一句短标题或极少量真实卖点。",
    "只输出最终生图提示词正文，不要 Markdown，不要解释，不要 JSON，不要输出系统分析过程。",
  ].join("\n");
}

function defaultSettings(): ModelGatewaySettings {
  const timestamp = now();
  const baseUrl = normalizeBaseUrl(process.env.CPA_BASE_URL || DEFAULT_CPA_BASE_URL);
  const apiKey = process.env.CPA_API_KEY || "";
  const chatId = "model_cpa_chat_default";
  const imageId = "model_cpa_image_default";
  const videoId = "model_cpa_video_default";
  const ocrId = "model_cpa_ocr_default";
  const speechId = "model_cpa_speech_default";

  return {
    configs: [
      {
        id: chatId,
        name: "CPA 默认语言模型",
        provider: "cpa",
        modelType: "chat",
        modelName: process.env.CPA_TEXT_MODEL || DEFAULT_TEXT_MODEL,
        baseUrl,
        apiKey,
        enabled: true,
        description: "用于提示词优化、文案生成和结构规划。",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: imageId,
        name: "CPA 默认图片模型",
        provider: "cpa",
        modelType: "image",
        modelName: process.env.CPA_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
        baseUrl,
        apiKey,
        enabled: true,
        description: "用于主图、详情页分屏图和图片类生成。",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: videoId,
        name: "CPA 视频模型预留",
        provider: "cpa",
        modelType: "video",
        modelName: process.env.CPA_VIDEO_MODEL || DEFAULT_VIDEO_MODEL,
        baseUrl,
        apiKey,
        enabled: false,
        description: "预留给短视频生成；默认不启用。",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: ocrId,
        name: "CPA OCR 模型预留",
        provider: "cpa",
        modelType: "ocr",
        modelName: process.env.CPA_OCR_MODEL || DEFAULT_OCR_MODEL,
        baseUrl,
        apiKey,
        enabled: false,
        description: "预留给图片翻译 OCR；未配置前使用业务兜底结果。",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: speechId,
        name: "CPA 语音模型预留",
        provider: "cpa",
        modelType: "speech",
        modelName: process.env.CPA_SPEECH_MODEL || DEFAULT_SPEECH_MODEL,
        baseUrl,
        apiKey,
        enabled: false,
        description: "预留给短视频配音；默认不启用。",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    routes: [
      {
        id: modelRouteId("content-factory/main-image", "prompt_optimize", "chat"),
        module: "content-factory/main-image",
        purpose: "prompt_optimize",
        label: "AI-002 提示词优化",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/main-image", "main_image_prompt_generation", "chat"),
        module: "content-factory/main-image",
        purpose: "main_image_prompt_generation",
        label: "AI-002 生图提示词生成",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/main-image", "agent_campaign_planning", "chat"),
        module: "content-factory/main-image",
        purpose: "agent_campaign_planning",
        label: "AI-002 自动方案策划",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/main-image", "main_image_generation", "image"),
        module: "content-factory/main-image",
        purpose: "main_image_generation",
        label: "AI-002 主图生成",
        modelType: "image",
        modelConfigId: imageId,
      },
      {
        id: modelRouteId("content-factory/main-image", "main_image_multiview_reference", "image"),
        module: "content-factory/main-image",
        purpose: "main_image_multiview_reference",
        label: "AI-002 多视角融合参考图",
        modelType: "image",
        modelConfigId: imageId,
      },
      {
        id: modelRouteId("content-factory/detail-page", "structure_generation", "chat"),
        module: "content-factory/detail-page",
        purpose: "structure_generation",
        label: "AI-003 详情页结构/文案",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/detail-page", "product_input_parse", "chat"),
        module: "content-factory/detail-page",
        purpose: "product_input_parse",
        label: "AI-003 商品信息识别",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/detail-page", "screen_image_prompt_generation", "chat"),
        module: "content-factory/detail-page",
        purpose: "screen_image_prompt_generation",
        label: "AI-003 分屏生图提示词",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/detail-page", "screen_image_generation", "image"),
        module: "content-factory/detail-page",
        purpose: "screen_image_generation",
        label: "AI-003 详情页分屏图",
        modelType: "image",
        modelConfigId: imageId,
      },
      {
        id: modelRouteId("content-factory/image-translation", "ocr_text_extract", "ocr"),
        module: "content-factory/image-translation",
        purpose: "ocr_text_extract",
        label: "AI-007 OCR 文字识别",
        modelType: "ocr",
        modelConfigId: ocrId,
      },
      {
        id: modelRouteId("content-factory/image-translation", "translate_copy", "chat"),
        module: "content-factory/image-translation",
        purpose: "translate_copy",
        label: "AI-007 图片文字翻译",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/image-translation", "design_reverse_prompt", "chat"),
        module: "content-factory/image-translation",
        purpose: "design_reverse_prompt",
        label: "AI-007 图片设计反推",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/image-translation", "generative_translate_render", "image"),
        module: "content-factory/image-translation",
        purpose: "generative_translate_render",
        label: "AI-007 高保真翻译重绘",
        modelType: "image",
        modelConfigId: imageId,
      },
      {
        id: modelRouteId("content-factory/basic-video", "script_generation", "chat"),
        module: "content-factory/basic-video",
        purpose: "script_generation",
        label: "AI-004 短视频脚本",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/basic-video", "storyboard_generation", "chat"),
        module: "content-factory/basic-video",
        purpose: "storyboard_generation",
        label: "AI-004 短视频分镜",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/basic-video", "cover_image_generation", "image"),
        module: "content-factory/basic-video",
        purpose: "cover_image_generation",
        label: "AI-004 短视频封面",
        modelType: "image",
        modelConfigId: imageId,
      },
      {
        id: modelRouteId("content-factory/basic-video", "voiceover_generation", "speech"),
        module: "content-factory/basic-video",
        purpose: "voiceover_generation",
        label: "AI-004 短视频配音",
        modelType: "speech",
        modelConfigId: speechId,
      },
      {
        id: modelRouteId("content-factory/basic-video", "video_generation", "video"),
        module: "content-factory/basic-video",
        purpose: "video_generation",
        label: "AI-004 短视频生成",
        modelType: "video",
        modelConfigId: videoId,
      },
      {
        id: modelRouteId("content-factory/advanced-video", "hotspot_analysis", "chat"),
        module: "content-factory/advanced-video",
        purpose: "hotspot_analysis",
        label: "AI-005 热点匹配分析",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/advanced-video", "series_plan_generation", "chat"),
        module: "content-factory/advanced-video",
        purpose: "series_plan_generation",
        label: "AI-005 系列视频策划",
        modelType: "chat",
        modelConfigId: chatId,
      },
      {
        id: modelRouteId("content-factory/advanced-video", "advanced_video_generation", "video"),
        module: "content-factory/advanced-video",
        purpose: "advanced_video_generation",
        label: "AI-005 进阶视频生成",
        modelType: "video",
        modelConfigId: videoId,
      },
    ],
    designPrompt: defaultDesignPrompt(),
    detailPageImagePrompt: defaultDetailPageImagePrompt(),
    imageMaxConcurrency: normalizeImageMaxConcurrency(process.env.MODEL_GATEWAY_IMAGE_MAX_CONCURRENCY || 3),
    updatedAt: timestamp,
  };
}

export class ModelGatewayModule {
  private readonly calls = new InMemoryStore<ModelCallLogRecord>();
  private readonly settingsPath = path.join(findWorkspaceRoot(), "storage", "model-gateway", "settings.json");
  private readonly legacySettingsPath = path.join(findWorkspaceRoot(), "apps", "api", "storage", "model-gateway", "settings.json");
  private activeImageCalls = 0;
  private readonly imageQueue: Array<() => void> = [];

  async getSettings() {
    return this.safeSettings(await this.readSettings());
  }

  async saveSettings(req: IncomingMessage) {
    const body = await readJsonBody<Partial<ModelGatewaySettings>>(req);
    const current = await this.readSettings();
    const fallbackRouteIds = new Set(defaultSettings().routes.map((route) => route.id));
    const timestamp = now();
    const incomingConfigs = Array.isArray(body.configs) ? body.configs : current.configs;
    const configs = incomingConfigs.map((config, index) => {
      const previous = current.configs.find((item) => item.id === config.id);
      return this.normalizeConfig({
        ...previous,
        ...config,
        apiKey: typeof config.apiKey === "string" && config.apiKey ? config.apiKey : previous?.apiKey || "",
        id: config.id || `model_cfg_${Date.now()}_${index}`,
        createdAt: previous?.createdAt || timestamp,
        updatedAt: timestamp,
      });
    });
    const incomingRoutes = Array.isArray(body.routes) ? body.routes : current.routes;
    const routes = incomingRoutes
      .filter((route) => this.shouldKeepStoredRoute(route, fallbackRouteIds))
      .map((route) => this.normalizeRoute(route, configs));
    const settings: ModelGatewaySettings = {
      configs,
      routes,
      designPrompt: typeof body.designPrompt === "string" ? body.designPrompt : current.designPrompt,
      detailPageImagePrompt: typeof body.detailPageImagePrompt === "string" ? body.detailPageImagePrompt : current.detailPageImagePrompt,
      imageMaxConcurrency: normalizeImageMaxConcurrency(body.imageMaxConcurrency ?? current.imageMaxConcurrency ?? 3),
      updatedAt: timestamp,
    };
    await this.writeSettings(settings);
    return this.safeSettings(settings);
  }

  async listConfigs(_context: RequestContext) {
    return (await this.getSettings()).configs;
  }

  listCalls(context: RequestContext) {
    return this.calls.list(context.tenantId);
  }

  async listRemoteModels(req: IncomingMessage) {
    const body = await readJsonBody<{ config?: Partial<ModelGatewayConfig>; modelConfigId?: string }>(req);
    const settings = await this.readSettings();
    const config = body.config
      ? this.mergeInlineConfig(settings, body.config, { modelType: body.config.modelType || "chat", modelName: DEFAULT_TEXT_MODEL })
      : this.resolveModelConfig(settings, { modelConfigId: body.modelConfigId, module: "common-foundation", purpose: "model_list", modelType: "chat" });
    return { models: await this.fetchModels(config) };
  }

  async testCall(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<{
      module?: string;
      purpose?: string;
      modelType?: ModelType;
      inputSummary?: string;
      jobId?: string;
      modelConfigId?: string;
      config?: Partial<ModelGatewayConfig>;
    }>(req);
    const startedAt = Date.now();
    const settings = await this.readSettings();
    const modelType = body.modelType ?? body.config?.modelType ?? "chat";
    const config = body.config
      ? this.mergeInlineConfig(settings, body.config, {
        modelType,
        modelName: modelType === "image" ? DEFAULT_IMAGE_MODEL : DEFAULT_TEXT_MODEL,
      })
      : this.resolveModelConfig(settings, {
        module: body.module ?? "common-foundation",
        purpose: body.purpose ?? "connectivity_test",
        modelType,
        modelConfigId: body.modelConfigId,
      });

    try {
      const models = await this.fetchModels(config);
      const call = this.createCallLog(context, {
        module: body.module ?? "common-foundation",
        purpose: body.purpose ?? "connectivity_test",
        provider: config.provider,
        modelName: config.modelName || "not_selected",
        modelType: config.modelType,
        modelConfigId: config.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: body.inputSummary || "CPA /v1/models connectivity test",
        outputSummary: `连接成功，解析到 ${models.length} 个模型。`,
        jobId: body.jobId,
      });
      return {
        providerConfigured: true,
        message: "CPA 连接成功。",
        models,
        callLog: call,
      };
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      this.createCallLog(context, {
        module: body.module ?? "common-foundation",
        purpose: body.purpose ?? "connectivity_test",
        provider: config.provider,
        modelName: config.modelName || "not_selected",
        modelType: config.modelType,
        modelConfigId: config.id,
        status: "failed",
        durationMs: Date.now() - startedAt,
        inputSummary: body.inputSummary || "CPA /v1/models connectivity test",
        errorMessage: safeMessage,
        jobId: body.jobId,
      });
      throw new ApiError("MODEL_GATEWAY_CONNECT_FAILED", safeMessage, 400);
    }
  }

  async chat(input: ChatInput) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    const config = this.resolveModelConfig(settings, {
      module: input.module,
      purpose: input.purpose,
      modelType: "chat",
      modelConfigId: input.modelConfigId,
    });

    try {
      const messages = await buildChatMessages(input);
      const response = await fetch(joinApiUrl(config.baseUrl, "/v1/chat/completions"), {
        method: "POST",
        headers: buildHeaders(config.apiKey, true),
        body: JSON.stringify({
          model: config.modelName,
          messages,
          temperature: input.temperature ?? 0.35,
          max_tokens: input.maxTokens ?? 1200,
        }),
        signal: AbortSignal.timeout(input.sourceFiles?.length ? 180 * 1000 : 90 * 1000),
      });
      const data = await readJsonOrText(response);
      if (!response.ok) throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `语言模型调用失败：${response.status}`);
      const text = (data as any)?.choices?.[0]?.message?.content || (data as any)?.choices?.[0]?.text || "";
      if (!text) throw new Error("语言模型没有返回可用内容。");
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config.provider,
        modelName: config.modelName,
        modelType: "chat",
        modelConfigId: config.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: input.userText.slice(0, 180),
        outputSummary: String(text).slice(0, 180),
        userId: "system",
        jobId: input.taskId,
      });
      return { text: String(text).trim(), modelName: config.modelName, modelConfigId: config.id };
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      const isTimeout = isRawTimeoutError(error);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config.provider,
        modelName: config.modelName,
        modelType: "chat",
        modelConfigId: config.id,
        status: "failed",
        durationMs: Date.now() - startedAt,
        inputSummary: input.userText.slice(0, 180),
        errorMessage: safeMessage,
        userId: "system",
        jobId: input.taskId,
      });
      throw new ApiError("MODEL_CHAT_FAILED", safeMessage, 400, { timeout: isTimeout });
    }
  }

  async generateImage(input: GenerateImageInput) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    const config = this.resolveModelConfig(settings, {
      module: input.module,
      purpose: input.purpose,
      modelType: "image",
      modelConfigId: input.modelConfigId,
    });
    const imageMaxConcurrency = normalizeImageMaxConcurrency(settings.imageMaxConcurrency || 3);

    return this.runImageWithConcurrencyLimit(imageMaxConcurrency, async () => {
      try {
        const rawImage = await this.callImageModel(config, input);
        const dataUrl = await resizeForCommerce(rawImage, input.width, input.height);
        this.createCallLogFromTenant(input.tenantId, {
          module: input.module,
          purpose: input.purpose,
          provider: config.provider,
          modelName: config.modelName,
          modelType: "image",
          modelConfigId: config.id,
          status: "succeeded",
          durationMs: Date.now() - startedAt,
          inputSummary: input.prompt.slice(0, 180),
          outputSummary: `${input.width}x${input.height} image generated; concurrency ${this.activeImageCalls}/${imageMaxConcurrency}`,
          estimatedUnits: 1,
          userId: "system",
          jobId: input.taskId,
        });
        return { dataUrl, modelName: config.modelName, modelConfigId: config.id };
      } catch (error) {
        const safeMessage = toSafeModelError(error);
        const isTimeout = isRawTimeoutError(error);
        this.createCallLogFromTenant(input.tenantId, {
          module: input.module,
          purpose: input.purpose,
          provider: config.provider,
          modelName: config.modelName,
          modelType: "image",
          modelConfigId: config.id,
          status: "failed",
          durationMs: Date.now() - startedAt,
          inputSummary: input.prompt.slice(0, 180),
          errorMessage: safeMessage,
          userId: "system",
          jobId: input.taskId,
        });
        throw new ApiError("MODEL_IMAGE_FAILED", safeMessage, 400, { timeout: isTimeout });
      }
    }, {
      onQueue: input.onQueue,
      onStart: input.onStart,
    });
  }

  async ocr(input: CapabilityInput): Promise<OcrResult> {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    const route = settings.routes.find((item) =>
      item.module === input.module &&
      item.purpose === input.purpose &&
      item.modelType === "ocr"
    );
    const configId = input.modelConfigId || route?.modelConfigId;
    const config = configId ? settings.configs.find((item) => item.id === configId) : undefined;
    const modelName = DEFAULT_OCR_MODEL;

    try {
      const result = await this.runLocalOcr(input, modelName, config?.id);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: "local",
        modelName: result.modelName,
        modelType: "ocr",
        modelConfigId: config?.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.sourceFile?.originalName || input.sourceFileId || "local OCR",
        outputSummary: `识别到 ${result.regions.length} 个文字区域`,
        estimatedUnits: 1,
        userId: "system",
        jobId: input.taskId,
      });
      return result;
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: "local",
        modelName,
        modelType: "ocr",
        modelConfigId: config?.id,
        status: "failed",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.sourceFile?.originalName || input.sourceFileId || "local OCR",
        errorMessage: safeMessage,
        userId: "system",
        jobId: input.taskId,
      });
      throw new ApiError("MODEL_OCR_FAILED", safeMessage, 400);
    }
  }

  async generateVideo(input: CapabilityInput) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    let config: ModelGatewayConfig | undefined;
    try {
      config = this.resolveModelConfig(settings, {
        module: input.module,
        purpose: input.purpose,
        modelType: "video",
        modelConfigId: input.modelConfigId,
      });
      const result = await this.callVideoModel(config, input);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config.provider,
        modelName: config.modelName,
        modelType: "video",
        modelConfigId: config.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.prompt || "video generation",
        outputSummary: mediaOutputSummary(result),
        estimatedUnits: 1,
        userId: "system",
        jobId: input.taskId,
      });
      return result;
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config?.provider || "cpa",
        modelName: config?.modelName || "not_selected",
        modelType: "video",
        modelConfigId: config?.id,
        status: config ? "failed" : "skipped",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.prompt || "video generation",
        errorMessage: safeMessage,
        userId: "system",
        jobId: input.taskId,
      });
      throw new ApiError("MODEL_VIDEO_FAILED", safeMessage, 400);
    }
  }

  async pollVideo(input: PollVideoInput) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    let config: ModelGatewayConfig | undefined;
    try {
      config = this.resolveModelConfig(settings, {
        module: input.module,
        purpose: input.purpose,
        modelType: "video",
        modelConfigId: input.modelConfigId,
      });
      const result = await this.callVideoTaskStatus(config, input);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: `${input.purpose}_status`,
        provider: config.provider,
        modelName: config.modelName,
        modelType: "video",
        modelConfigId: config.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: input.providerTaskId,
        outputSummary: mediaOutputSummary(result),
        userId: "system",
        jobId: input.taskId,
      });
      return result;
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: `${input.purpose}_status`,
        provider: config?.provider || "cpa",
        modelName: config?.modelName || "not_selected",
        modelType: "video",
        modelConfigId: config?.id,
        status: config ? "failed" : "skipped",
        durationMs: Date.now() - startedAt,
        inputSummary: input.providerTaskId,
        errorMessage: safeMessage,
        userId: "system",
        jobId: input.taskId,
      });
      throw new ApiError("MODEL_VIDEO_STATUS_FAILED", safeMessage, 400);
    }
  }

  async speech(input: CapabilityInput) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    let config: ModelGatewayConfig | undefined;
    try {
      config = this.resolveModelConfig(settings, {
        module: input.module,
        purpose: input.purpose,
        modelType: "speech",
        modelConfigId: input.modelConfigId,
      });
      const result = await this.callSpeechModel(config, input);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config.provider,
        modelName: config.modelName,
        modelType: "speech",
        modelConfigId: config.id,
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.prompt || "speech generation",
        outputSummary: mediaOutputSummary(result),
        estimatedUnits: 1,
        userId: "system",
        jobId: input.taskId,
      });
      return result;
    } catch (error) {
      const safeMessage = toSafeModelError(error);
      this.createCallLogFromTenant(input.tenantId, {
        module: input.module,
        purpose: input.purpose,
        provider: config?.provider || "cpa",
        modelName: config?.modelName || "not_selected",
        modelType: "speech",
        modelConfigId: config?.id,
        status: config ? "failed" : "skipped",
        durationMs: Date.now() - startedAt,
        inputSummary: input.inputSummary || input.prompt || "speech generation",
        errorMessage: safeMessage,
        userId: "system",
        jobId: input.taskId,
      });
      throw new ApiError("MODEL_SPEECH_FAILED", safeMessage, 400);
    }
  }

  private async unsupportedCapability(input: CapabilityInput, modelType: ModelType, label: string) {
    const startedAt = Date.now();
    const settings = await this.readSettings();
    const route = settings.routes.find((item) =>
      item.module === input.module &&
      item.purpose === input.purpose &&
      item.modelType === modelType
    );
    const configId = input.modelConfigId || route?.modelConfigId;
    const config = configId ? settings.configs.find((item) => item.id === configId) : undefined;
    const reason = !config
      ? `未找到 ${label} 配置。`
      : !config.enabled
        ? `${label}配置「${config.name}」未启用。`
        : !config.modelName
          ? `${label}配置「${config.name}」未填写模型名称。`
          : `${label}适配器尚未接入当前 CPA 返回格式。`;
    this.createCallLogFromTenant(input.tenantId, {
      module: input.module,
      purpose: input.purpose,
      provider: config?.provider || "cpa",
      modelName: config?.modelName || "not_selected",
      modelType,
      modelConfigId: config?.id,
      status: "skipped",
      durationMs: Date.now() - startedAt,
      inputSummary: input.inputSummary || input.sourceFileId || `${label} capability check`,
      outputSummary: reason,
      userId: "system",
      jobId: input.taskId,
    });
    throw new ApiError("MODEL_CAPABILITY_NOT_CONFIGURED", reason, 400);
  }

  private async runLocalOcr(input: CapabilityInput, modelName: string, modelConfigId?: string): Promise<OcrResult> {
    const sourceFile = input.sourceFile;
    if (!sourceFile?.storagePath) throw new Error("OCR 缺少源图片文件路径。");
    if (!existsSync(sourceFile.storagePath)) throw new Error("OCR 源图片文件不存在，请重新上传图片。");

    const rapidResult = await this.runRapidOcr(sourceFile.storagePath, modelConfigId).catch(() => null);
    if (rapidResult?.regions.length) return rapidResult;

    const rawMetadata = await sharp(sourceFile.storagePath).rotate().metadata();
    const sourceWidth = Math.max(1, Number(rawMetadata.width || 1));
    const resizeScale = sourceWidth < 1800 ? clampNumber(1800 / sourceWidth, 1, 3) : 1;
    const preparedWidth = Math.round(sourceWidth * resizeScale);
    const preparedBuffer = await sharp(sourceFile.storagePath)
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({ width: preparedWidth, withoutEnlargement: false })
      .grayscale()
      .normalize()
      .sharpen()
      .png()
      .toBuffer();
    const preparedMetadata = await sharp(preparedBuffer).metadata();
    const width = Math.max(1, Number(preparedMetadata.width || preparedWidth));
    const height = Math.max(1, Number(preparedMetadata.height || rawMetadata.height || 1));
    const cachePath = path.join(path.dirname(this.settingsPath), "tesseract-cache");
    await mkdir(cachePath, { recursive: true });

    const worker = await createWorker("chi_sim+eng", 1, {
      cachePath,
      logger: () => undefined,
    });
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      const result = await worker.recognize(preparedBuffer, {}, { blocks: true, text: true });
      const rawText = String((result as any)?.data?.text || "").trim();
      const candidates = ocrLineCandidates((result as any)?.data)
        .filter((row) => {
          const boxWidth = row.box.x1 - row.box.x0;
          const boxHeight = row.box.y1 - row.box.y0;
          return boxWidth >= 8 && boxHeight >= 8;
        });
      const regions = buildPosterOcrRegions(candidates, width, height, resizeScale);
      return { regions, rawText, modelName, modelConfigId };
    } finally {
      await worker.terminate();
    }
  }

  private async runRapidOcr(storagePath: string, modelConfigId?: string): Promise<OcrResult> {
    const workspaceRoot = findWorkspaceRoot();
    const runnerPath = path.join(workspaceRoot, "scripts", "ocr", "rapidocr_runner.py");
    if (!existsSync(runnerPath)) throw new Error("RapidOCR 运行脚本不存在。");

    const pythonBinary = process.env.PYTHON || "python";
    const { stdout } = await execFileAsync(pythonBinary, [runnerPath, storagePath], {
      cwd: workspaceRoot,
      windowsHide: true,
      timeout: 120_000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
      },
    });
    const payload = JSON.parse(String(stdout || "{}"));
    if (payload.error) throw new Error(payload.error);
    const width = Math.max(1, Number(payload.width || 1));
    const height = Math.max(1, Number(payload.height || 1));
    const rows: OcrCandidate[] = Array.isArray(payload.rows)
      ? payload.rows.map((row: any) => ({
        text: cleanOcrText(row.text),
        confidence: clampNumber(Number(row.confidence || 0) * 100, 0, 100),
        box: {
          x0: Number(row.box?.x0 || 0),
          y0: Number(row.box?.y0 || 0),
          x1: Number(row.box?.x1 || 0),
          y1: Number(row.box?.y1 || 0),
        },
      })).filter((row: OcrCandidate) => row.box.x1 > row.box.x0 && row.box.y1 > row.box.y0)
      : [];
    const regions = buildPosterOcrRegions(rows, width, height, 1);
    return {
      regions,
      rawText: rows.map((row) => row.text).filter(Boolean).join("\n"),
      modelName: "rapidocr-onnxruntime",
      modelConfigId,
    };
  }

  private async callImageModel(config: ModelGatewayConfig, input: GenerateImageInput) {
    if (input.sourceFiles?.length) {
      const form = new FormData();
      form.append("model", config.modelName);
      form.append("prompt", input.prompt);
      form.append("n", "1");
      form.append("size", upstreamImageSize(input));
      for (const [index, file] of input.sourceFiles.slice(0, 8).entries()) {
        const prepared = await prepareImageEditReference(file);
        const imageBytes = new Uint8Array(prepared.buffer);
        const imageArrayBuffer = imageBytes.buffer.slice(imageBytes.byteOffset, imageBytes.byteOffset + imageBytes.byteLength);
        const blob = new Blob([imageArrayBuffer], { type: prepared.mimeType });
        form.append(index === 0 ? "image" : "image[]", blob, file.originalName || `reference-${index + 1}.jpg`);
      }
      const response = await fetch(joinApiUrl(config.baseUrl, "/v1/images/edits"), {
        method: "POST",
        headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : undefined,
        body: form,
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      const data = await readJsonOrText(response);
      if (!response.ok) throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `图片编辑失败：${response.status}`);
      const images = parseImageResults(data);
      if (!images.length) throw new Error("CPA 已返回结果，但没有解析到带参考图生成的图片。");
      return imageSourceToDataUrl(images[0]);
    }

    const response = await fetch(joinApiUrl(config.baseUrl, "/v1/images/generations"), {
      method: "POST",
      headers: buildHeaders(config.apiKey, true),
      body: JSON.stringify({
        model: config.modelName,
        prompt: input.prompt,
        n: 1,
        size: upstreamImageSize(input),
      }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `图片生成失败：${response.status}`);
    const images = parseImageResults(data);
    if (!images.length) throw new Error("CPA 已返回结果，但没有解析到图片地址。");
    return imageSourceToDataUrl(images[0]);
  }

  private async runImageWithConcurrencyLimit<T>(
    limit: number,
    task: () => Promise<T>,
    hooks: { onQueue?: () => void | Promise<void>; onStart?: () => void | Promise<void> } = {},
  ) {
    const max = normalizeImageMaxConcurrency(limit);
    let queued = false;
    while (this.activeImageCalls >= max) {
      if (!queued) {
        queued = true;
        await hooks.onQueue?.();
      }
      await new Promise<void>((resolve) => {
        this.imageQueue.push(resolve);
      });
    }
    this.activeImageCalls += 1;
    try {
      await hooks.onStart?.();
      return await task();
    } finally {
      this.activeImageCalls = Math.max(0, this.activeImageCalls - 1);
      const next = this.imageQueue.shift();
      if (next) next();
    }
  }

  private async callSpeechModel(config: ModelGatewayConfig, input: CapabilityInput): Promise<SpeechResult> {
    const text = input.inputSummary || input.prompt || "";
    const response = await fetch(joinApiUrl(config.baseUrl, "/v1/audio/speech"), {
      method: "POST",
      headers: buildHeaders(config.apiKey, true),
      body: JSON.stringify({
        model: config.modelName,
        input: text,
        voice: input.voice || "alloy",
        response_format: input.responseFormat || "mp3",
      }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const contentType = response.headers.get("content-type");
    if (!response.ok) {
      const data = await readJsonOrText(response);
      throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `语音模型调用失败：${response.status}`);
    }
    if (!/application\/json|text\//i.test(String(contentType || ""))) {
      const mimeType = mimeFromContentType(contentType, "audio/mpeg");
      const audioDataUrl = bufferToDataUrl(Buffer.from(await response.arrayBuffer()), mimeType);
      return { audioDataUrl, mimeType, modelName: config.modelName, modelConfigId: config.id };
    }
    const data = await readJsonOrText(response);
    const parsed = parseSpeechResult(data);
    if (!parsed.audioDataUrl && !parsed.audioUrl) {
      throw new Error("CPA 已返回语音结果，但没有解析到音频文件、音频 URL 或 base64 音频。");
    }
    return {
      ...parsed,
      modelName: config.modelName,
      modelConfigId: config.id,
    };
  }

  private async callVideoModel(config: ModelGatewayConfig, input: CapabilityInput): Promise<VideoResult> {
    const prompt = input.prompt || input.inputSummary || "";
    const response = await fetch(joinApiUrl(config.baseUrl, "/v1/videos/generations"), {
      method: "POST",
      headers: buildHeaders(config.apiKey, true),
      body: JSON.stringify({
        model: config.modelName,
        prompt,
        n: 1,
        ratio: input.targetRatio,
        duration: input.targetDurationSeconds,
        source_file_ids: input.sourceFileIds,
      }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const contentType = response.headers.get("content-type");
    if (!response.ok) {
      const data = await readJsonOrText(response);
      throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `视频模型调用失败：${response.status}`);
    }
    if (!/application\/json|text\//i.test(String(contentType || ""))) {
      const mimeType = mimeFromContentType(contentType, "video/mp4");
      const videoDataUrl = bufferToDataUrl(Buffer.from(await response.arrayBuffer()), mimeType);
      return { videoDataUrl, mimeType, modelName: config.modelName, modelConfigId: config.id };
    }
    const data = await readJsonOrText(response);
    const parsed = parseVideoResult(data);
    if (!parsed.videoDataUrl && !parsed.videoUrl && !parsed.taskId && !parsed.status) {
      throw new Error("CPA 已返回视频结果，但没有解析到视频文件、视频 URL 或异步任务 ID。");
    }
    return {
      ...parsed,
      modelName: config.modelName,
      modelConfigId: config.id,
    };
  }

  private async callVideoTaskStatus(config: ModelGatewayConfig, input: PollVideoInput): Promise<VideoResult> {
    const encodedTaskId = encodeURIComponent(input.providerTaskId);
    const endpoints = [
      `/v1/videos/generations/${encodedTaskId}`,
      `/v1/videos/${encodedTaskId}`,
      `/v1/video/generations/${encodedTaskId}`,
      `/v1/tasks/${encodedTaskId}`,
    ];
    let lastError: unknown;
    for (const endpoint of endpoints) {
      try {
        const response = await fetch(joinApiUrl(config.baseUrl, endpoint), {
          method: "GET",
          headers: buildHeaders(config.apiKey),
          signal: AbortSignal.timeout(90 * 1000),
        });
        const contentType = response.headers.get("content-type");
        if (!response.ok) {
          const data = await readJsonOrText(response);
          const message = (data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `视频任务查询失败：${response.status}`;
          if (response.status === 404 || response.status === 405) {
            lastError = new Error(message);
            continue;
          }
          throw new Error(message);
        }
        if (!/application\/json|text\//i.test(String(contentType || ""))) {
          const mimeType = mimeFromContentType(contentType, "video/mp4");
          const videoDataUrl = bufferToDataUrl(Buffer.from(await response.arrayBuffer()), mimeType);
          return { videoDataUrl, mimeType, taskId: input.providerTaskId, status: "succeeded", modelName: config.modelName, modelConfigId: config.id };
        }
        const data = await readJsonOrText(response);
        const parsed = parseVideoResult(data);
        if (parsed.videoDataUrl || parsed.videoUrl || parsed.taskId || parsed.status) {
          return {
            ...parsed,
            taskId: parsed.taskId || input.providerTaskId,
            modelName: config.modelName,
            modelConfigId: config.id,
          };
        }
        lastError = new Error("CPA 已返回视频任务状态，但没有解析到视频文件、视频 URL、任务 ID 或状态。");
      } catch (error) {
        if (/404|405|not found|method/i.test(String((error as Error)?.message || error))) {
          lastError = error;
          continue;
        }
        throw error;
      }
    }
    throw lastError || new Error("CPA 视频任务状态接口不可用，请检查视频模型适配路径。");
  }

  private async fetchModels(config: ModelGatewayConfig) {
    const response = await fetch(joinApiUrl(config.baseUrl, "/v1/models"), {
      method: "GET",
      headers: buildHeaders(config.apiKey),
      signal: AbortSignal.timeout(45 * 1000),
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw new Error((data as any)?.error?.message || (data as any)?.message || (data as any)?.text || `获取模型失败：${response.status}`);
    return parseModelList(data);
  }

  private resolveModelConfig(settings: ModelGatewaySettings, input: {
    module: string;
    purpose: string;
    modelType: ModelType;
    modelConfigId?: string;
  }) {
    const route = settings.routes.find((item) =>
      item.module === input.module &&
      item.purpose === input.purpose &&
      item.modelType === input.modelType
    );
    const configId = input.modelConfigId || route?.modelConfigId;
    const config = configId
      ? settings.configs.find((item) => item.id === configId)
      : settings.configs.find((item) => item.modelType === input.modelType && item.enabled);
    if (!config) {
      throw new ApiError("MODEL_CONFIG_NOT_FOUND", `未找到可用于 ${input.module}/${input.purpose} 的模型配置。`, 400);
    }
    if (!config.enabled) {
      throw new ApiError("MODEL_CONFIG_DISABLED", `模型配置「${config.name}」已关闭，请在系统设置中启用或换一个配置。`, 400);
    }
    if (!config.modelName) {
      throw new ApiError("MODEL_NAME_REQUIRED", `模型配置「${config.name}」缺少模型名称。`, 400);
    }
    return config;
  }

  private normalizeConfig(input: Partial<ModelGatewayConfig>): ModelGatewayConfig {
    const timestamp = now();
    const modelType = (input.modelType || "chat") as ModelType;
    return {
      id: String(input.id || `model_cfg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
      name: String(input.name || "未命名模型配置").trim() || "未命名模型配置",
      provider: "cpa",
      modelType,
      modelName: String(input.modelName || "").trim(),
      baseUrl: normalizeBaseUrl(input.baseUrl || DEFAULT_CPA_BASE_URL),
      apiKey: typeof input.apiKey === "string" ? input.apiKey : "",
      enabled: Boolean(input.enabled),
      description: input.description || "",
      createdAt: input.createdAt || timestamp,
      updatedAt: input.updatedAt || timestamp,
    };
  }

  private mergeInlineConfig(
    settings: ModelGatewaySettings,
    input: Partial<ModelGatewayConfig>,
    defaults: { modelType: ModelType; modelName: string },
  ): ModelGatewayConfig {
    const previous = input.id ? settings.configs.find((item) => item.id === input.id) : undefined;
    const hasNewApiKey = typeof input.apiKey === "string" && input.apiKey.trim().length > 0;
    return this.normalizeConfig({
      ...previous,
      ...input,
      id: input.id || "model_inline_test",
      name: input.name || previous?.name || "临时模型配置",
      provider: "cpa",
      modelType: input.modelType || previous?.modelType || defaults.modelType,
      modelName: input.modelName || previous?.modelName || defaults.modelName,
      baseUrl: input.baseUrl || previous?.baseUrl || DEFAULT_CPA_BASE_URL,
      apiKey: hasNewApiKey ? input.apiKey : previous?.apiKey || "",
      enabled: true,
      createdAt: previous?.createdAt || now(),
      updatedAt: now(),
    });
  }

  private normalizeRoute(input: Partial<ModelRoute>, configs: ModelGatewayConfig[]): ModelRoute {
    const modelType = (input.modelType || "chat") as ModelType;
    const fallbackConfig = configs.find((config) => config.modelType === modelType && config.enabled) || configs.find((config) => config.modelType === modelType);
    const moduleName = String(input.module || "common-foundation");
    const purpose = String(input.purpose || "default");
    return {
      id: String(input.id || modelRouteId(moduleName, purpose, modelType)),
      module: moduleName,
      purpose,
      label: String(input.label || `${moduleName} / ${purpose}`),
      modelType,
      modelConfigId: String(input.modelConfigId || fallbackConfig?.id || ""),
    };
  }

  private async readSettings(): Promise<ModelGatewaySettings> {
    const fallback = defaultSettings();
    try {
      const settingsPath = this.resolveSettingsPathForRead();
      const raw = JSON.parse(await readFile(settingsPath, "utf8")) as Partial<ModelGatewaySettings>;
      const rawConfigs = Array.isArray(raw.configs) ? raw.configs : fallback.configs;
      const mergedConfigs = [
        ...rawConfigs,
        ...fallback.configs.filter((fallbackConfig) => !rawConfigs.some((config) => config.id === fallbackConfig.id)),
      ];
      const configs = mergedConfigs.map((config) => this.normalizeConfig(config));
      const rawRoutes = Array.isArray(raw.routes) ? raw.routes : fallback.routes;
      const fallbackRouteIds = new Set(fallback.routes.map((route) => route.id));
      const activeRawRoutes = rawRoutes.filter((route) => this.shouldKeepStoredRoute(route, fallbackRouteIds));
      const mergedRoutes = [
        ...activeRawRoutes,
        ...fallback.routes.filter((fallbackRoute) => !activeRawRoutes.some((route) => route.id === fallbackRoute.id)),
      ];
      const routes = mergedRoutes.map((route) => this.normalizeRoute(route, configs));
      const settings = {
        configs,
        routes,
        designPrompt: typeof raw.designPrompt === "string" ? raw.designPrompt : fallback.designPrompt,
        detailPageImagePrompt: typeof raw.detailPageImagePrompt === "string" ? raw.detailPageImagePrompt : fallback.detailPageImagePrompt,
        imageMaxConcurrency: normalizeImageMaxConcurrency(raw.imageMaxConcurrency ?? fallback.imageMaxConcurrency),
        updatedAt: raw.updatedAt || fallback.updatedAt,
      };
      if (settingsPath !== this.settingsPath || activeRawRoutes.length !== rawRoutes.length || mergedRoutes.length !== rawRoutes.length) {
        await this.writeSettings(settings);
      }
      return settings;
    } catch {
      return fallback;
    }
  }

  private resolveSettingsPathForRead() {
    const candidates = [this.settingsPath, this.legacySettingsPath]
      .filter((item) => item && existsSync(item))
      .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
    return candidates[0] || this.settingsPath;
  }

  private shouldKeepStoredRoute(route: Partial<ModelRoute>, fallbackRouteIds: Set<string>) {
    const id = String(route.id || "");
    return fallbackRouteIds.has(id);
  }

  private async writeSettings(settings: ModelGatewaySettings) {
    await mkdir(path.dirname(this.settingsPath), { recursive: true });
    await writeFile(this.settingsPath, JSON.stringify(settings, null, 2), "utf8");
  }

  private safeSettings(settings: ModelGatewaySettings): SafeModelGatewaySettings {
    return {
      ...settings,
      imageMaxConcurrency: normalizeImageMaxConcurrency(settings.imageMaxConcurrency || 3),
      configs: settings.configs.map(maskConfig),
    };
  }

  private createCallLog(context: RequestContext, input: Omit<ModelCallLogRecord, keyof TenantScopedRecord | "userId"> & { userId?: string }) {
    return this.createCallLogFromTenant(context.tenantId, {
      ...input,
      userId: input.userId || context.userId,
    });
  }

  private createCallLogFromTenant(tenantId: string, input: Omit<ModelCallLogRecord, keyof TenantScopedRecord>) {
    return this.calls.create(input as ModelCallLogRecord, tenantId || DEFAULT_TENANT_ID);
  }
}
