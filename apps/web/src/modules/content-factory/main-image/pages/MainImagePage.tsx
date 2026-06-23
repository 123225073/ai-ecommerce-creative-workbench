import {
  Download,
  Menu,
  RefreshCw,
  Settings,
  Sparkles,
  Wand2,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ImageLightbox, type ImageLightboxItem } from "../../../../shared/components/ImageLightbox";
import { FileCenterUpload } from "../components/FileCenterUpload";
import { GenerationSettingsPanel } from "../components/GenerationSettingsPanel";
import { MainImageResultGallery } from "../components/MainImageResultGallery";
import { TaskProgressPanel } from "../components/TaskProgressPanel";
import {
  DEFAULT_MULTI_VIEW_REFERENCE_PROMPT,
  DEFAULT_REQUIREMENTS_OPTIMIZER_PROMPT,
  buildMainImagePromptPreview,
  useMainImageGeneration,
} from "../hooks/useMainImageGeneration";
import type { MainImageGeneratedAsset } from "../types";
import "../main-image.css";

export function MainImagePage({
  onOpenSettings,
  imageModelName,
  imageModelConfigId,
  designPrompt,
  promptModelConfigId,
}: {
  onOpenSettings?: () => void;
  imageModelName?: string;
  imageModelConfigId?: string;
  designPrompt?: string;
  promptModelConfigId?: string;
}) {
  const state = useMainImageGeneration();
  const [previewImage, setPreviewImage] = useState<ImageLightboxItem | null>(null);
  const [multiViewPromptOpen, setMultiViewPromptOpen] = useState(false);
  const [multiViewPrompt, setMultiViewPrompt] = useState(DEFAULT_MULTI_VIEW_REFERENCE_PROMPT);
  const [finalPromptOpen, setFinalPromptOpen] = useState(false);
  const [requirementsEditorOpen, setRequirementsEditorOpen] = useState(false);
  const [optimizerPromptOpen, setOptimizerPromptOpen] = useState(false);
  const [optimizerPrompt, setOptimizerPrompt] = useState(DEFAULT_REQUIREMENTS_OPTIMIZER_PROMPT);
  useEffect(() => {
    if (!imageModelConfigId) return;
    state.setForm((current) => (
      current.modelConfigId === imageModelConfigId ? current : { ...current, modelConfigId: imageModelConfigId }
    ));
  }, [imageModelConfigId, state.setForm]);

  const taskRecord = state.task ? state.records.find((record) => record.taskId === state.task?.taskId) : undefined;
  const latestAssets = state.task?.result?.generatedAssets?.length
    ? state.task.result.generatedAssets
    : taskRecord?.generatedAssets?.length
      ? taskRecord.generatedAssets
      : state.records[0]?.generatedAssets || [];
  const squareAsset = latestAssets.find((asset) => asset.ratio === "1:1");
  const verticalAsset = latestAssets.find((asset) => asset.ratio === "3:4");
  const selectedImageModel = imageModelName || state.form.modelConfigId || "默认图片模型";
  const taskIsActive = state.generationBusy || state.taskIsActive;
  const finalPrompt = useMemo(() => buildMainImagePromptPreview({
    form: state.form,
    systemPrompt: designPrompt,
    referenceCount: state.referenceFiles.length,
    productCount: state.productFiles.length,
    cutoutCount: state.cutoutFiles.length,
    multiViewCount: state.multiViewFiles.length,
  }), [designPrompt, state.form, state.referenceFiles.length, state.productFiles.length, state.cutoutFiles.length, state.multiViewFiles.length]);

  return (
    <main className="mi-page">
      <header className="mi-topbar">
        <div className="mi-title-row">
          <button className="mi-icon-button" type="button" aria-label="折叠左侧目录">
            <Menu size={18} />
          </button>
          <div>
            <span>内容创作 / 主图设计</span>
            <h1>AI-002 主图设计</h1>
          </div>
        </div>
        <div className="mi-top-actions">
          <span className="mi-model-pill">图片模型：{selectedImageModel}</span>
          <button className="mi-primary small" type="button" onClick={onOpenSettings}>
            <Settings size={16} />
            设置
          </button>
        </div>
      </header>

      {state.notice && (
        <div className={`mi-notice ${state.notice?.type || "ok"}`}>
          <span>{state.notice.text}</span>
          <button type="button" onClick={() => state.setNotice(null)} aria-label="关闭提示"><X size={14} /></button>
        </div>
      )}

      <section className="mi-workspace-grid">
        <section className="mi-panel mi-source-panel">
          <div className="mi-panel-heading">
            <div>
              <p className="mi-eyebrow">STEP 1</p>
              <h2>素材与卖点</h2>
            </div>
            <span className="mi-tiny-badge">{state.referenceFiles.length + state.productFiles.length + state.cutoutFiles.length + state.multiViewFiles.length} 张参考</span>
          </div>
          <div className="mi-panel-scroll">
            <FileCenterUpload
              title="参考主图"
              description="只学习风格、构图、背景和排版；商品本体以商品图/抠图为准。"
              purpose="main_image_reference"
              files={state.referenceFiles}
              onUpload={state.uploadFiles}
              onRemoveFile={state.removeFile}
              onPreviewImage={setPreviewImage}
            />

            <FileCenterUpload
              title="商品图处理"
              description="至少上传 1 张商品图；抠图结果可继续作为主图参考。"
              purpose="main_image_product_original"
              files={state.productFiles}
              cutoutFiles={state.cutoutFiles}
              cutoutProcessingFileId={state.cutoutProcessingFileId}
              cutoutProcessingFileIds={state.cutoutProcessingFileIds}
              cutoutBatchProgress={state.cutoutBatchProgress}
              cutoutFailureMessages={state.cutoutFailureMessages}
              multiViewFiles={state.multiViewFiles}
              multiViewBusy={state.multiViewBusy}
              multiViewTask={state.multiViewTask}
              onUpload={state.uploadFiles}
              onUploadCutoutFiles={(files) => state.uploadFiles(files, "main_image_product_cutout")}
              onRemoveFile={state.removeFile}
              onCreateCutout={state.createCutoutFromProduct}
              onCreateMissingCutouts={state.createMissingCutoutsFromProducts}
              onCreateMultiViewReference={() => setMultiViewPromptOpen(true)}
              onRemoveCutout={state.removeCutoutForProduct}
              onPreviewImage={setPreviewImage}
              showCutoutPreview
            />

            <GenerationSettingsPanel
              form={state.form}
              modelName={selectedImageModel}
              requirementsOptimizing={state.requirementsOptimizing}
              onChange={state.setForm}
              onOptimizeRequirements={() => setOptimizerPromptOpen(true)}
              onExpandRequirements={() => setRequirementsEditorOpen(true)}
            />
          </div>
        </section>

        <section className="mi-panel mi-preview-panel">
          <div className="mi-panel-heading">
            <div>
              <p className="mi-eyebrow">STEP 2</p>
              <h2>双尺寸主图预览</h2>
            </div>
            <span className="mi-tiny-badge">1440 输出</span>
          </div>

          <div className="mi-preview-stage">
            <GeneratedPreviewCard
              title="1:1 主图"
              subtitle="1440×1440"
              asset={squareAsset}
              ratio="1:1"
              busy={taskIsActive}
              progress={state.task?.progress}
              message={state.task?.message}
              onPreviewImage={setPreviewImage}
              onRegenerate={() => state.generate(["1:1"])}
            />
            <GeneratedPreviewCard
              title="3:4 主图"
              subtitle="1440×1920"
              asset={verticalAsset}
              ratio="3:4"
              busy={taskIsActive}
              progress={state.task?.progress}
              message={state.task?.message}
              onPreviewImage={setPreviewImage}
              onRegenerate={() => state.generate(["3:4"])}
            />
          </div>

          <TaskProgressPanel task={state.task} />

          <div className="mi-generate-actions">
            <button className="mi-primary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(undefined, designPrompt)}>
              <Sparkles size={17} />
              生成双尺寸主图
            </button>
            <button className="mi-secondary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(["1:1"], designPrompt)}>
              只生成 1:1
            </button>
            <button className="mi-secondary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(["3:4"], designPrompt)}>
              只生成 3:4
            </button>
            <button className="mi-secondary" type="button" onClick={() => setFinalPromptOpen(true)}>
              查看提示词
            </button>
          </div>
          <p className="mi-flow-note">参考主图只影响背景、构图、排版和光感；商品颜色和结构以商品图/抠图为准。生成前可查看最终提示词。</p>
        </section>

        <MainImageResultGallery
          records={state.records}
          task={state.task}
          form={state.form}
          referenceCount={state.referenceFiles.length}
          productCount={state.productFiles.length}
          cutoutCount={state.cutoutFiles.length}
          onPreviewImage={setPreviewImage}
        />
      </section>
      <ImageLightbox image={previewImage} onClose={() => setPreviewImage(null)} />
      {finalPromptOpen ? (
        <PromptReadonlyDialog
          title="最终生图提示词"
          label="主图生成"
          value={finalPrompt}
          onClose={() => setFinalPromptOpen(false)}
        />
      ) : null}
      {requirementsEditorOpen ? (
        <PromptEditDialog
          title="放大编辑设计要求"
          label="设计要求"
          value={state.form.requirements}
          hint="这里编辑的是最终生图提示词的一部分；点击生成时，系统会再拼接商品标题、卖点、价格、风格、素材使用规则和合规约束。"
          onChange={(value) => state.setForm((current) => ({ ...current, requirements: value }))}
          onClose={() => setRequirementsEditorOpen(false)}
        />
      ) : null}
      {optimizerPromptOpen ? (
        <RequirementsOptimizerDialog
          value={optimizerPrompt}
          busy={state.requirementsOptimizing}
          onChange={setOptimizerPrompt}
          onClose={() => setOptimizerPromptOpen(false)}
          onConfirm={() => {
            setOptimizerPromptOpen(false);
            void state.optimizeRequirements(optimizerPrompt, promptModelConfigId);
          }}
        />
      ) : null}
      {multiViewPromptOpen ? (
        <MultiViewPromptDialog
          value={multiViewPrompt}
          busy={state.multiViewBusy}
          disabled={!state.productFiles.length && !state.cutoutFiles.length}
          onChange={setMultiViewPrompt}
          onClose={() => setMultiViewPromptOpen(false)}
          onConfirm={() => {
            setMultiViewPromptOpen(false);
            void state.createMultiViewReference(undefined, multiViewPrompt);
          }}
        />
      ) : null}
    </main>
  );
}

function PromptReadonlyDialog({
  title,
  label,
  value,
  onClose,
}: {
  title: string;
  label: string;
  value: string;
  onClose: () => void;
}) {
  return (
    <div className="mi-dialog-backdrop" role="presentation">
      <section className="mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-final-prompt-title">
        <div className="mi-dialog-head">
          <div>
            <span>{label}</span>
            <h2 id="mi-final-prompt-title">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭提示词弹窗">
            <X size={16} />
          </button>
        </div>
        <textarea value={value} readOnly rows={12} aria-label={title} />
        <p className="mi-dialog-hint">这里展示的是本次点击生成时会提交给图片模型的完整文字指令。图片素材会另外作为文件一起传给模型。</p>
      </section>
    </div>
  );
}

function PromptEditDialog({
  title,
  label,
  value,
  hint,
  onChange,
  onClose,
}: {
  title: string;
  label: string;
  value: string;
  hint: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="mi-dialog-backdrop" role="presentation">
      <section className="mi-dialog mi-dialog-wide" role="dialog" aria-modal="true" aria-labelledby="mi-edit-prompt-title">
        <div className="mi-dialog-head">
          <div>
            <span>{label}</span>
            <h2 id="mi-edit-prompt-title">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭放大编辑弹窗">
            <X size={16} />
          </button>
        </div>
        <textarea value={value} onChange={(event) => onChange(event.currentTarget.value)} rows={16} aria-label={title} />
        <p className="mi-dialog-hint">{hint}</p>
        <div className="mi-dialog-actions">
          <button className="mi-primary" type="button" onClick={onClose}>
            完成
          </button>
        </div>
      </section>
    </div>
  );
}

function RequirementsOptimizerDialog({
  value,
  busy,
  onChange,
  onClose,
  onConfirm,
}: {
  value: string;
  busy?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const canConfirm = Boolean(value.trim()) && !busy;

  return (
    <div className="mi-dialog-backdrop" role="presentation">
      <section className="mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-optimizer-prompt-title">
        <div className="mi-dialog-head">
          <div>
            <span>设计要求优化</span>
            <h2 id="mi-optimizer-prompt-title">确认 AI 优化提示词</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭设计要求优化弹窗">
            <X size={16} />
          </button>
        </div>
        <textarea
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={12}
          aria-label="设计要求优化系统提示词"
        />
        <p className="mi-dialog-hint">确认后会在后台用语言模型改写“设计要求”，不会直接生成图片；你可以关闭弹窗继续操作页面。</p>
        <div className="mi-dialog-actions">
          <button className="mi-secondary" type="button" onClick={onClose}>
            取消
          </button>
          <button className="mi-primary" type="button" onClick={onConfirm} disabled={!canConfirm}>
            <Wand2 size={16} />
            {busy ? "优化中" : "确认优化"}
          </button>
        </div>
      </section>
    </div>
  );
}

function MultiViewPromptDialog({
  value,
  busy,
  disabled,
  onChange,
  onClose,
  onConfirm,
}: {
  value: string;
  busy?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const canConfirm = Boolean(value.trim()) && !busy && !disabled;

  return (
    <div className="mi-dialog-backdrop" role="presentation">
      <section className="mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-multiview-prompt-title">
        <div className="mi-dialog-head">
          <div>
            <span>多图融合</span>
            <h2 id="mi-multiview-prompt-title">确认融合提示词</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭多图融合提示词弹窗">
            <X size={16} />
          </button>
        </div>
        <textarea
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={12}
          aria-label="多图融合提示词"
        />
        <p className="mi-dialog-hint">确认后只使用抠图图生成多视角主体参考板；没有抠图时才回退使用商品原图，不会混入参考主图。</p>
        <div className="mi-dialog-actions">
          <button className="mi-secondary" type="button" onClick={onClose}>
            取消
          </button>
          <button className="mi-primary" type="button" onClick={onConfirm} disabled={!canConfirm}>
            <Sparkles size={16} />
            {busy ? "生成中" : "确认生成"}
          </button>
        </div>
      </section>
    </div>
  );
}

function GeneratedPreviewCard({
  title,
  subtitle,
  asset,
  ratio,
  busy,
  progress,
  message,
  onPreviewImage,
  onRegenerate,
}: {
  title: string;
  subtitle: string;
  asset?: MainImageGeneratedAsset;
  ratio: "1:1" | "3:4";
  busy?: boolean;
  progress?: number;
  message?: string;
  onPreviewImage?: (image: ImageLightboxItem) => void;
  onRegenerate?: () => void;
}) {
  return (
    <article className={`mi-generated-card ${ratio === "3:4" ? "vertical" : ""}`}>
      <div className="mi-generated-head">
        <div>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
        {asset ? <span><ZoomIn size={13} /> 点击放大</span> : <span className="is-muted">{busy ? "正在生成" : "等待生成"}</span>}
      </div>
      <div className="mi-generated-canvas">
        {asset?.previewUrl ? (
          <button
            className="mi-generated-image-button"
            type="button"
            onClick={() => onPreviewImage?.({
              src: asset.previewUrl || "",
              alt: `${title} 预览`,
              title,
              downloadUrl: asset.downloadUrl,
            })}
          >
            <img className="mi-generated-image" src={asset.previewUrl} alt={`${title} 预览`} />
          </button>
        ) : asset ? (
          <DemoMainImage ratio={ratio} />
        ) : (
          <WaitingPreview ratio={ratio} busy={busy} subtitle={subtitle} progress={progress} message={message} />
        )}
      </div>
      <div className="mi-generated-actions">
        <button type="button" disabled={!asset || busy} onClick={onRegenerate}><RefreshCw size={14} />重新生成</button>
        <button type="button" disabled title="二次优化会在下一轮接入"><Wand2 size={14} />基于此图优化</button>
        <a aria-disabled={!asset} className={!asset ? "is-disabled" : ""} href={asset?.downloadUrl || "#"}><Download size={14} />下载</a>
      </div>
    </article>
  );
}

function DemoMainImage({ ratio }: { ratio: "1:1" | "3:4" }) {
  return (
    <div className={`mi-demo-main-image ${ratio === "3:4" ? "vertical" : ""}`}>
      <div className="mi-demo-copy">
        <strong>纯米电器</strong>
        <span>高端大气 ｜ 内置大容量 ｜ 层级分明</span>
      </div>
      <div className="mi-demo-price">150<span>元</span></div>
      <div className="mi-demo-product" />
      <div className="mi-demo-small-products" />
    </div>
  );
}

function WaitingPreview({
  ratio,
  busy,
  subtitle,
  progress,
  message,
}: {
  ratio: "1:1" | "3:4";
  busy?: boolean;
  subtitle: string;
  progress?: number;
  message?: string;
}) {
  if (busy) {
    const progressValue = Math.max(8, Math.min(96, Math.round(progress ?? 18)));
    return (
      <div className={`mi-generation-preview ${ratio === "3:4" ? "vertical" : ""}`}>
        <div className="mi-generation-field">
          <span className="mi-generation-scan" />
          <span className="mi-generation-spark s1" />
          <span className="mi-generation-spark s2" />
          <span className="mi-generation-spark s3" />
          <div className="mi-generation-core">
            <Sparkles size={24} />
          </div>
        </div>
        <div className="mi-generation-copy">
          <span>AI 正在生图</span>
          <strong>{message || `正在生成 ${ratio} 主图`}</strong>
        </div>
        <div className="mi-generation-bar" aria-label={`生成进度 ${progressValue}%`}>
          <span style={{ width: `${progressValue}%` }} />
        </div>
        <div className="mi-generation-meta">
          <span>{subtitle}</span>
          <strong>{progressValue}%</strong>
        </div>
      </div>
    );
  }

  return (
    <div className={`mi-waiting-preview ${ratio === "3:4" ? "vertical" : ""}`}>
      <div className="mi-waiting-grid" />
      <div className="mi-waiting-copy">
        <span>{subtitle}</span>
        <strong>{`等待生成 ${ratio} 主图`}</strong>
        <em>上传商品图并点击生成后，这里会展示预览</em>
      </div>
      <div className="mi-waiting-product" />
      <div className="mi-waiting-price" />
      <div className="mi-waiting-badge" />
    </div>
  );
}

export default MainImagePage;
