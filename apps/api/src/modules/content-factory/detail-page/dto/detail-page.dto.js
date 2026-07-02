const DETAIL_PAGE_MODULE = "content-factory/detail-page";

const DETAIL_PAGE_TASK_TYPES = {
  STRUCTURE: "detail_page_structure",
  SCREEN_IMAGE: "detail_page_screen_image",
  EXPORT_SCREENS: "detail_page_export_screens",
};

const SCREEN_ROLES = [
  "hero",
  "problem",
  "selling_point",
  "parameter",
  "scene",
  "comparison",
  "trust",
  "after_sale",
  "cta",
];

const DETAIL_PAGE_IMAGE_RATIOS = ["1:1", "3:4", "4:5", "9:16"];

const DETAIL_PAGE_IMAGE_SIZES = {
  "1:1": { width: 1200, height: 1200, label: "1:1 正方形" },
  "3:4": { width: 1200, height: 1600, label: "3:4 竖版" },
  "4:5": { width: 1200, height: 1500, label: "4:5 商品图" },
  "9:16": { width: 1080, height: 1920, label: "9:16 竖屏" },
};

const ABSOLUTE_CLAIM_PATTERNS = [
  /100%\s*(有效|解决|治愈|去除)/i,
  /永久(有效|解决|质保|去除)/i,
  /(根治|治愈|医疗级|药效|无副作用)/i,
  /(全网第一|销量第一|国家认证|官方认证)/i,
];

function clampScreenCount(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 5;
  return Math.min(5, Math.max(3, Math.round(parsed)));
}

function normalizeTargetImageRatio(value) {
  const ratio = String(value || "3:4").trim();
  return DETAIL_PAGE_IMAGE_RATIOS.includes(ratio) ? ratio : "3:4";
}

function imageSizeForRatio(value) {
  const ratio = normalizeTargetImageRatio(value);
  return DETAIL_PAGE_IMAGE_SIZES[ratio] || DETAIL_PAGE_IMAGE_SIZES["3:4"];
}

function normalizeStringList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12);
}

function normalizeParameters(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      name: String(item?.name || "").trim(),
      value: String(item?.value || "").trim(),
      sourceNote: String(item?.sourceNote || "").trim(),
    }))
    .filter((item) => item.name && item.value)
    .slice(0, 30);
}

function validateProjectInput(input = {}) {
  const productName = String(input.productName || "").trim();
  const productMaterialFileIds = normalizeStringList(input.productMaterialFileIds);
  const sellingPoints = normalizeStringList(input.sellingPoints);
  const referenceFileIds = normalizeStringList(input.referenceFileIds);
  const parameters = normalizeParameters(input.parameters);

  if (!productName) {
    throw new Error("请填写商品名称。");
  }
  if (!productMaterialFileIds.length) {
    throw new Error("请先把产品素材上传到文件中心。");
  }
  if (!sellingPoints.length && !parameters.length) {
    throw new Error("请至少填写一个真实卖点或商品参数。");
  }

  return {
    tenantId: String(input.tenantId || "tenant_demo").trim(),
    createdBy: String(input.createdBy || "user_demo").trim(),
    productName,
    category: String(input.category || "").trim(),
    sellingPoints,
    parameters,
    designRequirement: String(input.designRequirement || "").trim(),
    referenceFileIds,
    productMaterialFileIds,
    targetScreenCount: clampScreenCount(input.targetScreenCount),
    targetImageRatio: normalizeTargetImageRatio(input.targetImageRatio),
  };
}

function validateScreenCopyInput(input = {}) {
  const title = String(input.title || "").trim();
  const bodyCopy = String(input.bodyCopy || "").trim();
  const visualPrompt = String(input.visualPrompt || "").trim();

  if (!title) throw new Error("请填写分屏标题。");
  if (!bodyCopy) throw new Error("请填写分屏文案。");
  if (!visualPrompt) throw new Error("请填写该屏图片生成要求。");

  return { title, bodyCopy, visualPrompt };
}

function findCopyRiskNotes(text) {
  const raw = String(text || "");
  const notes = [];
  for (const pattern of ABSOLUTE_CLAIM_PATTERNS) {
    if (pattern.test(raw)) {
      notes.push("疑似包含夸大功效、医疗效果、绝对化或无来源认证表达，建议人工校对后再使用。");
      break;
    }
  }
  return notes;
}

module.exports = {
  DETAIL_PAGE_MODULE,
  DETAIL_PAGE_TASK_TYPES,
  SCREEN_ROLES,
  DETAIL_PAGE_IMAGE_RATIOS,
  DETAIL_PAGE_IMAGE_SIZES,
  clampScreenCount,
  normalizeTargetImageRatio,
  imageSizeForRatio,
  normalizeStringList,
  normalizeParameters,
  validateProjectInput,
  validateScreenCopyInput,
  findCopyRiskNotes,
};
