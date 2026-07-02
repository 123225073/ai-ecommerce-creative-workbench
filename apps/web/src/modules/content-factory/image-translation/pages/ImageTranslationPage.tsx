import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  CircleAlert,
  CircleCheck,
  Download,
  Eye,
  EyeOff,
  FileImage,
  Languages,
  ListChecks,
  LoaderCircle,
  PencilLine,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { apiAssetUrl } from "../../../../shared/api/apiBase";
import { ImageLightbox, type ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import {
  buildActiveTaskSignature,
  clearModuleState,
  isActiveWorkbenchTaskStatus,
  readModuleState,
  writeModuleState,
} from "../../../../shared/workbench/moduleStateCache";
import {
  createAiRedrawTask,
  createDesignAnalysisTask,
  createImageTranslationProject,
  createOcrTask,
  createTranslationTask,
  getImageTranslationProject,
  updateImageTranslationRegion,
  uploadImageTranslationFile,
} from "../api/imageTranslationApi";
import type { ImageTranslationProjectDetail, ImageTranslationRegion, ImageTranslationTask } from "../types";
import "../styles.css";

const targetLanguageOptions = [
  { value: "en", label: "英文" },
  { value: "ja", label: "日文" },
  { value: "ko", label: "韩文" },
  { value: "de", label: "德文" },
  { value: "fr", label: "法文" },
];

type StepTone = "idle" | "active" | "done" | "failed";

type WorkflowStep = {
  index: string;
  title: string;
  description: string;
  status: string;
  tone: StepTone;
  summary?: string;
};

const IMAGE_TRANSLATION_CACHE_KEY = "ai-ecommerce:content-factory:image-translation:v1";

type ImageTranslationWorkbenchCache = {
  projectId?: string;
  sourcePreview?: string;
  sourceName?: string;
  targetLanguage?: string;
  selectedRegionId?: string;
  statusText?: string;
};

type DialogType = "ocr" | "review" | "prompt" | "error" | null;

function taskText(status?: string) {
  if (!status) return "未开始";
  if (status === "pending") return "排队中";
  if (status === "running") return "处理中";
  if (status === "succeeded") return "已完成";
  if (status === "failed") return "失败";
  return status;
}

function taskTypeText(type?: string) {
  if (type === "ocr") return "理解文字";
  if (type === "translate") return "翻译与校对";
  if (type === "design_analysis") return "理解原图设计";
  if (type === "ai_redraw") return "生成最终图";
  return "任务";
}

function latestTaskOfType(tasks: ImageTranslationTask[] = [], type: ImageTranslationTask["type"]) {
  return [...tasks].reverse().find((task) => task.type === type);
}

function taskStatus(task: ImageTranslationTask | undefined, idleText: string, doneText = "已完成") {
  if (!task) return idleText;
  if (task.status === "succeeded") return doneText;
  if (task.status === "running" || task.status === "pending") return `${taskText(task.status)} / ${task.progress}%`;
  return taskText(task.status);
}

function stepTone(task: ImageTranslationTask | undefined, hasResult = false): StepTone {
  if (hasResult) return "done";
  if (!task) return "idle";
  if (task.status === "failed") return "failed";
  if (task.status === "running" || task.status === "pending") return "active";
  if (task.status === "succeeded") return "done";
  return "idle";
}

function stepIcon(tone: StepTone) {
  if (tone === "done") return <CircleCheck size={18} />;
  if (tone === "failed") return <CircleAlert size={18} />;
  if (tone === "active") return <LoaderCircle className="it-spin" size={18} />;
  return <Circle size={18} />;
}

function shortText(value: string, maxLength = 44) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}...`;
}

function taskSummary(task?: ImageTranslationTask) {
  return task?.errorMessage || task?.outputSummary || task?.inputSummary || "";
}

function isUsefulTranslatedText(text?: string) {
  const value = String(text || "").trim();
  return Boolean(value) && !/^\[[^\]]+\s+draft\]/i.test(value);
}

function missingTranslationRegions(regions: ImageTranslationRegion[] = []) {
  return regions.filter((region) => region.enabled && !isUsefulTranslatedText(region.translatedText));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readableText(value: unknown, fallback = "暂无") {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return fallback;
  }
}

function latestFailedTask(tasks: ImageTranslationTask[] = []) {
  return [...tasks].reverse().find((task) => task.status === "failed");
}

function designAnalysisFromDetail(detail: ImageTranslationProjectDetail | null) {
  const designTask = latestTaskOfType(detail?.tasks, "design_analysis");
  const redrawTask = latestTaskOfType(detail?.tasks, "ai_redraw");
  const output = detail?.outputs.length ? detail.outputs[detail.outputs.length - 1] : undefined;
  return asRecord(
    asRecord(designTask?.metadata).designAnalysis
    || asRecord(redrawTask?.metadata).designAnalysis
    || asRecord(output?.renderSettings).designAnalysis,
  );
}

function promptFromDetail(detail: ImageTranslationProjectDetail | null) {
  const redrawTask = latestTaskOfType(detail?.tasks, "ai_redraw");
  const output = detail?.outputs.length ? detail.outputs[detail.outputs.length - 1] : undefined;
  return readableText(asRecord(output?.renderSettings).prompt || asRecord(redrawTask?.metadata).prompt, "");
}

export default function ImageTranslationPage() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [initialCache] = useState(() => readModuleState<ImageTranslationWorkbenchCache>(IMAGE_TRANSLATION_CACHE_KEY, {}));
  const [cacheReady, setCacheReady] = useState(!initialCache.projectId);
  const [sourcePreview, setSourcePreview] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [detail, setDetail] = useState<ImageTranslationProjectDetail | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState("");
  const [statusText, setStatusText] = useState("上传图片后点击一次，系统会按步骤生成最终翻译图。");
  const [busyAction, setBusyAction] = useState("");
  const [activeDialog, setActiveDialog] = useState<DialogType>(null);
  const [lightbox, setLightbox] = useState<ImageLightboxItem | null>(null);
  const [imageBox, setImageBox] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [showRegionOverlay, setShowRegionOverlay] = useState(true);

  const regions = detail?.regions || [];
  const enabledRegions = useMemo(() => regions.filter((region) => region.enabled), [regions]);
  const translatedRegionCount = enabledRegions.filter((region) => isUsefulTranslatedText(region.translatedText)).length;
  const missingTranslationCount = enabledRegions.filter((region) => !isUsefulTranslatedText(region.translatedText)).length;
  const translationComplete = enabledRegions.length > 0 && translatedRegionCount === enabledRegions.length;
  const selectedRegion = useMemo(
    () => regions.find((region) => region.id === selectedRegionId) || regions[0],
    [regions, selectedRegionId],
  );
  const latestOutput = detail?.outputs.length ? detail.outputs[detail.outputs.length - 1] : undefined;
  const latestTask = detail?.tasks.length ? detail.tasks[detail.tasks.length - 1] : undefined;
  const latestOcrTask = latestTaskOfType(detail?.tasks, "ocr");
  const latestTranslationTask = latestTaskOfType(detail?.tasks, "translate");
  const latestDesignTask = latestTaskOfType(detail?.tasks, "design_analysis");
  const latestRedrawTask = latestTaskOfType(detail?.tasks, "ai_redraw");
  const failedTask = latestFailedTask(detail?.tasks);
  const activeTaskSignature = useMemo(() => buildActiveTaskSignature(detail?.tasks), [detail?.tasks]);
  const outputPreviewUrl = apiAssetUrl(latestOutput?.previewUrl);
  const outputDownloadUrl = apiAssetUrl(latestOutput?.downloadUrl);
  const outputRenderSettings = asRecord(latestOutput?.renderSettings);
  const redrawMetadata = asRecord(latestRedrawTask?.metadata);
  const designMetadata = asRecord(latestDesignTask?.metadata);
  const translationMetadata = asRecord(latestTranslationTask?.metadata);
  const outputFallbackMode = String(outputRenderSettings.fallbackMode || redrawMetadata.fallbackMode || "");
  const isLocalPreviewOutput = outputFallbackMode === "local_timeout_preview";
  const isPromptOnlyRedrawOutput = outputFallbackMode === "prompt_only_redraw_retry";
  const isUltraCompactRedrawOutput = outputFallbackMode === "ultra_compact_prompt_redraw_retry";
  const visualAddedCount = Number(translationMetadata.visualAddedCount || designMetadata.visualAddedCount || 0);
  const visualAuditBlockCount = Number(designMetadata.visualAuditBlockCount || 0);
  const designAnalysis = useMemo(() => designAnalysisFromDetail(detail), [detail]);
  const promptText = useMemo(() => promptFromDetail(detail), [detail]);
  const hasTranslatedText = translatedRegionCount > 0;
  const isGenerating = busyAction === "generate";
  const primaryButtonText = isGenerating ? "正在生成" : outputPreviewUrl ? (isLocalPreviewOutput ? "重新生成高保真图" : "重新生成翻译图") : "生成翻译图";
  const workflowSteps: WorkflowStep[] = [
    {
      index: "01",
      title: "上传原图",
      description: "把源图保存下来，后续所有识别、翻译和重绘都以这张图为参考。",
      status: detail ? "已上传" : "待上传",
      tone: detail ? "done" : "idle",
      summary: sourceName || undefined,
    },
    {
      index: "02",
      title: "理解文字",
      description: "先用 OCR 抓文字和位置，再用 AI 视觉补充大字、装饰字和漏识别内容。",
      status: regions.length ? `${regions.length} 个文字块` : taskStatus(latestOcrTask, "待处理"),
      tone: stepTone(latestOcrTask, regions.length > 0),
      summary: visualAddedCount
        ? `OCR 后 AI 视觉又补入 ${visualAddedCount} 个漏识别文字块`
        : visualAuditBlockCount
          ? `AI 视觉检查到 ${visualAuditBlockCount} 个候选文字块，已和 OCR 去重`
          : taskSummary(latestOcrTask),
    },
    {
      index: "03",
      title: "翻译与校对",
      description: "先生成短译文，可在校对弹窗人工改；开启“参与最终重绘”的文字会作为下一次重绘的文字约束。",
      status: hasTranslatedText ? `${translatedRegionCount}/${enabledRegions.length || regions.length} 条译文` : taskStatus(latestTranslationTask, "待翻译"),
      tone: latestTranslationTask?.status === "failed" ? "failed" : translationComplete ? "done" : hasTranslatedText ? "active" : stepTone(latestTranslationTask),
      summary: taskSummary(latestTranslationTask),
    },
    {
      index: "04",
      title: "理解原图设计",
      description: "这是生成链路里的自动步骤，用来反推原图风格、层级和布局。",
      status: taskStatus(latestDesignTask, "生成时自动执行"),
      tone: stepTone(latestDesignTask),
      summary: taskSummary(latestDesignTask),
    },
    {
      index: "05",
      title: isLocalPreviewOutput ? "生成高保真图" : "生成最终图",
      description: "图片模型按源图风格、校对译文和设计分析重绘一张新图。",
      status: outputPreviewUrl ? (isLocalPreviewOutput ? "预览兜底" : (isPromptOnlyRedrawOutput || isUltraCompactRedrawOutput) ? "兜底重绘" : "已生成") : missingTranslationCount ? "待补齐译文" : taskStatus(latestRedrawTask, "待生成"),
      tone: outputPreviewUrl ? (isLocalPreviewOutput ? "active" : "done") : missingTranslationCount ? "idle" : stepTone(latestRedrawTask),
      summary: isLocalPreviewOutput
        ? "图片模型连续超时，当前只是校对预览图，请重新生成高保真图。"
        : isPromptOnlyRedrawOutput ? "带原图参考的重绘超时，已改用纯提示词让图片模型生成。"
        : isUltraCompactRedrawOutput ? "复杂提示词连续超时，已用超短提示词生成可用 AI 重绘图。"
        : missingTranslationCount ? `仍有 ${missingTranslationCount} 个文字块缺译文` : taskSummary(latestRedrawTask),
    },
  ];

  useEffect(() => {
    if (!selectedRegionId && regions.length) {
      setSelectedRegionId(regions[0].id);
    }
  }, [regions, selectedRegionId]);

  useEffect(() => {
    let cancelled = false;
    if (initialCache.sourcePreview) setSourcePreview(initialCache.sourcePreview);
    if (initialCache.sourceName) setSourceName(initialCache.sourceName);
    if (initialCache.targetLanguage) setTargetLanguage(initialCache.targetLanguage);
    if (initialCache.selectedRegionId) setSelectedRegionId(initialCache.selectedRegionId);
    if (initialCache.statusText) setStatusText(initialCache.statusText);

    if (initialCache.projectId) {
      setStatusText("已恢复上次图片翻译任务，正在同步最新进度。");
      void getImageTranslationProject(initialCache.projectId).then((next) => {
        if (cancelled) return;
        setDetail(next);
        setTargetLanguage(next.project.targetLanguage || initialCache.targetLanguage || "en");
        if (!initialCache.selectedRegionId && next.regions.length) setSelectedRegionId(next.regions[0].id);
        if (!next.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setStatusText(initialCache.statusText || "上次图片翻译任务已恢复。");
        }
        setCacheReady(true);
      }).catch(() => {
        if (cancelled) return;
        clearModuleState(IMAGE_TRANSLATION_CACHE_KEY);
        setDetail(null);
        setStatusText("上次图片翻译任务已过期，请重新上传图片后生成。");
        setCacheReady(true);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [initialCache]);

  useEffect(() => {
    const projectId = detail?.project.id;
    if (!projectId || !activeTaskSignature) return undefined;
    const activeProjectId = projectId;

    let cancelled = false;
    async function syncActiveProject() {
      try {
        const next = await getImageTranslationProject(activeProjectId);
        if (cancelled) return;
        setDetail(next);
        if (!next.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status)) && next.outputs.length) {
          setStatusText("最终翻译图已生成，任务状态已自动恢复。");
        }
      } catch {
        if (!cancelled) setStatusText("任务状态同步失败，请稍后重新进入页面查看。");
      }
    }

    void syncActiveProject();
    const timer = window.setInterval(syncActiveProject, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [detail?.project.id, activeTaskSignature]);

  useEffect(() => {
    if (!cacheReady) return;
    const safePreview = sourcePreview && !sourcePreview.startsWith("blob:") ? sourcePreview : undefined;
    if (!detail?.project.id && !safePreview && !sourceName) return;
    writeModuleState<ImageTranslationWorkbenchCache>(IMAGE_TRANSLATION_CACHE_KEY, {
      projectId: detail?.project.id,
      sourcePreview: safePreview,
      sourceName,
      targetLanguage,
      selectedRegionId,
      statusText,
    });
  }, [cacheReady, detail?.project.id, sourcePreview, sourceName, targetLanguage, selectedRegionId, statusText]);

  const syncImageBox = useCallback(() => {
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image || !image.complete) return;
    const stageRect = stage.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    setImageBox({
      left: imageRect.left - stageRect.left,
      top: imageRect.top - stageRect.top,
      width: imageRect.width,
      height: imageRect.height,
    });
  }, []);

  const openSourceLightbox = useCallback(() => {
    if (!sourcePreview) return;
    setLightbox({ src: sourcePreview, alt: sourceName || "源图片", title: sourceName || "源图片" });
  }, [sourceName, sourcePreview]);

  useEffect(() => {
    syncImageBox();
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!stage || !image) return undefined;
    const observer = new ResizeObserver(() => syncImageBox());
    observer.observe(stage);
    observer.observe(image);
    window.addEventListener("resize", syncImageBox);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncImageBox);
    };
  }, [sourcePreview, outputPreviewUrl, syncImageBox]);

  async function refreshProject(projectId = detail?.project.id, attempts = 1, intervalMs = 750) {
    if (!projectId) return null;
    let latest: ImageTranslationProjectDetail | null = null;
    for (let index = 0; index < attempts; index += 1) {
      const next = await getImageTranslationProject(projectId);
      latest = next;
      setDetail(next);
      if (!next.tasks.some((task) => task.status === "pending" || task.status === "running")) return next;
      await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
    }
    return latest;
  }

  async function handleUpload(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatusText("请上传 jpg、jpeg 或 png 图片。");
      return;
    }
    setBusyAction("upload");
    try {
      const preview = URL.createObjectURL(file);
      setSourcePreview(preview);
      setSourceName(file.name);
      setDetail(null);
      setSelectedRegionId("");
      setShowRegionOverlay(true);
      const uploaded = await uploadImageTranslationFile(file);
      const savedPreview = apiAssetUrl(uploaded.previewUrl);
      if (savedPreview) setSourcePreview(savedPreview);
      const project = await createImageTranslationProject({
        sourceFileId: uploaded.id,
        targetLanguage,
        preserveLayout: true,
      });
      const next = await getImageTranslationProject(project.id);
      setDetail(next);
      setStatusText("图片已上传。点击“生成翻译图”，系统会先理解文字和排版，再输出最终图。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "上传失败，请重试。");
    } finally {
      setBusyAction("");
    }
  }

  async function runGenerate() {
    if (!detail) return;
    setBusyAction("generate");
    try {
      let current = detail;
      if (!current.regions.length) {
        await createOcrTask(current.project.id);
        setStatusText("步骤 2/5：正在理解图片文字和位置。");
        current = await refreshProject(current.project.id, 180, 1000) || current;
      }
      if (!Object.keys(designAnalysisFromDetail(current)).length) {
        await createDesignAnalysisTask(current.project.id);
        setStatusText("步骤 2/5：正在结合 OCR 和 AI 视觉补充大字、装饰字和完整排版。");
        current = await refreshProject(current.project.id, 180, 1000) || current;
      }
      if (missingTranslationRegions(current.regions).length) {
        await createTranslationTask(current.project.id);
        setStatusText("步骤 3/5：正在生成适合图片排版的短译文。");
        current = await refreshProject(current.project.id, 160, 1000) || current;
      }
      if (!current.regions.some((region) => region.enabled)) {
        setStatusText("没有可强制参与重绘的文字块。请重新上传更清晰的图片，或等待后续标注重绘功能处理特殊海报。");
        return;
      }
      const missingRegions = missingTranslationRegions(current.regions);
      if (missingRegions.length) {
        const failedTranslationTask = [...current.tasks].reverse().find((task) => task.type === "translate" && task.status === "failed");
        setStatusText(
          failedTranslationTask?.errorMessage
          || `仍有 ${missingRegions.length} 个文字块缺少译文，请先打开译文校对，补齐并保存后再重新生成翻译图。`,
        );
        setActiveDialog("review");
        return;
      }
      const redrawTask = await createAiRedrawTask(current.project.id);
      setStatusText("步骤 4-5/5：正在理解原图设计，并按原图风格生成最终翻译图。");
      const latest = await refreshProject(current.project.id, 360, 1500);
      const failedTask = [...(latest?.tasks || [])]
        .reverse()
        .find((task) => task.status === "failed" && (task.id === redrawTask.id || task.type === "ai_redraw"));
      if (failedTask) {
        setStatusText(`${taskTypeText(failedTask.type)}失败：${failedTask.errorMessage || "请检查模型配置后重试。"}`);
        setActiveDialog("error");
        return;
      }
      const latestOutputItem = latest?.outputs.length ? latest.outputs[latest.outputs.length - 1] : undefined;
      const latestMode = String(latestOutputItem?.renderSettings?.mode || "");
      const latestFallbackMode = String(latestOutputItem?.renderSettings?.fallbackMode || "");
      setStatusText(
        latestFallbackMode === "local_timeout_preview"
          ? "图片模型连续超时，已生成翻译预览图；这不是高保真重绘，请稍后重新生成高保真图。"
          : latestMode === "ai_redraw" ? "最终翻译图已生成，已在中间大图区域展示。" : "生成任务已创建，请稍后刷新。",
      );
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "生成翻译图失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function saveRegion(region: ImageTranslationRegion) {
    if (!detail) return;
    setBusyAction("region");
    try {
      const updated = await updateImageTranslationRegion(detail.project.id, region);
      setDetail({
        ...detail,
        regions: detail.regions.map((item) => item.id === updated.id ? updated : item),
      });
      setStatusText(updated.enabled ? "校对内容已保存，会作为下一次高保真重绘的文字约束。" : "校对内容已保存，该文字块将仅作识别参考。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "保存文字区域失败。");
    } finally {
      setBusyAction("");
    }
  }

  function resetCurrentPage() {
    const confirmed = window.confirm("确认重置图片翻译当前页面吗？这会清除本页缓存和当前输入，不会删除文件中心或后端历史任务。");
    if (!confirmed) return;
    clearModuleState(IMAGE_TRANSLATION_CACHE_KEY);
    setCacheReady(true);
    setSourcePreview("");
    setSourceName("");
    setTargetLanguage("en");
    setDetail(null);
    setSelectedRegionId("");
    setStatusText("已重置图片翻译页面，可上传下一张图片。");
    setBusyAction("");
    setActiveDialog(null);
    setLightbox(null);
    setImageBox({ left: 0, top: 0, width: 0, height: 0 });
    setShowRegionOverlay(true);
  }

  return (
    <div className="it-page">
      <header className="it-header">
        <div>
          <span>内容工厂 / AI-007</span>
          <h1>图片翻译</h1>
          <p>一条路径完成：上传、理解文字、翻译校对、理解原图设计、生成最终翻译图。</p>
        </div>
        <div className="it-header__status">
          <div>
            <strong>{taskText(latestTask?.status)}</strong>
            <span>{statusText}</span>
          </div>
          {failedTask ? (
            <button onClick={() => setActiveDialog("error")} type="button">查看错误</button>
          ) : null}
          <button onClick={resetCurrentPage} type="button">
            <RefreshCw size={15} />
            重置本页
          </button>
        </div>
      </header>

      <main className="it-workbench">
        <aside className="it-panel it-panel--left">
          <section className="it-section">
            <div className="it-section__head">
              <FileImage size={18} />
              <strong>源图片</strong>
            </div>
            <label className="it-upload">
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                onChange={(event) => void handleUpload(event.target.files?.[0])}
              />
              <span>{busyAction === "upload" ? "上传中" : "上传图片"}</span>
              <small>{sourceName || "支持 jpg、jpeg、png"}</small>
            </label>
            <label className="it-field">
              目标语言
              <select value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value)}>
                {targetLanguageOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <button className="it-main-action" disabled={!detail || isGenerating} onClick={() => void runGenerate()} type="button">
              {isGenerating ? <LoaderCircle className="it-spin" size={16} /> : <Sparkles size={16} />}
              {primaryButtonText}
            </button>
          </section>

          <section className="it-section">
            <div className="it-section__head">
              <ListChecks size={18} />
              <strong>执行路径</strong>
            </div>
            <div className="it-step-tools">
              <button disabled={!regions.length} onClick={() => setActiveDialog("ocr")} type="button">识别结果</button>
              <button disabled={!regions.length} onClick={() => setActiveDialog("review")} type="button">译文校对</button>
              <button disabled={!Object.keys(designAnalysis).length && !promptText} onClick={() => setActiveDialog("prompt")} type="button">设计提示词</button>
            </div>
            <div className="it-step-list">
              {workflowSteps.map((step) => (
                <article className={`it-step it-step--${step.tone}`} key={step.index}>
                  <span className="it-step__icon">{stepIcon(step.tone)}</span>
                  <div>
                    <div className="it-step__title">
                      <strong>{step.index} {step.title}</strong>
                      <small>{step.status}</small>
                    </div>
                    <p>{step.description}</p>
                    {step.summary ? <em>{step.summary}</em> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </aside>

        <section className="it-panel it-panel--center">
          <div className="it-preview-head">
            <div>
              <strong>{outputPreviewUrl ? (isLocalPreviewOutput ? "原图与翻译预览" : "原图与最终输出") : "原图与文字理解"}</strong>
              <small>
                {outputPreviewUrl
                  ? isLocalPreviewOutput
                    ? "右侧是模型超时后的校对预览图，不是高保真重绘成品。"
                    : "右侧就是最终翻译图，可放大查看或下载。"
                  : "点击原图上的文字框，可在右侧校对译文。"}
              </small>
            </div>
            <div className="it-preview-actions">
              {sourcePreview ? (
                <button onClick={openSourceLightbox} type="button">
                  <Eye size={16} />
                  放大原图
                </button>
              ) : null}
              {regions.length ? (
                <button aria-pressed={showRegionOverlay} onClick={() => setShowRegionOverlay((value) => !value)} type="button">
                  {showRegionOverlay ? <EyeOff size={16} /> : <Eye size={16} />}
                  {showRegionOverlay ? "隐藏识别文字" : "显示识别文字"}
                </button>
              ) : null}
              {outputPreviewUrl ? (
                <button onClick={() => setLightbox({ src: outputPreviewUrl, alt: isLocalPreviewOutput ? "翻译预览图" : "最终翻译图", title: isLocalPreviewOutput ? "翻译预览图" : "最终翻译图", downloadUrl: outputDownloadUrl })} type="button">
                  <Eye size={16} />
                  {isLocalPreviewOutput ? "放大预览" : "放大译图"}
                </button>
              ) : null}
            </div>
          </div>

          <div className={`it-compare-grid ${outputPreviewUrl ? "" : "it-compare-grid--single"}`}>
            <section className="it-visual-pane">
              <div className="it-pane-head">
                <div>
                  <strong>原图校对</strong>
                  <small>文字框用于定位和校对，可隐藏后放大原图对比。</small>
                </div>
              </div>
              <div className="it-image-stage" ref={stageRef}>
                {sourcePreview ? (
                  <img
                    ref={imageRef}
                    src={sourcePreview}
                    alt={sourceName || "源图片"}
                    onClick={openSourceLightbox}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openSourceLightbox();
                      }
                    }}
                    onLoad={syncImageBox}
                    role="button"
                    tabIndex={0}
                  />
                ) : (
                  <div className="it-empty-stage">
                    <FileImage size={40} />
                    <span>上传图片后生成翻译图</span>
                  </div>
                )}
                {showRegionOverlay && sourcePreview && imageBox.width > 0 && imageBox.height > 0 ? (
                  <div
                    className="it-region-layer"
                    style={{
                      left: imageBox.left,
                      top: imageBox.top,
                      width: imageBox.width,
                      height: imageBox.height,
                    }}
                  >
                    {regions.map((region) => (
                      <button
                        className={`it-region-box ${region.id === selectedRegion?.id ? "active" : ""} ${region.enabled ? "" : "disabled"}`}
                        key={region.id}
                        style={{
                          left: `${region.x}%`,
                          top: `${region.y}%`,
                          width: `${region.width}%`,
                          height: `${region.height}%`,
                        }}
                        onClick={() => {
                          setSelectedRegionId(region.id);
                          setActiveDialog("review");
                        }}
                        type="button"
                        title={region.translatedText || region.sourceText}
                      >
                        {region.translatedText || region.sourceText}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>

            {outputPreviewUrl ? (
              <section className="it-visual-pane it-visual-pane--output">
                <div className="it-pane-head">
                  <div>
                    <strong>{isLocalPreviewOutput ? "翻译预览图" : "最终翻译图"}</strong>
                    <small>{isLocalPreviewOutput ? "图片模型超时后的校对预览，不代表高保真重绘完成。" : "这张是当前可下载的最终输出。"}</small>
                  </div>
                  <a href={outputDownloadUrl} download>
                    <Download size={16} />
                    下载
                  </a>
                </div>
                {isLocalPreviewOutput ? (
                  <p className="it-output-warning">
                    图片模型连续超时，系统先生成了可校对的翻译预览图。需要真正重绘，请点击左侧“重新生成高保真图”。
                  </p>
                ) : null}
                <button
                  className="it-output-stage"
                  type="button"
                  onClick={() => setLightbox({ src: outputPreviewUrl, alt: isLocalPreviewOutput ? "翻译预览图" : "最终翻译图", title: isLocalPreviewOutput ? "翻译预览图" : "最终翻译图", downloadUrl: outputDownloadUrl })}
                >
                  <img src={outputPreviewUrl} alt={isLocalPreviewOutput ? "翻译预览图" : "最终翻译图"} />
                </button>
              </section>
            ) : null}
          </div>
        </section>

        <aside className="it-panel it-panel--right">
          <section className="it-section it-section--review it-section--inspector">
            <div className="it-section__head it-section__head--split">
              <div>
                <Languages size={18} />
                <strong>检查中心</strong>
              </div>
              <small>{translatedRegionCount}/{enabledRegions.length || regions.length} 条译文</small>
            </div>
            <p className="it-review-note">
              识别结果、译文校对和最终生图提示词都集中在弹窗里查看，避免右侧信息过长导致页面滚动。
            </p>

            <div className="it-inspector-grid">
              <button disabled={!regions.length} onClick={() => setActiveDialog("ocr")} type="button">
                <strong>{regions.length || 0}</strong>
                <span>查看识别文字</span>
              </button>
              <button disabled={!regions.length} onClick={() => setActiveDialog("review")} type="button">
                <strong>{missingTranslationCount}</strong>
                <span>校对缺失译文</span>
              </button>
              <button disabled={!Object.keys(designAnalysis).length && !promptText} onClick={() => setActiveDialog("prompt")} type="button">
                <strong>{promptText ? "已生成" : "待生成"}</strong>
                <span>查看生图提示词</span>
              </button>
              <button disabled={!failedTask} onClick={() => setActiveDialog("error")} type="button">
                <strong>{failedTask ? "需处理" : "正常"}</strong>
                <span>错误详情</span>
              </button>
            </div>

            <div className="it-next-action">
              <strong>下一步建议</strong>
              <span>
                {failedTask
                  ? "先查看错误详情，确认是译文缺失、设计分析失败，还是图片模型超时。"
                  : missingTranslationCount
                    ? "打开译文校对，补齐空白译文后再生成。"
                    : outputPreviewUrl
                      ? isLocalPreviewOutput
                        ? "当前只是翻译预览图，请稍后点击重新生成高保真图。"
                        : "放大最终图核对文字，后续可接入图片标注重绘。"
                      : "点击生成翻译图，系统会自动完成识别、翻译、设计理解和重绘。"}
              </span>
            </div>
          </section>
        </aside>
      </main>

      <InformationDialog
        activeDialog={activeDialog}
        busyAction={busyAction}
        detail={detail}
        designAnalysis={designAnalysis}
        failedTask={failedTask}
        promptText={promptText}
        selectedRegion={selectedRegion}
        selectedRegionId={selectedRegionId}
        setActiveDialog={setActiveDialog}
        setSelectedRegionId={setSelectedRegionId}
        onSaveRegion={(region) => void saveRegion(region)}
      />
      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

function InformationDialog({
  activeDialog,
  busyAction,
  detail,
  designAnalysis,
  failedTask,
  promptText,
  selectedRegion,
  selectedRegionId,
  setActiveDialog,
  setSelectedRegionId,
  onSaveRegion,
}: {
  activeDialog: DialogType;
  busyAction: string;
  detail: ImageTranslationProjectDetail | null;
  designAnalysis: Record<string, unknown>;
  failedTask?: ImageTranslationTask;
  promptText: string;
  selectedRegion?: ImageTranslationRegion;
  selectedRegionId: string;
  setActiveDialog: (dialog: DialogType) => void;
  setSelectedRegionId: (id: string) => void;
  onSaveRegion: (region: ImageTranslationRegion) => void;
}) {
  if (!activeDialog) return null;
  const regions = detail?.regions || [];
  const enabledCount = regions.filter((region) => region.enabled).length;
  const translatedCount = regions.filter((region) => region.enabled && isUsefulTranslatedText(region.translatedText)).length;
  const dialogTitle = activeDialog === "ocr"
    ? "文字识别结果"
    : activeDialog === "review"
      ? "译文校对"
      : activeDialog === "prompt"
        ? "设计理解与生图提示词"
        : "错误详情";

  return (
    <div className="it-dialog-backdrop" role="presentation">
      <section className={`it-dialog it-dialog--${activeDialog}`} role="dialog" aria-modal="true" aria-label={dialogTitle}>
        <header className="it-dialog__head">
          <div>
            <strong>{dialogTitle}</strong>
            <span>
              {activeDialog === "review"
                ? `${translatedCount}/${enabledCount || regions.length} 条译文已就绪`
                : activeDialog === "ocr"
                  ? `${regions.length} 个文字块`
                  : activeDialog === "prompt"
                    ? "用于最终高保真重绘"
                    : taskTypeText(failedTask?.type)}
            </span>
          </div>
          <button onClick={() => setActiveDialog(null)} type="button">关闭</button>
        </header>

        {activeDialog === "ocr" ? (
          <div className="it-dialog__body it-ocr-grid">
            {regions.length ? regions.map((region, index) => (
              <article className="it-ocr-card" key={region.id}>
                <strong>{index + 1}. {region.sourceText || "未识别文字"}</strong>
                <span>位置 {region.x.toFixed(1)}%, {region.y.toFixed(1)}% · 置信度 {Math.round((region.confidence || 0) * 100)}%</span>
                <small>{region.enabled ? "参与重绘" : "仅作识别参考"}</small>
              </article>
            )) : <p className="it-muted">还没有识别结果。点击“生成翻译图”后会先完成文字识别。</p>}
          </div>
        ) : null}

        {activeDialog === "review" ? (
          <div className="it-dialog__body it-review-dialog-grid">
            <div className="it-region-list it-region-list--dialog" aria-label="文字区域列表">
              {regions.map((region, index) => (
                <button
                  className={`it-region-item ${region.id === selectedRegionId ? "active" : ""}`}
                  key={region.id}
                  onClick={() => setSelectedRegionId(region.id)}
                  type="button"
                >
                  <span>{index + 1}</span>
                  <strong>{shortText(region.translatedText || region.sourceText || "未识别文字")}</strong>
                  <small>{region.enabled ? (isUsefulTranslatedText(region.translatedText) ? "已就绪" : "缺译文") : "仅参考"}</small>
                </button>
              ))}
            </div>
            {selectedRegion ? (
              <RegionEditor region={selectedRegion} onSave={onSaveRegion} disabled={busyAction === "region"} />
            ) : (
              <p className="it-muted">请选择一个文字块。</p>
            )}
          </div>
        ) : null}

        {activeDialog === "prompt" ? (
          <div className="it-dialog__body it-prompt-layout">
            <div className="it-prompt-summary">
              <PromptField label="视觉风格" value={designAnalysis.visualStyle} />
              <PromptField label="版式结构" value={designAnalysis.layout} />
              <PromptField label="字体层级" value={designAnalysis.typography} />
              <PromptField label="排版调整建议" value={designAnalysis.layoutAdaptationAdvice} />
            </div>
            <label className="it-prompt-box">
              完整生图提示词
              <textarea readOnly value={promptText || "最终生成前暂无生图提示词。"} />
            </label>
          </div>
        ) : null}

        {activeDialog === "error" ? (
          <div className="it-dialog__body it-error-layout">
            <div className="it-error-card">
              <strong>{failedTask ? `${taskTypeText(failedTask.type)}失败` : "暂无错误"}</strong>
              <p>{failedTask?.errorMessage || "当前没有失败任务。"}</p>
            </div>
            {promptText ? (
              <label className="it-prompt-box">
                本次已生成的生图提示词
                <textarea readOnly value={promptText} />
              </label>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function PromptField({ label, value }: { label: string; value: unknown }) {
  return (
    <article className="it-prompt-field">
      <strong>{label}</strong>
      <p>{readableText(value)}</p>
    </article>
  );
}

function RegionEditor({
  region,
  disabled,
  onSave,
}: {
  region: ImageTranslationRegion;
  disabled: boolean;
  onSave: (region: ImageTranslationRegion) => void;
}) {
  const [draft, setDraft] = useState(region);
  const riskNotes = draft.riskNotes || [];

  useEffect(() => {
    setDraft(region);
  }, [region]);

  return (
    <div className="it-region-editor">
      <div className="it-editor-title">
        <PencilLine size={16} />
        <strong>当前文字块</strong>
      </div>
      <label>
        识别原文
        <textarea value={draft.sourceText} onChange={(event) => setDraft({ ...draft, sourceText: event.target.value })} rows={3} />
      </label>
      <label>
        译文
        <textarea value={draft.translatedText} onChange={(event) => setDraft({ ...draft, translatedText: event.target.value })} rows={3} />
      </label>
      <label className="it-toggle-row">
        <input checked={draft.enabled} type="checkbox" onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
        <span>
          参与最终重绘
          <small>关闭后只作为识别参考，不强制要求图片模型替换该文字。</small>
        </span>
      </label>
      <details className="it-advanced-region">
        <summary>位置参考</summary>
        <div className="it-field-grid">
          <label>
            X
            <input type="number" value={draft.x} onChange={(event) => setDraft({ ...draft, x: Number(event.target.value) })} />
          </label>
          <label>
            Y
            <input type="number" value={draft.y} onChange={(event) => setDraft({ ...draft, y: Number(event.target.value) })} />
          </label>
          <label>
            宽
            <input type="number" value={draft.width} onChange={(event) => setDraft({ ...draft, width: Number(event.target.value) })} />
          </label>
          <label>
            高
            <input type="number" value={draft.height} onChange={(event) => setDraft({ ...draft, height: Number(event.target.value) })} />
          </label>
          <label>
            字号
            <input type="number" value={draft.fontSize} onChange={(event) => setDraft({ ...draft, fontSize: Number(event.target.value) })} />
          </label>
          <label>
            颜色
            <input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
          </label>
          <label>
            对齐
            <select value={draft.align} onChange={(event) => setDraft({ ...draft, align: event.target.value as ImageTranslationRegion["align"] })}>
              <option value="left">左对齐</option>
              <option value="center">居中</option>
              <option value="right">右对齐</option>
            </select>
          </label>
        </div>
      </details>
      {riskNotes.length ? (
        <div className="it-risk">
          {riskNotes.map((note) => <span key={note}>{note}</span>)}
        </div>
      ) : null}
      <button className="it-primary" disabled={disabled} onClick={() => onSave(draft)} type="button">
        {disabled ? "保存中" : "保存校对结果"}
      </button>
    </div>
  );
}
