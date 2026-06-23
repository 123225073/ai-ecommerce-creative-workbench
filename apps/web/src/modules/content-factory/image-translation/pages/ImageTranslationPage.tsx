import { useEffect, useMemo, useState } from "react";
import { Download, Eye, FileImage, Languages, RefreshCw, ScanText, Wand2 } from "lucide-react";
import { apiAssetUrl } from "../../../../shared/api/apiBase";
import { ImageLightbox, type ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import {
  createImageTranslationProject,
  createOcrTask,
  createRenderTask,
  createTranslationTask,
  getImageTranslationProject,
  updateImageTranslationRegion,
  uploadImageTranslationFile,
} from "../api/imageTranslationApi";
import type { ImageTranslationProjectDetail, ImageTranslationRegion } from "../types";
import "../styles.css";

const targetLanguageOptions = [
  { value: "en", label: "英文" },
  { value: "ja", label: "日文" },
  { value: "ko", label: "韩文" },
  { value: "de", label: "德文" },
  { value: "fr", label: "法文" },
];

function taskText(status?: string) {
  if (!status) return "未开始";
  if (status === "pending") return "排队中";
  if (status === "running") return "处理中";
  if (status === "succeeded") return "已完成";
  if (status === "failed") return "失败";
  return status;
}

export default function ImageTranslationPage() {
  const [sourcePreview, setSourcePreview] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [detail, setDetail] = useState<ImageTranslationProjectDetail | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState("");
  const [statusText, setStatusText] = useState("上传图片后开始 OCR。");
  const [busyAction, setBusyAction] = useState("");
  const [lightbox, setLightbox] = useState<ImageLightboxItem | null>(null);

  const selectedRegion = useMemo(
    () => detail?.regions.find((region) => region.id === selectedRegionId) || detail?.regions[0],
    [detail?.regions, selectedRegionId],
  );
  const latestOutput = detail?.outputs.length ? detail.outputs[detail.outputs.length - 1] : undefined;
  const latestTask = detail?.tasks.length ? detail.tasks[detail.tasks.length - 1] : undefined;
  const outputPreviewUrl = apiAssetUrl(latestOutput?.previewUrl);
  const outputDownloadUrl = apiAssetUrl(latestOutput?.downloadUrl);
  const workflowCards = [
    {
      icon: <FileImage size={18} />,
      label: "\u6e90\u56fe\u5165\u5e93",
      value: detail ? "\u5df2\u4e0a\u4f20" : "\u5f85\u4e0a\u4f20",
      tone: detail ? "done" : "idle",
    },
    {
      icon: <ScanText size={18} />,
      label: "OCR \u6587\u5b57",
      value: detail?.regions.length ? `${detail.regions.length} \u4e2a\u533a\u57df` : "\u5f85\u8bc6\u522b",
      tone: detail?.regions.length ? "done" : "idle",
    },
    {
      icon: <Languages size={18} />,
      label: "\u8bd1\u6587\u6821\u5bf9",
      value: detail?.regions.some((region) => region.translatedText) ? "\u53ef\u6821\u5bf9" : "\u5f85\u7ffb\u8bd1",
      tone: detail?.regions.some((region) => region.translatedText) ? "active" : "idle",
    },
    {
      icon: <Wand2 size={18} />,
      label: "\u91cd\u6392\u7248\u8f93\u51fa",
      value: outputPreviewUrl ? "\u5df2\u751f\u6210" : "\u5f85\u751f\u6210",
      tone: outputPreviewUrl ? "done" : "safe",
    },
  ];

  useEffect(() => {
    if (!selectedRegionId && detail?.regions.length) {
      setSelectedRegionId(detail.regions[0].id);
    }
  }, [detail?.regions, selectedRegionId]);

  async function refreshProject(projectId = detail?.project.id, attempts = 1) {
    if (!projectId) return null;
    let latest: ImageTranslationProjectDetail | null = null;
    for (let index = 0; index < attempts; index += 1) {
      const next = await getImageTranslationProject(projectId);
      latest = next;
      setDetail(next);
      if (!next.tasks.some((task) => task.status === "pending" || task.status === "running")) return next;
      await new Promise((resolve) => window.setTimeout(resolve, 450));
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
      setStatusText("图片已进入文件中心，可以创建 OCR 任务。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "上传失败，请重试。");
    } finally {
      setBusyAction("");
    }
  }

  async function runOcr() {
    if (!detail) return;
    setBusyAction("ocr");
    try {
      await createOcrTask(detail.project.id);
      setStatusText("OCR 任务已创建，正在回填文字区域。");
      const latest = await refreshProject(detail.project.id, 6);
      setStatusText(latest?.regions.length ? `OCR 已完成，识别到 ${latest.regions.length} 个文字区域。` : "OCR 任务已创建，请稍后刷新。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "OCR 任务失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runTranslate() {
    if (!detail) return;
    setBusyAction("translate");
    try {
      await createTranslationTask(detail.project.id);
      setStatusText("翻译任务已创建，完成后可继续人工校对。");
      const latest = await refreshProject(detail.project.id, 6);
      const translatedCount = latest?.regions.filter((region) => region.translatedText).length || 0;
      setStatusText(translatedCount ? `翻译已完成，${translatedCount} 条译文可校对。` : "翻译任务已创建，请稍后刷新。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "翻译任务失败。");
    } finally {
      setBusyAction("");
    }
  }

  async function runRender() {
    if (!detail) return;
    setBusyAction("render");
    try {
      await createRenderTask(detail.project.id);
      setStatusText("渲染任务已创建，正在生成翻译图。");
      const latest = await refreshProject(detail.project.id, 6);
      setStatusText(latest?.outputs.length ? "翻译图已生成，可放大预览或下载。" : "渲染任务已创建，请稍后刷新。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "渲染任务失败。");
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
      setStatusText("文字区域已保存。");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "保存文字区域失败。");
    } finally {
      setBusyAction("");
    }
  }

  return (
    <div className="it-page">
      <header className="it-header">
        <div>
          <span>内容工厂 / AI-007</span>
          <h1>图片翻译</h1>
          <p>上传主图或详情页图片，识别文字、翻译、校对并重新排版输出新图片。</p>
        </div>
        <div className="it-header__status">
          <strong>{taskText(latestTask?.status)}</strong>
          <span>{statusText}</span>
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
              <span>上传图片</span>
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
            <div className="it-action-grid">
              <button disabled={!detail || busyAction === "ocr"} onClick={() => void runOcr()} type="button">
                <ScanText size={16} />
                OCR
              </button>
              <button disabled={!detail?.regions.length || busyAction === "translate"} onClick={() => void runTranslate()} type="button">
                <Languages size={16} />
                翻译
              </button>
              <button disabled={!detail?.regions.length || busyAction === "render"} onClick={() => void runRender()} type="button">
                <Wand2 size={16} />
                生成图
              </button>
            </div>
          </section>

          <section className="it-section">
            <div className="it-section__head">
              <RefreshCw size={18} />
              <strong>任务记录</strong>
            </div>
            <div className="it-task-list">
              {detail?.tasks.length ? detail.tasks.map((task) => (
                <article key={task.id}>
                  <strong>{task.type}</strong>
                  <span>{taskText(task.status)} / {task.progress}%</span>
                  <small>{task.outputSummary || task.inputSummary || task.errorMessage}</small>
                </article>
              )) : <p>暂无任务。</p>}
            </div>
          </section>
        </aside>

        <section className="it-panel it-panel--center">
          <div className="it-preview-head">
            <strong>图片与文字区域</strong>
            {sourcePreview ? (
              <button onClick={() => setLightbox({ src: sourcePreview, alt: sourceName || "源图片", title: "源图片" })} type="button">
                <Eye size={16} />
                放大
              </button>
            ) : null}
          </div>
          <div className="it-workflow-strip">
            {workflowCards.map((card) => (
              <article className={`it-workflow-card ${card.tone}`} key={card.label}>
                <span>{card.icon}</span>
                <div>
                  <strong>{card.value}</strong>
                  <small>{card.label}</small>
                </div>
              </article>
            ))}
          </div>
          <div className="it-image-stage">
            {sourcePreview ? (
              <img src={sourcePreview} alt={sourceName || "源图片"} />
            ) : (
              <div className="it-empty-stage">
                <FileImage size={40} />
                <span>上传图片后显示 OCR 区域</span>
              </div>
            )}
            {sourcePreview && detail?.regions.map((region) => (
              <button
                className={`it-region-box ${region.id === selectedRegion?.id ? "active" : ""}`}
                key={region.id}
                style={{
                  left: `${region.x}%`,
                  top: `${region.y}%`,
                  width: `${region.width}%`,
                  height: `${region.height}%`,
                }}
                onClick={() => setSelectedRegionId(region.id)}
                type="button"
              >
                {region.translatedText || region.sourceText}
              </button>
            ))}
          </div>
        </section>

        <aside className="it-panel it-panel--right">
          <section className="it-section">
            <div className="it-section__head">
              <Languages size={18} />
              <strong>文字校对</strong>
            </div>
            {selectedRegion ? (
              <RegionEditor region={selectedRegion} onSave={(region) => void saveRegion(region)} disabled={busyAction === "region"} />
            ) : (
              <p className="it-muted">先创建 OCR 任务，再校对文字。</p>
            )}
          </section>

          <section className="it-section">
            <div className="it-section__head">
              <Wand2 size={18} />
              <strong>输出图</strong>
            </div>
            {outputPreviewUrl ? (
              <div className="it-output">
                <button type="button" onClick={() => setLightbox({ src: outputPreviewUrl, alt: "翻译后图片", title: "翻译后图片", downloadUrl: outputDownloadUrl })}>
                  <img src={outputPreviewUrl} alt="翻译后图片" />
                </button>
                <a href={outputDownloadUrl} download>
                  <Download size={16} />
                  下载翻译图
                </a>
              </div>
            ) : (
              <p className="it-muted">完成渲染后这里显示翻译图。</p>
            )}
          </section>
        </aside>
      </main>

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </div>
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

  useEffect(() => {
    setDraft(region);
  }, [region]);

  return (
    <div className="it-region-editor">
      <label>
        OCR 原文
        <textarea value={draft.sourceText} onChange={(event) => setDraft({ ...draft, sourceText: event.target.value })} rows={3} />
      </label>
      <label>
        译文
        <textarea value={draft.translatedText} onChange={(event) => setDraft({ ...draft, translatedText: event.target.value })} rows={3} />
      </label>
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
      </div>
      <div className="it-field-grid">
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
        <label className="it-checkbox">
          <input checked={draft.enabled} type="checkbox" onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
          参与导出
        </label>
      </div>
      {draft.riskNotes.length ? (
        <div className="it-risk">
          {draft.riskNotes.map((note) => <span key={note}>{note}</span>)}
        </div>
      ) : null}
      <button className="it-primary" disabled={disabled} onClick={() => onSave(draft)} type="button">保存文字区域</button>
    </div>
  );
}
