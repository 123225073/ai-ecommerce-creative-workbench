const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { existsSync, readFileSync } = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");

const MODULE_NAME = "content-factory/image-translation";

function findWorkspaceRoot() {
  let current = __dirname;
  for (let index = 0; index < 12; index += 1) {
    if (existsSync(path.join(current, "pnpm-lock.yaml"))) return current;
    const packagePath = path.join(current, "package.json");
    if (existsSync(packagePath)) {
      try {
        const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
        if (pkg.name === "ai-ecommerce-creative-workbench") return current;
      } catch {
        // Continue walking up.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function languageName(code) {
  const normalized = String(code || "en").toLowerCase();
  if (normalized === "en") return "English";
  if (normalized === "ja") return "Japanese";
  if (normalized === "ko") return "Korean";
  if (normalized === "de") return "German";
  if (normalized === "fr") return "French";
  return normalized.toUpperCase();
}

function extensionFromMime(mimeType) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/svg+xml") return "svg";
  return "png";
}

function dataUrlToBuffer(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!match) throw new Error("图片数据格式不正确，请重新上传。");
  return { mimeType: match[1] || "image/png", buffer: Buffer.from(match[2], "base64") };
}

function imageInputToBuffer(rawInput = {}) {
  const source = String(rawInput.dataUrl || rawInput.dataBase64 || "").trim();
  const fallbackMimeType = rawInput.mimeType || "image/png";
  const match = /^data:([^;]+);base64,(.+)$/i.exec(source);
  if (match) return { mimeType: match[1] || fallbackMimeType, buffer: Buffer.from(match[2], "base64") };

  const plainBase64 = source.includes(",") ? source.split(",").pop() : source;
  if (plainBase64 && /^[A-Za-z0-9+/=]+$/.test(plainBase64)) {
    return { mimeType: fallbackMimeType, buffer: Buffer.from(plainBase64, "base64") };
  }

  return dataUrlToBuffer(source);
}

function detectRiskNotes(text) {
  const value = String(text || "");
  const notes = [];
  if (/[¥￥$]\s?\d|\d+\s?(元|折|%)/.test(value)) notes.push("价格、折扣或比例信息需人工确认。");
  if (/认证|质保|保修|正品|授权|官方|FDA|CE|RoHS/i.test(value)) notes.push("认证、质保或授权信息需核对来源。");
  if (/根治|永久|100%|绝对|第一|最|无副作用/i.test(value)) notes.push("疑似绝对化或功效类表达，需人工修改。");
  return notes;
}

function normalizeNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function fallbackRegions(project) {
  return [
    {
      tenantId: project.tenantId,
      sourceText: "核心卖点文字",
      translatedText: "",
      confidence: 0.76,
      x: 12,
      y: 12,
      width: 48,
      height: 12,
      fontSize: 26,
      color: "#12312b",
      align: "center",
      reviewStatus: "needs_check",
      riskNotes: ["当前未接真实 OCR 模型，请人工核对识别文字。"],
    },
    {
      tenantId: project.tenantId,
      sourceText: "规格参数 / 质保信息",
      translatedText: "",
      confidence: 0.72,
      x: 16,
      y: 68,
      width: 56,
      height: 12,
      fontSize: 20,
      color: "#28443e",
      align: "center",
      reviewStatus: "needs_check",
      riskNotes: ["参数、认证、质保类内容必须人工确认。"],
    },
  ];
}

function fallbackTranslate(text, targetLanguage) {
  const lang = languageName(targetLanguage);
  const dictionary = new Map([
    ["核心卖点文字", "Key selling point"],
    ["规格参数 / 质保信息", "Specifications / Warranty information"],
  ]);
  return dictionary.get(String(text || "")) || `[${lang} draft] ${text}`;
}

function renderSvg({ project, regions }) {
  const width = 900;
  const height = 1200;
  const enabledRegions = regions.filter((region) => region.enabled);
  const textNodes = enabledRegions.map((region) => {
    const x = Math.round(width * (region.x / 100));
    const y = Math.round(height * (region.y / 100));
    const boxWidth = Math.round(width * (region.width / 100));
    const boxHeight = Math.round(height * (region.height / 100));
    const anchor = region.align === "left" ? "start" : region.align === "right" ? "end" : "middle";
    const textX = region.align === "left" ? x + 12 : region.align === "right" ? x + boxWidth - 12 : x + boxWidth / 2;
    const textY = y + Math.max(region.fontSize, boxHeight / 2);
    return `
      <rect x="${x}" y="${y}" width="${boxWidth}" height="${boxHeight}" rx="10" fill="#f8f3ea" stroke="#d9c9a5" stroke-width="2"/>
      <text x="${textX}" y="${textY}" text-anchor="${anchor}" font-family="Arial, sans-serif" font-size="${region.fontSize}" font-weight="700" fill="${escapeXml(region.color)}">${escapeXml(region.translatedText || region.sourceText)}</text>
    `;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fbf7ef"/>
      <stop offset="100%" stop-color="#edf5f2"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#paper)"/>
  <rect x="58" y="58" width="784" height="1084" rx="18" fill="#ffffff" stroke="#e4dccd"/>
  <text x="450" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" fill="#7d6b4e">AI-007 translated layout preview</text>
  <rect x="180" y="230" width="540" height="420" rx="28" fill="#edf3f1" stroke="#b7ccc5"/>
  <text x="450" y="450" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#1d3d35">Product image area</text>
  ${textNodes}
  <text x="450" y="1120" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#8a785f">Project ${escapeXml(project.id)} · ${escapeXml(project.targetLanguage)}</text>
</svg>`;
}

class ImageTranslationService {
  constructor({ repository, modelGateway, storageRoot } = {}) {
    this.repository = repository;
    this.modelGateway = modelGateway;
    this.storageRoot = storageRoot || path.join(findWorkspaceRoot(), "storage", "file-center", "content-factory", "image-translation");
  }

  async saveSourceFile(rawInput, context = {}) {
    const { mimeType, buffer } = imageInputToBuffer(rawInput);
    if (!mimeType.startsWith("image/")) throw new Error("请上传图片文件。");

    const fileId = `file_${crypto.randomUUID()}`;
    const originalName = String(rawInput?.originalName || "image-translation-source.png");
    const storagePath = path.join(this.storageRoot, `${fileId}.${extensionFromMime(mimeType)}`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, buffer);

    const file = this.repository.addFile({
      fileId,
      originalName,
      mimeType,
      sizeBytes: buffer.length,
      purpose: "image_translation_source",
      module: MODULE_NAME,
      tenantId: rawInput?.tenantId,
      createdBy: rawInput?.createdBy || context.user?.id || "user_demo_admin",
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });

    return {
      id: file.fileId,
      fileId: file.fileId,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      previewUrl: file.previewUrl,
      downloadUrl: file.downloadUrl,
    };
  }

  createProject(rawInput, context = {}) {
    if (!rawInput?.sourceFileId) throw new Error("请先上传需要翻译的图片。");
    return this.repository.createProject({
      tenantId: rawInput.tenantId,
      sourceFileId: String(rawInput.sourceFileId),
      sourceLanguage: String(rawInput.sourceLanguage || "auto"),
      targetLanguage: String(rawInput.targetLanguage || "en"),
      preserveLayout: rawInput.preserveLayout !== false,
      createdBy: rawInput.createdBy || context.user?.id || "user_demo_admin",
    });
  }

  listProjects({ page = 1, pageSize = 20 } = {}) {
    return this.repository.listProjects({ page, pageSize });
  }

  getProjectDetail(projectId) {
    const project = this.repository.requireProject(projectId);
    return {
      project,
      regions: this.repository.listRegions(projectId),
      tasks: this.repository.listTasks(projectId),
      outputs: this.repository.listOutputs(projectId),
    };
  }

  createOcrTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "ocr_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "ocr",
      inputSummary: "识别图片中的文字和位置",
    });
  }

  async runOcrTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    this.repository.updateTask(taskId, { status: "running", progress: 20 });
    let gatewayNote = "";
    if (this.modelGateway?.ocr) {
      try {
        await this.modelGateway.ocr({
          module: MODULE_NAME,
          purpose: "ocr_text_extract",
          tenantId: project.tenantId,
          taskId: task.jobId,
          sourceFileId: project.sourceFileId,
        });
      } catch (error) {
        gatewayNote = error?.message || "OCR 模型未配置，已使用可编辑兜底区域。";
      }
    }
    const regions = this.repository.replaceRegions(project.id, fallbackRegions(project));
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: gatewayNote || `识别到 ${regions.length} 个文字区域。`,
    });
    this.repository.updateProject(project.id, { status: "draft" });
    return regions;
  }

  updateRegion(projectId, regionId, rawInput) {
    const patch = {
      sourceText: typeof rawInput.sourceText === "string" ? rawInput.sourceText : undefined,
      translatedText: typeof rawInput.translatedText === "string" ? rawInput.translatedText : undefined,
      x: rawInput.x === undefined ? undefined : normalizeNumber(rawInput.x, 10, 0, 98),
      y: rawInput.y === undefined ? undefined : normalizeNumber(rawInput.y, 10, 0, 98),
      width: rawInput.width === undefined ? undefined : normalizeNumber(rawInput.width, 30, 4, 100),
      height: rawInput.height === undefined ? undefined : normalizeNumber(rawInput.height, 10, 4, 60),
      fontSize: rawInput.fontSize === undefined ? undefined : normalizeNumber(rawInput.fontSize, 22, 10, 72),
      color: typeof rawInput.color === "string" ? rawInput.color : undefined,
      align: ["left", "center", "right"].includes(rawInput.align) ? rawInput.align : undefined,
      enabled: typeof rawInput.enabled === "boolean" ? rawInput.enabled : undefined,
    };
    Object.keys(patch).forEach((key) => patch[key] === undefined && delete patch[key]);
    const riskNotes = detectRiskNotes(`${patch.sourceText || ""}\n${patch.translatedText || ""}`);
    return this.repository.updateRegion(projectId, regionId, {
      ...patch,
      riskNotes,
      reviewStatus: riskNotes.length ? "needs_check" : "checked",
    });
  }

  createTranslationTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "translation_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "translate",
      inputSummary: `翻译为 ${languageName(project.targetLanguage)}`,
    });
  }

  async runTranslationTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const regions = this.repository.listRegions(project.id).filter((region) => region.enabled);
    this.repository.updateTask(taskId, { status: "running", progress: 35 });
    let gatewayText = "";
    if (this.modelGateway?.chat && regions.length) {
      try {
        const result = await this.modelGateway.chat({
          module: MODULE_NAME,
          purpose: "translate_copy",
          tenantId: project.tenantId,
          taskId: task.jobId,
          systemPrompt: "你是跨境电商图片文字翻译助手。只输出译文，不新增原图没有的参数、认证、价格或功效承诺。",
          userText: [
            `目标语言：${languageName(project.targetLanguage)}`,
            "请逐条翻译，保持短句，便于放回图片文字框。",
            ...regions.map((region, index) => `${index + 1}. ${region.sourceText}`),
          ].join("\n"),
        });
        gatewayText = result.text;
      } catch (error) {
        gatewayText = "";
      }
    }
    const lines = gatewayText.split(/\r?\n/).map((line) => line.replace(/^\s*\d+[\).、-]?\s*/, "").trim()).filter(Boolean);
    regions.forEach((region, index) => {
      const translatedText = lines[index] || fallbackTranslate(region.sourceText, project.targetLanguage);
      this.repository.updateRegion(project.id, region.id, {
        translatedText,
        riskNotes: detectRiskNotes(`${region.sourceText}\n${translatedText}`),
        reviewStatus: "needs_check",
      });
    });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已生成 ${regions.length} 条译文，可继续人工校对。`,
    });
    this.repository.updateProject(project.id, { status: "draft" });
  }

  createRenderTask(projectId, context = {}) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "rendering", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "render",
      inputSummary: "擦除原文区域并重排版译文",
      createdBy: context.user?.id,
    });
  }

  async runRenderTask(taskId, context = {}) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const regions = this.repository.listRegions(project.id);
    this.repository.updateTask(taskId, { status: "running", progress: 55 });
    const fileId = `file_${crypto.randomUUID()}`;
    const storagePath = path.join(this.storageRoot, `${fileId}.svg`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, renderSvg({ project, regions }), "utf8");
    const sizeBytes = Buffer.byteLength(await readFile(storagePath));
    const file = this.repository.addFile({
      fileId,
      originalName: `image-translation-${project.id}.svg`,
      mimeType: "image/svg+xml",
      sizeBytes,
      purpose: "image_translation_output",
      module: MODULE_NAME,
      tenantId: project.tenantId,
      createdBy: context.user?.id || project.createdBy,
      taskId: task.jobId,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });
    const output = this.repository.createOutput({
      tenantId: project.tenantId,
      projectId: project.id,
      fileId,
      renderSettings: { preserveLayout: project.preserveLayout, regionCount: regions.length },
      createdBy: context.user?.id || project.createdBy,
    });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已生成翻译图 ${file.originalName}`,
    });
    this.repository.updateProject(project.id, { status: "succeeded", outputFileId: fileId });
    return output;
  }
}

module.exports = {
  ImageTranslationService,
};
