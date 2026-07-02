import { useEffect, useMemo, useState } from "react";
import {
  createMainImageAgentCampaign,
  createMainImageGeneration,
  createMainImageMultiViewReference,
  deleteMainImageGeneratedAsset,
  deleteMainImageGeneratedAssets,
  getMainImageTask,
  listMainImageRecords,
  optimizeMainImageRequirements,
  uploadMainImageFile,
} from "../api/mainImageApi";
import { apiAssetUrl } from "../../../../shared/api/apiBase";
import type {
  MainImageAgentCampaignResponse,
  MainImageAspectRatio,
  MainImageFileAsset,
  MainImageFormState,
  MainImageGeneratedAsset,
  MainImageNotice,
  MainImageRecord,
  MainImageTaskSnapshot,
} from "../types";

const defaultForm: MainImageFormState = {
  productTitle: "",
  sellingPoints: ["", "", ""],
  priceText: "",
  stylePreset: "爆款卖点型",
  requirements: "",
  outputRatios: ["1:1", "3:4"],
  modelConfigId: "model_cpa_image_default",
};

const AUTO_AGENT_DEFAULT_BRIEF = "基于产品图自动生成一批可挑选的高质量电商主图候选。";
const AUTO_AGENT_DEFAULT_REQUIREMENTS = [
  "自动模式：请基于商品图真实呈现商品主体，自动规划背景、构图、光影和少量必要文案。",
  "用户未提供的参数、价格、认证、功效、销量、品牌授权和平台标识一律不要编造。",
  "优先输出可直接用于电商平台挑选的差异化候选，而不是单张精修图。",
].join("\n");

const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const WORKBENCH_CACHE_KEY = "ai-ecommerce:main-image-workbench:v2";
const WORKBENCH_LOCAL_CACHE_KEY = "ai-ecommerce:main-image-workbench:v3";

export const DEFAULT_MAIN_IMAGE_GENERATION_SYSTEM_PROMPT = [
  "你是资深电商主图艺术指导和商品摄影师，请生成可直接用于电商平台的高质量商品主图。",
  "核心原则：先保证商品真实，再提升转化。商品主体必须以输入商品图/抠图为最高优先级，保持颜色、结构、材质、比例、边缘和关键细节一致。",
  "参考主图只能学习构图、背景、光感、信息层级和排版节奏；不得复制参考图里的其他商品、品牌、Logo、平台标识、认证章或虚假卖点。",
  "构图要求：商品是第一视觉中心，主体完整、清晰、无遮挡，四周保留安全边距；1:1 适合搜索/首页推荐，3:4 适合竖版推荐位。",
  "画质要求：真实棚拍质感、自然阴影、干净高端背景、材质细节清楚；白色/银色/浅色商品不得过曝、漂白、变灰、变黑或丢失边缘层次。",
  "文字要求：只保留必要电商短文案，最多 1 个主标题、2-3 个短卖点标签、1 个价格/活动区；文字必须大、清楚、可读，不要生成乱码、错别字、随机符号或多余文字。",
  "合规要求：价格、参数、容量、功效、认证、销量、品牌授权必须来自用户输入；不确定的信息宁可不写，不要编造。",
  "负面要求：不要低清、脏污背景、杂乱贴纸、大面积廉价促销红、九宫格拼贴、水印、二维码、平台 Logo、错位透视、商品变形、重复商品或遮挡主体。",
].join("\n");

export const DEFAULT_MULTI_VIEW_REFERENCE_PROMPT = [
  "请生成一张多视角商品参考板，不要重新设计商业主图。",
  "优先直接使用已经抠图的透明背景商品图，保持原始清晰度、边缘、颜色、结构、材质和比例。",
  "固定 1:1 画布，多个视角按网格排版，每个商品都必须完整显示，四周保留安全边距。",
  "禁止裁切商品、拉伸变形、降低透明度、过曝、漂白，白色/银色/浅色商品必须保持原色和细节层次。",
  "背景使用很浅的中性灰，避免纯白背景淹没白色商品，不添加平台 Logo、虚假认证、夸大功能文字或无关装饰。",
].join("\n");

export const DEFAULT_REQUIREMENTS_OPTIMIZER_PROMPT = [
  "你是资深电商主图设计策划，请把用户填写的设计要求优化成图片模型更容易执行的主图指令。",
  "保留用户原意，不编造参数、品牌认证、功效和活动信息。",
  "重点补强：商品主体清晰、颜色和结构必须保持原图一致、构图留白、背景风格、文字克制、平台合规。",
  "输出必须是一段完整、可直接放入“设计要求”字段的中文提示词正文。",
  "不要输出 Markdown，不要使用代码块，不要使用标题层级，不要解释优化过程。",
].join("\n");

export function normalizeMainImageSystemPrompt(systemPrompt?: string) {
  const prompt = String(systemPrompt || "").trim();
  if (!prompt) return DEFAULT_MAIN_IMAGE_GENERATION_SYSTEM_PROMPT;
  const optimizerMarkers = [
    "把用户的设计要求改写",
    "优化成图片模型",
    "优化设计要求",
    "生成画面描述",
    "输出必须是一段完整",
    "不要解释优化过程",
  ];
  if (optimizerMarkers.some((marker) => prompt.includes(marker))) {
    return DEFAULT_MAIN_IMAGE_GENERATION_SYSTEM_PROMPT;
  }
  return [
    DEFAULT_MAIN_IMAGE_GENERATION_SYSTEM_PROMPT,
    "用户自定义系统补充：",
    prompt,
  ].join("\n");
}

export function isMainImageSystemRulePrompt(value?: string) {
  const text = String(value || "").trim();
  if (!text) return false;

  const structuredRuleMarkers = [
    "# Role",
    "## Profile",
    "## Skills",
    "## Rules",
    "## Workflows",
    "## Initialization",
    "target_audience",
  ];
  if (structuredRuleMarkers.some((marker) => text.includes(marker))) return true;

  const promptGenerationRuleMarkers = [
    "你的任务是把用户上传产品图",
    "整理成一条可直接交给 gpt-image-2 使用的最终中文生图提示词",
    "只输出最终生图提示词正文",
    "不要输出分析过程",
    "多尺寸任务也只输出一条通用最终提示词",
  ];
  if (promptGenerationRuleMarkers.filter((marker) => text.includes(marker)).length >= 3) return true;

  const legacySystemMarkers = [
    "你是资深电商主图艺术指导和商品摄影师",
    "核心原则：先保证商品真实",
    "参考主图只能学习构图",
    "构图要求：商品是第一视觉中心",
    "画质要求：真实棚拍质感",
    "合规要求：价格、参数",
  ];
  return text.startsWith("你是") && legacySystemMarkers.filter((marker) => text.includes(marker)).length >= 3;
}

export function displayableMainImageFinalPrompt(value?: string) {
  const text = String(value || "").trim();
  if (!text || isMainImageSystemRulePrompt(text)) return "";
  return text;
}

export function buildMainImagePromptPreview(input: {
  form: MainImageFormState;
  systemPrompt?: string;
  referenceCount: number;
  productCount: number;
  cutoutCount: number;
  multiViewCount: number;
}) {
  const points = input.form.sellingPoints
    .map((point, index) => point.trim() ? `${index + 1}. ${point.trim()}` : "")
    .filter(Boolean)
    .join("\n");

  return [
    "参考上传产品图生成一张可直接用于电商平台的高质量商品主图。",
    "保持产品主体外观、颜色、材质、比例、结构、品牌/包装文字和关键细节与参考图一致。",
    `商品标题：${input.form.productTitle || "商品图中的商品"}`,
    points ? `卖点：\n${points}` : "",
    input.form.priceText ? `价格/活动：${input.form.priceText}` : "",
    `风格：${input.form.stylePreset || "爆款卖点型"}`,
    `设计要求：${input.form.requirements || AUTO_AGENT_DEFAULT_REQUIREMENTS}`,
    `素材优先级：1）商品主体以${input.cutoutCount ? "抠图商品图" : "商品原图"}为准；2）多视角/抠图参考用于保持商品结构一致；3）参考主图只学习构图、背景、光感、信息层级和排版节奏，不复制参考图里的商品。`,
    input.multiViewCount ? "已生成多视角融合参考图：用于保持同一商品的多个视角一致。" : "",
    `当前素材数量：商品图 ${input.productCount} 张，抠图 ${input.cutoutCount} 张，参考主图 ${input.referenceCount} 张，融合参考 ${input.multiViewCount} 张。`,
    "画面结构：商品必须完整、清晰、无遮挡，主体是第一视觉中心；四周保留安全边距，不能贴边裁切；背景和装饰只服务于商品与卖点。",
    "文字结构：只使用用户提供或可从输入中明确推导的短文案；最多 1 个主标题、2-3 个短卖点标签、1 个价格/活动区；文字必须可读，不要生成乱码、错别字、随机符号或多余信息。",
    "摄影质感：真实棚拍光感、自然阴影、干净背景、材质细节清楚；白色/银色/浅色商品不得过曝、漂白、变黑或丢失轮廓。",
    "负面约束：不要未授权品牌、平台标识、虚假认证、销量、绝对化承诺、夸大功效、水印、二维码、低清、脏污背景、大面积廉价促销红、九宫格拼贴、重复商品、商品变形或错位透视。",
    "最终自检：输出前检查商品真实一致、文字少且清楚、价格参数真实、主体裁切安全、画面像可上线的电商主图。",
  ].filter(Boolean).join("\n");
}

type MainImageWorkbenchCache = {
  form?: MainImageFormState;
  referenceFiles?: MainImageFileAsset[];
  productFiles?: MainImageFileAsset[];
  cutoutFiles?: MainImageFileAsset[];
  multiViewFiles?: MainImageFileAsset[];
  task?: MainImageTaskSnapshot | null;
  multiViewTask?: MainImageTaskSnapshot | null;
  agentCampaign?: MainImageAgentCampaignResponse | null;
  agentTasks?: MainImageTaskSnapshot[];
  activeGenerationRatios?: MainImageAspectRatio[];
  cutoutFailureMessages?: Record<string, string>;
};

function sanitizeAssetForCache(asset: MainImageFileAsset): MainImageFileAsset {
  const { localFile: _localFile, localPreviewUrl: _localPreviewUrl, ...rest } = asset;
  const previewUrl = rest.previewUrl?.startsWith("blob:") ? undefined : rest.previewUrl;
  const downloadUrl = rest.downloadUrl?.startsWith("blob:") ? undefined : rest.downloadUrl;
  const cachedPreviewDataUrl = rest.cachedPreviewDataUrl || (_localPreviewUrl?.startsWith("data:") ? _localPreviewUrl : undefined);
  const cacheSafeAsset = {
    ...rest,
    cachedPreviewDataUrl,
    previewUrl: previewUrl || apiAssetUrl(`/api/v1/files/${rest.fileId}/preview`),
    downloadUrl: downloadUrl || apiAssetUrl(`/api/v1/files/${rest.fileId}/download`),
  };
  const marker = "_cutout_";
  const markerIndex = cacheSafeAsset.fileId.indexOf(marker);
  if (markerIndex >= 0) {
    return {
      ...cacheSafeAsset,
      sourceProductFileId: cacheSafeAsset.sourceProductFileId || cacheSafeAsset.fileId.slice(0, markerIndex),
      fileId: cacheSafeAsset.fileId.slice(markerIndex + marker.length),
    };
  }
  return cacheSafeAsset;
}

function sanitizeAssetsForCache(files?: MainImageFileAsset[]) {
  return (files || []).map(sanitizeAssetForCache);
}

function readWorkbenchCache(): MainImageWorkbenchCache {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(WORKBENCH_LOCAL_CACHE_KEY)
      || window.sessionStorage.getItem(WORKBENCH_CACHE_KEY);
    if (!raw) return {};
    const cache = JSON.parse(raw) as MainImageWorkbenchCache;
    return {
      form: cache.form ? { ...defaultForm, ...cache.form } : undefined,
      referenceFiles: sanitizeAssetsForCache(cache.referenceFiles),
      productFiles: sanitizeAssetsForCache(cache.productFiles),
      cutoutFiles: sanitizeAssetsForCache(cache.cutoutFiles),
      multiViewFiles: sanitizeAssetsForCache(cache.multiViewFiles),
      task: cache.task || null,
      multiViewTask: cache.multiViewTask || null,
      agentCampaign: cache.agentCampaign || null,
      agentTasks: Array.isArray(cache.agentTasks) ? cache.agentTasks : [],
      activeGenerationRatios: Array.isArray(cache.activeGenerationRatios) ? cache.activeGenerationRatios : [],
      cutoutFailureMessages: cache.cutoutFailureMessages || {},
    };
  } catch {
    window.localStorage.removeItem(WORKBENCH_LOCAL_CACHE_KEY);
    window.sessionStorage.removeItem(WORKBENCH_CACHE_KEY);
    return {};
  }
}

function writeWorkbenchCache(cache: MainImageWorkbenchCache) {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify({
      form: cache.form,
      referenceFiles: sanitizeAssetsForCache(cache.referenceFiles),
      productFiles: sanitizeAssetsForCache(cache.productFiles),
      cutoutFiles: sanitizeAssetsForCache(cache.cutoutFiles),
      multiViewFiles: sanitizeAssetsForCache(cache.multiViewFiles),
      task: cache.task,
      multiViewTask: cache.multiViewTask,
      agentCampaign: cache.agentCampaign || null,
      agentTasks: cache.agentTasks || [],
      activeGenerationRatios: cache.activeGenerationRatios || [],
      cutoutFailureMessages: cache.cutoutFailureMessages || {},
    });
    window.localStorage.setItem(WORKBENCH_LOCAL_CACHE_KEY, payload);
    window.sessionStorage.setItem(WORKBENCH_CACHE_KEY, payload);
  } catch {
    // 缓存只是为了页面切换恢复，写入失败不影响核心生成流程。
  }
}

function isActiveTaskStatus(status?: MainImageTaskSnapshot["status"]) {
  return status === "pending" || status === "running" || status === "retrying";
}

function isMissingTaskError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  return /task not found|任务不存在|Main image task not found/i.test(message);
}

function realFileId(fileId: string) {
  const marker = "_cutout_";
  const index = fileId.indexOf(marker);
  return index >= 0 ? fileId.slice(index + marker.length) : fileId;
}

function assetRealFileId(file: MainImageFileAsset) {
  return realFileId(file.fileId);
}

async function createCachedPreviewDataUrl(sourceBlob: Blob, maxEdge = 720) {
  if (!sourceBlob.type.startsWith("image/")) return undefined;

  const objectUrl = URL.createObjectURL(sourceBlob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("图片预览缓存生成失败。"));
      element.src = objectUrl;
    });
    const width = image.naturalWidth || image.width || 1;
    const height = image.naturalHeight || image.height || 1;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.82);
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function isCutoutForProduct(cutout: MainImageFileAsset, productFileId: string) {
  return cutout.sourceProductFileId === productFileId || cutout.fileId.startsWith(`${productFileId}_cutout_`);
}

type BackgroundRemovalWorkerResponse =
  | {
      id: string;
      ok: true;
      buffer: ArrayBuffer;
      mimeType: string;
      engine: "ai" | "fallback";
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

type PendingBackgroundRemovalRequest = {
  resolve: (value: { blob: Blob; engine: "ai" | "fallback" }) => void;
  reject: (reason?: unknown) => void;
  timer: number;
};

let backgroundRemovalWorker: Worker | null = null;
const pendingBackgroundRemovalRequests = new Map<string, PendingBackgroundRemovalRequest>();

function clearBackgroundRemovalWorker(error?: Error) {
  if (backgroundRemovalWorker) {
    backgroundRemovalWorker.terminate();
    backgroundRemovalWorker = null;
  }
  pendingBackgroundRemovalRequests.forEach((request) => {
    window.clearTimeout(request.timer);
    if (error) request.reject(error);
  });
  pendingBackgroundRemovalRequests.clear();
}

function getBackgroundRemovalWorker() {
  if (backgroundRemovalWorker) return backgroundRemovalWorker;
  const worker = new Worker(new URL("../workers/backgroundRemoval.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<BackgroundRemovalWorkerResponse>) => {
    const pending = pendingBackgroundRemovalRequests.get(event.data.id);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingBackgroundRemovalRequests.delete(event.data.id);
    if (!event.data.ok) {
      pending.reject(new Error(event.data.error));
      return;
    }
    pending.resolve({
      blob: new Blob([event.data.buffer], { type: event.data.mimeType || "image/png" }),
      engine: event.data.engine,
    });
  };
  worker.onerror = () => {
    clearBackgroundRemovalWorker(new Error("后台抠图线程异常，请刷新页面后重试。"));
  };
  backgroundRemovalWorker = worker;
  return worker;
}

async function removeBackgroundFromUrl(previewUrl: string) {
  const response = await fetch(previewUrl, { cache: "no-store" });
  if (!response.ok) throw new Error("原图读取失败，请重新上传。");
  const sourceBlob = await response.blob();
  return removeBackgroundInWorker(sourceBlob);
}

async function removeBackgroundFromAsset(file: MainImageFileAsset) {
  if (file.localFile instanceof Blob) {
    return removeBackgroundInWorker(file.localFile);
  }
  const sourceUrls = [file.localPreviewUrl, file.previewUrl, file.downloadUrl]
    .filter((url): url is string => Boolean(url));
  if (!sourceUrls.length) throw new Error("原图缺少预览地址，请重新上传后再抠图。");

  let lastError: unknown;
  for (const sourceUrl of sourceUrls) {
    try {
      return await removeBackgroundFromUrl(sourceUrl);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("原图读取失败，请重新上传。");
}

async function removeBackgroundInWorker(sourceBlob: Blob) {
  if (typeof Worker === "undefined") {
    throw new Error("当前浏览器不支持后台抠图处理，请升级浏览器后重试。");
  }

  const buffer = await sourceBlob.arrayBuffer();
  return new Promise<{ blob: Blob; engine: "ai" | "fallback" }>((resolve, reject) => {
    const worker = getBackgroundRemovalWorker();
    const id = `cutout_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      const timeoutError = new Error("抠图处理超时，请稍后重试或换一张更小的图片。");
      pendingBackgroundRemovalRequests.delete(id);
      clearBackgroundRemovalWorker(timeoutError);
      reject(timeoutError);
    }, 120000);

    pendingBackgroundRemovalRequests.set(id, { resolve, reject, timer });
    worker.postMessage({ id, buffer, mimeType: sourceBlob.type || "image/png" }, [buffer]);
  });
}

export function useMainImageGeneration() {
  const [initialCache] = useState(readWorkbenchCache);
  const [form, setForm] = useState<MainImageFormState>(() => initialCache.form || defaultForm);
  const [referenceFiles, setReferenceFiles] = useState<MainImageFileAsset[]>(() => initialCache.referenceFiles || []);
  const [productFiles, setProductFiles] = useState<MainImageFileAsset[]>(() => initialCache.productFiles || []);
  const [cutoutFiles, setCutoutFiles] = useState<MainImageFileAsset[]>(() => initialCache.cutoutFiles || []);
  const [multiViewFiles, setMultiViewFiles] = useState<MainImageFileAsset[]>(() => initialCache.multiViewFiles || []);
  const [task, setTask] = useState<MainImageTaskSnapshot | null>(() => initialCache.task || null);
  const [multiViewTask, setMultiViewTask] = useState<MainImageTaskSnapshot | null>(() => initialCache.multiViewTask || null);
  const [agentCampaign, setAgentCampaign] = useState<MainImageAgentCampaignResponse | null>(() => initialCache.agentCampaign || null);
  const [agentTasks, setAgentTasks] = useState<MainImageTaskSnapshot[]>(() => initialCache.agentTasks || []);
  const [activeGenerationRatios, setActiveGenerationRatios] = useState<MainImageAspectRatio[]>(() => initialCache.activeGenerationRatios || []);
  const [records, setRecords] = useState<MainImageRecord[]>([]);
  const [notice, setNotice] = useState<MainImageNotice | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [requirementsOptimizing, setRequirementsOptimizing] = useState(false);
  const [generationBusy, setGenerationBusy] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [multiViewBusy, setMultiViewBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [cutoutProcessingFileId, setCutoutProcessingFileId] = useState<string | null>(null);
  const [cutoutProcessingFileIds, setCutoutProcessingFileIds] = useState<string[]>([]);
  const [cutoutBatchProgress, setCutoutBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [cutoutFailureMessages, setCutoutFailureMessages] = useState<Record<string, string>>(() => initialCache.cutoutFailureMessages || {});
  const taskIsActive = Boolean(task && isActiveTaskStatus(task.status));
  const multiViewTaskIsActive = Boolean(multiViewTask && isActiveTaskStatus(multiViewTask.status));
  const agentTaskIsActive = agentTasks.some((agentTask) => isActiveTaskStatus(agentTask.status));

  useEffect(() => {
    void refreshRecords();
  }, []);

  useEffect(() => {
    if (!task || !isActiveTaskStatus(task.status)) return;

    let cancelled = false;
    const taskId = task.taskId;

    async function syncActiveTask() {
      try {
        const snapshot = await getMainImageTask(taskId);
        if (cancelled) return;
        setTask(snapshot);
        if (isActiveTaskStatus(snapshot.status) && snapshot.result?.outputRatios?.length) {
          setActiveGenerationRatios(snapshot.result.outputRatios);
        }
        if (snapshot.status === "succeeded") {
          await refreshRecords();
          if (!cancelled) {
            setActiveGenerationRatios([]);
            setNotice({ type: "ok", text: "主图生成完成，结果已自动同步到预览区和历史记录。" });
          }
        }
        if (snapshot.status === "failed" || snapshot.status === "cancelled") {
          await refreshRecords();
          if (!cancelled) {
            setActiveGenerationRatios([]);
            setNotice({ type: "error", text: snapshot.errorMessage || "生成任务已结束，但没有成功出图。" });
          }
        }
      } catch (error) {
        if (!cancelled) {
          if (isMissingTaskError(error)) {
            setTask(null);
            setActiveGenerationRatios([]);
            await refreshRecords();
            setNotice({ type: "warn", text: "上次主图任务已过期，已自动清理页面任务缓存；历史记录仍然保留。" });
            return;
          }
          setNotice({ type: "warn", text: error instanceof Error ? `任务状态同步失败：${error.message}` : "任务状态同步失败，请稍后重试。" });
        }
      }
    }

    void syncActiveTask();
    const timer = window.setInterval(syncActiveTask, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [task?.taskId, task?.status]);

  useEffect(() => {
    const activeTasks = agentTasks.filter((agentTask) => isActiveTaskStatus(agentTask.status));
    if (!activeTasks.length) return;

    let cancelled = false;

    async function syncAgentTasks() {
      const snapshots = await Promise.all(agentTasks.map(async (agentTask) => {
        if (!isActiveTaskStatus(agentTask.status)) return agentTask;
        try {
          return await getMainImageTask(agentTask.taskId);
        } catch (error) {
          if (isMissingTaskError(error)) {
            return {
              ...agentTask,
              status: "failed" as const,
              progress: 100,
              errorMessage: "自动任务已过期或不存在。",
            };
          }
          return {
            ...agentTask,
            errorMessage: error instanceof Error ? error.message : "自动任务同步失败。",
          };
        }
      }));
      if (cancelled) return;
      setAgentTasks(snapshots);
      setAgentCampaign((current) => {
        if (!current) return current;
        return {
          ...current,
          variants: current.variants.map((variant) => {
            const snapshot = snapshots.find((item) => item.taskId === variant.taskId);
            return snapshot ? { ...variant, status: snapshot.status, recordId: snapshot.recordId } : variant;
          }),
        };
      });
      const stillActive = snapshots.some((snapshot) => isActiveTaskStatus(snapshot.status));
      if (!stillActive) {
        await refreshRecords();
        if (!cancelled) {
          setNotice({ type: "ok", text: "AI 自动模式候选图已同步完成，可在右侧历史中放大查看和下载。" });
        }
      }
    }

    void syncAgentTasks();
    const timer = window.setInterval(syncAgentTasks, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [agentTaskIsActive]);

  useEffect(() => {
    if (!multiViewTask || !isActiveTaskStatus(multiViewTask.status)) return;

    let cancelled = false;
    const taskId = multiViewTask.taskId;

    async function syncMultiViewTask() {
      try {
        const snapshot = await getMainImageTask(taskId);
        if (cancelled) return;
        setMultiViewTask(snapshot);
        if (snapshot.status === "succeeded") {
          if (snapshot.asset) setMultiViewFiles([snapshot.asset]);
          setMultiViewBusy(false);
          setNotice({ type: "ok", text: "融合参考图已生成，已自动加入主图参考源。" });
        }
        if (snapshot.status === "failed" || snapshot.status === "cancelled") {
          setMultiViewBusy(false);
          setNotice({ type: "error", text: snapshot.errorMessage || "融合参考图任务结束，但没有成功出图。" });
        }
      } catch (error) {
        if (!cancelled) {
          if (isMissingTaskError(error)) {
            setMultiViewTask(null);
            setMultiViewBusy(false);
            setNotice({ type: "warn", text: "上次融合参考任务已过期，已自动清理页面任务缓存。" });
            return;
          }
          setNotice({ type: "warn", text: error instanceof Error ? `融合任务状态同步失败：${error.message}` : "融合任务状态同步失败，请稍后重试。" });
        }
      }
    }

    void syncMultiViewTask();
    const timer = window.setInterval(syncMultiViewTask, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [multiViewTask?.taskId, multiViewTask?.status]);

  useEffect(() => {
    writeWorkbenchCache({
      form,
      referenceFiles,
      productFiles,
      cutoutFiles,
      multiViewFiles,
      task,
      multiViewTask,
      agentCampaign,
      agentTasks,
      activeGenerationRatios,
      cutoutFailureMessages,
    });
  }, [form, referenceFiles, productFiles, cutoutFiles, multiViewFiles, task, multiViewTask, agentCampaign, agentTasks, activeGenerationRatios, cutoutFailureMessages]);

  const canGenerate = useMemo(() => {
    return Boolean(
      form.productTitle.trim() &&
      form.sellingPoints.some((point) => point.trim()) &&
      form.requirements.trim() &&
      form.outputRatios.length &&
      (productFiles.length || cutoutFiles.length)
    );
  }, [form, productFiles.length, cutoutFiles.length]);

  const hasProductSource = productFiles.length > 0 || cutoutFiles.length > 0;

  const canAutoGenerate = useMemo(() => {
    return Boolean(hasProductSource && form.outputRatios.length);
  }, [form.outputRatios.length, hasProductSource]);

  async function uploadFiles(files: FileList | null, purpose: MainImageFileAsset["purpose"]) {
    const selected = Array.from(files || []);
    const invalidTypeCount = selected.filter((file) => !file.type.startsWith("image/")).length;
    const oversizedFiles = selected.filter((file) => file.type.startsWith("image/") && file.size > MAX_IMAGE_UPLOAD_BYTES);
    const rows = selected.filter((file) => file.type.startsWith("image/") && file.size <= MAX_IMAGE_UPLOAD_BYTES);
    if (invalidTypeCount || oversizedFiles.length) {
      setNotice({
        type: "warn",
        text: [
          invalidTypeCount ? `${invalidTypeCount} 个非图片文件已跳过` : "",
          oversizedFiles.length ? `${oversizedFiles.length} 张图片超过 10MB，已跳过` : "",
        ].filter(Boolean).join("；") + "。",
      });
    }
    if (!rows.length) return;
    setUploadBusy(true);
    try {
      const uploaded = await Promise.allSettled(rows.map(async (file) => {
        const localPreviewUrl = URL.createObjectURL(file);
        try {
          const [result, cachedPreviewDataUrl] = await Promise.all([
            uploadMainImageFile({
              file,
              purpose,
              tenantId: "default",
              createdBy: "local-user",
            }),
            createCachedPreviewDataUrl(file),
          ]);
          return {
            ...result.asset,
            localPreviewUrl,
            cachedPreviewDataUrl,
            localFile: file,
          };
        } catch (error) {
          URL.revokeObjectURL(localPreviewUrl);
          throw new Error(`${file.name}：${error instanceof Error ? error.message : "上传失败"}`);
        }
      }));
      const assets = uploaded.flatMap((item) => item.status === "fulfilled" ? [item.value as MainImageFileAsset] : []);
      const failures = uploaded
        .filter((item): item is PromiseRejectedResult => item.status === "rejected")
        .map((item) => item.reason instanceof Error ? item.reason.message : "图片上传失败");
      if (purpose === "main_image_reference") setReferenceFiles((prev) => [...prev, ...assets]);
      if (purpose === "main_image_product_original") setProductFiles((prev) => [...prev, ...assets]);
      if (purpose === "main_image_product_cutout") setCutoutFiles((prev) => [...prev, ...assets]);
      if (purpose === "main_image_multiview_reference") setMultiViewFiles((prev) => [...prev, ...assets]);
      setNotice({
        type: failures.length ? "warn" : "ok",
        text: [
          assets.length ? `已上传 ${assets.length} 张图片，文件已进入文件中心` : "",
          failures.length ? `${failures.length} 张上传失败：${failures.slice(0, 2).join("；")}` : "",
        ].filter(Boolean).join("；") + "。",
      });
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "上传失败。" });
    } finally {
      setUploadBusy(false);
    }
  }

  async function generate(
    outputRatios: MainImageAspectRatio[] = form.outputRatios,
    options?: { baseAsset?: MainImageGeneratedAsset; adjustmentPrompt?: string; systemPrompt?: string; promptModelConfigId?: string },
  ) {
    const canGenerateWithRatios = Boolean(
      form.productTitle.trim() &&
      form.sellingPoints.some((point) => point.trim()) &&
      form.requirements.trim() &&
      outputRatios.length &&
      (productFiles.length || cutoutFiles.length)
    );
    if (!canGenerateWithRatios) {
      setNotice({ type: "warn", text: "请先补齐商品图或抠图图、标题、卖点、设计要求和输出尺寸。" });
      return;
    }
    setGenerationBusy(true);
    setActiveGenerationRatios(outputRatios);
    const baseAsset = options?.baseAsset;
    const adjustmentPrompt = String(options?.adjustmentPrompt || "").trim();
    const referenceFileIds = [...referenceFiles, ...multiViewFiles].map(assetRealFileId);
    if (baseAsset?.fileId) referenceFileIds.unshift(baseAsset.fileId);
    const uniqueReferenceFileIds = Array.from(new Set(referenceFileIds));
    const requirements = baseAsset
      ? [
          form.requirements,
          `基于已选中的 ${baseAsset.ratio} 主图继续优化：保留商品主体、构图方向和有效卖点表达，只改善画面细节、质感、排版层次和电商主图完成度，不影响其他尺寸结果。`,
          adjustmentPrompt ? `用户本次补充提示词：${adjustmentPrompt}` : "",
        ].filter(Boolean).join("\n")
      : [
          form.requirements,
          adjustmentPrompt ? `本次重新生成补充提示词：${adjustmentPrompt}` : "",
        ].filter(Boolean).join("\n")
    try {
      const created = await createMainImageGeneration({
        tenantId: "default",
        createdBy: "local-user",
        productTitle: form.productTitle,
        sellingPoints: form.sellingPoints.filter(Boolean),
        priceText: form.priceText,
        stylePreset: form.stylePreset,
        requirements,
        outputRatios,
        referenceFileIds: uniqueReferenceFileIds,
        productFileIds: cutoutFiles.length ? [] : productFiles.map(assetRealFileId),
        cutoutFileIds: cutoutFiles.map(assetRealFileId),
        modelConfigId: form.modelConfigId || undefined,
        promptModelConfigId: options?.promptModelConfigId,
        systemPrompt: options?.systemPrompt,
      });
      setTask({
        taskId: created.taskId,
        recordId: created.recordId,
        status: created.status,
        progress: 0,
        message: "任务已创建，等待任务中心执行。",
      });
      setNotice({ type: "warn", text: "任务已创建，正在后台生成；页面会自动同步进度和结果。" });
    } catch (err) {
      setActiveGenerationRatios([]);
      setNotice({ type: "error", text: err instanceof Error ? err.message : "生成失败。" });
    } finally {
      setGenerationBusy(false);
    }
  }

  async function generateAgentVariant(
    outputRatios: MainImageAspectRatio[] = form.outputRatios,
    options?: { adjustmentPrompt?: string; systemPrompt?: string; promptModelConfigId?: string },
  ) {
    if (!hasProductSource || !outputRatios.length) {
      setNotice({ type: "warn", text: "请先上传至少 1 张产品图，AI 会基于产品图自动重新生成候选方案。" });
      return;
    }
    setGenerationBusy(true);
    setActiveGenerationRatios(outputRatios);
    const sellingPoints = form.sellingPoints.map((point) => point.trim()).filter(Boolean);
    const adjustmentPrompt = String(options?.adjustmentPrompt || "").trim();
    const requirements = [
      adjustmentPrompt || AUTO_AGENT_DEFAULT_REQUIREMENTS,
      "自动候选二次生成：沿用当前方案方向重新出图，商品主体必须以产品图或抠图为准。",
      "如果用户没有填写标题、卖点、价格或参数，不要编造容量、功率、材质、功效、认证、销量、品牌授权或平台标识。",
    ].filter(Boolean).join("\n");
    try {
      const created = await createMainImageGeneration({
        tenantId: "default",
        createdBy: "local-user",
        productTitle: form.productTitle,
        sellingPoints,
        priceText: form.priceText,
        stylePreset: form.stylePreset,
        requirements,
        outputRatios,
        referenceFileIds: [...referenceFiles, ...multiViewFiles].map(assetRealFileId),
        productFileIds: cutoutFiles.length ? [] : productFiles.map(assetRealFileId),
        cutoutFileIds: cutoutFiles.map(assetRealFileId),
        modelConfigId: form.modelConfigId || undefined,
        promptModelConfigId: options?.promptModelConfigId,
        systemPrompt: options?.systemPrompt,
        generationMode: "agent_variant",
      });
      setTask({
        taskId: created.taskId,
        recordId: created.recordId,
        status: created.status,
        progress: 0,
        message: "自动候选再生成任务已创建，等待任务中心执行。",
      });
      setNotice({ type: "warn", text: "自动候选再生成任务已创建，页面会自动同步进度和结果。" });
    } catch (err) {
      setActiveGenerationRatios([]);
      setNotice({ type: "error", text: err instanceof Error ? err.message : "自动候选再生成失败。" });
    } finally {
      setGenerationBusy(false);
    }
  }

  async function generateAgentCampaign(input: {
    brief: string;
    targetPlatform?: string;
    variantCount: number;
    systemPrompt?: string;
    promptModelConfigId?: string;
    plannerModelConfigId?: string;
  }) {
    const brief = input.brief.trim() || AUTO_AGENT_DEFAULT_BRIEF;
    if (!canAutoGenerate) {
      setNotice({ type: "warn", text: "请先上传至少 1 张产品图，系统会自动规划候选方向。" });
      return;
    }
    setAgentBusy(true);
    setNotice({ type: "warn", text: "AI 自动模式正在理解商品、规划方案，并创建多组生成任务。" });
    const sellingPoints = form.sellingPoints.map((point) => point.trim()).filter(Boolean);
    try {
      const created = await createMainImageAgentCampaign({
        tenantId: "default",
        createdBy: "local-user",
        productTitle: form.productTitle.trim() || undefined,
        sellingPoints,
        priceText: form.priceText,
        stylePreset: form.stylePreset,
        requirements: form.requirements.trim() || undefined,
        outputRatios: form.outputRatios,
        referenceFileIds: [...referenceFiles, ...multiViewFiles].map(assetRealFileId),
        productFileIds: cutoutFiles.length ? [] : productFiles.map(assetRealFileId),
        cutoutFileIds: cutoutFiles.map(assetRealFileId),
        modelConfigId: form.modelConfigId || undefined,
        promptModelConfigId: input.promptModelConfigId,
        systemPrompt: input.systemPrompt,
        brief,
        targetPlatform: input.targetPlatform,
        variantCount: input.variantCount,
        plannerModelConfigId: input.plannerModelConfigId,
      });
      setAgentCampaign(created);
      setAgentTasks(created.tasks);
      setNotice({ type: "warn", text: `AI 自动模式已创建 ${created.variants.length} 组候选方案，生成完成后会自动同步到历史记录。` });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "AI 自动模式创建任务失败，请稍后重试。" });
    } finally {
      setAgentBusy(false);
    }
  }

  async function refreshRecords() {
    try {
      const data = await listMainImageRecords();
      setRecords(data.items.filter(Boolean));
    } catch {
      setRecords([]);
    }
  }

  async function deleteGeneratedAsset(recordId: string, assetId: string) {
    if (typeof window !== "undefined") {
      const confirmed = window.confirm("确认从主图历史中删除这张图吗？文件中心记录会保留。");
      if (!confirmed) return;
    }
    try {
      const result = await deleteMainImageGeneratedAsset(recordId, assetId);
      setRecords((prev) => {
        const next = prev
          .map((record) => (
            record.id === recordId
              ? { ...record, generatedAssets: record.generatedAssets.filter((asset) => asset.id !== assetId) }
              : record
          ))
          .filter((record) => record.generatedAssets.length > 0 || record.id !== recordId);
        if (result.record) {
          return next.map((record) => (record.id === result.record?.id ? result.record : record));
        }
        return next;
      });
      setTask((current) => {
        if (!current?.result || current.result.id !== recordId) return current;
        const generatedAssets = current.result.generatedAssets.filter((asset) => asset.id !== assetId);
        return {
          ...current,
          result: generatedAssets.length ? { ...current.result, generatedAssets } : undefined,
        };
      });
      await refreshRecords();
      setNotice({ type: "ok", text: "已从主图历史中删除该图片，文件中心记录仍然保留。" });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "删除历史图片失败，请稍后重试。" });
    }
  }

  async function deleteGeneratedAssets(
    assets: Array<{ recordId: string; assetId: string }>,
    options: { confirmMessage?: string; successMessage?: string } = {},
  ) {
    const normalized = assets.filter((item) => item.recordId && item.assetId);
    if (!normalized.length) {
      setNotice({ type: "warn", text: "请先选择要删除的历史图片。" });
      return;
    }
    if (typeof window !== "undefined") {
      const confirmed = window.confirm(options.confirmMessage || `确认从主图历史中删除选中的 ${normalized.length} 张图吗？文件中心记录会保留。`);
      if (!confirmed) return;
    }
    setHistoryBusy(true);
    try {
      const deletedKeys = new Set(normalized.map((item) => `${item.recordId}:${item.assetId}`));
      const result = await deleteMainImageGeneratedAssets(normalized);
      setRecords((prev) => prev
        .map((record) => ({
          ...record,
          generatedAssets: record.generatedAssets.filter((asset) => !deletedKeys.has(`${record.id}:${asset.id}`)),
        }))
        .filter((record) => record.generatedAssets.length > 0));
      setTask((current) => {
        if (!current?.result) return current;
        const generatedAssets = current.result.generatedAssets.filter((asset) => !deletedKeys.has(`${current.result?.id}:${asset.id}`));
        return {
          ...current,
          result: generatedAssets.length ? { ...current.result, generatedAssets } : undefined,
        };
      });
      await refreshRecords();
      setNotice({ type: "ok", text: options.successMessage || `已从主图历史中删除 ${result.deletedCount} 张图片，文件中心记录仍然保留。` });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "批量删除历史图片失败，请稍后重试。" });
    } finally {
      setHistoryBusy(false);
    }
  }

  function resetWorkbench() {
    if (typeof window !== "undefined") {
      const confirmed = window.confirm("确认重置主图设计当前页面吗？这会清除本页缓存和当前输入，不会删除文件中心或后端历史任务。");
      if (!confirmed) return;
    }
    clearBackgroundRemovalWorker();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(WORKBENCH_LOCAL_CACHE_KEY);
      window.sessionStorage.removeItem(WORKBENCH_CACHE_KEY);
    }
    setForm(defaultForm);
    setReferenceFiles([]);
    setProductFiles([]);
    setCutoutFiles([]);
    setMultiViewFiles([]);
    setTask(null);
    setMultiViewTask(null);
    setAgentCampaign(null);
    setAgentTasks([]);
    setActiveGenerationRatios([]);
    setUploadBusy(false);
    setRequirementsOptimizing(false);
    setGenerationBusy(false);
    setAgentBusy(false);
    setMultiViewBusy(false);
    setCutoutProcessingFileId(null);
    setCutoutProcessingFileIds([]);
    setCutoutBatchProgress(null);
    setCutoutFailureMessages({});
    setNotice({ type: "ok", text: "已清除当前主图页面缓存，可开始处理下一张商品图。" });
  }

  async function optimizeRequirements(systemPrompt: string, modelConfigId?: string) {
    if (!form.requirements.trim()) {
      setNotice({ type: "warn", text: "请先填写设计要求，再执行 AI 优化。" });
      return;
    }
    setRequirementsOptimizing(true);
    setNotice({ type: "warn", text: "正在优化设计要求，会保留原商品信息和合规约束。" });
    try {
      const result = await optimizeMainImageRequirements({
        tenantId: "default",
        createdBy: "local-user",
        systemPrompt,
        productTitle: form.productTitle,
        sellingPoints: form.sellingPoints.filter(Boolean),
        priceText: form.priceText,
        stylePreset: form.stylePreset,
        requirements: form.requirements,
        modelConfigId,
      });
      setForm((current) => ({
        ...current,
        requirements: result.optimizedRequirements,
      }));
      setNotice({ type: "ok", text: "设计要求已优化，可继续手动修改后再生成主图。" });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "设计要求优化失败，请稍后重试。" });
    } finally {
      setRequirementsOptimizing(false);
    }
  }

  async function createMultiViewReference(
    source?: { productFileIds?: string[]; cutoutFileIds?: string[] },
    prompt = DEFAULT_MULTI_VIEW_REFERENCE_PROMPT,
  ) {
    const selectedCutoutFileIds = (source?.cutoutFileIds ?? cutoutFiles.map(assetRealFileId)).map(realFileId);
    const selectedProductFileIds = source?.productFileIds
      ? source.productFileIds.map(realFileId)
      : selectedCutoutFileIds.length
        ? []
        : productFiles.map(assetRealFileId);

    if (!selectedProductFileIds.length && !selectedCutoutFileIds.length) {
      setNotice({ type: "warn", text: "请先上传商品图，或完成抠图后再生成多视角融合图。" });
      return;
    }

    setMultiViewBusy(true);
    setNotice({ type: "warn", text: "融合图任务已创建后会在后台执行，完成后自动加入主图参考源。" });
    try {
      const created = await createMainImageMultiViewReference({
        tenantId: "default",
        createdBy: "local-user",
        productFileIds: selectedProductFileIds,
        cutoutFileIds: selectedCutoutFileIds,
        referenceFileIds: [],
        prompt,
      });
      setMultiViewTask({
        taskId: created.taskId,
        recordId: created.recordId,
        status: created.status,
        progress: created.progress ?? 0,
        message: created.message || "融合图任务已创建，后台生成中。",
      });
      setNotice({ type: "warn", text: "融合图任务已创建，弹窗可关闭，页面会自动同步结果。" });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "多视角融合图生成失败，请重新尝试。" });
      setMultiViewBusy(false);
    }
  }

  function hasCutoutForProduct(fileId: string) {
    return cutoutFiles.some((item) => isCutoutForProduct(item, fileId));
  }

  async function uploadCutoutForProduct(file: MainImageFileAsset) {
    const result = await removeBackgroundFromAsset(file);
    const cutoutFile = new File(
      [result.blob],
      `${file.originalName.replace(/\.[^.]+$/, "") || "商品图"}-抠图.png`,
      { type: result.blob.type || "image/png" },
    );
    const uploaded = await uploadMainImageFile({
      file: cutoutFile,
      purpose: "main_image_product_cutout",
      tenantId: "default",
      createdBy: "local-user",
    });
    const [localPreviewUrl, cachedPreviewDataUrl] = [
      URL.createObjectURL(cutoutFile),
      await createCachedPreviewDataUrl(cutoutFile),
    ];
    return {
      engine: result.engine,
      cutoutAsset: {
        ...uploaded.asset,
        localPreviewUrl,
        cachedPreviewDataUrl,
        localFile: cutoutFile,
        sourceProductFileId: file.fileId,
      },
    };
  }

  async function createMissingCutoutsFromProducts() {
    if (!productFiles.length) {
      setNotice({ type: "warn", text: "请先上传商品图，再执行一键抠图。" });
      return;
    }

    const pendingFiles = productFiles.filter((file) => !hasCutoutForProduct(file.fileId));
    if (!pendingFiles.length) {
      setNotice({ type: "ok", text: "当前商品图都已经有抠图结果。" });
      return;
    }

    const failedNames: string[] = [];
    let fallbackCount = 0;
    setCutoutBatchProgress({ done: 0, total: pendingFiles.length });
    setNotice({ type: "warn", text: `正在批量抠图：0/${pendingFiles.length}，每完成一张会自动回填到对应位置。` });

    try {
      for (const file of pendingFiles) {
        setCutoutProcessingFileIds((prev) => (prev.includes(file.fileId) ? prev : [...prev, file.fileId]));
        setCutoutFailureMessages((prev) => {
          const next = { ...prev };
          delete next[file.fileId];
          return next;
        });
        try {
          const result = await uploadCutoutForProduct(file);
          if (result.engine === "fallback") fallbackCount += 1;
          setCutoutFiles((prev) => [
            result.cutoutAsset,
            ...prev.filter((item) => !isCutoutForProduct(item, file.fileId)),
          ]);
        } catch (error) {
          failedNames.push(file.originalName);
          setCutoutFailureMessages((prev) => ({
            ...prev,
            [file.fileId]: error instanceof Error ? error.message : "抠图失败，请重试。",
          }));
        } finally {
          setCutoutProcessingFileIds((prev) => prev.filter((id) => id !== file.fileId));
          setCutoutBatchProgress((prev) => (
            prev ? { done: Math.min(prev.done + 1, prev.total), total: prev.total } : prev
          ));
        }
      }

      if (failedNames.length) {
        setNotice({
          type: "warn",
          text: `已完成 ${pendingFiles.length - failedNames.length}/${pendingFiles.length} 张抠图，失败图片：${failedNames.join("、")}。`,
        });
      } else {
        setNotice({
          type: fallbackCount ? "warn" : "ok",
          text: fallbackCount
            ? `批量抠图完成，其中 ${fallbackCount} 张使用了轻量兜底抠图。`
            : `批量抠图完成，${pendingFiles.length} 张结果已回填到对应商品图。`,
        });
      }
    } finally {
      setCutoutBatchProgress(null);
      setCutoutProcessingFileIds([]);
    }
  }

  async function createCutoutFromProduct(file: MainImageFileAsset) {
    if (!file.previewUrl && !file.localPreviewUrl && !file.downloadUrl && !(file.localFile instanceof Blob)) {
      setNotice({ type: "error", text: "原图缺少预览地址，请重新上传后再抠图。" });
      return;
    }
    setCutoutProcessingFileId(file.fileId);
    setCutoutFailureMessages((prev) => {
      const next = { ...prev };
      delete next[file.fileId];
      return next;
    });
    setNotice({ type: "warn", text: "正在抠图，首次加载模型可能需要几十秒。" });
    try {
      const result = await uploadCutoutForProduct(file);
      setCutoutFiles((prev) => [
        result.cutoutAsset,
        ...prev.filter((item) => !isCutoutForProduct(item, file.fileId)),
      ]);
      setCutoutFailureMessages((prev) => {
        const next = { ...prev };
        delete next[file.fileId];
        return next;
      });
      setNotice({
        type: result.engine === "ai" ? "ok" : "warn",
        text: result.engine === "ai"
          ? "AI 抠图完成，透明底图已进入文件中心。"
          : "AI 抠图模型加载失败，已生成轻量兜底抠图；复杂背景建议重新抠图。",
      });
    } catch (error) {
      setCutoutFailureMessages((prev) => ({
        ...prev,
        [file.fileId]: error instanceof Error ? error.message : "抠图失败，请重新尝试。",
      }));
      setNotice({ type: "error", text: error instanceof Error ? error.message : "抠图失败，请重新尝试。" });
    } finally {
      setCutoutProcessingFileId(null);
    }
  }

  function removeCutoutForProduct(file: MainImageFileAsset) {
    setCutoutFiles((prev) => prev.filter((item) => !isCutoutForProduct(item, file.fileId)));
    setCutoutFailureMessages((prev) => {
      const next = { ...prev };
      delete next[file.fileId];
      return next;
    });
    setNotice({ type: "warn", text: "已移除该商品图的抠图参考。" });
  }

  function removeFile(file: MainImageFileAsset) {
    if (file.purpose === "main_image_reference") {
      setReferenceFiles((prev) => prev.filter((item) => item.fileId !== file.fileId));
    }
    if (file.purpose === "main_image_product_original") {
      setProductFiles((prev) => prev.filter((item) => item.fileId !== file.fileId));
      setCutoutFiles((prev) => prev.filter((item) => !isCutoutForProduct(item, file.fileId)));
      setCutoutFailureMessages((prev) => {
        const next = { ...prev };
        delete next[file.fileId];
        return next;
      });
    }
    if (file.purpose === "main_image_product_cutout") {
      setCutoutFiles((prev) => prev.filter((item) => item.fileId !== file.fileId));
    }
    if (file.purpose === "main_image_multiview_reference") {
      setMultiViewFiles((prev) => prev.filter((item) => item.fileId !== file.fileId));
    }
    setNotice({ type: "warn", text: "已从当前页面移除该图片，文件中心记录仍然保留。" });
  }

  return {
    form,
    setForm,
    referenceFiles,
    productFiles,
    cutoutFiles,
    multiViewFiles,
    task,
    multiViewTask,
    agentCampaign,
    agentTasks,
    records,
    activeGenerationRatios,
    notice,
    setNotice,
    busy: false,
    uploadBusy,
    requirementsOptimizing,
    generationBusy,
    agentBusy,
    historyBusy,
    multiViewBusy: multiViewBusy || multiViewTaskIsActive,
    cutoutProcessingFileId,
    cutoutProcessingFileIds,
    cutoutBatchProgress,
    cutoutFailureMessages,
    hasProductSource,
    canGenerate,
    canAutoGenerate,
    taskIsActive,
    multiViewTaskIsActive,
    agentTaskIsActive,
    uploadFiles,
    removeFile,
    createCutoutFromProduct,
    createMissingCutoutsFromProducts,
    createMultiViewReference,
    removeCutoutForProduct,
    generate,
    generateAgentVariant,
    generateAgentCampaign,
    deleteGeneratedAsset,
    deleteGeneratedAssets,
    resetWorkbench,
    optimizeRequirements,
    refreshRecords,
  };
}
