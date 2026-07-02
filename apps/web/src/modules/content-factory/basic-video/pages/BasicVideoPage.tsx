import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Captions,
  Download,
  FileVideo,
  Film,
  Image as ImageIcon,
  Mic,
  PackageCheck,
  PenLine,
  RefreshCw,
  Rows3,
  Save,
  ShieldCheck,
  Upload,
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
  createBasicVideoCoverTask,
  createBasicVideoCompositionTask,
  createBasicVideoGenerationTask,
  createBasicVideoProject,
  createBasicVideoScriptTask,
  createBasicVideoStoryboardTask,
  createBasicVideoVoiceoverTask,
  getBasicVideoProject,
  refreshBasicVideoGenerationTask,
  updateBasicVideoShot,
  uploadBasicVideoSourceFile,
} from "../api/basicVideoApi";
import type { BasicVideoProjectDetail, BasicVideoShot } from "../types";
import "../styles.css";

type SourceFile = {
  id: string;
  name: string;
  previewUrl?: string;
  kind: "image" | "video" | "audio" | "file";
};

const BASIC_VIDEO_CACHE_KEY = "ai-ecommerce:content-factory:basic-video:v1";

type BasicVideoWorkbenchCache = {
  projectId?: string;
  productName?: string;
  sellingText?: string;
  designRequirement?: string;
  targetRatio?: "1:1" | "3:4" | "9:16" | "16:9";
  targetDurationSeconds?: number;
  videoType?: "product_showcase" | "explainer" | "scenario" | "talking_head";
  targetPlatform?: string;
  sourceFiles?: SourceFile[];
  selectedShotId?: string;
  message?: string;
};

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function taskText(status?: string) {
  if (!status) return "未开始";
  if (status === "pending") return "排队中";
  if (status === "running") return "处理中";
  if (status === "succeeded") return "已完成";
  if (status === "failed") return "失败";
  return status;
}

function fileKind(file: File): SourceFile["kind"] {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "file";
}

export default function BasicVideoPage() {
  const [initialCache] = useState(() => readModuleState<BasicVideoWorkbenchCache>(BASIC_VIDEO_CACHE_KEY, {}));
  const [cacheReady, setCacheReady] = useState(!initialCache.projectId);
  const [productName, setProductName] = useState("手持毛球修剪器");
  const [sellingText, setSellingText] = useState("三档调节\n可视电量\n安全保护网");
  const [designRequirement, setDesignRequirement] = useState("15 秒竖版商品展示，先展示痛点，再展示卖点和真实使用场景。");
  const [targetRatio, setTargetRatio] = useState<"1:1" | "3:4" | "9:16" | "16:9">("9:16");
  const [targetDurationSeconds, setTargetDurationSeconds] = useState(15);
  const [videoType, setVideoType] = useState<"product_showcase" | "explainer" | "scenario" | "talking_head">("product_showcase");
  const [targetPlatform, setTargetPlatform] = useState("小红书/抖音");
  const [sourceFiles, setSourceFiles] = useState<SourceFile[]>([]);
  const [detail, setDetail] = useState<BasicVideoProjectDetail | null>(null);
  const [selectedShotId, setSelectedShotId] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("填写商品信息后，先生成脚本，再拆分镜。");
  const [lightbox, setLightbox] = useState<ImageLightboxItem | null>(null);

  const sellingPoints = useMemo(
    () => sellingText.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
    [sellingText],
  );
  const selectedShot = useMemo(
    () => detail?.shots.find((shot) => shot.id === selectedShotId) || detail?.shots[0],
    [detail?.shots, selectedShotId],
  );
  const latestTask = detail?.tasks.length ? detail.tasks[detail.tasks.length - 1] : undefined;
  const activeVideoTask = useMemo(
    () => [...(detail?.tasks || [])].reverse().find((task) => task.type === "video_generation" && (task.modelTaskId || task.status === "running")),
    [detail?.tasks],
  );
  const activeTaskSignature = useMemo(() => buildActiveTaskSignature(detail?.tasks), [detail?.tasks]);
  const orderedAssets = useMemo(() => [...(detail?.assets || [])].reverse(), [detail?.assets]);
  const coverAsset = orderedAssets.find((asset) => asset.purpose === "basic_video_cover");
  const voiceoverAsset = orderedAssets.find((asset) => asset.purpose === "basic_video_voiceover");
  const outputAsset = orderedAssets.find((asset) => asset.purpose === "basic_video_output");
  const coverPreviewUrl = apiAssetUrl(coverAsset?.previewUrl);
  const coverDownloadUrl = apiAssetUrl(coverAsset?.downloadUrl);
  const voiceoverPreviewUrl = apiAssetUrl(voiceoverAsset?.previewUrl);
  const voiceoverDownloadUrl = apiAssetUrl(voiceoverAsset?.downloadUrl);
  const outputPreviewUrl = apiAssetUrl(outputAsset?.previewUrl);
  const outputDownloadUrl = apiAssetUrl(outputAsset?.downloadUrl);
  const outputIsVideo = Boolean(outputAsset?.mimeType?.startsWith("video/"));
  const outputIsPackage = Boolean(outputAsset?.mimeType?.includes("json"));
  const pipelineCards = [
    {
      icon: <PenLine size={18} />,
      label: "\u811a\u672c\u7b56\u5212",
      value: detail?.script ? "\u5df2\u5c31\u7eea" : "\u5f85\u751f\u6210",
      tone: detail?.script ? "done" : "idle",
    },
    {
      icon: <Rows3 size={18} />,
      label: "\u5206\u955c\u5b57\u5e55",
      value: detail?.shots.length ? `${detail.shots.length} \u4e2a\u955c\u5934` : "\u5f85\u62c6\u5206",
      tone: detail?.shots.length ? "done" : "idle",
    },
    {
      icon: <PackageCheck size={18} />,
      label: "\u4ea7\u51fa\u8d44\u4ea7",
      value: outputAsset ? "\u5df2\u53ef\u4e0b\u8f7d" : coverAsset || voiceoverAsset ? "\u751f\u4ea7\u4e2d" : "\u5f85\u751f\u4ea7",
      tone: outputAsset ? "done" : coverAsset || voiceoverAsset ? "active" : "idle",
    },
    {
      icon: <ShieldCheck size={18} />,
      label: "\u5408\u89c4\u8fb9\u754c",
      value: "\u4e0d\u81ea\u52a8\u53d1\u5e03",
      tone: "safe",
    },
  ];

  useEffect(() => {
    let cancelled = false;
    if (initialCache.productName) setProductName(initialCache.productName);
    if (initialCache.sellingText) setSellingText(initialCache.sellingText);
    if (initialCache.designRequirement) setDesignRequirement(initialCache.designRequirement);
    if (initialCache.targetRatio) setTargetRatio(initialCache.targetRatio);
    if (initialCache.targetDurationSeconds) setTargetDurationSeconds(initialCache.targetDurationSeconds);
    if (initialCache.videoType) setVideoType(initialCache.videoType);
    if (initialCache.targetPlatform) setTargetPlatform(initialCache.targetPlatform);
    if (initialCache.sourceFiles?.length) setSourceFiles(initialCache.sourceFiles);
    if (initialCache.selectedShotId) setSelectedShotId(initialCache.selectedShotId);
    if (initialCache.message) setMessage(initialCache.message);

    if (initialCache.projectId) {
      setMessage("已恢复上次基础视频任务，正在同步最新进度。");
      void getBasicVideoProject(initialCache.projectId).then((latest) => {
        if (cancelled) return;
        setDetail(latest);
        if (!initialCache.selectedShotId && latest.shots.length) setSelectedShotId(latest.shots[0].id);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage(failedTask.errorMessage || "上次基础视频任务失败，请调整素材后重试。");
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage(initialCache.message || "上次基础视频任务已恢复。");
        }
        setCacheReady(true);
      }).catch(() => {
        if (cancelled) return;
        clearModuleState(BASIC_VIDEO_CACHE_KEY);
        setDetail(null);
        setMessage("上次基础视频任务已过期，请重新创建。");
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
        let latest = await getBasicVideoProject(activeProjectId);
        const videoTasks = latest.tasks.filter((task) => (
          task.type === "video_generation"
          && task.modelTaskId
          && isActiveWorkbenchTaskStatus(task.status)
        ));
        if (videoTasks.length) {
          await Promise.allSettled(videoTasks.map((task) => refreshBasicVideoGenerationTask(activeProjectId, task.id)));
          latest = await getBasicVideoProject(activeProjectId);
        }
        if (cancelled) return;
        setDetail(latest);
        if (!selectedShotId && latest.shots.length) setSelectedShotId(latest.shots[0].id);
        const failedTask = latest.tasks.find((task) => task.status === "failed");
        if (failedTask) {
          setMessage(failedTask.errorMessage || "基础视频任务失败，请调整素材后重试。");
          return;
        }
        if (!latest.tasks.some((task) => isActiveWorkbenchTaskStatus(task.status))) {
          setMessage(latest.assets.length ? "基础视频任务已完成，状态已自动恢复。" : "基础视频任务已同步，暂未生成输出。");
        }
      } catch {
        if (!cancelled) setMessage("基础视频任务状态同步失败，请稍后重新进入页面查看。");
      }
    }

    void syncActiveProject();
    const timer = window.setInterval(syncActiveProject, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [detail?.project.id, activeTaskSignature, selectedShotId]);

  useEffect(() => {
    if (!cacheReady) return;
    if (!detail?.project.id && !sourceFiles.length && !productName.trim()) return;
    writeModuleState<BasicVideoWorkbenchCache>(BASIC_VIDEO_CACHE_KEY, {
      projectId: detail?.project.id,
      productName,
      sellingText,
      designRequirement,
      targetRatio,
      targetDurationSeconds,
      videoType,
      targetPlatform,
      sourceFiles,
      selectedShotId,
      message,
    });
  }, [
    cacheReady,
    detail?.project.id,
    productName,
    sellingText,
    designRequirement,
    targetRatio,
    targetDurationSeconds,
    videoType,
    targetPlatform,
    sourceFiles,
    selectedShotId,
    message,
  ]);

  async function refreshProject(projectId = detail?.project.id, attempts = 1, reason: "script" | "storyboard" | "asset" | "output" | "any" = "any") {
    if (!projectId) return null;
    let latest: BasicVideoProjectDetail | null = null;
    for (let index = 0; index < attempts; index += 1) {
      latest = await getBasicVideoProject(projectId);
      setDetail(latest);
      if (!selectedShotId && latest.shots.length) setSelectedShotId(latest.shots[0].id);
      const failed = latest.tasks.find((task) => task.status === "failed" && task.id === latestTask?.id);
      if (failed) throw new Error(failed.errorMessage || "短视频任务失败。");
      if (reason === "script" && latest.script) return latest;
      if (reason === "storyboard" && latest.shots.length) return latest;
      if (reason === "asset" && latest.assets.length) return latest;
      if (reason === "output" && latest.assets.some((asset) => asset.purpose === "basic_video_output")) return latest;
      if (reason === "any" && !latest.tasks.some((task) => task.status === "pending" || task.status === "running")) return latest;
      await wait(600);
    }
    return latest;
  }

  async function pollVideoResult(projectId: string, taskId: string) {
    let latest: BasicVideoProjectDetail | null = null;
    for (let index = 0; index < 20; index += 1) {
      latest = await getBasicVideoProject(projectId);
      const currentTask = latest.tasks.find((task) => task.id === taskId);
      if (currentTask?.modelTaskId && currentTask.status !== "succeeded") {
        await refreshBasicVideoGenerationTask(projectId, taskId);
        latest = await getBasicVideoProject(projectId);
      }
      setDetail(latest);
      if (!selectedShotId && latest.shots.length) setSelectedShotId(latest.shots[0].id);
      const refreshedTask = latest.tasks.find((task) => task.id === taskId);
      if (refreshedTask?.status === "failed") throw new Error(refreshedTask.errorMessage || "视频生成任务失败。");
      if (latest.assets.some((asset) => asset.purpose === "basic_video_output" && asset.taskId === refreshedTask?.jobId)) return latest;
      if (refreshedTask?.status === "succeeded") return latest;
      await wait(1500);
    }
    return latest;
  }

  function buildProjectInput() {
    if (!productName.trim()) throw new Error("请先填写商品名称。");
    if (!sellingPoints.length) throw new Error("请至少填写 1 条卖点。");
    return {
      productName: productName.trim(),
      sellingPoints,
      designRequirement: designRequirement.trim(),
      sourceFileIds: sourceFiles.map((file) => file.id),
      targetRatio,
      targetDurationSeconds,
      targetPlatform,
      videoType,
    };
  }

  async function uploadFiles(fileList: FileList | null) {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;
    setBusyAction("upload");
    try {
      const uploaded = await Promise.all(selected.map(async (file) => {
        const row = await uploadBasicVideoSourceFile(file);
        return {
          id: row.fileId,
          name: row.originalName || file.name,
          previewUrl: apiAssetUrl(row.previewUrl),
          kind: fileKind(file),
        } satisfies SourceFile;
      }));
      setSourceFiles((prev) => [...prev, ...uploaded]);
      setMessage(`已上传 ${uploaded.length} 个素材，会作为脚本和分镜参考。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "素材上传失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function ensureProject() {
    if (detail?.project) return detail.project;
    const project = await createBasicVideoProject(buildProjectInput());
    setDetail({ project, script: null, shots: [], tasks: [], assets: [] });
    return project;
  }

  async function runScript() {
    setBusyAction("script");
    try {
      const project = await ensureProject();
      await createBasicVideoScriptTask(project.id);
      setMessage("脚本任务已创建，正在生成可编辑脚本。");
      const latest = await refreshProject(project.id, 20, "script");
      setMessage(latest?.script ? "脚本已生成，可以继续拆分镜。" : "脚本任务已创建，请稍后刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "脚本生成失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runStoryboard() {
    if (!detail?.project) return;
    setBusyAction("storyboard");
    try {
      await createBasicVideoStoryboardTask(detail.project.id);
      setMessage("分镜任务已创建，正在拆镜头、字幕和时长。");
      const latest = await refreshProject(detail.project.id, 20, "storyboard");
      setMessage(latest?.shots.length ? `已生成 ${latest.shots.length} 个镜头，可逐条编辑。` : "分镜任务已创建，请稍后刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "分镜生成失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runCover() {
    if (!detail?.project) return;
    setBusyAction("cover");
    try {
      await createBasicVideoCoverTask(detail.project.id);
      setMessage("封面草稿任务已创建。");
      await refreshProject(detail.project.id, 10, "asset");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "封面生成失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runVoiceover() {
    if (!detail?.project) return;
    setBusyAction("voiceover");
    try {
      await createBasicVideoVoiceoverTask(detail.project.id);
      setMessage("配音文案任务已创建；语音模型未接入时只生成文案。");
      await refreshProject(detail.project.id, 10, "any");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "配音文案生成失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runVideo() {
    if (!detail?.project) return;
    setBusyAction("video");
    try {
      await createBasicVideoGenerationTask(detail.project.id);
      setMessage("已尝试调用 CPA 视频模型；未配置时会显示失败原因，不会伪造成片。");
      await refreshProject(detail.project.id, 10, "any");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "视频任务创建失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runVideoWithPolling() {
    if (!detail?.project) return;
    setBusyAction("video");
    try {
      const task = await createBasicVideoGenerationTask(detail.project.id);
      setMessage("已提交 CPA 视频模型任务；如果模型返回异步任务号，系统会继续刷新结果。");
      const latest = await pollVideoResult(detail.project.id, task.id);
      setMessage(latest?.assets.some((asset) => asset.purpose === "basic_video_output")
        ? "视频模型已返回结果，可在右侧打开或下载。"
        : "视频模型任务仍在处理中，可稍后点击刷新继续查询。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "视频任务创建失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runComposition() {
    if (!detail?.project) return;
    setBusyAction("composition");
    try {
      await createBasicVideoCompositionTask(detail.project.id);
      setMessage("基础合成包任务已创建，正在导出脚本、分镜和字幕。");
      const latest = await refreshProject(detail.project.id, 10, "output");
      setMessage(latest?.assets.some((asset) => asset.purpose === "basic_video_output")
        ? "已导出基础合成生产包；真实 MP4 仍需接入 ffmpeg 或 CPA 视频模型。"
        : "合成包任务已创建，请稍后刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "合成包导出失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function saveShot(shot: BasicVideoShot) {
    if (!detail?.project) return;
    setBusyAction("shot");
    try {
      const updated = await updateBasicVideoShot(detail.project.id, shot);
      setDetail({
        ...detail,
        shots: detail.shots.map((item) => item.id === updated.id ? updated : item),
      });
      setMessage(`第 ${updated.shotNo} 个镜头已保存。`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "镜头保存失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function manualRefresh() {
    if (!detail?.project) return;
    setBusyAction("refresh");
    try {
      await refreshProject(detail.project.id, 1, "any");
      setMessage("项目状态已刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "刷新失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function manualRefreshWithVideo() {
    if (!detail?.project) return;
    setBusyAction("refresh");
    try {
      if (activeVideoTask?.modelTaskId && activeVideoTask.status !== "succeeded") {
        await refreshBasicVideoGenerationTask(detail.project.id, activeVideoTask.id);
      }
      const latest = await refreshProject(detail.project.id, 1, "any");
      setMessage(latest?.assets.some((asset) => asset.purpose === "basic_video_output")
        ? "项目状态已刷新，视频输出已可查看。"
        : "项目状态已刷新。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "刷新失败。");
    } finally {
      setBusyAction("");
    }
  }

  function resetCurrentPage() {
    const confirmed = window.confirm("确认重置基础短视频当前页面吗？这会清除本页缓存和当前输入，不会删除文件中心或后端历史任务。");
    if (!confirmed) return;
    clearModuleState(BASIC_VIDEO_CACHE_KEY);
    setCacheReady(true);
    setProductName("手持毛球修剪器");
    setSellingText("三档调节\n可视电量\n安全保护网");
    setDesignRequirement("15 秒竖版商品展示，先展示痛点，再展示卖点和真实使用场景。");
    setTargetRatio("9:16");
    setTargetDurationSeconds(15);
    setVideoType("product_showcase");
    setTargetPlatform("小红书/抖音");
    setSourceFiles([]);
    setDetail(null);
    setSelectedShotId("");
    setBusyAction("");
    setMessage("已重置基础短视频页面，可开始处理下一个商品。");
    setLightbox(null);
  }

  return (
    <div className="bv-page">
      <header className="bv-header">
        <div>
          <span>内容工厂 / AI-004</span>
          <h1>短视频基础</h1>
          <p>先跑通商品脚本、分镜、封面草稿和配音文案；真实视频模型接入后再生成 MP4。</p>
        </div>
        <div className="bv-status">
          <strong>{taskText(latestTask?.status)}</strong>
          <span>{message}</span>
          <button type="button" onClick={resetCurrentPage}>
            <RefreshCw size={15} />
            重置本页
          </button>
        </div>
      </header>

      <main className="bv-workbench">
        <aside className="bv-panel bv-left">
          <div className="bv-panel-head">
            <h2>素材与参数</h2>
            <button disabled={!detail?.project || busyAction === "refresh"} onClick={() => void manualRefreshWithVideo()} type="button">
              <RefreshCw size={15} />
            </button>
          </div>
          <label className="bv-upload">
            <input
              type="file"
              accept="image/*,video/*,audio/*"
              multiple
              onChange={(event) => {
                const input = event.currentTarget;
                void uploadFiles(input.files).finally(() => {
                  input.value = "";
                });
              }}
            />
            <Film size={28} />
            <span>上传素材</span>
            <small>支持图片、视频片段和音频。第一版用于脚本和分镜参考。</small>
          </label>
          <div className="bv-source-list">
            {sourceFiles.length ? sourceFiles.map((file) => (
              <article key={file.id}>
                <span>{file.kind === "image" ? <ImageIcon size={15} /> : <FileVideo size={15} />}</span>
                <strong title={file.name}>{file.name}</strong>
                {file.previewUrl && file.kind === "image" ? (
                  <button type="button" onClick={() => setLightbox({ src: file.previewUrl || "", alt: file.name, title: file.name })}>预览</button>
                ) : null}
                {file.previewUrl && file.kind !== "image" ? (
                  <a href={file.previewUrl} target="_blank" rel="noreferrer">预览</a>
                ) : null}
              </article>
            )) : <p>暂无素材，也可以先用文字卖点生成脚本。</p>}
          </div>
          <label>
            商品名称
            <input value={productName} onChange={(event) => setProductName(event.target.value)} />
          </label>
          <label>
            卖点，每行一个
            <textarea rows={4} value={sellingText} onChange={(event) => setSellingText(event.target.value)} />
          </label>
          <label>
            设计要求
            <textarea rows={4} value={designRequirement} onChange={(event) => setDesignRequirement(event.target.value)} />
          </label>
          <label>
            目标平台
            <input value={targetPlatform} onChange={(event) => setTargetPlatform(event.target.value)} />
          </label>
          <div className="bv-form-grid">
            <label>
              视频比例
              <select value={targetRatio} onChange={(event) => setTargetRatio(event.target.value as typeof targetRatio)}>
                <option value="1:1">1:1</option>
                <option value="3:4">3:4</option>
                <option value="9:16">9:16</option>
                <option value="16:9">16:9</option>
              </select>
            </label>
            <label>
              时长
              <select value={targetDurationSeconds} onChange={(event) => setTargetDurationSeconds(Number(event.target.value))}>
                <option value={15}>15 秒</option>
                <option value={20}>20 秒</option>
                <option value={30}>30 秒</option>
              </select>
            </label>
          </div>
          <label>
            视频类型
            <select value={videoType} onChange={(event) => setVideoType(event.target.value as typeof videoType)}>
              <option value="product_showcase">商品展示</option>
              <option value="explainer">卖点讲解</option>
              <option value="scenario">场景演示</option>
              <option value="talking_head">口播草稿</option>
            </select>
          </label>
          <button className="bv-primary" disabled={busyAction === "script"} onClick={() => void runScript()} type="button">
            <PenLine size={16} />
            {detail?.script ? "重新生成脚本" : "创建项目并生成脚本"}
          </button>
        </aside>

        <section className="bv-panel bv-center">
          <div className="bv-panel-head">
            <h2>脚本与分镜</h2>
            <button disabled={!detail?.script || busyAction === "storyboard"} onClick={() => void runStoryboard()} type="button">
              <Rows3 size={15} />
              生成分镜
            </button>
          </div>

          <div className="bv-stage-strip">
            {pipelineCards.map((card) => (
              <article className={`bv-stage-card ${card.tone}`} key={card.label}>
                <span>{card.icon}</span>
                <div>
                  <strong>{card.value}</strong>
                  <small>{card.label}</small>
                </div>
              </article>
            ))}
          </div>

          {detail?.script ? (
            <article className="bv-script">
              <span>脚本</span>
              <h3>{detail.script.hook}</h3>
              <p>{detail.script.body}</p>
              <strong>{detail.script.cta}</strong>
              {detail.script.riskNotes.length ? (
                <div className="bv-risk">{detail.script.riskNotes.map((note) => <em key={note}>{note}</em>)}</div>
              ) : null}
            </article>
          ) : (
            <div className="bv-empty">
              <PenLine size={30} />
              <strong>等待脚本</strong>
              <span>先生成脚本，再拆分镜头和字幕。</span>
            </div>
          )}

          <div className="bv-shot-list">
            {detail?.shots.length ? detail.shots.map((shot) => (
              <button
                className={shot.id === selectedShot?.id ? "active" : ""}
                key={shot.id}
                onClick={() => setSelectedShotId(shot.id)}
                type="button"
              >
                <span>镜头 {shot.shotNo}</span>
                <strong>{shot.durationSeconds}s</strong>
                <small>{shot.subtitleText}</small>
              </button>
            )) : null}
          </div>

          {selectedShot ? (
            <ShotEditor shot={selectedShot} disabled={busyAction === "shot"} onSave={(shot) => void saveShot(shot)} />
          ) : null}
        </section>

        <aside className="bv-panel bv-right">
          <h2>输出与任务</h2>
          <div className="bv-action-grid">
            <button disabled={!detail?.project || busyAction === "cover"} onClick={() => void runCover()} type="button">
              <ImageIcon size={15} />
              封面
            </button>
            <button disabled={!detail?.project || busyAction === "voiceover"} onClick={() => void runVoiceover()} type="button">
              <Mic size={15} />
              配音文案
            </button>
            <button disabled={!detail?.shots.length || busyAction === "video"} onClick={() => void runVideoWithPolling()} type="button">
              <FileVideo size={15} />
              试调用视频模型
            </button>
            <button disabled={!detail?.shots.length || busyAction === "composition"} onClick={() => void runComposition()} type="button">
              <Download size={15} />
              导出合成包
            </button>
          </div>

          {coverPreviewUrl ? (
            <div className="bv-cover">
              <button type="button" onClick={() => setLightbox({ src: coverPreviewUrl, alt: "短视频封面", title: "短视频封面草稿", downloadUrl: coverDownloadUrl })}>
                <img src={coverPreviewUrl} alt="短视频封面草稿" />
              </button>
              <a href={coverDownloadUrl} download>
                <Download size={15} />
                下载封面
              </a>
            </div>
          ) : (
            <div className="bv-video-placeholder">
              <Film size={44} />
              <strong>真实视频生成待接入</strong>
              <p>未配置 CPA 视频模型前，系统只保留脚本、分镜、封面和配音文案，不伪造成片。</p>
            </div>
          )}

          {outputAsset && outputDownloadUrl ? (
            <section className="bv-output-card">
              <strong>{outputIsVideo ? "CPA 视频模型输出" : "基础合成生产包"}</strong>
              {outputIsVideo && outputPreviewUrl ? (
                <video src={outputPreviewUrl} controls playsInline />
              ) : null}
              <p>{outputIsVideo ? "视频模型已返回可打开的结果，发布前仍建议人工检查画面、字幕和合规风险。" : outputIsPackage ? "包含脚本、分镜、素材引用和 SRT 字幕；当前不是 MP4。" : "模型已返回输出资源，可打开查看。"}</p>
              <a href={outputDownloadUrl} download>
                <Download size={15} />
                {outputIsVideo ? "打开视频" : "下载合成包"}
              </a>
            </section>
          ) : null}

          {voiceoverAsset && voiceoverDownloadUrl ? (
            <section className="bv-output-card">
              <strong>配音音频</strong>
              {voiceoverPreviewUrl ? <audio src={voiceoverPreviewUrl} controls /> : null}
              <p>语音模型已返回音频，发布前请人工检查读音、停顿和敏感词。</p>
              <a href={voiceoverDownloadUrl} download>
                <Download size={15} />
                下载配音
              </a>
            </section>
          ) : null}

          <div className="bv-task-list">
            {detail?.tasks.length ? detail.tasks.map((task) => (
              <article key={task.id} className={task.status === "failed" ? "failed" : ""}>
                <strong>{task.type}</strong>
                <span>{taskText(task.status)} / {task.progress}%</span>
                {task.modelTaskId ? <small>模型任务：{task.modelTaskId} / {task.modelStatus || "waiting"}</small> : null}
                <small>{task.errorMessage || task.outputSummary || task.inputSummary}</small>
              </article>
            )) : <p>暂无任务。</p>}
          </div>

          {detail?.script?.voiceoverText ? (
            <section className="bv-voiceover">
              <div><Captions size={15} /> 配音文案</div>
              <p>{detail.script.voiceoverText}</p>
            </section>
          ) : null}

          {detail?.project.errorMessage ? (
            <div className="bv-warning"><AlertTriangle size={15} />{detail.project.errorMessage}</div>
          ) : null}
        </aside>
      </main>

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

function ShotEditor({
  shot,
  disabled,
  onSave,
}: {
  shot: BasicVideoShot;
  disabled: boolean;
  onSave: (shot: BasicVideoShot) => void;
}) {
  const [draft, setDraft] = useState(shot);

  useEffect(() => {
    setDraft(shot);
  }, [shot]);

  return (
    <article className="bv-shot-editor">
      <div className="bv-panel-head">
        <h3>镜头 {draft.shotNo}</h3>
        <label className="bv-toggle">
          <input checked={draft.enabled} type="checkbox" onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
          参与成片
        </label>
      </div>
      <label>
        时长（秒）
        <input type="number" min={3} max={8} value={draft.durationSeconds} onChange={(event) => setDraft({ ...draft, durationSeconds: Number(event.target.value) })} />
      </label>
      <label>
        画面说明
        <textarea rows={4} value={draft.visualPrompt} onChange={(event) => setDraft({ ...draft, visualPrompt: event.target.value })} />
      </label>
      <label>
        字幕
        <textarea rows={3} value={draft.subtitleText} onChange={(event) => setDraft({ ...draft, subtitleText: event.target.value })} />
      </label>
      {draft.riskNotes.length ? (
        <div className="bv-risk">{draft.riskNotes.map((note) => <em key={note}>{note}</em>)}</div>
      ) : null}
      <button className="bv-primary" disabled={disabled} onClick={() => onSave(draft)} type="button">
        <Save size={15} />
        保存镜头
      </button>
    </article>
  );
}
