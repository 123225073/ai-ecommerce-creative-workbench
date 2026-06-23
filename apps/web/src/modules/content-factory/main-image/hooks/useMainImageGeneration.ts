import { useEffect, useMemo, useState } from "react";
import {
  createMainImageGeneration,
  createMainImageMultiViewReference,
  getMainImageTask,
  listMainImageRecords,
  optimizeMainImageRequirements,
  uploadMainImageFile,
} from "../api/mainImageApi";
import { apiAssetUrl } from "../../../../shared/api/apiBase";
import type {
  MainImageAspectRatio,
  MainImageFileAsset,
  MainImageFormState,
  MainImageNotice,
  MainImageRecord,
  MainImageTaskSnapshot,
} from "../types";

const defaultForm: MainImageFormState = {
  productTitle: "纯米电器",
  sellingPoints: ["高端大气", "内置大容量", "层级分明"],
  priceText: "150元",
  stylePreset: "爆款卖点型",
  requirements: "商品主体居中放大，背景干净有柔和光感，文字简洁可信，适合京东/天猫主图。",
  outputRatios: ["1:1", "3:4"],
  modelConfigId: "model_cpa_image_default",
};

const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const WORKBENCH_CACHE_KEY = "ai-ecommerce:main-image-workbench:v2";
const WORKBENCH_LOCAL_CACHE_KEY = "ai-ecommerce:main-image-workbench:v3";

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
    input.systemPrompt?.trim() || "你是电商主图设计师，请生成真实可信的商品主图。",
    `商品标题：${input.form.productTitle}`,
    points ? `卖点：\n${points}` : "",
    input.form.priceText ? `价格/活动：${input.form.priceText}` : "",
    `风格：${input.form.stylePreset || "爆款卖点型"}`,
    `设计要求：${input.form.requirements}`,
    `素材使用逻辑：商品主体以${input.cutoutCount ? "抠图商品图" : "商品原图"}为准；参考主图只学习构图、背景、光感和排版，不复制参考图里的商品。`,
    input.multiViewCount ? "已生成多视角融合参考图：用于保持同一商品的多个视角一致。" : "",
    `当前素材数量：商品图 ${input.productCount} 张，抠图 ${input.cutoutCount} 张，参考主图 ${input.referenceCount} 张，融合参考 ${input.multiViewCount} 张。`,
    "硬性要求：保持原商品颜色、外观、结构、材质和比例一致；白色商品不得变黑；不要添加未授权品牌、平台标识、虚假认证或夸大功效。",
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
  cutoutFailureMessages?: Record<string, string>;
};

function sanitizeAssetForCache(asset: MainImageFileAsset): MainImageFileAsset {
  const { localFile: _localFile, localPreviewUrl: _localPreviewUrl, ...rest } = asset;
  const previewUrl = rest.previewUrl?.startsWith("blob:") ? undefined : rest.previewUrl;
  const downloadUrl = rest.downloadUrl?.startsWith("blob:") ? undefined : rest.downloadUrl;
  const cacheSafeAsset = {
    ...rest,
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
      cutoutFailureMessages: cache.cutoutFailureMessages || {},
    };
  } catch {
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

function realFileId(fileId: string) {
  const marker = "_cutout_";
  const index = fileId.indexOf(marker);
  return index >= 0 ? fileId.slice(index + marker.length) : fileId;
}

function assetRealFileId(file: MainImageFileAsset) {
  return realFileId(file.fileId);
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
  const [records, setRecords] = useState<MainImageRecord[]>([]);
  const [notice, setNotice] = useState<MainImageNotice | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [requirementsOptimizing, setRequirementsOptimizing] = useState(false);
  const [generationBusy, setGenerationBusy] = useState(false);
  const [multiViewBusy, setMultiViewBusy] = useState(false);
  const [cutoutProcessingFileId, setCutoutProcessingFileId] = useState<string | null>(null);
  const [cutoutProcessingFileIds, setCutoutProcessingFileIds] = useState<string[]>([]);
  const [cutoutBatchProgress, setCutoutBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [cutoutFailureMessages, setCutoutFailureMessages] = useState<Record<string, string>>(() => initialCache.cutoutFailureMessages || {});
  const taskIsActive = Boolean(task && isActiveTaskStatus(task.status));
  const multiViewTaskIsActive = Boolean(multiViewTask && isActiveTaskStatus(multiViewTask.status));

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
        if (snapshot.status === "succeeded") {
          await refreshRecords();
          if (!cancelled) {
            setNotice({ type: "ok", text: "主图生成完成，结果已自动同步到预览区和历史记录。" });
          }
        }
        if (snapshot.status === "failed" || snapshot.status === "cancelled") {
          await refreshRecords();
          if (!cancelled) {
            setNotice({ type: "error", text: snapshot.errorMessage || "生成任务已结束，但没有成功出图。" });
          }
        }
      } catch (error) {
        if (!cancelled) {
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
      cutoutFailureMessages,
    });
  }, [form, referenceFiles, productFiles, cutoutFiles, multiViewFiles, task, multiViewTask, cutoutFailureMessages]);

  const canGenerate = useMemo(() => {
    return Boolean(
      form.productTitle.trim() &&
      form.sellingPoints.some((point) => point.trim()) &&
      form.requirements.trim() &&
      form.outputRatios.length &&
      (productFiles.length || cutoutFiles.length)
    );
  }, [form, productFiles.length, cutoutFiles.length]);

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
          const result = await uploadMainImageFile({
            file,
            purpose,
            tenantId: "default",
            createdBy: "local-user",
          });
          return {
            ...result.asset,
            localPreviewUrl,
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

  async function generate(outputRatios: MainImageAspectRatio[] = form.outputRatios, systemPrompt?: string) {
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
    try {
      const created = await createMainImageGeneration({
        tenantId: "default",
        createdBy: "local-user",
        productTitle: form.productTitle,
        sellingPoints: form.sellingPoints.filter(Boolean),
        priceText: form.priceText,
        stylePreset: form.stylePreset,
        requirements: form.requirements,
        outputRatios,
        referenceFileIds: [...referenceFiles, ...multiViewFiles].map(assetRealFileId),
        productFileIds: cutoutFiles.length ? [] : productFiles.map(assetRealFileId),
        cutoutFileIds: cutoutFiles.map(assetRealFileId),
        modelConfigId: form.modelConfigId || undefined,
        systemPrompt,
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
      setNotice({ type: "error", text: err instanceof Error ? err.message : "生成失败。" });
    } finally {
      setGenerationBusy(false);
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
    return {
      engine: result.engine,
      cutoutAsset: {
        ...uploaded.asset,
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
      const cutoutAsset = {
        ...uploaded.asset,
        sourceProductFileId: file.fileId,
      };
      setCutoutFiles((prev) => [
        cutoutAsset,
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
    records,
    notice,
    setNotice,
    busy: false,
    uploadBusy,
    requirementsOptimizing,
    generationBusy,
    multiViewBusy: multiViewBusy || multiViewTaskIsActive,
    cutoutProcessingFileId,
    cutoutProcessingFileIds,
    cutoutBatchProgress,
    cutoutFailureMessages,
    canGenerate,
    taskIsActive,
    multiViewTaskIsActive,
    uploadFiles,
    removeFile,
    createCutoutFromProduct,
    createMissingCutoutsFromProducts,
    createMultiViewReference,
    removeCutoutForProduct,
    generate,
    optimizeRequirements,
    refreshRecords,
  };
}
