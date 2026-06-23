import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileImage,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ImageLightbox, type ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import {
  createDetailPageProject,
  createExportTask,
  createScreenImageTask,
  createStructureTask,
  getDetailPageProject,
  updateScreenCopy,
  uploadDetailPageFile,
} from "../api/detailPageApi";
import { DetailPageScreenEditor } from "../components/DetailPageScreenEditor";
import type { DetailPageParameter, DetailPageProject, DetailPageScreen, UploadedFileRef } from "../types";
import "../styles.css";

const sampleParameters: DetailPageParameter[] = [
  { name: "充电方式", value: "USB-C", sourceNote: "用户填写" },
  { name: "档位", value: "三档调节", sourceNote: "用户填写" },
];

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
  const [productName, setProductName] = useState("手持毛球修剪器");
  const [category, setCategory] = useState("家居清洁");
  const [sellingText, setSellingText] = useState("三档调节\n可视电量\n双刀头设计\n安全保护网");
  const [parameters, setParameters] = useState(sampleParameters);
  const [designRequirement, setDesignRequirement] = useState("详情页风格清爽可信，突出衣物护理场景，每屏一个主题，文字少而清楚。");
  const [targetScreenCount, setTargetScreenCount] = useState(5);
  const [files, setFiles] = useState<UploadedFileRef[]>([]);
  const [project, setProject] = useState<DetailPageProject | null>(null);
  const [screens, setScreens] = useState<DetailPageScreen[]>([]);
  const [busy, setBusy] = useState(false);
  const [structureBusy, setStructureBusy] = useState(false);
  const [imageTaskIds, setImageTaskIds] = useState<string[]>([]);
  const [message, setMessage] = useState({ type: "ok" as "ok" | "warn" | "error", text: "上传素材、填写卖点后，点击生成详情页方案。" });
  const [previewImage, setPreviewImage] = useState<ImageLightboxItem | null>(null);

  const referenceFileIds = useMemo(
    () => files.filter((file) => file.purpose !== "product_material").map((file) => file.id),
    [files],
  );
  const productMaterialFileIds = useMemo(
    () => files.filter((file) => file.purpose === "product_material").map((file) => file.id),
    [files],
  );

  const sellingPoints = useMemo(
    () => sellingText.split("\n").map((item) => item.trim()).filter(Boolean),
    [sellingText],
  );
  const generatedCount = screens.filter((screen) => screen.imageFileId).length;
  const riskCount = screens.reduce((sum, screen) => sum + screen.riskNotes.length, 0);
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
          sizeBytes: file.size,
          mimeType: file.type,
          previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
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
    };
  }

  async function pollProject(projectId: string, reason: "structure" | "image" | "refresh" = "refresh") {
    let latest = await getDetailPageProject(projectId);
    for (let index = 0; index < 18; index += 1) {
      latest = await getDetailPageProject(projectId);
      setProject(latest.project);
      setScreens(latest.screens);
      const failedTask = latest.tasks.find((task) => task.status === "failed");
      if (failedTask) throw new Error(failedTask.errorMessage || "详情页任务失败，请调整资料后重试。");
      if (reason === "structure" && latest.screens.length > 0) return latest;
      if (reason === "image" && latest.screens.some((screen) => screen.imageFileId)) return latest;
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
    setImageTaskIds((prev) => (prev.includes(screen.id) ? prev : [...prev, screen.id]));
    try {
      await createScreenImageTask(project.id, screen.id);
      setMessage({ type: "warn", text: `第 ${screen.screenNo} 屏图片任务已创建，正在后台生成。` });
    } catch (error) {
      setImageTaskIds((prev) => prev.filter((id) => id !== screen.id));
      setMessage({ type: "error", text: error instanceof Error ? error.message : `第 ${screen.screenNo} 屏图片任务创建失败。` });
      return;
    }

    void pollProject(project.id, "image").then((detail) => {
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

  return (
    <main className="detail-page-workbench">
      <header className="detail-page-header">
        <div>
          <p>内容工厂 / 详情页生成</p>
          <h1>AI-003 详情页生成</h1>
          <span>上传参考与产品素材，生成 3 到 5 个分屏；人工校对后逐屏生图和导出。</span>
        </div>
        <button type="button" onClick={exportScreens} disabled={!project || !generatedCount || busy}>
          <Download size={16} />
          导出分屏图片
        </button>
      </header>

      <section className={`detail-page-message ${message.type}`}>{message.text}</section>

      <section className="detail-page-grid">
        <aside className="detail-page-panel detail-source-panel">
          <div className="detail-section-head">
            <div>
              <span>STEP 1</span>
              <h2>素材与商品信息</h2>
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

          <div className="detail-file-list">
            {files.length ? files.map((file) => (
              <article key={file.id} className="detail-file-card">
                <button
                  type="button"
                  disabled={!file.previewUrl}
                  onClick={() => file.previewUrl && setPreviewImage({
                    src: file.previewUrl,
                    alt: file.name,
                    title: purposeText(file.purpose),
                  })}
                >
                  {file.previewUrl ? <img src={file.previewUrl} alt={file.name} /> : <ImageIcon size={18} />}
                </button>
                <div>
                  <strong title={file.name}>{file.name}</strong>
                  <span>{purposeText(file.purpose)} · {formatFileSize(file.sizeBytes)}</span>
                </div>
              </article>
            )) : (
              <div className="detail-empty compact">参考图学习风格与排版，产品素材用于生成每个详情页分屏。</div>
            )}
          </div>

          <label>
            商品名称
            <input value={productName} onChange={(event) => setProductName(event.target.value)} />
          </label>
          <label>
            类目
            <input value={category} onChange={(event) => setCategory(event.target.value)} />
          </label>
          <label>
            卖点，每行一个
            <textarea rows={5} value={sellingText} onChange={(event) => setSellingText(event.target.value)} />
          </label>

          <div className="detail-parameter-head">
            <strong>真实参数</strong>
            <button type="button" onClick={addParameter}><Plus size={14} /> 添加参数</button>
          </div>
          {parameters.map((item, index) => (
            <div className="detail-parameter-row" key={`${item.name}-${index}`}>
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
            <textarea rows={5} value={designRequirement} onChange={(event) => setDesignRequirement(event.target.value)} />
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

          <button className="detail-primary-action" type="button" onClick={generatePlan} disabled={structureBusy}>
            <Sparkles size={16} />
            {structureBusy ? "后台生成中" : "生成详情页方案"}
          </button>
        </aside>

        <section className="detail-page-panel detail-plan-panel">
          <div className="detail-section-head">
            <div>
              <span>STEP 2</span>
              <h2>结构、文案与分屏图</h2>
            </div>
            <div className="detail-plan-actions">
              <button type="button" onClick={refreshProjectDetail} disabled={!project || busy}>
                <RefreshCw size={15} />
                刷新
              </button>
              <span>{project ? `项目：${project.id}` : "尚未生成"}</span>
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

          <div className="detail-status-grid">
            <div><CheckCircle2 size={16} />分屏 {screens.length}/{targetScreenCount}</div>
            <div><FileImage size={16} />图片 {generatedCount}/{screens.length || targetScreenCount}</div>
            <div className={riskCount ? "warn" : ""}><AlertTriangle size={16} />风险 {riskCount}</div>
          </div>

          {screens.length === 0 ? (
            <div className="detail-empty detail-empty-plan">
              <strong>等待生成详情页结构</strong>
              <span>点击左侧“生成详情页方案”后，这里会自动展示 3 到 5 个分屏：首屏卖点、痛点场景、核心功能、参数细节和使用场景。</span>
            </div>
          ) : screens.map((screen, index) => (
            <DetailPageScreenEditor
              key={screen.id}
              screen={screen}
              saving={busy}
              imageBusy={imageTaskIds.includes(screen.id)}
              onChange={(next) => setScreens((prev) => prev.map((row) => row.id === next.id ? next : row))}
              onSave={() => saveScreen(index)}
              onGenerateImage={() => generateImage(screen)}
            />
          ))}
        </section>
      </section>

      <ImageLightbox image={previewImage} onClose={() => setPreviewImage(null)} />
    </main>
  );
}

export default DetailPagePage;
