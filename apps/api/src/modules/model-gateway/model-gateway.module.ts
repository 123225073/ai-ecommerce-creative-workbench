import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { readJsonBody, type RequestContext } from "../../common/http";
import { ApiError, badRequest } from "../../common/errors";
import { InMemoryStore } from "../../common/in-memory-store";
import type { IncomingMessage } from "node:http";
import type {
  ModelType,
  TenantScopedRecord,
} from "../../../../../packages/shared/src";

const sharp = require("sharp") as typeof import("sharp");

const DEFAULT_CPA_BASE_URL = "https://cpa.fengsha.online/v1";
const DEFAULT_TEXT_MODEL = "gpt-5.5";
const DEFAULT_IMAGE_MODEL = "gpt-image-2";
const DEFAULT_VIDEO_MODEL = "";
const DEFAULT_OCR_MODEL = "";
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
  updatedAt: string;
};

type SafeModelGatewaySettings = {
  configs: SafeModelGatewayConfig[];
  routes: ModelRoute[];
  designPrompt: string;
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
  ratio?: "1:1" | "3:4";
  width: number;
  height: number;
  prompt: string;
  sourceFiles?: Array<{
    storagePath: string;
    originalName?: string;
    mimeType?: string;
  }>;
  modelConfigId?: string;
};

type ChatInput = {
  module: string;
  purpose: string;
  tenantId: string;
  taskId?: string;
  systemPrompt?: string;
  userText: string;
  modelConfigId?: string;
};

type CapabilityInput = {
  module: string;
  purpose: string;
  tenantId: string;
  taskId?: string;
  inputSummary?: string;
  modelConfigId?: string;
  sourceFileId?: string;
  prompt?: string;
  voice?: string;
  responseFormat?: string;
  targetRatio?: string;
  targetDurationSeconds?: number;
  sourceFileIds?: string[];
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
  if (/timeout|aborted/i.test(raw)) return "模型调用超时，请稍后重试或降低生成数量。";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED/i.test(raw)) return "当前后端无法连接 CPA 服务，请检查网络、代理或 URL。";
  return raw.replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer <已隐藏>");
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
    .resize(width, height, { fit: "cover", position: "center" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return bufferToDataUrl(output, "image/jpeg");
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
    "你是资深电商主图设计策划，请把用户的设计要求改写成图片模型容易理解的主图生成指令。",
    "要求：商品主体真实可信、结构不变；画面干净高级；卖点文字短、醒目、不过度夸张；避免未授权品牌、平台标识和虚假功效。",
    "输出时同时兼顾 1:1 与 3:4 两种主图构图，保留足够留白，适合京东、天猫等主流电商审美。",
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
        id: modelRouteId("content-factory/image-translation", "text_inpaint", "image"),
        module: "content-factory/image-translation",
        purpose: "text_inpaint",
        label: "AI-007 原文擦除与修补",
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
    updatedAt: timestamp,
  };
}

export class ModelGatewayModule {
  private readonly calls = new InMemoryStore<ModelCallLogRecord>();
  private readonly settingsPath = path.join(findWorkspaceRoot(), "storage", "model-gateway", "settings.json");
  private readonly legacySettingsPath = path.join(findWorkspaceRoot(), "apps", "api", "storage", "model-gateway", "settings.json");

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
      const response = await fetch(joinApiUrl(config.baseUrl, "/v1/chat/completions"), {
        method: "POST",
        headers: buildHeaders(config.apiKey, true),
        body: JSON.stringify({
          model: config.modelName,
          messages: [
            ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
            { role: "user", content: input.userText },
          ],
          temperature: 0.35,
          max_tokens: 1200,
        }),
        signal: AbortSignal.timeout(90 * 1000),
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
      throw new ApiError("MODEL_CHAT_FAILED", safeMessage, 400);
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
        outputSummary: `${input.width}x${input.height} image generated`,
        estimatedUnits: 1,
        userId: "system",
        jobId: input.taskId,
      });
      return { dataUrl, modelName: config.modelName, modelConfigId: config.id };
    } catch (error) {
      const safeMessage = toSafeModelError(error);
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
      throw new ApiError("MODEL_IMAGE_FAILED", safeMessage, 400);
    }
  }

  async ocr(input: CapabilityInput) {
    return this.unsupportedCapability(input, "ocr", "OCR 模型");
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

  private async callImageModel(config: ModelGatewayConfig, input: GenerateImageInput) {
    if (input.sourceFiles?.length) {
      try {
        const form = new FormData();
        form.append("model", config.modelName);
        form.append("prompt", input.prompt);
        form.append("n", "1");
        form.append("size", upstreamImageSize(input));
        for (const [index, file] of input.sourceFiles.slice(0, 8).entries()) {
          const buffer = await readFile(file.storagePath);
          const blob = new Blob([buffer], { type: file.mimeType || "image/png" });
          form.append(index === 0 ? "image" : "image[]", blob, file.originalName || `reference-${index + 1}.png`);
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
        if (images.length) return imageSourceToDataUrl(images[0]);
      } catch (error) {
        if (!/404|not found|unsupported|method/i.test(String((error as Error)?.message || error))) throw error;
      }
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
        updatedAt: raw.updatedAt || fallback.updatedAt,
      };
      if (settingsPath !== this.settingsPath || activeRawRoutes.length !== rawRoutes.length) await this.writeSettings(settings);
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
    const moduleName = String(route.module || "");
    if (!moduleName.startsWith("content-factory/")) return true;
    return fallbackRouteIds.has(id);
  }

  private async writeSettings(settings: ModelGatewaySettings) {
    await mkdir(path.dirname(this.settingsPath), { recursive: true });
    await writeFile(this.settingsPath, JSON.stringify(settings, null, 2), "utf8");
  }

  private safeSettings(settings: ModelGatewaySettings): SafeModelGatewaySettings {
    return {
      ...settings,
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
