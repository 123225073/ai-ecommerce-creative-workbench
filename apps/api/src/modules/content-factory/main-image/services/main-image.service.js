const crypto = require("node:crypto");
const sharp = require("sharp");
const { ApiError } = require("../../../../common/errors");
const {
  MAIN_IMAGE_MODULE,
  MAIN_IMAGE_RATIOS,
  MAIN_IMAGE_TASK_TYPE,
  MAIN_IMAGE_MULTIVIEW_TASK_TYPE,
} = require("../constants.js");
const { validateGenerateDto, validateUploadDto } = require("../dto/main-image.dto.js");
const { MainImageFileCenterAdapter } = require("./main-image-file-center.adapter.js");
const { MainImageModelGatewayAdapter } = require("./main-image-model-gateway.adapter.js");

function now() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function cleanList(values = []) {
  return Array.isArray(values) ? values.map((value) => String(value || "").trim()).filter(Boolean) : [];
}

const AUTO_AGENT_DEFAULT_BRIEF = "基于产品图自动生成一批可挑选的高质量电商主图候选。";
const AUTO_AGENT_DEFAULT_TITLE = "商品图中的商品";
const AUTO_AGENT_DEFAULT_REQUIREMENTS = [
  "自动模式：请基于商品图真实呈现商品主体，自动规划背景、构图、光影和少量必要文案。",
  "用户未提供的参数、价格、认证、功效、销量、品牌授权和平台标识一律不要编造。",
  "优先输出可直接用于电商平台挑选的差异化候选，而不是单张精修图。",
].join("\n");

function normalizeAgentBaseInput(body = {}) {
  return {
    ...body,
    productTitle: String(body.productTitle || "").trim() || AUTO_AGENT_DEFAULT_TITLE,
    sellingPoints: cleanList(body.sellingPoints),
    stylePreset: String(body.stylePreset || "").trim() || "爆款卖点型",
    outputRatios: Array.isArray(body.outputRatios) && body.outputRatios.length ? body.outputRatios : ["1:1", "3:4"],
    requirements: String(body.requirements || "").trim() || AUTO_AGENT_DEFAULT_REQUIREMENTS,
    tenantId: body.tenantId || "default",
    createdBy: body.createdBy || "system",
  };
}

function generationSourceGroups(input = {}) {
  return [
    {
      fileIds: cleanList(input.referenceFileIds),
      allowedPurposes: ["main_image_reference", "main_image_multiview_reference", "main_image_generated"],
      label: "参考图",
    },
    {
      fileIds: cleanList(input.productFileIds),
      allowedPurposes: ["main_image_product_original"],
      label: "商品图",
    },
    {
      fileIds: cleanList(input.cutoutFileIds),
      allowedPurposes: ["main_image_product_cutout"],
      label: "抠图图",
    },
  ];
}

function clampVariantCount(value) {
  const count = Math.round(Number(value) || 4);
  return Math.max(2, Math.min(6, count));
}

function normalizeScore(value, fallback) {
  const score = Math.round(Number(value) || fallback);
  return Math.max(1, Math.min(100, score));
}

function fail(code, message, statusCode = 400) {
  throw new ApiError(code, message, statusCode);
}

function pngDataUrl(buffer) {
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

function defaultMainImagePromptGenerationSystemPrompt() {
  return [
    "你是电商产品图提示词生成专家。你的任务是把用户上传产品图、页面参数和用户要求，整理成一条可直接交给 gpt-image-2 使用的最终中文生图提示词。",
    "只输出最终生图提示词正文，不要 Markdown，不要标题层级，不要 JSON，不要解释，不要输出分析过程。",
    "最终提示词必须包含：参考上传产品图、保持产品主体外观/颜色/材质/比例/结构/关键细节一致、画面用途、背景环境、构图视角、光线效果、材质质感、商业摄影风格、高清细节和负面限制。",
    "必须围绕真实商品图，不得编造产品功能、参数、认证、销量、品牌授权、平台标识、价格或不存在的部件。",
    "如果用户没有提供标题、卖点、价格或参数，只能用通用电商视觉表达，不要补具体参数和功效。",
    "多尺寸任务也只输出一条通用最终提示词；具体比例和尺寸会在图片生成时另行追加。",
  ].join("\n");
}

function normalizePromptGenerationSystemPrompt(systemPrompt) {
  const prompt = String(systemPrompt || "").trim();
  return prompt || defaultMainImagePromptGenerationSystemPrompt();
}

const SAFE_PROMPT_FALLBACK_REASON = "提示词模型暂不可用，已使用内置稳定提示词继续生图。";
const UNSAFE_PROMPT_FALLBACK_REASON = "提示词模型返回了系统规则文本，已使用内置稳定提示词继续生图。";

function cleanFinalImagePrompt(text) {
  const raw = String(text || "")
    .trim()
    .replace(/^```(?:text|markdown)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const withoutCommonHeaders = raw
    .replace(/^#+\s*最终生图提示词\s*[:：]?\s*/i, "")
    .replace(/^最终生图提示词\s*[:：]\s*/i, "")
    .trim();
  return withoutCommonHeaders;
}

function matchingMeaningfulLines(candidate, source) {
  const text = String(candidate || "");
  const lines = String(source || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 18);
  return lines.filter((line) => text.includes(line)).length;
}

function isSystemRulePrompt(value, systemPrompt = "") {
  const text = String(value || "").trim();
  if (!text) return false;

  const structuredMarkers = [
    "# Role",
    "## Profile",
    "## Skills",
    "## Rules",
    "## Workflows",
    "## Initialization",
    "target_audience",
    "personality:",
    "expertise:",
  ];
  if (structuredMarkers.some((marker) => text.includes(marker))) return true;

  const promptGenerationRuleMarkers = [
    "只输出最终生图提示词正文",
    "不要输出分析过程",
    "多尺寸任务也只输出一条通用最终提示词",
    "最终提示词必须包含",
    "你的任务是把用户上传产品图",
    "整理成一条可直接交给 gpt-image-2 使用的最终中文生图提示词",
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
  if (text.startsWith("你是") && legacySystemMarkers.filter((marker) => text.includes(marker)).length >= 3) return true;

  return matchingMeaningfulLines(text, systemPrompt) >= 2;
}

function prepareFinalImagePrompt(text, fallback, systemPrompt) {
  const prompt = cleanFinalImagePrompt(text);
  if (!prompt || isSystemRulePrompt(prompt, systemPrompt)) {
    return { prompt: fallback, fallback: true, reason: UNSAFE_PROMPT_FALLBACK_REASON };
  }
  return { prompt, fallback: false, reason: "" };
}

function publicRecord(record) {
  if (!record) return null;
  const {
    promptSystemPrompt: _promptSystemPrompt,
    promptModelConfigId: _promptModelConfigId,
    promptFallbackReason: _promptFallbackReason,
    ...safe
  } = record;
  return {
    ...safe,
    prompt: isSystemRulePrompt(safe.prompt, record.promptSystemPrompt) ? "" : safe.prompt,
  };
}

function publicRecordList(result) {
  return {
    ...result,
    items: (result.items || []).map(publicRecord).filter(Boolean),
  };
}

function parseAgentPlanJson(text) {
  const raw = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    raw,
    raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1),
  ].filter((item) => item && item.length > 1);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next extracted JSON candidate.
    }
  }
  return null;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function fallbackAgentPlan(input, count) {
  const title = String(input.productTitle || "商品").trim() || "商品";
  const sellingPoints = cleanList(input.sellingPoints);
  const sellingPoint = sellingPoints[0] || "";
  const sellingPointRule = sellingPoint
    ? `主卖点来自“${sellingPoint}”`
    : "用户未提供具体卖点，不写参数、功效、认证或价格，只用极少量通用短标题或完全不加文字";
  const baseChecks = [
    "商品主体完整无遮挡，边缘不被裁切。",
    "画面只保留必要短文案，文字必须清楚可读。",
    "价格和参数必须来自用户输入，不确定就不写。",
    "保留原商品颜色、结构、材质和比例。",
  ];
  const variants = [
    {
      name: "搜索首图清爽款",
      angle: `用干净首图让用户第一眼看懂 ${title}。`,
      requirements: `浅暖白到浅灰棚拍背景，商品居中偏大但保留安全边距；${sellingPointRule}；价格只在用户提供时克制展示。整体像京东/天猫搜索位高转化主图，不堆贴纸。`,
      score: 91,
      recommendation: "优先作为首轮主推候选，适合多数平台搜索场景。",
      qualityChecks: baseChecks,
    },
    {
      name: "高端棚拍质感款",
      angle: `用光影和材质提升 ${title} 的高级感。`,
      requirements: "真实棚拍质感，柔和侧光、自然投影、浅色高级背景；商品表面细节和边缘必须清晰，白色/浅色商品不能过曝；只保留一个核心卖点短句，不做大红大黄促销风。",
      score: 87,
      recommendation: "适合提高商品档次，避免模板促销感。",
      qualityChecks: [...baseChecks, "光效不能淹没商品结构。"],
    },
    {
      name: "卖点标签解释款",
      angle: "用少量清楚标签解释核心购买理由。",
      requirements: "商品主体完整展示，旁边用 2-3 个短标签解释真实卖点；标签沿商品外侧排布，不遮挡主体和关键结构；不要编造认证、销量、功效或参数。",
      score: 84,
      recommendation: "适合需要解释功能或规格的商品。",
      qualityChecks: [...baseChecks, "参数标签必须可读且不得编造。"],
    },
    {
      name: "轻活动转化款",
      angle: "在不降低质感的前提下强化点击理由。",
      requirements: "浅色或低饱和活动氛围，加入清楚价格/活动区；商品仍是第一视觉中心，促销元素不超过画面 25%，避免大面积廉价红底和夸张贴纸。",
      score: 82,
      recommendation: "适合活动期或价格优势明显的商品。",
      qualityChecks: [...baseChecks, "活动信息必须来自输入价格/活动字段。"],
    },
    {
      name: "真实场景理由款",
      angle: `让 ${title} 的使用价值更直观。`,
      requirements: "使用干净生活化场景，但商品必须完整清晰且占据主视觉；背景只服务于卖点，不出现杂乱人物、无关道具或复杂房间；用一个痛点短句和一个结果短句建立购买理由。",
      score: 80,
      recommendation: "适合解决纯棚拍缺少使用想象的问题。",
      qualityChecks: [...baseChecks, "场景不能抢走商品主体。"],
    },
    {
      name: "细节特写版本",
      angle: "强调商品材质、结构或关键细节。",
      requirements: "商品主体完整展示，同时用一个轻量局部细节窗展示关键结构或材质；不要做多宫格、九宫格或复杂拼贴；细节窗不能替代完整商品主体。",
      score: 78,
      recommendation: "适合有结构亮点或材质卖点的商品。",
      qualityChecks: [...baseChecks, "局部特写不能替代完整商品主体。"],
    },
  ];
  return {
    productSummary: sellingPoints.length
      ? `${title}，用户补充卖点：${sellingPoints.slice(0, 3).join("、")}。`
      : `${title}，用户未补充具体卖点，本轮只围绕商品真实主体、质感、场景和平台主图规范规划。`,
    constraints: [
      "商品主体必须以商品图或抠图为准。",
      "参考图只学习构图、光感和排版。",
      "不得编造参数、认证、功效、销量和平台标识。",
      "文字只保留必要短文案，必须大而清楚。",
      "白色/浅色商品必须保留边缘和材质层次。",
    ],
    variants: variants.slice(0, count),
  };
}

function normalizeAgentPlan(plan, input, count) {
  const fallback = fallbackAgentPlan(input, count);
  const sourceVariants = Array.isArray(plan?.variants) && plan.variants.length ? plan.variants : fallback.variants;
  return {
    productSummary: String(plan?.productSummary || fallback.productSummary).trim() || fallback.productSummary,
    constraints: cleanList(Array.isArray(plan?.constraints) ? plan.constraints : fallback.constraints).slice(0, 8),
    variants: sourceVariants.slice(0, count).map((variant, index) => {
      const fallbackVariant = fallback.variants[index] || fallback.variants[0];
      const qualityChecks = cleanList(Array.isArray(variant?.qualityChecks) ? variant.qualityChecks : fallbackVariant.qualityChecks);
      return {
        id: id("mivar"),
        name: String(variant?.name || fallbackVariant.name).trim(),
        angle: String(variant?.angle || fallbackVariant.angle).trim(),
        requirements: String(variant?.requirements || fallbackVariant.requirements).trim(),
        outputRatios: input.outputRatios,
        score: normalizeScore(variant?.score, fallbackVariant.score),
        recommendation: String(variant?.recommendation || fallbackVariant.recommendation).trim(),
        qualityChecks: qualityChecks.length ? qualityChecks.slice(0, 5) : fallbackVariant.qualityChecks,
      };
    }),
  };
}

function hasUsableAgentPlan(plan) {
  return isPlainObject(plan)
    && Array.isArray(plan.variants)
    && plan.variants.length > 0
    && plan.variants.every((variant) => {
      if (!isPlainObject(variant)) return false;
      return hasNonEmptyString(variant.name)
        && hasNonEmptyString(variant.angle)
        && hasNonEmptyString(variant.requirements)
        && hasNonEmptyString(variant.recommendation)
        && cleanList(variant.qualityChecks).length > 0;
    });
}

function isModelTimeoutError(error) {
  if (error && typeof error === "object") {
    const details = error.details;
    if (details && typeof details === "object" && details.timeout === true) return true;
    if (/TimeoutError|AbortError/i.test(String(error.name || ""))) return true;
  }
  const message = error instanceof Error ? error.message : String(error || "");
  return /模型调用超时|图片模型处理超时|timed out|408|504|524|gateway timeout|cloudflare timeout|超时/i.test(message);
}

function modelConfigIdFromSettings(settings, moduleName, purpose, modelType) {
  const route = Array.isArray(settings?.routes)
    ? settings.routes.find((item) => item.module === moduleName && item.purpose === purpose && item.modelType === modelType)
    : null;
  return route?.modelConfigId;
}

function fitInside(sourceWidth, sourceHeight, boxWidth, boxHeight) {
  const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight, 1);
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

function layoutForCount(count) {
  if (count <= 1) return [{ left: 180, top: 180, width: 1080, height: 1080 }];
  if (count === 2) {
    return [
      { left: 90, top: 240, width: 585, height: 960 },
      { left: 765, top: 240, width: 585, height: 960 },
    ];
  }
  return [
    { left: 88, top: 88, width: 586, height: 586 },
    { left: 766, top: 88, width: 586, height: 586 },
    { left: 88, top: 766, width: 586, height: 586 },
    { left: 766, top: 766, width: 586, height: 586 },
  ];
}

class MainImageService {
  constructor({ repository, fileCenter, modelGateway } = {}) {
    this.repository = repository;
    this.fileCenter = fileCenter || new MainImageFileCenterAdapter({ repository });
    this.modelGateway = new MainImageModelGatewayAdapter(modelGateway);
  }

  async uploadFile(body) {
    const validation = validateUploadDto(body);
    if (!validation.ok) {
      fail("MAIN_IMAGE_UPLOAD_INVALID", validation.errors.join(" "));
    }
    return {
      asset: await this.fileCenter.saveDataUrl({
        dataUrl: body.dataUrl,
        originalName: body.originalName,
        purpose: body.purpose,
        tenantId: body.tenantId || "default",
        createdBy: body.createdBy || "system",
      }),
    };
  }

  async createMultiViewReference(body) {
    const tenantId = body.tenantId || "default";
    const sourceGroups = [
      {
        fileIds: cleanList(body.cutoutFileIds),
        allowedPurposes: ["main_image_product_cutout"],
        label: "抠图图",
      },
      {
        fileIds: cleanList(body.productFileIds),
        allowedPurposes: ["main_image_product_original"],
        label: "商品图",
      },
    ];
    const sourceFiles = await this.validateSourceFiles(sourceGroups, tenantId);
    if (!sourceFiles.length) {
      fail("MAIN_IMAGE_MULTIVIEW_INVALID", "请先上传商品图或完成抠图后再生成多视角融合图。");
    }

    const taskId = id("miv");
    const createdAt = now();
    const defaultPrompt = [
      "生成一张多视角商品参考板，而不是重新设计商业主图。",
      "优先直接使用输入商品图/抠图图，保持原始清晰度、颜色、结构、材质和比例。",
      "固定 1:1 画布，商品必须完整放入每个区域，四周保留安全边距，禁止裁切、拉伸、降低透明度或过曝。",
      "白色、银色、浅色商品必须保持原色和边缘层次，不得变黑，也不得被纯白背景淹没。",
      "多个视角按整齐网格排版，背景使用很浅的中性灰，禁止平台 Logo、认证标识、夸大功能文字和无关装饰。",
    ].join("\n");
    const prompt = String(body.prompt || "").trim() || defaultPrompt;
    const sourceFileIds = sourceFiles.map((file) => file.fileId).slice(0, 8);

    await this.repository.createTask({
      id: id("mit"),
      tenantId,
      recordId: null,
      jobId: taskId,
      type: MAIN_IMAGE_MULTIVIEW_TASK_TYPE,
      module: MAIN_IMAGE_MODULE,
      status: "pending",
      progress: 0,
      inputSummary: `多视角融合参考图，素材 ${sourceFileIds.length} 张`,
      sourceFileIds,
      prompt,
      modelConfigId: body.modelConfigId,
      createdBy: body.createdBy || "system",
      createdAt,
      updatedAt: createdAt,
    });

    return { taskId, status: "pending", progress: 0, message: "融合图任务已创建，后台生成中。" };
  }

  async composeMultiViewReference(sourceFiles) {
    const selected = sourceFiles.filter((file) => file && file.storagePath).slice(0, 4);
    if (!selected.length) throw new Error("没有可用于融合的图片素材。");

    const slots = layoutForCount(selected.length);
    const composites = [];

    for (const [index, file] of selected.entries()) {
      const metadata = await sharp(file.storagePath).metadata();
      const fitted = fitInside(metadata.width || 1, metadata.height || 1, slots[index].width, slots[index].height);
      const image = await sharp(file.storagePath)
        .resize(fitted.width, fitted.height, {
          fit: "inside",
          withoutEnlargement: true,
        })
        .png()
        .toBuffer();
      composites.push({
        input: image,
        left: Math.round(slots[index].left + (slots[index].width - fitted.width) / 2),
        top: Math.round(slots[index].top + (slots[index].height - fitted.height) / 2),
      });
    }

    return sharp({
      create: {
        width: 1440,
        height: 1440,
        channels: 4,
        background: { r: 246, g: 247, b: 244, alpha: 1 },
      },
    })
      .composite(composites)
      .png()
      .toBuffer();
  }

  async runMultiViewReferenceTask(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) throw new Error("融合图任务不存在。");

    try {
      await this.repository.updateTask(taskId, { status: "running", progress: 15 });
      const sourceFiles = (await Promise.all(
        (task.sourceFileIds || []).map((fileId) => this.repository.findFile(fileId)),
      )).filter((file) => file && file.storagePath);
      await this.repository.updateTask(taskId, { status: "running", progress: 55 });
      const buffer = await this.composeMultiViewReference(sourceFiles);
      const saved = await this.fileCenter.saveDataUrl({
        dataUrl: pngDataUrl(buffer),
        originalName: "多视角融合参考图.png",
        purpose: "main_image_multiview_reference",
        tenantId: task.tenantId || "default",
        createdBy: task.createdBy || "system",
        taskId,
      });
      await this.repository.updateTask(taskId, {
        status: "succeeded",
        progress: 100,
        outputSummary: "多视角融合参考图已生成，使用固定清晰排版，未重绘商品。",
        outputAsset: saved,
      });
      return saved;
    } catch (err) {
      const message = err instanceof Error ? err.message : "多视角融合图生成失败。";
      await this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      throw err;
    }
  }

  async createGeneration(body, options = {}) {
    const isAgentVariantGeneration = body.generationMode === "agent_variant";
    const generationInput = isAgentVariantGeneration ? normalizeAgentBaseInput(body) : body;
    const validation = validateGenerateDto(generationInput, {
      requireMarketingFields: options.requireMarketingFields !== false && !isAgentVariantGeneration,
    });
    if (!validation.ok) {
      fail("MAIN_IMAGE_GENERATE_INVALID", validation.errors.join(" "));
    }

    const taskId = id("job");
    const recordId = id("mi");
    const createdAt = now();
    const tenantId = generationInput.tenantId || "default";
    const sourceFiles = await this.validateSourceFiles(generationSourceGroups(generationInput), tenantId);
    const sourceFileIds = sourceFiles.map((file) => file.fileId);
    const settings = await this.modelGateway.getSettings().catch(() => ({}));
    const promptSystemPrompt = normalizePromptGenerationSystemPrompt(generationInput.systemPrompt || settings.designPrompt);
    const promptModelConfigId = generationInput.promptModelConfigId
      || modelConfigIdFromSettings(settings, MAIN_IMAGE_MODULE, "main_image_prompt_generation", "chat")
      || undefined;
    const prompt = this.buildPrompt(generationInput);

    const record = {
      id: recordId,
      tenantId,
      taskId,
      status: "running",
      reviewStatus: "approved",
      productTitle: generationInput.productTitle,
      sellingPoints: cleanList(generationInput.sellingPoints),
      priceText: generationInput.priceText || "",
      stylePreset: generationInput.stylePreset || "爆款卖点型",
      requirements: generationInput.requirements,
      outputRatios: generationInput.outputRatios,
      sourceFileIds,
      generatedAssets: [],
      prompt,
      modelConfigId: generationInput.modelConfigId,
      createdBy: generationInput.createdBy,
      createdAt,
      updatedAt: createdAt,
    };

    await this.repository.createRecord(record);
    await this.repository.createTask({
      id: id("mit"),
      tenantId: generationInput.tenantId,
      recordId,
      jobId: taskId,
      type: MAIN_IMAGE_TASK_TYPE,
      module: MAIN_IMAGE_MODULE,
      status: "pending",
      progress: 0,
      inputSummary: `主图生成：${generationInput.productTitle}，尺寸 ${generationInput.outputRatios.join("、")}`,
      promptSystemPrompt,
      promptModelConfigId,
      createdAt,
      updatedAt: createdAt,
    });

    return { recordId, taskId, status: "pending" };
  }

  async createAgentCampaign(body) {
    const variantCount = clampVariantCount(body.variantCount);
    const brief = String(body.brief || "").trim() || AUTO_AGENT_DEFAULT_BRIEF;
    const userProductTitle = String(body.productTitle || "").trim();
    const userSellingPoints = cleanList(body.sellingPoints);
    const userRequirements = String(body.requirements || "").trim();
    const baseInput = normalizeAgentBaseInput(body);
    const validation = validateGenerateDto(baseInput, { requireMarketingFields: false });
    if (!validation.ok) {
      fail("MAIN_IMAGE_AGENT_INVALID", validation.errors.join(" "));
    }
    await this.validateSourceFiles(generationSourceGroups(baseInput), baseInput.tenantId);

    const productFileCount = cleanList(baseInput.productFileIds).length + cleanList(baseInput.cutoutFileIds).length;
    const referenceFileCount = cleanList(baseInput.referenceFileIds).length;
    const systemPrompt = [
      "你是一个电商主图多 Agent 策划器。请只输出 JSON。",
      "目标：根据商品资料和用户一句话目标，生成多套差异明显、可直接执行的高质量主图视觉方向。",
      "第一性原则：电商主图先解决“用户一眼看懂真实商品并相信卖点”，再追求风格；不要为了炫技牺牲商品真实、可读性和平台合规。",
      "必须遵守：不编造参数、认证、功效、销量和品牌授权；商品主体以输入商品图/抠图为准；参考图只学习构图、光感、信息层级和排版。",
      "方案必须覆盖不同策略，例如搜索首图、棚拍质感、卖点标签、轻活动转化、真实使用场景、细节特写；不要只改颜色或背景。",
      "每套 requirements 必须写清楚：构图、背景/光影、商品占比、文案数量、价格/活动使用规则、禁止项、质检标准。",
      "文字策略：最多 1 个主标题、2-3 个短卖点标签、1 个价格/活动区；文字要大、少、清楚，不要生成随机词、乱码或未输入的参数。",
      "如果用户没有填写标题、卖点或设计要求，只能基于商品图和目标平台做通用主图规划；不得凭空写容量、功率、材质、功效、认证、销量、价格或品牌。",
      "JSON 格式：{\"productSummary\":\"\",\"constraints\":[\"\"],\"variants\":[{\"name\":\"\",\"angle\":\"\",\"requirements\":\"\",\"score\":88,\"recommendation\":\"\",\"qualityChecks\":[\"\"]}]}。",
      "输出必须是紧凑 JSON，不要 Markdown，不要解释；每个 variants 的 requirements 控制在 120 字内，必须可直接加入图片模型提示词。",
    ].join("\n");
    const userText = [
      `一句话目标：${brief}`,
      `目标平台：${body.targetPlatform || "京东/天猫/跨境平台通用"}`,
      `用户补充商品标题：${userProductTitle || "未填写，请基于商品图理解商品类目；不要编造品牌、型号或参数。"}`,
      `用户补充卖点：${userSellingPoints.length ? userSellingPoints.join("、") : "未填写，候选方案不要生成具体参数、功效、认证或价格。"}`,
      baseInput.priceText ? `价格/活动：${baseInput.priceText}` : "",
      `用户补充设计要求：${userRequirements || "未填写，请由系统自动规划背景、构图、光影和克制文案。"}`,
      `输出尺寸：${baseInput.outputRatios.join("、")}`,
      `商品素材：${productFileCount} 张；参考图：${referenceFileCount} 张。`,
      `请生成 ${variantCount} 套差异明显的视觉方向。`,
    ].filter(Boolean).join("\n");

    let rawPlan = null;
    let plannerModelName = "";
    let plannerFallbackReason = "";
    try {
      const result = await this.modelGateway.chat({
        module: MAIN_IMAGE_MODULE,
        purpose: "agent_campaign_planning",
        tenantId: baseInput.tenantId,
        systemPrompt,
        userText,
        modelConfigId: body.plannerModelConfigId,
        maxTokens: 1400,
        temperature: 0.25,
      });
      rawPlan = parseAgentPlanJson(result.text);
      if (!hasUsableAgentPlan(rawPlan)) {
        fail("MAIN_IMAGE_AGENT_PLANNING_FAILED", "AI 自动规划失败：规划模型未返回有效候选方案。", 502);
      }
      plannerModelName = result.modelName || result.modelConfigId || "";
    } catch (error) {
      const message = error instanceof Error ? error.message : "规划模型调用失败。";
      if (!isModelTimeoutError(error)) {
        fail("MAIN_IMAGE_AGENT_PLANNING_FAILED", `AI 自动规划失败：${message}`, 502);
      }
      rawPlan = fallbackAgentPlan(baseInput, variantCount);
      plannerModelName = "内置稳定规划";
      plannerFallbackReason = `规划模型超时，已切换为内置稳定方案：${message}`;
    }

    const plan = normalizeAgentPlan(rawPlan, baseInput, variantCount);
    const campaignId = id("miagent");
    const steps = [
      {
        id: "product-understanding",
        agent: "商品理解 Agent",
        status: "done",
        summary: plan.productSummary,
        evidence: [
          `商品素材 ${productFileCount} 张`,
          `参考素材 ${referenceFileCount} 张`,
          userSellingPoints.length ? `用户补充卖点 ${userSellingPoints.length} 条` : "用户未补充卖点，已启用自动规划约束",
        ],
      },
      {
        id: "visual-planning",
        agent: "方案策划 Agent",
        status: "done",
        summary: plannerFallbackReason || `已通过 ${plannerModelName || "规划模型"} 生成并校准 ${plan.variants.length} 套视觉方向。`,
        evidence: [
          plannerFallbackReason ? "已启用队列式稳定候选方案，不中断后续图片生成。" : "",
          ...plan.variants.map((variant) => `${variant.name}：${variant.angle}`),
        ].filter(Boolean),
      },
      {
        id: "generation-execution",
        agent: "生成执行 Agent",
        status: "running",
        summary: `正在创建 ${plan.variants.length} 组主图生成任务。`,
        evidence: baseInput.outputRatios.map((ratio) => `输出 ${ratio}`),
      },
      {
        id: "quality-recommendation",
        agent: "质检推荐 Agent",
        status: "queued",
        summary: "生成完成后按主体完整、文字可读、裁切安全、信息真实四项优先推荐。",
        evidence: plan.constraints,
      },
    ];

    const variants = [];
    const tasks = [];
    for (const variant of plan.variants) {
      const requirements = [
        `AI 自动模式方案：${variant.name}`,
        `用户一句话目标：${brief}`,
        `目标平台：${body.targetPlatform || "通用电商平台"}`,
        `视觉方向：${variant.angle}`,
        `方案要求：${variant.requirements}`,
        userRequirements ? `用户补充要求：${userRequirements}` : "用户未补充设计要求：系统按商品真实、平台主图规范和差异化候选自动规划。",
        "自动模式输出目标：本轮不是单图精修，而是生成可供挑选的差异化候选；每张图都必须能独立成为平台主图候选。",
        "质检底线：商品完整不变形、不裁切、不遮挡；白色/浅色商品保留边缘和材质；文字少而清楚；价格/参数必须来自输入；不添加无来源认证、销量、功效、品牌授权或平台标识。",
      ].join("\n");
      const created = await this.createGeneration({
        ...baseInput,
        requirements,
        outputRatios: variant.outputRatios,
      }, { requireMarketingFields: false });
      variants.push({
        ...variant,
        taskId: created.taskId,
        recordId: created.recordId,
        status: created.status,
      });
      tasks.push({
        taskId: created.taskId,
        recordId: created.recordId,
        status: created.status,
        progress: created.progress || 0,
        message: `AI 自动方案「${variant.name}」已进入生成队列。`,
      });
    }

    void (async () => {
      for (const task of tasks) {
        try {
          await this.runGenerationTask(task.taskId);
        } catch {
          // Task state is updated inside runGenerationTask.
        }
      }
    })();

    steps[2] = {
      ...steps[2],
      status: "done",
      summary: `已创建 ${tasks.length} 组生成任务，共 ${tasks.length * baseInput.outputRatios.length} 张候选图。`,
      evidence: tasks.map((task) => String(task.taskId)),
    };

    return {
      campaignId,
      productSummary: plan.productSummary,
      constraints: plan.constraints,
      steps,
      variants,
      tasks,
    };
  }

  buildPrompt(input) {
    const points = cleanList(input.sellingPoints).map((point, index) => `${index + 1}. ${point}`).join("\n");
    return [
      "参考上传产品图生成一张可直接用于电商平台的高质量商品主图。",
      "保持产品主体外观、颜色、材质、比例、结构、品牌/包装文字和关键细节与参考图一致。",
      `商品标题：${input.productTitle || AUTO_AGENT_DEFAULT_TITLE}`,
      points ? `卖点：\n${points}` : "卖点：用户未填写；不要生成具体参数、功效、认证、销量、价格或品牌授权，只能使用从商品图和用户要求可明确推导的极少量短文案。",
      input.priceText ? `价格/活动：${input.priceText}` : "",
      `风格：${input.stylePreset || "爆款卖点型"}`,
      `设计要求：${input.requirements}`,
      `素材优先级：1）商品主体以${cleanList(input.cutoutFileIds).length ? "抠图商品图" : "商品原图"}为准；2）多视角/抠图参考用于保持商品结构一致；3）参考主图只学习构图、背景、光感、信息层级和排版节奏，不复制参考图里的商品。`,
      cleanList(input.referenceFileIds).length ? `参考主图数量：${cleanList(input.referenceFileIds).length} 张。` : "",
      "画面结构：商品必须完整、清晰、无遮挡，主体是第一视觉中心；四周保留安全边距，不能贴边裁切；背景和装饰只服务于商品与卖点。",
      "文字结构：只使用用户提供或可从输入中明确推导的短文案；最多 1 个主标题、2-3 个短卖点标签、1 个价格/活动区；文字必须可读，不要生成乱码、错别字、随机符号或多余信息。",
      "摄影质感：真实棚拍光感、自然阴影、干净背景、材质细节清楚；白色/银色/浅色商品不得过曝、漂白、变黑或丢失轮廓。",
      "负面约束：不要未授权品牌、平台标识、虚假认证、销量、绝对化承诺、夸大功效、水印、二维码、低清、脏污背景、大面积廉价促销红、九宫格拼贴、重复商品、商品变形或错位透视。",
      "最终自检：输出前检查商品真实一致、文字少且清楚、价格参数真实、主体裁切安全、画面像可上线的电商主图。",
    ].filter(Boolean).join("\n");
  }

  buildPromptGenerationInput(record, sourceFiles = []) {
    return [
      "请基于以下资料生成一条最终中文生图提示词，只输出提示词正文。",
      `商品标题：${record.productTitle || AUTO_AGENT_DEFAULT_TITLE}`,
      cleanList(record.sellingPoints).length ? `卖点：${cleanList(record.sellingPoints).join("、")}` : "卖点：用户未填写；不得编造参数、功效、认证、销量或价格。",
      record.priceText ? `价格/活动：${record.priceText}` : "价格/活动：用户未填写；不得生成价格或活动信息。",
      `风格：${record.stylePreset || "电商主图"}`,
      `用户要求：${record.requirements || AUTO_AGENT_DEFAULT_REQUIREMENTS}`,
      `输出比例：${(record.outputRatios || []).join("、")}`,
      `素材数量：${sourceFiles.length} 张。商品主体以商品图/抠图图为最高优先级；参考图只学习构图、背景、光感、信息层级和排版节奏。`,
      "最终提示词必须直接给图片模型使用，不能包含系统角色、Profile、Rules、Workflow、解释或分析。",
    ].filter(Boolean).join("\n");
  }

  async createFinalImagePrompt(record, sourceFiles, task) {
    const fallbackPrompt = record.prompt || this.buildPrompt(record);
    const systemPrompt = normalizePromptGenerationSystemPrompt(task?.promptSystemPrompt || record.promptSystemPrompt);
    try {
      const result = await this.modelGateway.chat({
        module: MAIN_IMAGE_MODULE,
        purpose: "main_image_prompt_generation",
        tenantId: record.tenantId,
        taskId: task?.jobId || record.taskId,
        systemPrompt,
        userText: this.buildPromptGenerationInput(record, sourceFiles),
        sourceFiles,
        modelConfigId: task?.promptModelConfigId || record.promptModelConfigId,
        maxTokens: 1800,
        temperature: 0.25,
      });
      const finalPrompt = prepareFinalImagePrompt(result.text, fallbackPrompt, systemPrompt);
      return {
        prompt: finalPrompt.prompt,
        modelName: result.modelName || result.modelConfigId || "",
        fallback: finalPrompt.fallback,
        reason: finalPrompt.reason,
      };
    } catch (error) {
      return {
        prompt: fallbackPrompt,
        modelName: "",
        fallback: true,
        reason: SAFE_PROMPT_FALLBACK_REASON,
      };
    }
  }

  async validateSourceFiles(groups, tenantId) {
    const files = [];
    for (const group of groups) {
      for (const fileId of group.fileIds) {
        const file = await this.repository.findFile(fileId);
        if (!file || !file.storagePath) {
          fail("MAIN_IMAGE_SOURCE_FILE_INVALID", `${group.label}不存在或已失效：${fileId}`);
        }
        if (file.tenantId !== tenantId) {
          fail("MAIN_IMAGE_SOURCE_FILE_FORBIDDEN", `${group.label}不属于当前租户，请重新上传。`, 403);
        }
        if (!group.allowedPurposes.includes(file.purpose)) {
          fail("MAIN_IMAGE_SOURCE_FILE_PURPOSE_INVALID", `${group.label}用途不正确，请重新选择素材。`);
        }
        files.push(file);
      }
    }
    return files;
  }

  async runGenerationTask(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) throw new Error("任务不存在。");
    const record = await this.repository.findRecord(task.recordId);
    if (!record) throw new Error("生成记录不存在。");

    try {
      await this.repository.updateTask(taskId, { status: "running", progress: 10 });
      const sourceFiles = (await Promise.all(
        record.sourceFileIds.map((fileId) => this.repository.findFile(fileId)),
      )).filter((file) => file && file.storagePath);
      await this.repository.updateTask(taskId, {
        status: "running",
        progress: 16,
        outputSummary: "正在根据系统提示词生成最终生图提示词。",
      });
      const finalPromptResult = await this.createFinalImagePrompt(record, sourceFiles, task);
      const finalPrompt = finalPromptResult.prompt;
      await this.repository.updateRecord(record.id, {
        prompt: finalPrompt,
        promptModelName: finalPromptResult.modelName || record.promptModelName,
        promptFallbackReason: finalPromptResult.fallback ? finalPromptResult.reason : "",
      });
      await this.repository.updateTask(taskId, {
        status: "pending",
        progress: 22,
        outputSummary: finalPromptResult.fallback
          ? "提示词模型暂不可用，已使用内置最终提示词进入图片生成队列。"
          : `最终生图提示词已生成${finalPromptResult.modelName ? `，提示词模型：${finalPromptResult.modelName}` : ""}。`,
      });
      const outputs = [];
      for (const [index, ratio] of record.outputRatios.entries()) {
        const size = MAIN_IMAGE_RATIOS[ratio];
        await this.repository.updateTask(taskId, {
          status: "running",
          progress: 35 + Math.round((index / record.outputRatios.length) * 45),
        });
        const result = await this.modelGateway.generateImage({
          module: MAIN_IMAGE_MODULE,
          purpose: "main_image_generation",
          tenantId: record.tenantId,
          taskId,
          ratio,
          width: size.width,
          height: size.height,
          prompt: `${finalPrompt}\n输出尺寸：${ratio}，${size.width}x${size.height}`,
          sourceFileIds: record.sourceFileIds,
          sourceFiles,
          modelConfigId: record.modelConfigId,
        });
        outputs.push({ ratio, size, result });
      }

      const generatedAssets = [];
      for (const { ratio, size, result } of outputs) {
        const saved = await this.fileCenter.saveDataUrl({
          dataUrl: result.dataUrl,
          originalName: `${record.productTitle}-${ratio}.png`,
          purpose: "main_image_generated",
          tenantId: record.tenantId,
          createdBy: record.createdBy,
          taskId,
        });
        generatedAssets.push({
          id: id("mia"),
          fileId: saved.fileId,
          ratio,
          width: size.width,
          height: size.height,
          previewUrl: saved.previewUrl,
          downloadUrl: saved.downloadUrl,
        });
        if (result.modelName || result.modelConfigId) {
          await this.repository.updateRecord(record.id, {
            modelName: result.modelName,
            modelConfigId: result.modelConfigId || record.modelConfigId,
          });
        }
      }

      const updated = await this.repository.updateRecord(record.id, {
        status: "succeeded",
        generatedAssets,
      });
      await this.repository.updateTask(taskId, {
        status: "succeeded",
        progress: 100,
        outputSummary: `已生成 ${generatedAssets.length} 张主图。`,
      });
      return updated;
    } catch (err) {
      const message = err instanceof Error ? err.message : "主图生成失败。";
      await this.repository.updateRecord(record.id, { status: "failed", errorMessage: message });
      await this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      throw err;
    }
  }

  async getTaskSnapshot(taskId) {
    const task = await this.repository.findTask(taskId);
    if (!task) return null;
    const record = task.recordId ? await this.repository.findRecord(task.recordId) : null;
    return {
      taskId,
      recordId: task.recordId,
      status: task.status,
      progress: task.progress,
      message: task.outputSummary || task.inputSummary || "",
      result: publicRecord(record),
      asset: task.outputAsset,
      taskType: task.type,
      errorMessage: task.errorMessage,
    };
  }

  listRecords(query) {
    return this.repository.listRecords(query).then(publicRecordList);
  }

  async deleteGeneratedAsset(recordId, assetId) {
    const record = await this.repository.findRecord(recordId);
    if (!record) {
      fail("MAIN_IMAGE_RECORD_NOT_FOUND", "生成记录不存在。", 404);
    }
    const asset = (record.generatedAssets || []).find((item) => item.id === assetId);
    if (!asset) {
      fail("MAIN_IMAGE_ASSET_NOT_FOUND", "该历史图片不存在或已删除。", 404);
    }
    const updated = await this.repository.removeGeneratedAsset(recordId, assetId);
    return { record: updated && updated.generatedAssets?.length ? publicRecord(updated) : null };
  }

  async deleteGeneratedAssets(input = {}) {
    const assets = Array.isArray(input.assets) ? input.assets : [];
    const normalized = assets
      .map((item) => ({
        recordId: String(item?.recordId || "").trim(),
        assetId: String(item?.assetId || "").trim(),
      }))
      .filter((item) => item.recordId && item.assetId);

    if (!normalized.length) {
      fail("MAIN_IMAGE_ASSET_BATCH_EMPTY", "请选择要删除的历史图片。", 400);
    }
    if (normalized.length > 100) {
      fail("MAIN_IMAGE_ASSET_BATCH_TOO_LARGE", "单次最多删除 100 张历史图片。", 400);
    }

    const result = await this.repository.removeGeneratedAssets(normalized);
    return {
      deletedCount: result.deletedCount,
      records: result.records.filter((record) => record.generatedAssets?.length).map(publicRecord),
    };
  }
}

module.exports = {
  MainImageService,
};
