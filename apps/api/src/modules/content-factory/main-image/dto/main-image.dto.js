const { MAIN_IMAGE_FILE_PURPOSES, MAIN_IMAGE_RATIOS } = require("../constants.js");

const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;

function validateUploadDto(body = {}) {
  const errors = [];
  if (!MAIN_IMAGE_FILE_PURPOSES.has(body.purpose)) errors.push("文件用途不属于主图模块。");
  if (!body.originalName || typeof body.originalName !== "string") errors.push("缺少原文件名。");
  if (!body.mimeType || typeof body.mimeType !== "string" || !body.mimeType.startsWith("image/")) {
    errors.push("只允许上传图片文件。");
  }
  if (typeof body.sizeBytes !== "number" || body.sizeBytes <= 0) {
    errors.push("缺少图片大小。");
  }
  if (typeof body.sizeBytes === "number" && body.sizeBytes > MAX_IMAGE_UPLOAD_BYTES) {
    errors.push("单张图片不能超过 10MB。");
  }
  if (!body.dataUrl || typeof body.dataUrl !== "string" || !body.dataUrl.startsWith("data:")) {
    errors.push("缺少图片内容。");
  }
  return { ok: errors.length === 0, errors };
}

function validateGenerateDto(body = {}, options = {}) {
  const requireMarketingFields = options.requireMarketingFields !== false;
  const errors = [];
  if (!body.tenantId) errors.push("缺少租户 ID。");
  if (!body.createdBy) errors.push("缺少创建人。");
  if (requireMarketingFields && (!body.productTitle || typeof body.productTitle !== "string")) {
    errors.push("请填写商品标题。");
  }
  if (body.productTitle && typeof body.productTitle !== "string") {
    errors.push("商品标题格式不正确。");
  }
  if (requireMarketingFields && (!Array.isArray(body.sellingPoints) || body.sellingPoints.filter(Boolean).length === 0)) {
    errors.push("请至少填写 1 个卖点。");
  }
  if (body.sellingPoints && !Array.isArray(body.sellingPoints)) {
    errors.push("卖点格式不正确。");
  }
  if (requireMarketingFields && (!body.requirements || typeof body.requirements !== "string")) {
    errors.push("请填写设计要求。");
  }
  if (!Array.isArray(body.outputRatios) || body.outputRatios.length === 0) {
    errors.push("请至少选择 1 个输出尺寸。");
  }
  if (Array.isArray(body.outputRatios)) {
    const invalidRatio = body.outputRatios.find((ratio) => !MAIN_IMAGE_RATIOS[ratio]);
    if (invalidRatio) errors.push(`不支持的输出尺寸：${invalidRatio}`);
  }
  const hasProductFiles = Array.isArray(body.productFileIds) && body.productFileIds.filter(Boolean).length > 0;
  const hasCutoutFiles = Array.isArray(body.cutoutFileIds) && body.cutoutFileIds.filter(Boolean).length > 0;
  if (!hasProductFiles && !hasCutoutFiles) {
    errors.push("请至少上传 1 张商品图或已有抠图图。");
  }
  return { ok: errors.length === 0, errors };
}

module.exports = {
  validateUploadDto,
  validateGenerateDto,
};
