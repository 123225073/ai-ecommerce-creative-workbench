import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileImage,
  Image as ImageIcon,
  Layers3,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
  createDetailPageProject,
  createExportTask,
  createScreenImageTask,
  createStructureTask,
  getDetailPageProject,
  parseDetailPageProductInput,
  updateScreenCopy,
  uploadDetailPageFile,
} from "../api/detailPageApi";
import { DetailPageScreenEditor } from "../components/DetailPageScreenEditor";
import type {
  DetailPageGenerationTask,
  DetailPageGeneratedImageHistoryItem,
  DetailPageParameter,
  DetailPageProject,
  DetailPageScreen,
  DetailPageTargetImageRatio,
  UploadedFileRef,
} from "../types";
import "../styles.css";

const sampleParameters: DetailPageParameter[] = [
  { name: "充电方式", value: "USB-C", sourceNote: "用户填写" },
  { name: "档位", value: "三档调节", sourceNote: "用户填写" },
];

const DETAIL_PAGE_CACHE_KEY = "ai-ecommerce:content-factory:detail-page:v1";

const imageRatioOptions: Array<{ value: DetailPageTargetImageRatio; label: string; hint: string }> = [
  { value: "1:1", label: "1:1", hint: "方图" },
  { value: "3:4", label: "3:4", hint: "默认竖版" },
  { value: "4:5", label: "4:5", hint: "商品图" },
  { value: "9:16", label: "9:16", hint: "竖屏" },
];

type DetailPageWorkbenchCache = {
  projectId?: string;
  productName?: string;
  category?: string;
  sellingText?: string;
  parameters?: DetailPageParameter[];
  designRequirement?: string;
  targetScreenCount?: number;
  targetImageRatio?: DetailPageTargetImageRatio;
  aiProductInput?: string;
  files?: UploadedFileRef[];
  message?: { type: "ok" | "warn" | "error"; text: string };
};

type ParameterRecognitionSource = "ai" | "fields";

type FactInputSnapshot = {
  source: ParameterRecognitionSource;
  aiProductInput: string;
  productName: string;
  category: string;
  sellingText: string;
  designRequirement: string;
};

type ScreenImageState = {
  status: "idle" | "queued" | "running" | "retrying" | "failed";
  active: boolean;
  progress: number;
  text: string;
};

function taskTimestamp(task: DetailPageGenerationTask) {
  const row = task as DetailPageGenerationTask & { updatedAt?: string; createdAt?: string };
  const value = Date.parse(row.updatedAt || row.createdAt || "");
  return Number.isFinite(value) ? value : 0;
}

function latestScreenImageTask(tasks: DetailPageGenerationTask[], screenId: string) {
  return tasks
    .filter((task) => task.type === "detail_page_screen_image" && task.screenId === screenId)
    .sort((left, right) => taskTimestamp(right) - taskTimestamp(left))[0];
}

function screenImageStateFromTask(task: DetailPageGenerationTask | undefined, optimistic: boolean): ScreenImageState {
  if (task?.status === "pending") {
    return {
      status: "queued",
      active: true,
      progress: task.progress || 8,
      text: task.outputSummary || "排队中，等待图片模型并发名额",
    };
  }
  if (task?.status === "running") {
    return {
      status: "running",
      active: true,
      progress: task.progress || 50,
      text: task.outputSummary || "生成中，图片模型正在处理",
    };
  }
  if (task?.status === "retrying") {
    return {
      status: "retrying",
      active: true,
      progress: task.progress || 35,
      text: task.outputSummary || "重试中，正在重新排队生成",
    };
  }
  if (task?.status === "failed") {
    return {
      status: "failed",
      active: false,
      progress: task.progress || 0,
      text: task.errorMessage || "生成失败，可调整后重新生成",
    };
  }
  if (optimistic) {
    return {
      status: "queued",
      active: true,
      progress: 6,
      text: "任务创建中，正在提交到后台队列",
    };
  }
  return { status: "idle", active: false, progress: 0, text: "" };
}

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function formatFileSize(sizeBytes?: number) {
  if (!sizeBytes) return "文件中心";
  return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

function purposeText(purpose: UploadedFileRef["purpose"]) {
  if (purpose === "product_material") return "产品素材";
  if (purpose === "reference_image") return "参考图片";
  return "参考详情页";
}

export function DetailPagePage() {
  const [initialCache] = useState(() => readModuleState<DetailPageWorkbenchCache>(DETAIL_PAGE_CACHE_KEY, {}));
  const [cacheReady, setCacheReady] = useState(!initialCache.projectId);
  const [productName, setProductName] = useState("手持毛球修剪器");
  const [category, setCategory] = useState("家居清洁");
  const [sellingText, setSellingText] = useState("三档调节\n可视电量\n双刀头设计\n安全保护网");
  const [parameters, setParameters] = useState(sampleParameters);
  const [designRequirement, setDesignRequirement] = useState("详情页风格清爽可信，突出衣物护理场景，每屏一个主题，文字少而清楚。");
  const [targetScreenCount, setTargetScreenCount] = useState(5);
  const [targetImageRatio, setTargetImageRatio] = useState<DetailPageTargetImageRatio>("3:4");
  const [aiProductInput, setAiProductInput] = useState("");
  const [files, setFiles] = useState<UploadedFileRef[]>([]);
  const [project, setProject] = useState<DetailPageProject | null>(null);
  const [screens, setScreens] = useState<DetailPageScreen[]>([]);
  const [tasks, setTasks] = useState<DetailPageGenerationTask[]>([]);
  const [generatedImageHistory, setGeneratedImageHistory] = useState<DetailPageGeneratedImageHistoryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [structureBusy, setStructureBusy] = useState(false);
  const [aiParsing, setAiParsing] = useState(false);
  const [imageTaskIds, setImageTaskIds] = useState<string[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState<string>("");
  const [message, setMessage] = useState({ type: "ok" as "ok" | "warn" | "error", text: "上传素材、填写卖点后，点击生成详情页方案。" });
  const [previewImage, setPreviewImage] = useState<ImageLightboxItem | null>(null);
  const factInputRef = useRef<FactInputSnapshot>({
    source: "fields",
    aiProductInput: "",
    productName: "手持毛球修剪器",
    category: "家居清洁",
    sellingText: "三档调节\n可视电量\n双刀头设计\n安全保护网",
    designRequirement: "详情页风格清爽可信，突出衣物护理场景，每屏一个主题，文字少而清楚。",
  });

  const referenceFileIds = useMemo(
    () => files.filter((file) => file.purpose !== "product_material").map((file) => file.id),
    [files],
  );
  const productMaterialFileIds = useMemo(
    () => files.filter((file) => file.purpose === "product_material").map((file) => file.id),
    [files],
  );
  const referenceFiles = useMemo(() => files.filter((file) => file.purpose !== "product_material"), [files]);
  const productFiles = useMemo(() => files.filter((file) => file.purpose === "product_material"), [files]);

  const sellingPoints = useMemo(
    () => sellingText.split("\n").map((item) => item.trim()).filter(Boolean),
    [sellingText],
  );
  const screenImageStates = useMemo(() => {
    const rows = new Map<string, ScreenImageState>();
    for (const screen of screens) {
      rows.set(screen.id, screenImageStateFromTask(latestScreenImageTask(tasks, screen.id), imageTaskIds.includes(screen.id)));
    }
    return rows;
  }, [screens, tasks, imageTaskIds]);
  const activeImageTaskCount = useMemo(
    () => screens.filter((screen) => screenImageStates.get(screen.id)?.active).length,
    [screens, screenImageStates],
  );
  const generatedCount = screens.filter((screen) => screen.imageFileId && !screenImageStates.get(screen.id)?.active).length;
  const riskCount = screens.reduce((sum, screen) => sum + screen.riskNotes.length, 0);
  const selectedScreen = useMemo(
    () => screens.find((screen) => screen.id === selectedScreenId) || screens[0] || null,
    [screens, selectedScreenId],
  );
  const selectedScreenIndex = selectedScreen ? screens.findIndex((screen) => screen.id === selectedScreen.id) : -1;
  const selectedImageState = selectedScreen
    ? screenImageStates.get(selectedScreen.id) || screenImageStateFromTask(undefined, false)
    : screenImageStateFromTask(undefined, false);
  const workflowCards = [
    {
      icon: <Upload size={18} />,
      label: "素材入库",
      value: files.length ? `${files.length} 个素材` : "待上传",
      tone: files.length ? "done" : "idle",
    },
    {
      icon: <CheckCircle2 size={18} />,
      label: "结构分屏",
      value: screens.length ? `${screens.length} 个分屏` : "待生成",
      tone: screens.length ? "done" : "idle",
    },
    {
      icon: <FileImage size={18} />,
      label: "单屏生图",
      value: generatedCount ? `${generatedCount} 张图` : "待生成",
      tone: generatedCount ? "active" : "idle",
    },
    {
      icon: <Download size={18} />,
      label: "导出包",
      value: generatedCount ? "可导出" : "待生图",
      tone: generatedCount ? "safe" : "idle",
    },
  ];
  const activeTaskSignature = useMemo(() => buildActiveTaskSignature(tasks), [tasks]);

  function rememberFactInput(source: ParameterRecognitionSource, values: Partial<Omit<FactInputSnapshot, "source">> = {}) {
    factInputRef.current = {
      ...factInputRef.current,
      ...values,
      source,
    };
  }

  useEffect(() => {
    let cancelled = false;
    if (initialCache.productName) setProductName(initialCache.productName);
    if (initialCache.category) setCategory(initialCache.category);
    if (initialCache.sellingText) setSellingText(initialCache.sellingText);
    if (initialCache.parameters?.length) setParameters(initialCache.parameters);
    if (initialCache.designRequirement) setDesignRequirement(initialCache.designRequirement);
    if (initialCache.targetScreenCount) setTargetScreenCount(initialCache.targetScreenCount);
    if (initialCache.targetImageRatio) setTargetImageRatio(initialCache.targetImageRatio);
    if (initialCache.aiProductInput) setAiProductInput(initialCache.aiProductInput);
    if (initialCache.files?.length) setFiles(initialCache.files);
    if (initialCache.message) setMessage(initialCache.message);
    factInputRef.current = {
      source: initialCache.aiProductInput ? "ai" : "fields",
      aiProductInput: initialCache.aiProductInput || "",
      productName: initialCache.productName || factInputRef.current.productName,
      category: initialCache.category || factInputRef.current.category,
      sellingText: initialCache.sellingText || factInputRef.current.sellingText,
      designRequirement: initialCache.designRequirement || factInputRef.current.designRequirement,
    };

    if (initialCache.projectId) {
      setMessage({ type: "warn", text: "已恢复上次详情页任务，正在同步最新进度。" });
      void getDetailPageProject(initialCache.projectId).then((latest) => {
        if (cancelled) return;
        setProject(latest.project);
        setTargetImageRatio(latest.project.targetImageRatio || initialCache.targetImageRatio || "3:4");
        setScreens(latest.screens);
        setTasks(latest.tasks);
        setGeneratedImageHistory(latest.generatedImageHistory || []);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage({ type: "error", text: failedTask.errorMessage || "上次详情页任务失败，请调整素材后重试。" });
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage(initialCache.message || { type: "ok", text: "上次详情页任务已恢复。" });
        }
        setCacheReady(true);
      }).catch(() => {
        if (cancelled) return;
        clearModuleState(DETAIL_PAGE_CACHE_KEY);
        setProject(null);
        setScreens([]);
        setTasks([]);
        setGeneratedImageHistory([]);
        setMessage({ type: "error", text: "上次详情页任务已过期，请重新创建。" });
        setCacheReady(true);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [initialCache]);

  useEffect(() => {
    const projectId = project?.id;
    if (!projectId || !activeTaskSignature) return undefined;
    const activeProjectId = projectId;

    let cancelled = false;
    async function syncActiveProject() {
      try {
        const latest = await getDetailPageProject(activeProjectId);
        if (cancelled) return;
        setProject(latest.project);
        setTargetImageRatio(latest.project.targetImageRatio || "3:4");
        setScreens(latest.screens);
        setTasks(latest.tasks);
        setGeneratedImageHistory(latest.generatedImageHistory || []);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage({ type: "error", text: failedTask.errorMessage || "详情页任务失败，请调整素材后重试。" });
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage({
            type: latest.screens.length ? "ok" : "warn",
            text: latest.screens.length ? "详情页任务已完成，状态已自动恢复。" : "详情页任务已同步，暂未生成分屏。",
          });
        }
      } catch {
        if (!cancelled) setMessage({ type: "warn", text: "详情页任务状态同步失败，请稍后重新进入页面查看。" });
      }
    }

    void syncActiveProject();
    const timer = window.setInterval(syncActiveProject, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [project?.id, activeTaskSignature]);

  useEffect(() => {
    if (!cacheReady) return;
    if (!project?.id && !files.length && !productName.trim()) return;
    writeModuleState<DetailPageWorkbenchCache>(DETAIL_PAGE_CACHE_KEY, {
      projectId: project?.id,
      productName,
      category,
      sellingText,
      parameters,
      designRequirement,
      targetScreenCount,
      targetImageRatio,
      aiProductInput,
      files,
      message,
    });
  }, [cacheReady, project?.id, productName, category, sellingText, parameters, designRequirement, targetScreenCount, targetImageRatio, aiProductInput, files, message]);

  useEffect(() => {
    if (!screens.length) {
      if (selectedScreenId) setSelectedScreenId("");
      return;
    }
    if (!selectedScreenId || !screens.some((screen) => screen.id === selectedScreenId)) {
      setSelectedScreenId(screens[0].id);
    }
  }, [screens, selectedScreenId]);

  async function runAction(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "操作失败，请稍后再试。" });
    } finally {
      setBusy(false);
    }
  }

  async function uploadFiles(fileList: FileList | null, purpose: UploadedFileRef["purpose"]) {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;

    await runAction(async () => {
      const rows = await Promise.allSettled(selected.map(async (file) => {
        const uploaded = await uploadDetailPageFile(file, purpose);
        return {
          id: uploaded.id,
          name: uploaded.originalName || file.name,
          purpose,
          sizeBytes: uploaded.sizeBytes || file.size,
          mimeType: uploaded.mimeType || file.type,
          previewUrl: uploaded.previewUrl,
          downloadUrl: uploaded.downloadUrl,
        } satisfies UploadedFileRef;
      }));
      const uploaded = rows.flatMap((item) => item.status === "fulfilled" ? [item.value as UploadedFileRef] : []);
      const failed = rows.filter((item) => item.status === "rejected").length;

      setFiles((prev) => [...prev, ...uploaded]);
      setMessage({
        type: failed ? "warn" : "ok",
        text: failed
          ? `已上传 ${uploaded.length} 个素材，${failed} 个素材失败，请重新选择。`
          : `已上传 ${uploaded.length} 个素材，生成详情页时会引用这些资料。`,
      });
    });
  }

  function removeUploadedFile(fileId: string) {
    setFiles((prev) => prev.filter((file) => file.id !== fileId));
    setMessage({ type: "ok", text: "已从当前详情页移除该素材；文件中心原文件仍保留，不会被删除。" });
  }

  function buildProjectInput() {
    if (!productName.trim()) throw new Error("请先填写商品名称。");
    if (!sellingPoints.length) throw new Error("请至少填写 1 条卖点。");
    if (!productMaterialFileIds.length) throw new Error("请至少上传 1 张产品素材图。");
    const cleanParameters = parameters.filter((item) => item.name.trim() && item.value.trim());
    return {
      tenantId: "tenant_demo",
      createdBy: "user_demo",
      productName: productName.trim(),
      category: category.trim(),
      sellingPoints,
      parameters: cleanParameters,
      designRequirement: designRequirement.trim(),
      referenceFileIds,
      productMaterialFileIds,
      targetScreenCount: Math.min(5, Math.max(3, Number(targetScreenCount) || 5)),
      targetImageRatio,
    };
  }

  async function parseProductInput() {
    if (!aiProductInput.trim()) {
      setMessage({ type: "warn", text: "请先粘贴商品标题、卖点、参数或运营备注。" });
      return;
    }
    setAiParsing(true);
    try {
      const parsed = await parseDetailPageProductInput(aiProductInput);
      const nextProductName = parsed.productName || factInputRef.current.productName;
      const nextCategory = parsed.category || factInputRef.current.category;
      const nextSellingText = parsed.sellingPoints?.length ? parsed.sellingPoints.join("\n") : factInputRef.current.sellingText;
      const nextDesignRequirement = parsed.designRequirement || factInputRef.current.designRequirement;
      if (parsed.productName) setProductName(parsed.productName);
      if (parsed.category) setCategory(parsed.category);
      if (parsed.sellingPoints?.length) setSellingText(nextSellingText);
      setParameters((parsed.parameters || []).map((item) => ({ ...item, sourceNote: item.sourceNote || "AI识别" })));
      if (parsed.designRequirement) setDesignRequirement(nextDesignRequirement);
      rememberFactInput("ai", {
        aiProductInput: factInputRef.current.aiProductInput || aiProductInput,
        productName: nextProductName,
        category: nextCategory,
        sellingText: nextSellingText,
        designRequirement: nextDesignRequirement,
      });
      setMessage({
        type: parsed.parameters?.length ? "ok" : "warn",
        text: parsed.parameters?.length
          ? `AI 已识别并填充商品信息和 ${parsed.parameters.length} 个真实参数${parsed.modelName ? `（${parsed.modelName}）` : ""}，你仍可继续手动修改。`
          : "AI 已识别商品信息，但没有找到明确参数，已清空旧参数，可手动添加。",
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "AI识别失败，请手动填写或稍后重试。" });
    } finally {
      setAiParsing(false);
    }
  }

  async function parseParametersOnly() {
    const factInput = factInputRef.current;
    const text = factInput.source === "ai" && factInput.aiProductInput.trim()
      ? factInput.aiProductInput
      : [
        `商品名称：${factInput.productName}`,
        `类目：${factInput.category}`,
        `卖点：${factInput.sellingText}`,
        `设计要求：${factInput.designRequirement}`,
      ].filter((item) => item.trim()).join("\n");
    if (!text.trim()) {
      setMessage({ type: "warn", text: "请先粘贴商品资料，或填写商品名称、卖点和规格信息。" });
      return;
    }
    setAiParsing(true);
    try {
      const parsed = await parseDetailPageProductInput(text);
      const nextParameters = (parsed.parameters || []).map((item) => ({ ...item, sourceNote: item.sourceNote || "AI识别" }));
      setParameters(nextParameters);
      setMessage({
        type: nextParameters.length ? "ok" : "warn",
        text: nextParameters.length
          ? `已根据当前内容识别出 ${nextParameters.length} 个真实参数，可继续手动修改。`
          : "当前内容没有识别到明确参数，已清空旧参数，可手动填写。",
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "参数识别失败，请手动填写或稍后重试。" });
    } finally {
      setAiParsing(false);
    }
  }

  async function pollProject(projectId: string, reason: "structure" | "image" | "refresh" = "refresh", taskIds: string[] = []) {
    let latest = await getDetailPageProject(projectId);
    for (let index = 0; index < 18; index += 1) {
      latest = await getDetailPageProject(projectId);
      setProject(latest.project);
      setScreens(latest.screens);
      setTasks(latest.tasks);
      setGeneratedImageHistory(latest.generatedImageHistory || []);
      const failedTask = latest.tasks.find((task) => task.status === "failed");
      if (failedTask) throw new Error(failedTask.errorMessage || "详情页任务失败，请调整资料后重试。");
      if (reason === "structure" && latest.screens.length > 0) return latest;
      if (reason === "image") {
        const targetTasks = latest.tasks.filter((task) => taskIds.includes(task.id));
        if (taskIds.length && targetTasks.length === taskIds.length && targetTasks.every((task) => !isActiveWorkbenchTaskStatus(task.status))) return latest;
        if (!taskIds.length && latest.screens.some((screen) => screen.imageFileId)) return latest;
      }
      if (reason === "refresh") return latest;
      await wait(700);
    }
    return latest;
  }

  async function generatePlan() {
    let row: DetailPageProject | null = null;
    setStructureBusy(true);
    try {
      row = await createDetailPageProject(buildProjectInput());
      setProject(row);
      setScreens([]);
      setTasks([]);
      setGeneratedImageHistory([]);
      await createStructureTask(row.id);
      setMessage({ type: "warn", text: "详情页方案任务已创建，正在后台生成；你可以继续编辑素材和参数。" });
    } catch (error) {
      setStructureBusy(false);
      setMessage({ type: "error", text: error instanceof Error ? error.message : "详情页方案任务创建失败，请稍后再试。" });
      return;
    }

    if (!row) return;
    void pollProject(row.id, "structure").then((latest) => {
      setMessage({
        type: latest.screens.length ? "ok" : "warn",
        text: latest.screens.length
          ? `已生成 ${latest.screens.length} 个详情页分屏，可逐屏修改文案并生成图片。`
          : "结构任务已创建，但暂未产出分屏，请稍后刷新项目结果。",
      });
    }).catch((error) => {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "详情页方案生成失败，请稍后刷新。" });
    }).finally(() => {
      setStructureBusy(false);
    });
  }

  async function refreshProjectDetail() {
    if (!project) return;
    await runAction(async () => {
      const detail = await pollProject(project.id, "refresh");
      setMessage({
        type: detail.screens.length ? "ok" : "warn",
        text: detail.screens.length ? `已刷新到 ${detail.screens.length} 个分屏。` : "项目已刷新，结构任务还没有产出分屏。",
      });
    });
  }

  async function saveScreen(index: number) {
    if (!project) return;
    await runAction(async () => {
      const updated = await updateScreenCopy(project.id, screens[index]);
      setScreens((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setMessage({ type: "ok", text: `第 ${updated.screenNo} 屏文案已保存。` });
    });
  }

  async function generateImage(screen: DetailPageScreen) {
    if (!project) return;
    if (screenImageStates.get(screen.id)?.active) {
      setMessage({ type: "warn", text: `第 ${screen.screenNo} 屏已经在排队或生成中，请稍后查看结果。` });
      return;
    }
    setImageTaskIds((prev) => (prev.includes(screen.id) ? prev : [...prev, screen.id]));
    setScreens((prev) => prev.map((item) => item.id === screen.id ? { ...item, imageFileId: undefined } : item));
    let taskId = "";
    try {
      const task = await createScreenImageTask(project.id, screen.id, targetImageRatio) as { id?: string };
      taskId = task.id || "";
      setMessage({ type: "warn", text: `第 ${screen.screenNo} 屏图片任务已创建，正在按 ${targetImageRatio} 生成独立商品素材图。` });
    } catch (error) {
      setImageTaskIds((prev) => prev.filter((id) => id !== screen.id));
      setMessage({ type: "error", text: error instanceof Error ? error.message : `第 ${screen.screenNo} 屏图片任务创建失败。` });
      return;
    }

    void pollProject(project.id, "image", taskId ? [taskId] : []).then((detail) => {
      const latest = detail.screens.find((item) => item.id === screen.id);
      setMessage({
        type: latest?.imageFileId ? "ok" : "warn",
        text: latest?.imageFileId ? `第 ${screen.screenNo} 屏图片已生成。` : `第 ${screen.screenNo} 屏图片任务已创建，请稍后刷新。`,
      });
    }).catch((error) => {
      setMessage({ type: "error", text: error instanceof Error ? error.message : `第 ${screen.screenNo} 屏图片生成失败，请稍后刷新。` });
    }).finally(() => {
      setImageTaskIds((prev) => prev.filter((id) => id !== screen.id));
    });
  }

  async function generateAllImages() {
    if (!project || !screens.length) return;
    const targetScreens = screens.filter((screen) => !screenImageStates.get(screen.id)?.active);
    if (!targetScreens.length) {
      setMessage({ type: "warn", text: "全部分屏图片都在生成中，请稍后查看结果。" });
      return;
    }
    setImageTaskIds((prev) => [...new Set([...prev, ...targetScreens.map((screen) => screen.id)])]);
    setScreens((prev) => prev.map((screen) => targetScreens.some((target) => target.id === screen.id) ? { ...screen, imageFileId: undefined } : screen));
    try {
      const taskResults = await Promise.allSettled(targetScreens.map(async (screen) => ({
        screen,
        task: await createScreenImageTask(project.id, screen.id, targetImageRatio) as { id?: string },
      })));
      const createdTasks = taskResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const failedScreenIds = taskResults.flatMap((result, index) => result.status === "rejected" ? [targetScreens[index].id] : []);
      if (failedScreenIds.length) {
        setImageTaskIds((prev) => prev.filter((id) => !failedScreenIds.includes(id)));
      }
      const failedCount = taskResults.length - createdTasks.length;
      const taskIds = createdTasks.map((item) => item.task.id || "").filter(Boolean);
      if (!taskIds.length) {
        throw new Error("没有成功创建分屏图片任务，请稍后重试。");
      }
      setMessage({
        type: failedCount ? "warn" : "ok",
        text: failedCount
          ? `已创建 ${createdTasks.length} 个分屏图片任务，${failedCount} 个创建失败；成功创建的任务会继续按 ${targetImageRatio} 并发生成。`
          : `已创建 ${createdTasks.length} 个分屏图片任务，正在按 ${targetImageRatio} 并发生成独立商品素材图。`,
      });
      void pollProject(project.id, "image", taskIds).then((detail) => {
        const count = detail.screens.filter((screen) => screen.imageFileId).length;
        setMessage({
          type: failedCount ? "warn" : "ok",
          text: failedCount
            ? `已完成 ${createdTasks.length} 个已创建任务，当前可预览 ${count} 张图片；${failedCount} 个分屏需稍后重试。`
            : `已完成分屏图片生成，当前可预览 ${count} 张图片。`,
        });
      }).catch((error) => {
        setMessage({ type: "error", text: error instanceof Error ? error.message : "批量生成分屏图片失败，请稍后刷新。" });
      }).finally(() => {
        setImageTaskIds((prev) => prev.filter((id) => !targetScreens.some((screen) => screen.id === id)));
      });
    } catch (error) {
      setImageTaskIds((prev) => prev.filter((id) => !targetScreens.some((screen) => screen.id === id)));
      setMessage({ type: "error", text: error instanceof Error ? error.message : "批量图片任务创建失败，请稍后再试。" });
    }
  }

  async function exportScreens() {
    if (!project) return;
    await runAction(async () => {
      await createExportTask(project.id);
      setMessage({ type: "ok", text: "分屏图片导出任务已创建，当前版本导出分屏图片包。" });
    });
  }

  function addParameter() {
    setParameters((prev) => [...prev, { name: "", value: "", sourceNote: "用户填写" }]);
  }

  function screenPreviewUrl(screen?: DetailPageScreen | null) {
    if (screen?.id && screenImageStates.get(screen.id)?.active) return undefined;
    return screen?.imageFileId ? apiAssetUrl(`/api/v1/files/${screen.imageFileId}/preview`) : undefined;
  }

  function screenDownloadUrl(screen?: DetailPageScreen | null) {
    return screen?.imageFileId ? apiAssetUrl(`/api/v1/files/${screen.imageFileId}/download`) : undefined;
  }

  function latestPromptForScreen(screenId?: string) {
    if (!screenId) return "";
    return generatedImageHistory.find((item) => item.screenId === screenId)?.prompt || "";
  }

  function previewScreenImage(screen: DetailPageScreen) {
    const src = screenPreviewUrl(screen);
    if (!src) return;
    setPreviewImage({
      src,
      alt: `第 ${screen.screenNo} 屏生成图`,
      title: screen.title,
      downloadUrl: screenDownloadUrl(screen),
    });
  }

  function previewHistoryImage(item: DetailPageGeneratedImageHistoryItem) {
    const src = apiAssetUrl(item.previewUrl || `/api/v1/files/${item.fileId}/preview`) || "";
    setPreviewImage({
      src,
      alt: `第 ${item.screenNo} 屏历史图`,
      title: item.title || `第 ${item.screenNo} 屏历史图`,
      downloadUrl: apiAssetUrl(item.downloadUrl || `/api/v1/files/${item.fileId}/download`),
    });
  }

  function resetCurrentPage() {
    const confirmed = window.confirm("确认重置详情页当前页面吗？这会清除本页缓存和当前输入，不会删除文件中心或后端历史任务。");
    if (!confirmed) return;
    clearModuleState(DETAIL_PAGE_CACHE_KEY);
    setCacheReady(true);
    setProductName("手持毛球修剪器");
    setCategory("家居清洁");
    setSellingText("三档调节\n可视电量\n双刀头设计\n安全保护网");
    setParameters([...sampleParameters]);
    setDesignRequirement("详情页风格清爽可信，突出衣物护理场景，每屏一个主题，文字少而清楚。");
    setTargetScreenCount(5);
    setTargetImageRatio("3:4");
    setAiProductInput("");
    rememberFactInput("fields", {
      aiProductInput: "",
      productName: "手持毛球修剪器",
      category: "家居清洁",
      sellingText: "三档调节\n可视电量\n双刀头设计\n安全保护网",
      designRequirement: "详情页风格清爽可信，突出衣物护理场景，每屏一个主题，文字少而清楚。",
    });
    setFiles([]);
    setProject(null);
    setScreens([]);
    setTasks([]);
    setGeneratedImageHistory([]);
    setBusy(false);
    setStructureBusy(false);
    setAiParsing(false);
    setImageTaskIds([]);
    setSelectedScreenId("");
    setPreviewImage(null);
    setMessage({ type: "ok", text: "已重置详情页当前页面，可开始处理下一个商品。" });
  }

  return (
    <main className="detail-page-workbench">
      <header className="detail-page-header">
        <div>
          <p>内容工厂 / 详情页生成</p>
          <h1>AI-003 详情页生成</h1>
          <span>素材入库、AI 识别商品信息、生成详情页分屏，再一键生成全部分屏图片。</span>
        </div>
        <div className="detail-header-actions">
          <button type="button" onClick={resetCurrentPage}>
            <RefreshCw size={16} />
            重置本页
          </button>
        </div>
      </header>

      <section className={`detail-page-message ${message.type}`}>{message.text}</section>

      <section className="detail-page-grid">
        <aside className="detail-page-panel detail-source-panel">
          <div className="detail-section-head">
            <div>
              <span>STEP 1</span>
              <h2>素材与商品事实</h2>
            </div>
            <strong>{files.length} 个素材</strong>
          </div>

          <div className="detail-upload-row">
            <label className="detail-upload-tile">
              <Upload size={17} />
              参考详情页/参考图
              <input
                type="file"
                accept="image/*,.pdf"
                multiple
                onChange={(event) => {
                  const input = event.currentTarget;
                  void uploadFiles(input.files, "reference_detail").finally(() => {
                    input.value = "";
                  });
                }}
              />
            </label>
            <label className="detail-upload-tile">
              <FileImage size={17} />
              产品素材
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(event) => {
                  const input = event.currentTarget;
                  void uploadFiles(input.files, "product_material").finally(() => {
                    input.value = "";
                  });
                }}
              />
            </label>
          </div>

          <div className="detail-material-note">
            <span><b>参考图</b>：只参考风格、质感和视觉方向，不照抄分栏版式。</span>
            <span><b>产品素材</b>：作为图生图主体参考，生成每个分屏时会优先使用。</span>
          </div>

          <div className="detail-file-groups">
            {[
              { title: "参考图", hint: "风格与版式参考", rows: referenceFiles },
              { title: "产品素材", hint: "分屏图主体参考", rows: productFiles },
            ].map((group) => (
              <section className="detail-file-group" key={group.title}>
                <header>
                  <strong>{group.title}</strong>
                  <span>{group.hint}</span>
                </header>
                <div className="detail-file-list">
                  {group.rows.length ? group.rows.map((file) => {
                    const canPreview = Boolean(file.previewUrl && (!file.mimeType || file.mimeType.startsWith("image/")));
                    return (
                      <article key={file.id} className="detail-file-card">
                        <button
                          type="button"
                          disabled={!canPreview}
                          onClick={() => canPreview && setPreviewImage({
                            src: file.previewUrl || "",
                            alt: file.name,
                            title: purposeText(file.purpose),
                            downloadUrl: file.downloadUrl,
                          })}
                        >
                          {canPreview ? <img src={file.previewUrl} alt={file.name} /> : <ImageIcon size={18} />}
                        </button>
                        <div>
                          <strong title={file.name}>{file.name}</strong>
                          <span>{purposeText(file.purpose)} · {formatFileSize(file.sizeBytes)}</span>
                        </div>
                        <button className="detail-file-remove" type="button" aria-label="移除素材" onClick={() => removeUploadedFile(file.id)}>
                          <X size={14} />
                        </button>
                      </article>
                    );
                  }) : (
                    <div className="detail-empty compact">{group.title === "参考图" ? "可选：上传同类详情页或风格图。" : "必需：至少上传 1 张产品素材图。"}</div>
                  )}
                </div>
              </section>
            ))}
          </div>

          <section className="detail-ai-input">
            <label>
              AI 内容输入
              <textarea
                rows={5}
                placeholder="粘贴商品标题、平台文案、规格参数、运营备注，AI 会自动识别并填充下方字段。"
                value={aiProductInput}
                onChange={(event) => {
                  const value = event.target.value;
                  setAiProductInput(value);
                  rememberFactInput("ai", { aiProductInput: value });
                }}
              />
            </label>
            <button type="button" onClick={parseProductInput} disabled={aiParsing || busy}>
              <Wand2 size={15} />
              {aiParsing ? "识别中" : "AI识别并填充"}
            </button>
          </section>

          <label>
            商品名称
            <input
              value={productName}
              onChange={(event) => {
                const value = event.target.value;
                setProductName(value);
                rememberFactInput("fields", { productName: value });
              }}
            />
          </label>
          <label>
            类目
            <input
              value={category}
              onChange={(event) => {
                const value = event.target.value;
                setCategory(value);
                rememberFactInput("fields", { category: value });
              }}
            />
          </label>
          <label>
            卖点，每行一个
            <textarea
              rows={5}
              value={sellingText}
              onChange={(event) => {
                const value = event.target.value;
                setSellingText(value);
                rememberFactInput("fields", { sellingText: value });
              }}
            />
          </label>

          <div className="detail-parameter-head">
            <strong>真实参数</strong>
            <div>
              <button type="button" onClick={parseParametersOnly} disabled={aiParsing || busy}><Wand2 size={14} /> 识别参数</button>
              <button type="button" onClick={addParameter}><Plus size={14} /> 添加参数</button>
            </div>
          </div>
          {parameters.map((item, index) => (
            <div className="detail-parameter-row" key={`parameter-${index}`}>
              <input
                placeholder="参数名"
                value={item.name}
                onChange={(event) => setParameters((prev) => prev.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))}
              />
              <input
                placeholder="参数值"
                value={item.value}
                onChange={(event) => setParameters((prev) => prev.map((row, rowIndex) => rowIndex === index ? { ...row, value: event.target.value } : row))}
              />
            </div>
          ))}

          <label>
            设计要求
            <textarea
              rows={5}
              value={designRequirement}
              onChange={(event) => {
                const value = event.target.value;
                setDesignRequirement(value);
                rememberFactInput("fields", { designRequirement: value });
              }}
            />
          </label>

          <label>
            分屏数量
            <input
              type="number"
              min={3}
              max={5}
              value={targetScreenCount}
              onChange={(event) => setTargetScreenCount(Number(event.target.value))}
            />
          </label>

          <section className="detail-ratio-field" aria-label="生成尺寸">
            <div>
              <strong>生成尺寸</strong>
              <span>默认 3:4；一键生成和单屏生成都会使用当前比例。</span>
            </div>
            <div className="detail-ratio-options" role="radiogroup" aria-label="详情页分屏图片比例">
              {imageRatioOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={targetImageRatio === option.value}
                  className={targetImageRatio === option.value ? "active" : ""}
                  onClick={() => {
                    setTargetImageRatio(option.value);
                    if (generatedCount) {
                      setMessage({ type: "warn", text: `已切换为 ${option.value}，再次生成会按新尺寸重绘所有分屏图。` });
                    }
                  }}
                >
                  <b>{option.label}</b>
                  <span>{option.hint}</span>
                </button>
              ))}
            </div>
          </section>

          <button className="detail-primary-action" type="button" onClick={generatePlan} disabled={structureBusy}>
            <Sparkles size={16} />
            {structureBusy ? "后台生成中" : "生成详情页方案"}
          </button>
        </aside>

        <section className="detail-page-panel detail-plan-panel detail-canvas-panel">
          <div className="detail-section-head">
            <div>
              <span>STEP 2</span>
              <h2>AI 分屏工作台</h2>
            </div>
            <div className="detail-plan-actions">
              <button type="button" onClick={refreshProjectDetail} disabled={!project || busy}>
                <RefreshCw size={15} />
                刷新
              </button>
              <button type="button" onClick={generateAllImages} disabled={!project || !screens.length}>
                <Layers3 size={15} />
                {activeImageTaskCount ? `继续排队生成（${activeImageTaskCount} 中）` : "一键生成全部图"}
              </button>
            </div>
          </div>

          <div className="detail-workflow-strip">
            {workflowCards.map((card) => (
              <article className={`detail-workflow-card ${card.tone}`} key={card.label}>
                <span>{card.icon}</span>
                <div>
                  <strong>{card.value}</strong>
                  <small>{card.label}</small>
                </div>
              </article>
            ))}
          </div>

          {screens.length === 0 ? (
            <div className="detail-empty detail-empty-plan">
              <strong>等待生成详情页结构</strong>
              <span>点击左侧“生成详情页方案”后，这里会自动展示 3 到 5 个分屏：首屏卖点、痛点场景、核心功能、参数细节和使用场景。</span>
            </div>
          ) : (
            <>
              <div className="detail-screen-tabs" role="tablist" aria-label="详情页分屏">
                {screens.map((screen) => (
                  <button
                    key={screen.id}
                    type="button"
                    className={screen.id === selectedScreen?.id ? "active" : ""}
                    onClick={() => setSelectedScreenId(screen.id)}
                  >
                    第 {screen.screenNo} 屏
                  </button>
                ))}
              </div>

              {selectedScreen && selectedScreenIndex >= 0 ? (
                <DetailPageScreenEditor
                  key={selectedScreen.id}
                  screen={selectedScreen}
                  saving={busy}
                  imageStatus={selectedImageState.status}
                  imageProgress={selectedImageState.progress}
                  imageStatusText={selectedImageState.text}
                  finalImagePrompt={latestPromptForScreen(selectedScreen.id)}
                  generatedPreviewUrl={screenPreviewUrl(selectedScreen)}
                  generatedDownloadUrl={screenDownloadUrl(selectedScreen)}
                  onChange={(next) => setScreens((prev) => prev.map((row) => row.id === next.id ? next : row))}
                  onSave={() => saveScreen(selectedScreenIndex)}
                  onGenerateImage={() => generateImage(selectedScreen)}
                  onPreviewImage={() => previewScreenImage(selectedScreen)}
                />
              ) : null}
            </>
          )}
        </section>

        <aside className="detail-page-panel detail-output-panel">
          <div className="detail-section-head">
            <div>
              <span>STEP 3</span>
              <h2>输出与检查</h2>
            </div>
            <strong>{generatedCount}/{screens.length || targetScreenCount}</strong>
          </div>

          <div className="detail-status-grid detail-output-status">
            <div><CheckCircle2 size={16} />分屏 {screens.length}/{targetScreenCount}</div>
            <div><FileImage size={16} />图片 {generatedCount}/{screens.length || targetScreenCount}</div>
            <div className={riskCount ? "warn" : ""}><AlertTriangle size={16} />风险 {riskCount}</div>
          </div>

          <div className="detail-output-list">
            {screens.length ? screens.map((screen) => {
              const previewUrl = screenPreviewUrl(screen);
              const imageState = screenImageStates.get(screen.id) || screenImageStateFromTask(undefined, false);
              const isBusy = imageState.active;
              const statusText = imageState.status === "queued"
                ? `排队中 · ${targetImageRatio}`
                : imageState.status === "running"
                  ? `生成中 · ${Math.round(imageState.progress)}% · ${targetImageRatio}`
                  : imageState.status === "retrying"
                    ? `重试中 · ${targetImageRatio}`
                    : imageState.status === "failed"
                      ? "生成失败，可重试"
                      : previewUrl ? `已生成，可放大查看 · ${project?.targetImageRatio || targetImageRatio}` : `待生成图片 · ${targetImageRatio}`;
              return (
                <article className={`${screen.id === selectedScreen?.id ? "active" : ""} ${isBusy ? "generating" : ""} ${imageState.status === "failed" ? "failed" : ""}`} key={screen.id}>
                  <button className={`detail-output-thumb ${isBusy ? "generating" : ""}`} type="button" onClick={() => setSelectedScreenId(screen.id)}>
                    {previewUrl ? <img src={previewUrl} alt={`第 ${screen.screenNo} 屏`} /> : isBusy ? (
                      <span className="detail-output-loader" aria-hidden="true">
                        <Sparkles size={18} />
                      </span>
                    ) : <ImageIcon size={20} />}
                  </button>
                  <div>
                    <strong>第 {screen.screenNo} 屏 · {screen.title}</strong>
                    <span>{statusText}</span>
                  </div>
                  <button type="button" disabled={!previewUrl} onClick={() => previewScreenImage(screen)}>
                    <Eye size={14} />
                  </button>
                </article>
              );
            }) : (
              <div className="detail-empty compact">生成方案后，这里会显示全部分屏图片状态。</div>
            )}
          </div>

          <details className="detail-history-panel">
            <summary>
              <span>历史生成图</span>
              <strong>{generatedImageHistory.length} 张</strong>
            </summary>
            {generatedImageHistory.length ? (
              <div className="detail-history-list">
                {generatedImageHistory.map((item) => (
                  <article key={item.id} className={item.isCurrent ? "current" : ""}>
                    <button type="button" onClick={() => previewHistoryImage(item)}>
                      <img src={apiAssetUrl(item.previewUrl || `/api/v1/files/${item.fileId}/preview`)} alt={`第 ${item.screenNo} 屏历史图`} />
                    </button>
                    <div>
                      <strong>第 {item.screenNo} 屏 · {item.title || "历史生成图"}</strong>
                      <span>{item.isCurrent ? "当前使用" : "历史版本"}{item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : ""}</span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p>重新生成后，旧图会保留在这里，默认折叠，不影响当前详情页。</p>
            )}
          </details>

          <section className="detail-check-panel">
            <h3>质量检查</h3>
            {riskCount ? screens.flatMap((screen) => screen.riskNotes.map((note) => (
              <p key={`${screen.id}-${note}`}>第 {screen.screenNo} 屏：{note}</p>
            ))) : <p>暂无风险提示。参数、认证、功效和售后承诺仍建议人工放大检查。</p>}
          </section>

          <button className="detail-primary-action" type="button" onClick={exportScreens} disabled={!project || !generatedCount || busy}>
            <Download size={16} />
            导出分屏图片
          </button>
        </aside>
      </section>

      <ImageLightbox image={previewImage} onClose={() => setPreviewImage(null)} />
    </main>
  );
}

export default DetailPagePage;
