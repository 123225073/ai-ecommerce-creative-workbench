import {
  Bot,
  CheckCircle2,
  Copy,
  Download,
  Eye,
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
  displayableMainImageFinalPrompt,
  useMainImageGeneration,
} from "../hooks/useMainImageGeneration";
import type { MainImageAgentCampaignResponse, MainImageAgentVariant, MainImageFormState, MainImageGeneratedAsset, MainImageTaskSnapshot } from "../types";
import type { MainImageAspectRatio } from "../types";
import "../main-image.css";

type GenerationPromptDialogState = {
  mode: "regenerate" | "optimize";
  source?: "manual" | "agent";
  title: string;
  ratios: MainImageAspectRatio[];
  baseAsset?: MainImageGeneratedAsset;
  prompt: string;
};

type ReadonlyPromptDialogState = {
  title: string;
  label: string;
  value: string;
};

type MainImageGenerationState = ReturnType<typeof useMainImageGeneration>;

const PENDING_FINAL_PROMPT_MESSAGE = "最终生图提示词生成完成后会显示在这里。";

export function MainImagePage({
  onOpenSettings,
  imageModelName,
  imageModelConfigId,
  designPrompt,
  promptModelConfigId,
  imagePromptModelConfigId,
  plannerModelConfigId,
}: {
  onOpenSettings?: () => void;
  imageModelName?: string;
  imageModelConfigId?: string;
  designPrompt?: string;
  promptModelConfigId?: string;
  imagePromptModelConfigId?: string;
  plannerModelConfigId?: string;
}) {
  const state = useMainImageGeneration();
  const [previewImage, setPreviewImage] = useState<ImageLightboxItem | null>(null);
  const [workMode, setWorkMode] = useState<"manual" | "agent">("agent");
  const [agentBrief, setAgentBrief] = useState("给这款商品自动生成一批高质量电商主图，包含搜索首图、质感棚拍、卖点解释和轻活动版本");
  const [agentPlatform, setAgentPlatform] = useState("京东/天猫");
  const [agentVariantCount, setAgentVariantCount] = useState(4);
  const [multiViewPromptOpen, setMultiViewPromptOpen] = useState(false);
  const [multiViewPrompt, setMultiViewPrompt] = useState(DEFAULT_MULTI_VIEW_REFERENCE_PROMPT);
  const [finalPromptOpen, setFinalPromptOpen] = useState(false);
  const [requirementsEditorOpen, setRequirementsEditorOpen] = useState(false);
  const [optimizerPromptOpen, setOptimizerPromptOpen] = useState(false);
  const [optimizerPrompt, setOptimizerPrompt] = useState(DEFAULT_REQUIREMENTS_OPTIMIZER_PROMPT);
  const [generationPromptDialog, setGenerationPromptDialog] = useState<GenerationPromptDialogState | null>(null);
  const [readonlyPromptDialog, setReadonlyPromptDialog] = useState<ReadonlyPromptDialogState | null>(null);
  useEffect(() => {
    if (!imageModelConfigId) return;
    state.setForm((current) => (
      current.modelConfigId === imageModelConfigId ? current : { ...current, modelConfigId: imageModelConfigId }
    ));
  }, [imageModelConfigId, state.setForm]);

  const taskRecord = state.task ? state.records.find((record) => record.taskId === state.task?.taskId) : undefined;
  const latestAssetsByRatio = useMemo(() => {
    const assets = new Map<"1:1" | "3:4", MainImageGeneratedAsset>();
    const records = [state.task?.result, taskRecord, ...state.records].filter(Boolean);
    records.forEach((record) => {
      record?.generatedAssets?.forEach((asset) => {
        if (!assets.has(asset.ratio)) assets.set(asset.ratio, asset);
      });
    });
    return assets;
  }, [state.task?.result, taskRecord, state.records]);
  const selectedImageModel = imageModelName || state.form.modelConfigId || "默认图片模型";
  const manualBusy = state.generationBusy || state.taskIsActive;
  const agentBusy = state.agentBusy || state.agentTaskIsActive;
  const taskIsActive = manualBusy || agentBusy;
  const activeRatioSet = useMemo(() => new Set(state.activeGenerationRatios), [state.activeGenerationRatios]);
  const squareAsset = manualBusy && activeRatioSet.has("1:1") ? undefined : latestAssetsByRatio.get("1:1");
  const verticalAsset = manualBusy && activeRatioSet.has("3:4") ? undefined : latestAssetsByRatio.get("3:4");
  const finalPrompt = useMemo(() => (
    displayableMainImageFinalPrompt(state.task?.result?.prompt)
    || displayableMainImageFinalPrompt(taskRecord?.prompt)
  ), [state.task?.result?.prompt, taskRecord?.prompt]);
  const showFinalPrompt = () => {
    if (!finalPrompt) {
      state.setNotice({ type: "warn", text: "最终生图提示词会在后台生成完成后显示；系统提示词和规则不会在这里展示。" });
      return;
    }
    setFinalPromptOpen(true);
  };
  const openGenerationPromptDialog = (input: Omit<GenerationPromptDialogState, "prompt">) => {
    setGenerationPromptDialog({
      ...input,
      prompt: input.mode === "optimize"
        ? "请在保留商品主体和当前构图方向的基础上，提升画面质感、文字层级和电商完成度。"
        : "请重新生成一版更干净、更高级、更符合卖点表达的主图。",
    });
  };
  const openAgentVariantRegenerationDialog = (variant: MainImageAgentVariant) => {
    setGenerationPromptDialog({
      mode: "regenerate",
      source: "agent",
      title: `按「${variant.name}」重新生成`,
      ratios: variant.outputRatios,
      prompt: buildAgentVariantAdjustmentPrompt({
        variant,
        brief: agentBrief,
        platform: agentPlatform,
        originalRequirements: state.form.requirements,
      }),
    });
  };
  const copyPromptToClipboard = async (prompt: string) => {
    if (!prompt.trim() || prompt === PENDING_FINAL_PROMPT_MESSAGE) {
      state.setNotice({ type: "warn", text: "最终生图提示词生成完成后才能复制。" });
      return;
    }
    try {
      await navigator.clipboard.writeText(prompt);
      state.setNotice({ type: "ok", text: "提示词已复制，可用于下一轮重新生成。" });
    } catch {
      state.setNotice({ type: "warn", text: "当前浏览器不允许自动复制，请在提示词框中手动选择复制。" });
    }
  };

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
          <button className="mi-secondary small" type="button" onClick={state.resetWorkbench} disabled={taskIsActive} title="清除当前页面缓存，恢复到初始页面。不会删除文件中心和后端历史任务。">
            <RefreshCw size={16} />
            重置本页
          </button>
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

      <section className="mi-mode-bar mi-mode-tabs" aria-label="主图工作模式">
        <button className={workMode === "agent" ? "active" : ""} type="button" onClick={() => setWorkMode("agent")}>
          <Bot size={16} />
          AI 自动生成
        </button>
        <button className={workMode === "manual" ? "active" : ""} type="button" onClick={() => setWorkMode("manual")}>
          <Wand2 size={16} />
          手工生成
        </button>
        <span>{workMode === "manual" ? "人工控制提示词、尺寸和单图精修，适合稳定出图。" : "上传产品图即可批量生成候选，标题、卖点和设计要求可选补充。"}</span>
      </section>

      {workMode === "agent" ? (
        <MainImageAutoExploreView
          state={state}
          selectedImageModel={selectedImageModel}
          designPrompt={designPrompt}
          imagePromptModelConfigId={imagePromptModelConfigId}
          plannerModelConfigId={plannerModelConfigId}
          finalPrompt={finalPrompt}
          agentBrief={agentBrief}
          agentPlatform={agentPlatform}
          agentVariantCount={agentVariantCount}
          taskIsActive={taskIsActive}
          regenerationBusy={manualBusy}
          onBriefChange={setAgentBrief}
          onPlatformChange={setAgentPlatform}
          onVariantCountChange={setAgentVariantCount}
          onPreviewImage={setPreviewImage}
          onOpenMultiViewPrompt={() => setMultiViewPromptOpen(true)}
          onOpenRequirementsOptimizer={() => setOptimizerPromptOpen(true)}
          onOpenRequirementsEditor={() => setRequirementsEditorOpen(true)}
          onShowFinalPrompt={showFinalPrompt}
          onCopyPrompt={copyPromptToClipboard}
          onOpenPromptDialog={setReadonlyPromptDialog}
          onRegenerateVariant={openAgentVariantRegenerationDialog}
        />
      ) : (
        <MainImageManualRefineView
          state={state}
          selectedImageModel={selectedImageModel}
          designPrompt={designPrompt}
          imagePromptModelConfigId={imagePromptModelConfigId}
          taskIsActive={taskIsActive}
          manualBusy={manualBusy}
          activeRatioSet={activeRatioSet}
          squareAsset={squareAsset}
          verticalAsset={verticalAsset}
          onPreviewImage={setPreviewImage}
          onOpenMultiViewPrompt={() => setMultiViewPromptOpen(true)}
          onOpenRequirementsOptimizer={() => setOptimizerPromptOpen(true)}
          onOpenRequirementsEditor={() => setRequirementsEditorOpen(true)}
          onShowFinalPrompt={showFinalPrompt}
          onOpenGenerationPrompt={openGenerationPromptDialog}
        />
      )}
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
      {generationPromptDialog ? (
        <GenerationPromptDialog
          value={generationPromptDialog.prompt}
          title={generationPromptDialog.title}
          mode={generationPromptDialog.mode}
          busy={generationPromptDialog.source === "agent" ? manualBusy : taskIsActive}
          onChange={(prompt) => setGenerationPromptDialog((current) => current ? { ...current, prompt } : current)}
          onClose={() => setGenerationPromptDialog(null)}
          onConfirm={() => {
            const dialog = generationPromptDialog;
            setGenerationPromptDialog(null);
            if (dialog.source === "agent") {
              void state.generateAgentVariant(dialog.ratios, {
                adjustmentPrompt: dialog.prompt,
                systemPrompt: designPrompt,
                promptModelConfigId: imagePromptModelConfigId,
              });
            } else {
              void state.generate(dialog.ratios, {
                baseAsset: dialog.baseAsset,
                adjustmentPrompt: dialog.prompt,
                systemPrompt: designPrompt,
                promptModelConfigId: imagePromptModelConfigId,
              });
            }
          }}
        />
      ) : null}
      {readonlyPromptDialog ? (
        <PromptReadonlyDialog
          title={readonlyPromptDialog.title}
          label={readonlyPromptDialog.label}
          value={readonlyPromptDialog.value}
          onClose={() => setReadonlyPromptDialog(null)}
        />
      ) : null}
    </main>
  );
}

function buildAgentVariantRequirements({
  variant,
  brief,
  platform,
  originalRequirements,
}: {
  variant: MainImageAgentVariant;
  brief: string;
  platform: string;
  originalRequirements: string;
}) {
  return [
    `AI 自动模式方案：${variant.name}`,
    `用户一句话目标：${brief}`,
    `目标平台：${platform || "通用电商平台"}`,
    `视觉方向：${variant.angle}`,
    `方案要求：${variant.requirements}`,
    originalRequirements.trim() ? `用户补充要求：${originalRequirements}` : "用户未补充设计要求：系统按商品真实、平台主图规范和差异化候选自动规划。",
    "自动模式输出目标：本轮不是单图精修，而是生成可供挑选的差异化候选；每张图都必须能独立成为平台主图候选。",
    "质检底线：商品完整不变形、不裁切、不遮挡；白色/浅色商品保留边缘和材质；文字少而清楚；价格/参数必须来自输入；不添加无来源认证、销量、功效、品牌授权或平台标识。",
  ].join("\n");
}

function buildAgentVariantAdjustmentPrompt(input: {
  variant: MainImageAgentVariant;
  brief: string;
  platform: string;
  originalRequirements: string;
}) {
  return buildAgentVariantRequirements(input);
}

function MainImageSourcePanel({
  state,
  selectedImageModel,
  mode = "manual",
  stepLabel,
  title,
  onPreviewImage,
  onOpenMultiViewPrompt,
  onOpenRequirementsOptimizer,
  onOpenRequirementsEditor,
}: {
  state: MainImageGenerationState;
  selectedImageModel: string;
  mode?: "manual" | "agent";
  stepLabel: string;
  title: string;
  onPreviewImage: (image: ImageLightboxItem) => void;
  onOpenMultiViewPrompt: () => void;
  onOpenRequirementsOptimizer: () => void;
  onOpenRequirementsEditor: () => void;
}) {
  const isAgent = mode === "agent";
  const sourceCount = isAgent
    ? state.productFiles.length + state.cutoutFiles.length
    : state.referenceFiles.length + state.productFiles.length + state.cutoutFiles.length + state.multiViewFiles.length;

  return (
    <section className="mi-panel mi-source-panel">
      <div className="mi-panel-heading">
        <div>
          <p className="mi-eyebrow">{stepLabel}</p>
          <h2>{title}</h2>
        </div>
        <span className="mi-tiny-badge">{sourceCount} 张{isAgent ? "产品图" : "参考"}</span>
      </div>
      <div className="mi-panel-scroll">
        <FileCenterUpload
          title={isAgent ? "产品图" : "商品图处理"}
          description={isAgent ? "上传产品图后即可启动 AI 自动生成；抠图和融合参考可作为辅助素材。" : "至少上传 1 张商品图；抠图结果可继续作为主图参考。"}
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
          onCreateMultiViewReference={onOpenMultiViewPrompt}
          onRemoveCutout={state.removeCutoutForProduct}
          onPreviewImage={onPreviewImage}
          showCutoutPreview
        />

        {isAgent ? (
          <>
            <AutoSourceSummary state={state} selectedImageModel={selectedImageModel} />
            <details className="mi-auto-advanced">
              <summary>高级补充：参考图、卖点和设计要求</summary>
              <FileCenterUpload
                title="参考主图"
                description="可选。只学习风格、构图、背景和排版；商品本体以商品图/抠图为准。"
                purpose="main_image_reference"
                files={state.referenceFiles}
                onUpload={state.uploadFiles}
                onRemoveFile={state.removeFile}
                onPreviewImage={onPreviewImage}
              />
              <GenerationSettingsPanel
                form={state.form}
                modelName={selectedImageModel}
                requirementsOptimizing={state.requirementsOptimizing}
                onChange={state.setForm}
                onOptimizeRequirements={onOpenRequirementsOptimizer}
                onExpandRequirements={onOpenRequirementsEditor}
              />
            </details>
          </>
        ) : (
          <>
            <FileCenterUpload
              title="参考主图"
              description="只学习风格、构图、背景和排版；商品本体以商品图/抠图为准。"
              purpose="main_image_reference"
              files={state.referenceFiles}
              onUpload={state.uploadFiles}
              onRemoveFile={state.removeFile}
              onPreviewImage={onPreviewImage}
            />
            <GenerationSettingsPanel
              form={state.form}
              modelName={selectedImageModel}
              requirementsOptimizing={state.requirementsOptimizing}
              onChange={state.setForm}
              onOptimizeRequirements={onOpenRequirementsOptimizer}
              onExpandRequirements={onOpenRequirementsEditor}
            />
          </>
        )}
      </div>
    </section>
  );
}

function AutoSourceSummary({ state, selectedImageModel }: { state: MainImageGenerationState; selectedImageModel: string }) {
  const optionalCopy = [
    state.form.productTitle.trim() ? `标题：${state.form.productTitle.trim()}` : "标题：AI 自动理解",
    state.form.sellingPoints.some((point) => point.trim()) ? "卖点：已补充" : "卖点：AI 自动规划",
    state.form.requirements.trim() ? "设计要求：已补充" : "设计要求：系统内置提示词",
  ];
  return (
    <section className="mi-auto-source-summary">
      <div>
        <strong>{state.hasProductSource ? "产品图已就绪" : "等待产品图"}</strong>
        <span>{state.hasProductSource ? `将生成 ${state.form.outputRatios.join("、")} 候选图` : "上传后即可启动自动生成"}</span>
      </div>
      <ul>
        {optionalCopy.map((item) => (
          <li key={item}><CheckCircle2 size={14} /> {item}</li>
        ))}
        <li><CheckCircle2 size={14} /> 模型：{selectedImageModel}</li>
      </ul>
    </section>
  );
}

function WorkflowBoundaryPanel({ mode }: { mode: "manual" | "agent" }) {
  const isAgent = mode === "agent";
  const items = isAgent
    ? [
      "上传产品图即可启动，标题、卖点和设计要求都是可选补充。",
      "系统会拆成商品理解、方案策划、批量生成、质检推荐四步。",
      "自动页签只处理方案级重新生成；具体单图微调放到手工生成页签。",
    ]
    : [
      "适合已有方向、要稳定控制标题、卖点、价格和尺寸。",
      "生成前可查看最终提示词，确认后再出双尺寸或单尺寸。",
      "历史图里的重新生成和基于此图优化只在手工生成页签出现。",
    ];
  return (
    <section className="mi-mode-guide">
      <div>
        {isAgent ? <Bot size={18} /> : <Wand2 size={18} />}
        <strong>{isAgent ? "AI 自动生成：看得见的 Agent 流程" : "手工生成：稳定可控的精修工作台"}</strong>
      </div>
      <ul>
        {items.map((item) => (
          <li key={item}><CheckCircle2 size={14} /> {item}</li>
        ))}
      </ul>
    </section>
  );
}

function MainImageAutoExploreView({
  state,
  selectedImageModel,
  designPrompt,
  imagePromptModelConfigId,
  plannerModelConfigId,
  finalPrompt,
  agentBrief,
  agentPlatform,
  agentVariantCount,
  taskIsActive,
  regenerationBusy,
  onBriefChange,
  onPlatformChange,
  onVariantCountChange,
  onPreviewImage,
  onOpenMultiViewPrompt,
  onOpenRequirementsOptimizer,
  onOpenRequirementsEditor,
  onShowFinalPrompt,
  onCopyPrompt,
  onOpenPromptDialog,
  onRegenerateVariant,
}: {
  state: MainImageGenerationState;
  selectedImageModel: string;
  designPrompt?: string;
  imagePromptModelConfigId?: string;
  plannerModelConfigId?: string;
  finalPrompt: string;
  agentBrief: string;
  agentPlatform: string;
  agentVariantCount: number;
  taskIsActive: boolean;
  regenerationBusy: boolean;
  onBriefChange: (value: string) => void;
  onPlatformChange: (value: string) => void;
  onVariantCountChange: (value: number) => void;
  onPreviewImage: (image: ImageLightboxItem) => void;
  onOpenMultiViewPrompt: () => void;
  onOpenRequirementsOptimizer: () => void;
  onOpenRequirementsEditor: () => void;
  onShowFinalPrompt: () => void;
  onCopyPrompt: (prompt: string) => Promise<void>;
  onOpenPromptDialog: (dialog: ReadonlyPromptDialogState) => void;
  onRegenerateVariant: (variant: MainImageAgentVariant) => void;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const variants = state.agentCampaign?.variants || [];
  useEffect(() => {
    if (!variants.length) {
      setSelectedVariantId(null);
      return;
    }
    setSelectedVariantId((current) => (
      current && variants.some((variant) => variant.id === current) ? current : variants[0].id
    ));
  }, [state.agentCampaign?.campaignId, variants.length]);
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) || variants[0];
  const promptForVariant = (variant: MainImageAgentVariant) => {
    const taskPrompt = state.agentTasks.find((task) => task.recordId === variant.recordId || task.taskId === variant.taskId)?.result?.prompt;
    const recordPrompt = state.records.find((record) => record.id === variant.recordId || record.taskId === variant.taskId)?.prompt;
    return displayableMainImageFinalPrompt(taskPrompt) || displayableMainImageFinalPrompt(recordPrompt);
  };
  const selectedPrompt = selectedVariant
    ? promptForVariant(selectedVariant) || PENDING_FINAL_PROMPT_MESSAGE
    : finalPrompt;
  const autoBusy = state.agentBusy || state.agentTaskIsActive || state.generationBusy || state.taskIsActive;
  const openVariantPrompt = (variant: MainImageAgentVariant) => {
    const prompt = promptForVariant(variant);
    if (!prompt) {
      state.setNotice({ type: "warn", text: "该方案的最终生图提示词还在生成中，完成后再查看。" });
      return;
    }
    onOpenPromptDialog({
      title: `${variant.name} 方案提示词`,
      label: "AI 自动生成",
      value: prompt,
    });
  };

  return (
    <>
      <WorkflowBoundaryPanel mode="agent" />
      <section className="mi-workspace-grid mi-auto-workspace-grid">
        <MainImageSourcePanel
          state={state}
          selectedImageModel={selectedImageModel}
          mode="agent"
          stepLabel="STEP 1"
          title="上传产品图"
          onPreviewImage={onPreviewImage}
          onOpenMultiViewPrompt={onOpenMultiViewPrompt}
          onOpenRequirementsOptimizer={onOpenRequirementsOptimizer}
          onOpenRequirementsEditor={onOpenRequirementsEditor}
        />

        <section className="mi-panel mi-auto-flow-panel">
          <div className="mi-panel-heading">
            <div>
              <p className="mi-eyebrow">STEP 2</p>
              <h2>AI 自动生成流程</h2>
            </div>
            <span className="mi-tiny-badge">{variants.length ? `${variants.length} 套候选` : "多 Agent"}</span>
          </div>
          <div className="mi-panel-scroll mi-auto-flow-scroll">
            <AgentAutomationPanel
              brief={agentBrief}
              platform={agentPlatform}
              variantCount={agentVariantCount}
              estimatedImageCount={agentVariantCount * Math.max(1, state.form.outputRatios.length)}
              busy={state.agentBusy || state.agentTaskIsActive}
              canGenerate={state.canAutoGenerate}
              onBriefChange={onBriefChange}
              onPlatformChange={onPlatformChange}
              onVariantCountChange={onVariantCountChange}
              onRun={() => void state.generateAgentCampaign({
                brief: agentBrief,
                targetPlatform: agentPlatform,
                variantCount: agentVariantCount,
                systemPrompt: designPrompt,
                promptModelConfigId: imagePromptModelConfigId,
                plannerModelConfigId,
              })}
            />

            <AgentOutputBoard
              campaign={state.agentCampaign}
              tasks={state.agentTasks}
              selectedVariantId={selectedVariant?.id}
              busy={autoBusy}
              onPreviewImage={onPreviewImage}
              onSelectVariant={setSelectedVariantId}
              onOpenVariantPrompt={openVariantPrompt}
              onRegenerateVariant={onRegenerateVariant}
            />

            <AgentLiveBoard campaign={state.agentCampaign} tasks={state.agentTasks} busy={autoBusy} />

            {state.agentCampaign ? (
              <AgentCampaignPanel
                campaign={state.agentCampaign}
                tasks={state.agentTasks}
                selectedVariantId={selectedVariant?.id}
                onSelectVariant={setSelectedVariantId}
                onOpenVariantPrompt={openVariantPrompt}
                onRegenerateVariant={onRegenerateVariant}
              />
            ) : (
              <AgentEmptyState />
            )}

            <AgentPromptPanel
              prompt={selectedPrompt}
              selectedVariant={selectedVariant}
              hasCampaign={Boolean(state.agentCampaign)}
              busy={regenerationBusy}
              onShowFinalPrompt={onShowFinalPrompt}
              onCopyPrompt={onCopyPrompt}
              onOpenSelectedPrompt={() => selectedVariant && openVariantPrompt(selectedVariant)}
              onRegenerateVariant={onRegenerateVariant}
            />

            {state.task ? <TaskProgressPanel task={state.task} /> : null}
          </div>
        </section>

        <MainImageResultGallery
          eyebrow="STEP 3"
          title="自动候选与下载"
          emptyTitle="还没有自动候选图"
          emptyDescription="启动 AI 自动生成后，候选图会进入这里；自动页签只支持放大、下载和删除。"
          records={state.records}
          task={state.task}
          form={state.form}
          referenceCount={state.referenceFiles.length}
          productCount={state.productFiles.length}
          cutoutCount={state.cutoutFiles.length}
          qualityMode="agent"
          busy={taskIsActive || state.historyBusy}
          leadingContent={(
            <AgentHistoryProgressSummary
              campaign={state.agentCampaign}
              tasks={state.agentTasks}
              onOpenVariantPrompt={openVariantPrompt}
              onRegenerateVariant={onRegenerateVariant}
            />
          )}
          showRefineActions={false}
          onPreviewImage={onPreviewImage}
          onDeleteAsset={state.deleteGeneratedAsset}
          onDeleteAssets={state.deleteGeneratedAssets}
        />
      </section>
    </>
  );
}

function MainImageManualRefineView({
  state,
  selectedImageModel,
  designPrompt,
  imagePromptModelConfigId,
  taskIsActive,
  manualBusy,
  activeRatioSet,
  squareAsset,
  verticalAsset,
  onPreviewImage,
  onOpenMultiViewPrompt,
  onOpenRequirementsOptimizer,
  onOpenRequirementsEditor,
  onShowFinalPrompt,
  onOpenGenerationPrompt,
}: {
  state: MainImageGenerationState;
  selectedImageModel: string;
  designPrompt?: string;
  imagePromptModelConfigId?: string;
  taskIsActive: boolean;
  manualBusy: boolean;
  activeRatioSet: Set<MainImageAspectRatio>;
  squareAsset?: MainImageGeneratedAsset;
  verticalAsset?: MainImageGeneratedAsset;
  onPreviewImage: (image: ImageLightboxItem) => void;
  onOpenMultiViewPrompt: () => void;
  onOpenRequirementsOptimizer: () => void;
  onOpenRequirementsEditor: () => void;
  onShowFinalPrompt: () => void;
  onOpenGenerationPrompt: (input: Omit<GenerationPromptDialogState, "prompt">) => void;
}) {
  return (
    <>
      <WorkflowBoundaryPanel mode="manual" />
      <section className="mi-workspace-grid mi-manual-workspace-grid">
        <MainImageSourcePanel
          state={state}
          selectedImageModel={selectedImageModel}
          mode="manual"
          stepLabel="STEP 1"
          title="素材与卖点"
          onPreviewImage={onPreviewImage}
          onOpenMultiViewPrompt={onOpenMultiViewPrompt}
          onOpenRequirementsOptimizer={onOpenRequirementsOptimizer}
          onOpenRequirementsEditor={onOpenRequirementsEditor}
        />

        <section className="mi-panel mi-preview-panel">
          <div className="mi-panel-heading">
            <div>
              <p className="mi-eyebrow">STEP 2</p>
              <h2>手工生成预览</h2>
            </div>
            <span className="mi-tiny-badge">1440 输出</span>
          </div>

          <div className="mi-preview-stage">
            <GeneratedPreviewCard
              title="1:1 主图"
              subtitle="1440×1440"
              asset={squareAsset}
              ratio="1:1"
              busy={manualBusy && activeRatioSet.has("1:1")}
              actionDisabled={taskIsActive}
              showRefineActions
              progress={state.task?.progress}
              message={state.task?.message}
              onPreviewImage={onPreviewImage}
              onRegenerate={() => onOpenGenerationPrompt({ mode: "regenerate", title: "重新生成 1:1 主图", ratios: ["1:1"] })}
              onOptimize={() => squareAsset && onOpenGenerationPrompt({ mode: "optimize", title: "基于 1:1 主图优化", ratios: ["1:1"], baseAsset: squareAsset })}
            />
            <GeneratedPreviewCard
              title="3:4 主图"
              subtitle="1440×1920"
              asset={verticalAsset}
              ratio="3:4"
              busy={manualBusy && activeRatioSet.has("3:4")}
              actionDisabled={taskIsActive}
              showRefineActions
              progress={state.task?.progress}
              message={state.task?.message}
              onPreviewImage={onPreviewImage}
              onRegenerate={() => onOpenGenerationPrompt({ mode: "regenerate", title: "重新生成 3:4 主图", ratios: ["3:4"] })}
              onOptimize={() => verticalAsset && onOpenGenerationPrompt({ mode: "optimize", title: "基于 3:4 主图优化", ratios: ["3:4"], baseAsset: verticalAsset })}
            />
          </div>

          <TaskProgressPanel task={state.task} />

          <div className="mi-generate-actions">
            <button className="mi-primary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(undefined, { systemPrompt: designPrompt, promptModelConfigId: imagePromptModelConfigId })}>
              <Sparkles size={17} />
              生成双尺寸主图
            </button>
            <button className="mi-secondary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(["1:1"], { systemPrompt: designPrompt, promptModelConfigId: imagePromptModelConfigId })}>
              只生成 1:1
            </button>
            <button className="mi-secondary" type="button" disabled={taskIsActive || !state.canGenerate} onClick={() => state.generate(["3:4"], { systemPrompt: designPrompt, promptModelConfigId: imagePromptModelConfigId })}>
              只生成 3:4
            </button>
            <button className="mi-secondary" type="button" onClick={onShowFinalPrompt}>
              查看提示词
            </button>
          </div>
          <p className="mi-flow-note">手工生成一次只改一个方向：先确认提示词，再生成双尺寸或单尺寸；图片级重新生成和基于此图优化只在这里处理。</p>
        </section>

        <MainImageResultGallery
          eyebrow="STEP 3"
          title="精修历史与下载"
          emptyTitle="还没有手工生成记录"
          emptyDescription="手工生成后会在这里显示，支持放大、下载、重新生成和基于此图优化。"
          records={state.records}
          task={state.task}
          form={state.form}
          referenceCount={state.referenceFiles.length}
          productCount={state.productFiles.length}
          cutoutCount={state.cutoutFiles.length}
          busy={taskIsActive || state.historyBusy}
          showRefineActions
          onPreviewImage={onPreviewImage}
          onOptimizeAsset={(asset) => onOpenGenerationPrompt({ mode: "optimize", title: `基于 ${asset.ratio} 历史图优化`, ratios: [asset.ratio], baseAsset: asset })}
          onRegenerateAsset={(asset) => onOpenGenerationPrompt({ mode: "regenerate", title: `重新生成 ${asset.ratio} 主图`, ratios: [asset.ratio], baseAsset: asset })}
          onDeleteAsset={state.deleteGeneratedAsset}
          onDeleteAssets={state.deleteGeneratedAssets}
        />
      </section>
    </>
  );
}

function AgentAutomationPanel({
  brief,
  platform,
  variantCount,
  estimatedImageCount,
  busy,
  canGenerate,
  onBriefChange,
  onPlatformChange,
  onVariantCountChange,
  onRun,
}: {
  brief: string;
  platform: string;
  variantCount: number;
  estimatedImageCount: number;
  busy?: boolean;
  canGenerate: boolean;
  onBriefChange: (value: string) => void;
  onPlatformChange: (value: string) => void;
  onVariantCountChange: (value: number) => void;
  onRun: () => void;
}) {
  return (
    <section className="mi-agent-card">
      <div className="mi-agent-card-head">
        <div>
          <p>AI AUTO</p>
          <h3>自动生成控制台</h3>
        </div>
        <span>预计 {estimatedImageCount} 张</span>
      </div>
      <label>
        一句话目标
        <textarea
          value={brief}
          onChange={(event) => onBriefChange(event.currentTarget.value)}
          rows={3}
          placeholder="例如：生成适合京东搜索位的干净主图，也要有质感棚拍和轻活动版本"
        />
      </label>
      <div className="mi-agent-grid">
        <label>
          平台/场景
          <select value={platform} onChange={(event) => onPlatformChange(event.currentTarget.value)}>
            <option>京东/天猫</option>
            <option>亚马逊</option>
            <option>TikTok Shop</option>
            <option>小红书商品卡</option>
            <option>通用电商</option>
          </select>
        </label>
        <label>
          候选组数
          <input
            type="number"
            min={2}
            max={6}
            value={variantCount}
            onChange={(event) => onVariantCountChange(Math.max(2, Math.min(6, Number(event.currentTarget.value) || 2)))}
          />
        </label>
      </div>
      <ul className="mi-agent-steps">
        <li><CheckCircle2 size={14} /> 商品理解</li>
        <li><CheckCircle2 size={14} /> 差异方案</li>
        <li><CheckCircle2 size={14} /> 批量生成</li>
        <li><CheckCircle2 size={14} /> 质检推荐</li>
      </ul>
      <p className="mi-agent-hint">自动生成会先理解产品图，再批量找方向；如果要基于某张图片细修，请切到“手工生成”。</p>
      <button className="mi-primary" type="button" disabled={busy || !canGenerate} onClick={onRun}>
        {busy ? <RefreshCw className="mi-spin" size={16} /> : <Sparkles size={16} />}
        {busy ? "AI 自动生成中" : "启动 AI 自动生成"}
      </button>
      {!canGenerate ? <p className="mi-agent-hint">先上传至少 1 张产品图；标题、卖点和设计要求都可以后补。</p> : null}
    </section>
  );
}

function AgentLiveBoard({
  campaign,
  tasks,
  busy,
}: {
  campaign: MainImageAgentCampaignResponse | null;
  tasks: MainImageTaskSnapshot[];
  busy?: boolean;
}) {
  const steps = getAgentStepDisplay(campaign, tasks);
  const totalCount = Math.max(tasks.length, campaign?.variants.length || 0);
  const activeTask = tasks.find((task) => task.status === "running" || task.status === "retrying" || task.status === "pending");
  const progress = totalCount
    ? Math.round(tasks.reduce((sum, task) => sum + Math.max(0, Math.min(100, task.progress || 0)), 0) / totalCount)
    : busy ? 22 : 0;

  return (
    <section className={`mi-agent-live ${busy ? "is-running" : ""}`}>
      <div className="mi-agent-live-visual" aria-hidden="true">
        <span className="mi-agent-orbit" />
        <span className="mi-agent-orbit two" />
        <span className="mi-agent-node n1" />
        <span className="mi-agent-node n2" />
        <span className="mi-agent-node n3" />
        <div className="mi-agent-core">
          <Bot size={25} />
        </div>
      </div>
      <div className="mi-agent-live-copy">
        <p>AGENT WORKFLOW</p>
        <h3>{busy ? "AI 正在拆解和生成候选图" : campaign ? "本轮自动生成流程已记录" : "等待启动自动生成"}</h3>
        <span>{activeTask?.message || campaign?.productSummary || "上传产品图后即可启动完整自动流程，目标描述可选补充。"}</span>
        <div className="mi-agent-live-progress" aria-label={`自动生成总进度 ${progress}%`}>
          <span style={{ width: `${Math.max(busy ? 12 : 0, progress)}%` }} />
        </div>
      </div>
      <div className="mi-agent-stage-grid">
        {steps.map((step, index) => (
          <article key={step.id} className={`mi-agent-stage ${step.status}`}>
            <strong>{index + 1}</strong>
            <div>
              <span>{step.agent}</span>
              <p>{step.summary}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function AgentEmptyState() {
  return (
    <section className="mi-agent-mode-empty">
      <strong>自动生成还没有启动</strong>
      <span>这里会展示商品理解、方案策划、生成执行和质检推荐四个 Agent 步骤。启动后，每套候选都会有推荐理由、质检点、任务进度和可复用提示词。</span>
    </section>
  );
}

function AgentOutputBoard({
  campaign,
  tasks,
  selectedVariantId,
  busy,
  onPreviewImage,
  onSelectVariant,
  onOpenVariantPrompt,
  onRegenerateVariant,
}: {
  campaign: MainImageAgentCampaignResponse | null;
  tasks: MainImageTaskSnapshot[];
  selectedVariantId?: string;
  busy?: boolean;
  onPreviewImage: (image: ImageLightboxItem) => void;
  onSelectVariant?: (variantId: string) => void;
  onOpenVariantPrompt?: (variant: MainImageAgentVariant) => void;
  onRegenerateVariant?: (variant: MainImageAgentVariant) => void;
}) {
  const taskById = new Map(tasks.map((task) => [task.taskId, task]));
  const variants = campaign?.variants || [];
  const doneCount = tasks.filter((task) => task.status === "succeeded").length;
  const totalCount = Math.max(variants.length, tasks.length);
  const runningCount = tasks.filter((task) => task.status === "pending" || task.status === "running" || task.status === "retrying").length;

  return (
    <section className={`mi-agent-output-board ${busy ? "is-running" : ""}`}>
      <div className="mi-agent-output-head">
        <div>
          <p>IMAGE PROGRESS</p>
          <h3>候选图生成进度</h3>
        </div>
        <span>{totalCount ? `${doneCount}/${totalCount} 套完成` : "等待生成"}</span>
      </div>
      {variants.length ? (
        <div className="mi-agent-output-grid">
          {variants.map((variant) => {
            const task = variant.taskId ? taskById.get(variant.taskId) : undefined;
            const progress = Math.max(0, Math.min(100, Math.round(task?.progress ?? 0)));
            const isActive = task?.status === "pending" || task?.status === "running" || task?.status === "retrying";
            const assets = task?.result?.generatedAssets || [];
            return (
              <article key={variant.id} className={`mi-agent-output-card ${selectedVariantId === variant.id ? "is-selected" : ""}`}>
                <div
                  className="mi-agent-output-main"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectVariant?.(variant.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectVariant?.(variant.id);
                    }
                  }}
                >
                  <div className="mi-agent-output-title">
                    <strong>{variant.name}</strong>
                    <span>{task?.status || variant.status || "pending"} · {progress}%</span>
                  </div>
                  <div className="mi-agent-output-thumbs">
                    {variant.outputRatios.map((ratio) => {
                      const asset = assets.find((item) => item.ratio === ratio);
                      return (
                        <AgentOutputThumb
                          key={ratio}
                          ratio={ratio}
                          asset={asset}
                          active={isActive}
                          status={task?.status || variant.status}
                          onPreviewImage={onPreviewImage}
                        />
                      );
                    })}
                  </div>
                  <div className="mi-agent-output-progress" aria-label={`${variant.name} 图片生成进度 ${progress}%`}>
                    <span style={{ width: `${Math.max(isActive ? 8 : 0, progress)}%` }} />
                  </div>
                  <small>{task?.message || variant.recommendation}</small>
                </div>
                <div className="mi-agent-output-actions">
                  <button type="button" onClick={() => onOpenVariantPrompt?.(variant)}>
                    <Eye size={13} />
                    查看提示词
                  </button>
                  <button type="button" disabled={isActive} title={isActive ? "当前方案还在生成中" : undefined} onClick={() => onRegenerateVariant?.(variant)}>
                    <RefreshCw size={13} />
                    {isActive ? "生成中" : "重新生成此方案"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mi-agent-output-empty">
          <Sparkles size={18} />
          <span>启动后这里会逐套显示图片生成进度、1:1/3:4 缩略图和可操作按钮。</span>
        </div>
      )}
      {runningCount ? <p className="mi-agent-hint">正在生成的候选图会在这里显示动画进度；完成后缩略图会自动替换占位。</p> : null}
    </section>
  );
}

function AgentHistoryProgressSummary({
  campaign,
  tasks,
  onOpenVariantPrompt,
  onRegenerateVariant,
}: {
  campaign: MainImageAgentCampaignResponse | null;
  tasks: MainImageTaskSnapshot[];
  onOpenVariantPrompt?: (variant: MainImageAgentVariant) => void;
  onRegenerateVariant?: (variant: MainImageAgentVariant) => void;
}) {
  const variants = campaign?.variants || [];
  const taskById = new Map(tasks.map((task) => [task.taskId, task]));
  const totalCount = Math.max(variants.length, tasks.length);
  if (!campaign && !totalCount) return null;

  const doneCount = tasks.filter((task) => task.status === "succeeded").length;
  const failedCount = tasks.filter((task) => task.status === "failed" || task.status === "cancelled").length;
  const running = tasks.some((task) => task.status === "pending" || task.status === "running" || task.status === "retrying");
  const progress = totalCount
    ? Math.round(tasks.reduce((sum, task) => sum + Math.max(0, Math.min(100, task.progress || 0)), 0) / totalCount)
    : 0;
  const summaryText = running
    ? "候选图正在生成，完成后会同步到下方历史。"
    : failedCount
      ? "部分候选生成失败，可查看提示词后重新生成。"
      : "自动候选已结束，可放大查看或下载成图。";

  return (
    <section className={`mi-agent-history-progress ${running ? "is-running" : ""}`}>
      <div className="mi-agent-history-progress-head">
        <div>
          <p>IMAGE PROGRESS</p>
          <strong>自动生成进度</strong>
        </div>
        <span>{totalCount ? `${doneCount}/${totalCount}` : "等待"}</span>
      </div>
      <div className="mi-history-agent-bar" aria-label={`右侧自动生成进度 ${progress}%`}>
        <span style={{ width: `${Math.max(running ? 10 : 0, progress)}%` }} />
      </div>
      <small>{summaryText}</small>
      {variants.length ? (
        <div className="mi-agent-history-rows">
          {variants.map((variant) => {
            const task = variant.taskId ? taskById.get(variant.taskId) : undefined;
            const taskProgress = Math.max(0, Math.min(100, Math.round(task?.progress ?? 0)));
            const isActive = task?.status === "pending" || task?.status === "running" || task?.status === "retrying";
            const statusText = task?.status || variant.status || "pending";
            return (
              <article key={variant.id} className={isActive ? "is-running" : ""}>
                <div className="mi-agent-history-row-copy">
                  <strong>{variant.name}</strong>
                  <span>{statusText} · {taskProgress}%</span>
                </div>
                <div className="mi-agent-history-row-bar" aria-label={`${variant.name} 右侧进度 ${taskProgress}%`}>
                  <span style={{ width: `${Math.max(isActive ? 8 : 0, taskProgress)}%` }} />
                </div>
                <div className="mi-agent-history-row-actions">
                  <button type="button" onClick={() => onOpenVariantPrompt?.(variant)}>
                    <Eye size={12} />
                    提示词
                  </button>
                  <button type="button" disabled={isActive} title={isActive ? "当前方案还在生成中" : undefined} onClick={() => onRegenerateVariant?.(variant)}>
                    <RefreshCw size={12} />
                    {isActive ? "生成中" : "重生"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function AgentOutputThumb({
  ratio,
  asset,
  active,
  status,
  onPreviewImage,
}: {
  ratio: MainImageAspectRatio;
  asset?: MainImageGeneratedAsset;
  active?: boolean;
  status?: string;
  onPreviewImage: (image: ImageLightboxItem) => void;
}) {
  if (asset?.previewUrl) {
    return (
      <button
        className="mi-agent-output-thumb has-image"
        type="button"
        aria-label={`查看 ${ratio} 自动候选图`}
        onClick={(event) => {
          event.stopPropagation();
          onPreviewImage({
            src: asset.previewUrl || "",
            alt: `${ratio} 自动候选图`,
            title: `${ratio} 自动候选图`,
            downloadUrl: asset.downloadUrl,
          });
        }}
      >
        <img src={asset.previewUrl} alt={`${ratio} 自动候选图`} />
        <span>{ratio}</span>
      </button>
    );
  }
  return (
    <span className={`mi-agent-output-thumb ${active ? "is-active" : ""}`}>
      <Sparkles size={15} />
      <strong>{ratio}</strong>
      <em>{active ? "生成中" : status === "failed" || status === "cancelled" ? "失败" : "等待"}</em>
    </span>
  );
}

function AgentPromptPanel({
  prompt,
  selectedVariant,
  hasCampaign,
  busy,
  onShowFinalPrompt,
  onCopyPrompt,
  onOpenSelectedPrompt,
  onRegenerateVariant,
}: {
  prompt: string;
  selectedVariant?: MainImageAgentVariant;
  hasCampaign: boolean;
  busy?: boolean;
  onShowFinalPrompt: () => void;
  onCopyPrompt: (prompt: string) => Promise<void>;
  onOpenSelectedPrompt?: () => void;
  onRegenerateVariant: (variant: MainImageAgentVariant) => void;
}) {
  return (
    <section className="mi-agent-prompt-panel">
      <div className="mi-agent-prompt-head">
        <div>
          <p>VISIBLE PROMPT</p>
          <h3>{selectedVariant ? `当前方案提示词：${selectedVariant.name}` : "自动生成提示词底稿"}</h3>
        </div>
        <span>{hasCampaign ? "可复用" : "待生成方案"}</span>
      </div>
      <textarea value={prompt} readOnly rows={10} aria-label="AI 自动生成提示词" />
      <div className="mi-agent-prompt-actions">
        <button className="mi-secondary" type="button" onClick={() => void onCopyPrompt(prompt)}>
          <Copy size={14} />
          复制提示词
        </button>
        <button className="mi-secondary" type="button" onClick={onShowFinalPrompt}>
          <Eye size={14} />
          查看质量底线
        </button>
        {selectedVariant ? (
          <button className="mi-secondary" type="button" onClick={onOpenSelectedPrompt}>
            <Eye size={14} />
            弹窗查看
          </button>
        ) : null}
        {selectedVariant ? (
          <button className="mi-primary" type="button" disabled={busy} onClick={() => onRegenerateVariant(selectedVariant)}>
            <RefreshCw size={14} />
            重新生成此方案
          </button>
        ) : null}
      </div>
      <p className="mi-agent-hint">这里显示的是会进入图片模型的方案级提示词；重新生成此方案前仍会弹出可编辑确认框。</p>
    </section>
  );
}

function getAgentStepDisplay(campaign: MainImageAgentCampaignResponse | null, tasks: MainImageTaskSnapshot[]) {
  const hasTasks = tasks.length > 0;
  const done = hasTasks && tasks.every((task) => task.status === "succeeded");
  const failed = tasks.some((task) => task.status === "failed" || task.status === "cancelled");
  const running = tasks.some((task) => task.status === "running" || task.status === "retrying" || task.status === "pending");
  const defaults = [
    { id: "product-understanding", agent: "商品理解 Agent", status: "queued" as const, summary: "等待读取产品图、可选补充信息和平台目标。" },
    { id: "visual-planning", agent: "方案策划 Agent", status: "queued" as const, summary: "等待拆出差异化主图策略。" },
    { id: "generation-execution", agent: "生成执行 Agent", status: "queued" as const, summary: "等待创建批量生图任务。" },
    { id: "quality-recommendation", agent: "质检推荐 Agent", status: "queued" as const, summary: "等待按主体、文字、裁切和真实性做推荐。" },
  ];
  if (!campaign) return defaults;
  return campaign.steps.map((step) => {
    if (step.id === "generation-execution") {
      return {
        ...step,
        status: failed ? "blocked" as const : done ? "done" as const : running ? "running" as const : step.status,
        summary: running ? "候选图正在后台生成，完成后会自动同步到历史。" : step.summary,
      };
    }
    if (step.id === "quality-recommendation") {
      return {
        ...step,
        status: failed ? "blocked" as const : done ? "done" as const : running ? "running" as const : step.status,
        summary: done ? "已完成本轮候选同步，可放大查看后下载或重新生成方案。" : step.summary,
      };
    }
    return step;
  });
}

function AgentCampaignPanel({
  campaign,
  tasks,
  selectedVariantId,
  onSelectVariant,
  onOpenVariantPrompt,
  onRegenerateVariant,
}: {
  campaign: MainImageAgentCampaignResponse;
  tasks: MainImageTaskSnapshot[];
  selectedVariantId?: string;
  onSelectVariant?: (variantId: string) => void;
  onOpenVariantPrompt?: (variant: MainImageAgentVariant) => void;
  onRegenerateVariant?: (variant: MainImageAgentVariant) => void;
}) {
  const taskById = new Map(tasks.map((task) => [task.taskId, task]));
  const doneCount = tasks.filter((task) => task.status === "succeeded").length;
  const failedCount = tasks.filter((task) => task.status === "failed" || task.status === "cancelled").length;
  const activeCount = tasks.length - doneCount - failedCount;
  const displaySteps = getAgentStepDisplay(campaign, tasks);

  return (
    <section className="mi-agent-run">
      <div className="mi-agent-run-head">
        <div>
          <p>AGENT RUN</p>
          <h3>AI 自动候选</h3>
        </div>
        <span>{doneCount}/{tasks.length} 完成</span>
      </div>
      <div className="mi-agent-step-list">
        {displaySteps.map((step) => (
          <article key={step.id}>
            <strong>{step.agent}</strong>
            <span className={`mi-agent-status ${step.status}`}>{step.status}</span>
            <p>{step.summary}</p>
          </article>
        ))}
      </div>
      <div className="mi-agent-variant-list">
        {campaign.variants.map((variant) => {
          const task = variant.taskId ? taskById.get(variant.taskId) : undefined;
          const progress = Math.max(0, Math.min(100, Math.round(task?.progress ?? 0)));
          return (
            <article key={variant.id} className={selectedVariantId === variant.id ? "is-selected" : ""}>
              <div>
                <strong>{variant.name}</strong>
                <span>{variant.score} 分 / {variant.recommendation}</span>
              </div>
              <p>{variant.angle}</p>
              {variant.qualityChecks?.length ? (
                <ul className="mi-agent-checks">
                  {variant.qualityChecks.slice(0, 3).map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mi-agent-progress" aria-label={`${variant.name} 进度 ${progress}%`}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <small>{task?.status || variant.status || "pending"} · {task?.message || "等待任务中心执行"}</small>
              <div className="mi-agent-variant-actions">
                <button className="mi-secondary compact" type="button" onClick={() => {
                  onSelectVariant?.(variant.id);
                  onOpenVariantPrompt?.(variant);
                }}>
                  <Eye size={13} />
                  查看提示词
                </button>
                <button className="mi-secondary compact" type="button" onClick={() => onRegenerateVariant?.(variant)}>
                  <RefreshCw size={13} />
                  重新生成此方案
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <p className="mi-agent-hint">
        {activeCount > 0 ? "候选图完成后会进入右侧历史；建议先放大查看商品是否变形、文字是否可读、价格参数是否真实。" : "本轮自动候选已结束，可在右侧历史中挑图，或基于某张图继续优化。"}
      </p>
    </section>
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

function GenerationPromptDialog({
  title,
  mode,
  value,
  busy,
  onChange,
  onClose,
  onConfirm,
}: {
  title: string;
  mode: "regenerate" | "optimize";
  value: string;
  busy?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const canConfirm = Boolean(value.trim()) && !busy;

  return (
    <div className="mi-dialog-backdrop" role="presentation">
      <section className="mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-generation-prompt-title">
        <div className="mi-dialog-head">
          <div>
            <span>{mode === "optimize" ? "基于图片优化" : "重新生成"}</span>
            <h2 id="mi-generation-prompt-title">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭生成提示词弹窗">
            <X size={16} />
          </button>
        </div>
        <label className="mi-dialog-field">
          本次补充提示词
          <textarea
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
            rows={8}
            aria-label="本次补充提示词"
          />
        </label>
        <p className="mi-dialog-hint">
          确认后会把这段要求加入最终生图提示词，并按当前选中的参考图、商品图和对应尺寸创建后台任务。
        </p>
        <div className="mi-dialog-actions">
          <button className="mi-secondary" type="button" onClick={onClose}>
            取消
          </button>
          <button className="mi-primary" type="button" onClick={onConfirm} disabled={!canConfirm}>
            <Sparkles size={16} />
            确认生成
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
  actionDisabled,
  showRefineActions = true,
  progress,
  message,
  onPreviewImage,
  onRegenerate,
  onOptimize,
}: {
  title: string;
  subtitle: string;
  asset?: MainImageGeneratedAsset;
  ratio: "1:1" | "3:4";
  busy?: boolean;
  actionDisabled?: boolean;
  showRefineActions?: boolean;
  progress?: number;
  message?: string;
  onPreviewImage?: (image: ImageLightboxItem) => void;
  onRegenerate?: () => void;
  onOptimize?: () => void;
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
        {showRefineActions ? (
          <>
            <button type="button" disabled={!asset || actionDisabled} onClick={onRegenerate}><RefreshCw size={14} />重新生成</button>
            <button type="button" disabled={!asset || actionDisabled} onClick={onOptimize}><Wand2 size={14} />基于此图优化</button>
          </>
        ) : null}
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
