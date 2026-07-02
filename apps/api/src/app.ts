import crypto from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import nodePath from "node:path";
import { AuthModule } from "./modules/auth/auth.module";
import { FileModule } from "./modules/files/file.module";
import { ModelGatewayModule } from "./modules/model-gateway/model-gateway.module";
import { JobModule } from "./modules/jobs/job.module";
import { AuditLogModule } from "./modules/audit-logs/audit-log.module";
import {
  buildContext,
  readJsonBody,
  sendFailure,
  sendSuccess,
  type RequestContext,
} from "./common/http";
import { ApiError, badRequest, notFound } from "./common/errors";

const { createMainImageModule } = require("./modules/content-factory/main-image");
const { createDetailPageModule } = require("./modules/content-factory/detail-page/module.js");
const { createImageTranslationModule } = require("./modules/content-factory/image-translation/module.js");
const { createBasicVideoModule } = require("./modules/content-factory/basic-video/module.js");
const { createAdvancedVideoModule } = require("./modules/content-factory/advanced-video/module.js");
const {
  executeScreenImageJob,
  executeStructureJob,
} = require("./modules/content-factory/detail-page/jobs/detail-page.jobs.js");

const API_PREFIX = "/api/v1";

type FileStreamResponse = {
  kind: "file-stream";
  path: string;
  mimeType: string;
  filename: string;
  disposition: "inline" | "attachment";
};

function optionalString(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

function defaultMainImageRequirementsOptimizerPrompt() {
  return [
    "你是资深电商主图设计策划，请把用户填写的设计要求优化成图片模型更容易执行的主图指令。",
    "保留用户原意，不编造参数、品牌认证、功效和活动信息。",
    "重点补强：商品主体清晰、颜色和结构必须保持原图一致、构图留白、背景风格、文字克制、平台合规。",
    "输出必须是一段完整、可直接放入“设计要求”字段的中文提示词正文。",
    "不要输出 Markdown，不要使用代码块，不要使用标题层级，不要解释优化过程。",
  ].join("\n");
}

function parseDetailScreens(text: string) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
    cleaned.slice(cleaned.indexOf("["), cleaned.lastIndexOf("]") + 1),
  ].filter((item) => item && item.length > 1);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return { screens: parsed };
      if (Array.isArray(parsed?.screens)) return { screens: parsed.screens };
    } catch {
      // 详情页任务内置兜底结构，模型输出不是 JSON 时让业务任务继续可用。
    }
  }

  return { screens: [] };
}

function findWorkspaceRoot() {
  let current = __dirname;
  for (let index = 0; index < 12; index += 1) {
    if (existsSync(nodePath.join(current, "pnpm-lock.yaml"))) return current;
    const packagePath = nodePath.join(current, "package.json");
    if (existsSync(packagePath)) {
      try {
        const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
        if (pkg.name === "ai-ecommerce-creative-workbench") return current;
      } catch {
        // Continue walking up.
      }
    }
    const parent = nodePath.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

const DETAIL_PAGE_STORAGE_ROOT = nodePath.join(findWorkspaceRoot(), "storage", "file-center", "content-factory", "detail-page");

function extensionFromMime(mimeType: string) {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/svg+xml") return "svg";
  if (mimeType === "application/pdf") return "pdf";
  return "png";
}

function dataUrlToFileBuffer(dataUrl: string, fallbackMimeType = "image/png") {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!match) throw badRequest("dataUrl is required");
  return {
    mimeType: match[1] || fallbackMimeType,
    buffer: Buffer.from(match[2], "base64"),
  };
}

function splitDetailFacts(value: string) {
  return String(value || "")
    .split(/[\n\r；;，,、|/]+/)
    .map((item) => item.replace(/^[-*•\d.、\s]+/, "").trim())
    .filter(Boolean);
}

function normalizeDetailFact(value: string) {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

function addDetailParameter(
  rows: Array<{ name: string; value: string; sourceNote: string }>,
  name: string,
  value: string,
  sourceNote = "AI识别",
) {
  const cleanName = String(name || "").trim();
  const cleanValue = String(value || "").trim();
  if (!cleanName || !cleanValue) return;
  const signature = `${cleanName}:${cleanValue}`.toLowerCase();
  if (rows.some((item) => `${item.name}:${item.value}`.toLowerCase() === signature)) return;
  rows.push({ name: cleanName, value: cleanValue, sourceNote });
}

function inferDetailParameters(text: string) {
  const raw = String(text || "");
  const rows: Array<{ name: string; value: string; sourceNote: string }> = [];
  const tokens = splitDetailFacts(raw);

  for (const token of tokens) {
    const pair = token.match(/^([^:：]{2,16})[:：]\s*(.+)$/);
    if (pair && !/(商品|产品|名称|标题|类目|分类|品类|卖点|亮点|优势|设计|风格|要求)/.test(pair[1])) {
      const key = pair[1].trim();
      const value = pair[2].trim();
      if (/参数|规格|配置|属性/.test(key)) {
        splitDetailFacts(value).forEach((item) => {
          const nested = item.match(/^([^:：]{2,12})[:：]\s*(.+)$/);
          if (nested) addDetailParameter(rows, nested[1], nested[2]);
        });
      } else {
        addDetailParameter(rows, key, value);
      }
    }
  }

  const capacityMatches = raw.match(/\d+(?:\.\d+)?\s*(?:ml|mL|ML|毫升|L|l|升|杯|人份)/g) || [];
  capacityMatches.forEach((value) => addDetailParameter(rows, "容量", value.replace(/\s+/g, "")));
  const powerMatches = raw.match(/\d+(?:\.\d+)?\s*(?:W|w|瓦|千瓦|kW|KW)/g) || [];
  powerMatches.forEach((value) => addDetailParameter(rows, "功率", value.replace(/\s+/g, "")));
  const voltageMatches = raw.match(/\d+(?:\.\d+)?\s*(?:V|v|伏)/g) || [];
  voltageMatches.forEach((value) => addDetailParameter(rows, "电压", value.replace(/\s+/g, "")));
  const sizeMatches = raw.match(/\d+(?:\.\d+)?\s*(?:cm|CM|厘米|mm|MM|毫米)(?:\s*[xX*×]\s*\d+(?:\.\d+)?\s*(?:cm|CM|厘米|mm|MM|毫米)){1,2}/g) || [];
  sizeMatches.forEach((value) => addDetailParameter(rows, "尺寸", value.replace(/\s+/g, "")));
  const weightMatches = raw.match(/\d+(?:\.\d+)?\s*(?:kg|KG|公斤|g|G|克)/g) || [];
  weightMatches.forEach((value) => addDetailParameter(rows, "重量", value.replace(/\s+/g, "")));
  const gearMatches = raw.match(/[一二三四五六七八九十\d]+\s*[档挡](?:调节|模式|火力|控温)?/g) || [];
  gearMatches.forEach((value) => addDetailParameter(rows, "档位", value.replace(/\s+/g, "")));
  const portMatches = raw.match(/(?:USB-C|Type-C|type-c|Micro-USB|Lightning)/gi) || [];
  portMatches.forEach((value) => addDetailParameter(rows, "接口/充电方式", value.toUpperCase() === "TYPE-C" ? "Type-C" : value));

  const colorWords = ["白色", "黑色", "灰色", "银色", "金色", "绿色", "蓝色", "红色", "米色", "粉色", "透明"];
  colorWords.filter((word) => raw.includes(word)).forEach((word) => addDetailParameter(rows, "颜色", word));
  const materialMatch = raw.match(/(?:材质|面料)[:：]?\s*([\u4e00-\u9fa5A-Za-z0-9+\-/]{2,24})/);
  if (materialMatch) addDetailParameter(rows, "材质", materialMatch[1]);
  if (/大容量|容量大/.test(raw)) addDetailParameter(rows, "容量", "大容量", "用户描述");
  if (/可视电量|电量显示/.test(raw)) addDetailParameter(rows, "显示", "可视电量", "用户描述");
  if (/双刀头/.test(raw)) addDetailParameter(rows, "刀头", "双刀头", "用户描述");
  if (/安全保护网|保护网/.test(raw)) addDetailParameter(rows, "安全设计", "安全保护网", "用户描述");

  return rows.slice(0, 12);
}

function isParameterSupportedByText(parameter: { name: string; value: string }, text: string) {
  const source = normalizeDetailFact(text);
  const name = normalizeDetailFact(parameter.name);
  const value = normalizeDetailFact(parameter.value);
  if (!value) return false;
  if (source.includes(value)) return true;
  if (name && source.includes(name) && value.length <= 8) return true;
  if (/大容量/.test(parameter.value) && /容量大|大容量/.test(text)) return true;
  return false;
}

function mergeDetailParameters(
  parsed: Array<{ name: string; value: string; sourceNote?: string }>,
  inferred: Array<{ name: string; value: string; sourceNote: string }>,
  sourceText: string,
) {
  const rows: Array<{ name: string; value: string; sourceNote: string }> = [];
  parsed
    .filter((item) => item?.name && item?.value && isParameterSupportedByText(item, sourceText))
    .forEach((item) => addDetailParameter(rows, item.name, item.value, item.sourceNote || "AI识别"));
  inferred.forEach((item) => addDetailParameter(rows, item.name, item.value, item.sourceNote || "AI识别"));
  return rows.slice(0, 12);
}

async function writeDetailPageFile(input: {
  dataUrl: string;
  originalName: string;
  module?: string;
  purpose: string;
  tenantId: string;
  createdBy: string;
  taskId?: string;
  metadataJson?: Record<string, unknown>;
}) {
  const parsed = dataUrlToFileBuffer(input.dataUrl);
  const fileId = `file_detail_page_${crypto.randomUUID()}`;
  const ext = extensionFromMime(parsed.mimeType);
  const storagePath = nodePath.join(DETAIL_PAGE_STORAGE_ROOT, input.purpose || "asset", `${fileId}.${ext}`);
  await mkdir(nodePath.dirname(storagePath), { recursive: true });
  await writeFile(storagePath, parsed.buffer);
  const timestamp = new Date().toISOString();
  return {
    id: fileId,
    fileId,
    originalName: input.originalName,
    storagePath,
    mimeType: parsed.mimeType,
    sizeBytes: parsed.buffer.length,
    module: input.module || "content-factory/detail-page",
    purpose: input.purpose,
    tenantId: input.tenantId,
    createdBy: input.createdBy,
    taskId: input.taskId,
    previewUrl: `/api/v1/files/${fileId}/preview`,
    downloadUrl: `/api/v1/files/${fileId}/download`,
    metadataJson: input.metadataJson || {},
    deletedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function fallbackDetailProductInput(text: string) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const parameters = inferDetailParameters(text);
  const sellingPoints: string[] = [];
  let productName = "";
  let category = "";
  let designRequirement = "";

  for (const line of lines) {
    const clean = line.replace(/^[-*•\d.、\s]+/, "").trim();
    const pair = clean.match(/^([^:：]{2,16})[:：]\s*(.+)$/);
    if (pair) {
      const key = pair[1].trim();
      const value = pair[2].trim();
      if (/商品|产品|名称|标题/.test(key) && !productName) productName = value;
      else if (/类目|分类|品类/.test(key) && !category) category = value;
      else if (/设计|风格|要求/.test(key)) designRequirement = value;
      else if (/卖点|亮点|优势/.test(key)) value.split(/[；;、,，]/).map((item) => item.trim()).filter(Boolean).forEach((item) => sellingPoints.push(item));
      else addDetailParameter(parameters, key, value);
      continue;
    }
    if (!productName && clean.length <= 34 && !/[，。；;]/.test(clean)) {
      productName = clean;
    } else if (clean.length <= 36) {
      sellingPoints.push(clean);
    }
  }

  return {
    productName,
    category,
    sellingPoints: [...new Set(sellingPoints)].slice(0, 8),
    parameters: parameters.slice(0, 12),
    designRequirement,
  };
}

function parseDetailProductInputJson(text: string) {
  const cleaned = String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
  ].filter((item) => item && item.length > 1);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      return {
        productName: String(parsed.productName || "").trim(),
        category: String(parsed.category || "").trim(),
        sellingPoints: Array.isArray(parsed.sellingPoints) ? parsed.sellingPoints.map((item: unknown) => String(item || "").trim()).filter(Boolean).slice(0, 8) : [],
        parameters: Array.isArray(parsed.parameters) ? parsed.parameters.map((item: any) => ({
          name: String(item?.name || "").trim(),
          value: String(item?.value || "").trim(),
          sourceNote: "AI识别",
        })).filter((item: { name: string; value: string }) => item.name && item.value).slice(0, 12) : [],
        designRequirement: String(parsed.designRequirement || "").trim(),
      };
    } catch {
      // Fall through to local parsing.
    }
  }
  return null;
}

export class ApiApp {
  private readonly auth = new AuthModule();
  private readonly files = new FileModule();
  private readonly modelGateway = new ModelGatewayModule();
  private readonly jobs = new JobModule();
  private readonly auditLogs = new AuditLogModule();
  private readonly mainImages = createMainImageModule({ modelGateway: this.modelGateway });
  private readonly detailPages = createDetailPageModule();
  private readonly imageTranslations = createImageTranslationModule({ modelGateway: this.modelGateway });
  private readonly basicVideos = createBasicVideoModule({ modelGateway: this.modelGateway });
  private readonly advancedVideos = createAdvancedVideoModule({ modelGateway: this.modelGateway });
  private readonly detailPageModelGateway = {
    chat: async (input: Record<string, unknown>) => {
      const purpose = String(input.purpose || "structure_generation");
      if (purpose === "screen_image_prompt_generation") {
        const sourceFileIds = Array.isArray(input.sourceFileIds)
          ? input.sourceFileIds.map((item) => String(item || "")).filter(Boolean)
          : [];
        const settings = await this.modelGateway.getSettings();
        const result = await this.modelGateway.chat({
          module: "content-factory/detail-page",
          purpose,
          tenantId: String(input.tenantId || "tenant_demo"),
          taskId: optionalString(input.taskId),
          systemPrompt: optionalString(input.systemPrompt) || settings.detailPageImagePrompt,
          userText: String(input.prompt || input.userText || ""),
          sourceFiles: this.resolveDetailPageSourceFiles(sourceFileIds),
          modelConfigId: optionalString(input.modelConfigId),
          maxTokens: Number(input.maxTokens) || 1600,
          temperature: Number(input.temperature) || 0.35,
        });
        return result;
      }
      const result = await this.modelGateway.chat({
        module: "content-factory/detail-page",
        purpose: "structure_generation",
        tenantId: String(input.tenantId || "tenant_demo"),
        taskId: optionalString(input.taskId),
        systemPrompt: [
          "你是电商详情页策划，只能基于用户提供的卖点、参数和资料生成。",
          "请只返回 JSON，格式为 {\"screens\":[{\"role\":\"hero\",\"title\":\"\",\"bodyCopy\":\"\",\"visualPrompt\":\"\"}]}。",
          "禁止编造参数、医疗效果、绝对化承诺和无来源认证。",
        ].join("\n"),
        userText: String(input.prompt || input.userText || ""),
      });
      return parseDetailScreens(result.text);
    },
    generateImage: async (input: Record<string, unknown>) => {
      const sourceFileIds = Array.isArray(input.sourceFileIds)
        ? input.sourceFileIds.map((item) => String(item || "")).filter(Boolean)
        : [];
      const sourceFiles = this.resolveDetailPageSourceFiles(sourceFileIds);
      if (sourceFileIds.length && !sourceFiles.length) {
        throw new Error("没有找到可用于图生图的参考图或产品图，请重新上传图片素材。");
      }
      return this.modelGateway.generateImage({
        module: "content-factory/detail-page",
        purpose: "screen_image_generation",
        tenantId: String(input.tenantId || "tenant_demo"),
        taskId: optionalString(input.taskId),
        width: Number(input.width) || 1200,
        height: Number(input.height) || 1600,
        ratio: String(input.ratio || "") === "1:1" ? "1:1" : "3:4",
        prompt: String(input.prompt || ""),
        sourceFiles,
        onQueue: typeof input.onQueue === "function" ? (input.onQueue as () => void | Promise<void>) : undefined,
        onStart: typeof input.onStart === "function" ? (input.onStart as () => void | Promise<void>) : undefined,
      });
    },
  };
  private readonly detailPageFileCenter = {
    saveGeneratedFile: async (input: Record<string, unknown>) => {
      const source = (input.source && typeof input.source === "object") ? input.source as Record<string, unknown> : {};
      if (typeof source.dataUrl !== "string" || !source.dataUrl) {
        throw new Error("图片模型没有返回可保存的图片，任务已失败，请检查图片模型配置或参考图格式。");
      }
      const file = await writeDetailPageFile({
        dataUrl: source.dataUrl,
        originalName: String(input.originalName || `detail-page-screen-${input.screenNo || Date.now()}.png`),
        module: String(input.module || "content-factory/detail-page"),
        purpose: String(input.purpose || "generated_screen"),
        tenantId: String(input.tenantId || "tenant_demo"),
        createdBy: String(input.createdBy || "system"),
        taskId: optionalString(input.taskId),
        metadataJson: {
          screenNo: input.screenNo,
          prompt: input.prompt,
          modelName: source.modelName,
          modelConfigId: source.modelConfigId,
        },
      });
      this.detailPages.repository.addFile(file);
      return file;
    },
  };

  createServer() {
    return createServer((req, res) => {
      void this.handle(req, res);
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    this.applyCorsHeaders(res);
    if ((req.method ?? "").toUpperCase() === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    const context = buildContext(req);

    try {
      const data = await this.route(req, context);
      if (this.isFileStreamResponse(data)) {
        this.sendFileStream(res, data);
        return;
      }
      sendSuccess(res, context.requestId, data);
    } catch (error) {
      sendFailure(res, context.requestId, error);
    }
  }

  private async route(req: IncomingMessage, context: RequestContext) {
    const path = context.path;
    const method = context.method.toUpperCase();

    if (path === `${API_PREFIX}/health` && method === "GET") {
      return {
        status: "ok",
        service: "AI ecommerce workbench API",
        version: "0.1.0",
        modules: {
          auth: "ready",
          files: "ready",
          modelGateway: "ready",
          jobs: "ready",
          auditLogs: "ready",
          mainImages: "ready",
          detailPages: "ready",
          imageTranslations: "ready",
          basicVideos: "ready",
          advancedVideos: "ready",
        },
        timestamp: new Date().toISOString(),
      };
    }

    if (path === `${API_PREFIX}/auth/me` && method === "GET") {
      return this.auth.me(context);
    }
    if (path === `${API_PREFIX}/auth/users` && method === "GET") {
      return this.auth.listUsers(context);
    }
    if (path === `${API_PREFIX}/auth/roles` && method === "GET") {
      return this.auth.listRoles(context);
    }
    if (path === `${API_PREFIX}/auth/permissions` && method === "GET") {
      return this.auth.listPermissions();
    }

    if (path === `${API_PREFIX}/files` && method === "GET") {
      return this.files.list(context);
    }
    if (path === `${API_PREFIX}/files` && method === "POST") {
      return this.files.create(req, context);
    }
    const fileStreamMatch = path.match(new RegExp(`^${API_PREFIX}/files/([^/]+)/(preview|download)$`));
    if (fileStreamMatch && method === "GET") {
      const [, fileId, action] = fileStreamMatch;
      const file = await this.findGeneratedFile(fileId);
      if (!file || !file.storagePath || !existsSync(file.storagePath)) {
        throw notFound("File not found");
      }
      return {
        kind: "file-stream",
        path: file.storagePath,
        mimeType: file.mimeType || "application/octet-stream",
        filename: file.originalName || `${fileId}.png`,
        disposition: action === "download" ? "attachment" : "inline",
      };
    }
    if (path.startsWith(`${API_PREFIX}/files/`) && method === "GET") {
      return this.files.get(context, path.split("/").at(-1) ?? "");
    }

    if (path === `${API_PREFIX}/model-gateway/configs` && method === "GET") {
      return this.modelGateway.listConfigs(context);
    }
    if (path === `${API_PREFIX}/model-gateway/settings` && method === "GET") {
      return this.modelGateway.getSettings();
    }
    if (path === `${API_PREFIX}/model-gateway/settings` && method === "POST") {
      return this.modelGateway.saveSettings(req);
    }
    if (path === `${API_PREFIX}/model-gateway/models/list` && method === "POST") {
      return this.modelGateway.listRemoteModels(req);
    }
    if (path === `${API_PREFIX}/model-gateway/test-call` && method === "POST") {
      return this.modelGateway.testCall(req, context);
    }
    if (path === `${API_PREFIX}/model-gateway/call-logs` && method === "GET") {
      return this.modelGateway.listCalls(context);
    }

    if (path === `${API_PREFIX}/jobs` && method === "GET") {
      return this.jobs.list(context);
    }
    if (path === `${API_PREFIX}/jobs` && method === "POST") {
      return this.jobs.create(req, context);
    }
    if (path.startsWith(`${API_PREFIX}/jobs/`) && path.endsWith("/progress") && method === "PATCH") {
      const id = path.split("/").at(-2) ?? "";
      return this.jobs.updateProgress(req, context, id);
    }
    if (path.startsWith(`${API_PREFIX}/jobs/`) && method === "GET") {
      return this.jobs.get(context, path.split("/").at(-1) ?? "");
    }

    if (path === `${API_PREFIX}/audit-logs` && method === "GET") {
      return this.auditLogs.list(context);
    }
    if (path === `${API_PREFIX}/audit-logs` && method === "POST") {
      return this.auditLogs.create(req, context);
    }

    if (path === `${API_PREFIX}/content-factory/main-images/files` && method === "POST") {
      return this.mainImages.service.uploadFile({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/main-images/multiview-references` && method === "POST") {
      const created = await this.mainImages.service.createMultiViewReference({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
      void this.mainImages.service.runMultiViewReferenceTask(created.taskId).catch(() => undefined);
      return created;
    }
    if (path === `${API_PREFIX}/content-factory/main-images/requirements/optimize` && method === "POST") {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const result = await this.modelGateway.chat({
        module: "content-factory/main-image",
        purpose: "prompt_optimize",
        tenantId: context.tenantId,
        systemPrompt: String(body.systemPrompt || defaultMainImageRequirementsOptimizerPrompt()),
        userText: [
          `商品标题：${String(body.productTitle || "")}`,
          `卖点：${Array.isArray(body.sellingPoints) ? body.sellingPoints.join("、") : ""}`,
          body.priceText ? `价格/活动：${String(body.priceText)}` : "",
          `风格模板：${String(body.stylePreset || "")}`,
          `当前设计要求：${String(body.requirements || "")}`,
        ].filter(Boolean).join("\n"),
        modelConfigId: optionalString(body.modelConfigId),
      });
      return {
        optimizedRequirements: result.text,
        modelName: result.modelName,
        modelConfigId: result.modelConfigId,
      };
    }
    if (path === `${API_PREFIX}/content-factory/main-images/agent-campaigns` && method === "POST") {
      return this.mainImages.service.createAgentCampaign({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/main-images/generations` && method === "POST") {
      const created = await this.mainImages.service.createGeneration({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
      void this.mainImages.service.runGenerationTask(created.taskId).catch(() => undefined);
      return created;
    }
    if (path.startsWith(`${API_PREFIX}/content-factory/main-images/tasks/`) && method === "GET") {
      const taskId = path.split("/").at(-1) ?? "";
      const snapshot = await this.mainImages.service.getTaskSnapshot(taskId);
      if (!snapshot) throw notFound("Main image task not found");
      return snapshot;
    }
    if (path === `${API_PREFIX}/content-factory/main-images/records` && method === "GET") {
      return this.mainImages.service.listRecords({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    if (path === `${API_PREFIX}/content-factory/main-images/records/assets` && method === "DELETE") {
      return this.mainImages.service.deleteGeneratedAssets(await readJsonBody(req));
    }
    const mainImageAssetDeleteMatch = path.match(new RegExp(`^${API_PREFIX}/content-factory/main-images/records/([^/]+)/assets/([^/]+)$`));
    if (mainImageAssetDeleteMatch && method === "DELETE") {
      return this.mainImages.service.deleteGeneratedAsset(
        decodeURIComponent(mainImageAssetDeleteMatch[1]),
        decodeURIComponent(mainImageAssetDeleteMatch[2]),
      );
    }

    if (path === `${API_PREFIX}/content-factory/image-translations/files` && method === "POST") {
      return this.imageTranslationCall(async () =>
        this.imageTranslations.service.saveSourceFile(
          {
            ...(await readJsonBody(req)),
            tenantId: context.tenantId,
            createdBy: context.userId,
          },
          this.contentFactoryContext(context),
        ),
      );
    }

    if (path === `${API_PREFIX}/content-factory/image-translations/projects` && method === "POST") {
      return this.imageTranslations.service.createProject(
        {
          ...(await readJsonBody(req)),
          tenantId: context.tenantId,
          createdBy: context.userId,
        },
        this.contentFactoryContext(context),
      );
    }
    if (path === `${API_PREFIX}/content-factory/image-translations/projects` && method === "GET") {
      return this.imageTranslations.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const imageTranslationProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)$`),
    );
    if (imageTranslationProjectMatch && method === "GET") {
      return this.imageTranslations.service.getProjectDetail(imageTranslationProjectMatch[1]);
    }
    const imageTranslationOcrMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/ocr-tasks$`),
    );
    if (imageTranslationOcrMatch && method === "POST") {
      const task = this.imageTranslations.service.createOcrTask(imageTranslationOcrMatch[1]);
      void this.imageTranslations.service.runOcrTask(task.id).catch((error: Error) => {
        this.imageTranslations.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }
    const imageTranslationRegionMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/regions/([^/]+)$`),
    );
    const imageTranslationRegionCreateMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/regions$`),
    );
    if (imageTranslationRegionCreateMatch && method === "POST") {
      return this.imageTranslations.service.createRegion(
        imageTranslationRegionCreateMatch[1],
        await readJsonBody(req),
        this.contentFactoryContext(context),
      );
    }
    if (imageTranslationRegionMatch && method === "PATCH") {
      return this.imageTranslations.service.updateRegion(
        imageTranslationRegionMatch[1],
        imageTranslationRegionMatch[2],
        await readJsonBody(req),
      );
    }
    const imageTranslationTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/image-translations/projects/([^/]+)/(translation|design-analysis|render|ai-redraw)-tasks$`),
    );
    if (imageTranslationTaskMatch && method === "POST") {
      const [, projectId, taskKind] = imageTranslationTaskMatch;
      if (taskKind === "translation") {
        const task = this.imageTranslations.service.createTranslationTask(projectId);
        void this.imageTranslations.service.runTranslationTask(task.id).catch((error: Error) => {
          this.imageTranslations.repository.updateTask(task.id, {
            status: "failed",
            errorMessage: error.message,
          });
        });
        return task;
      }
      if (taskKind === "design-analysis") {
        const task = this.imageTranslations.service.createDesignAnalysisTask(projectId, this.contentFactoryContext(context));
        void this.imageTranslations.service.runDesignAnalysisTask(task.id).catch((error: Error) => {
          this.imageTranslations.repository.updateTask(task.id, {
            status: "failed",
            errorMessage: error.message,
          });
          this.imageTranslations.repository.updateProject(projectId, {
            status: "failed",
            errorMessage: error.message,
          });
        });
        return task;
      }
      if (taskKind === "ai-redraw" || taskKind === "render") {
        const task = this.imageTranslations.service.createAiRedrawTask(projectId, this.contentFactoryContext(context));
        void this.imageTranslations.service.runAiRedrawTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
          this.imageTranslations.repository.updateTask(task.id, {
            status: "failed",
            errorMessage: error.message,
          });
          this.imageTranslations.repository.updateProject(projectId, {
            status: "failed",
            errorMessage: error.message,
          });
        });
        return task;
      }
    }

    if (path === `${API_PREFIX}/content-factory/basic-videos/files` && method === "POST") {
      return this.basicVideos.service.saveSourceFile(
        {
          ...(await readJsonBody(req)),
          tenantId: context.tenantId,
          createdBy: context.userId,
        },
        this.contentFactoryContext(context),
      );
    }

    if (path === `${API_PREFIX}/content-factory/basic-videos/projects` && method === "POST") {
      return this.basicVideos.service.createProject({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/basic-videos/projects` && method === "GET") {
      return this.basicVideos.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const basicVideoProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)$`),
    );
    if (basicVideoProjectMatch && method === "GET") {
      return this.basicVideos.service.getProjectDetail(basicVideoProjectMatch[1]);
    }
    const basicVideoTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/(script|storyboard|cover|voiceover|video-generation|composition)-tasks$`),
    );
    if (basicVideoTaskMatch && method === "POST") {
      const [, projectId, taskKind] = basicVideoTaskMatch;
      if (taskKind === "script") {
        const task = this.basicVideos.service.createScriptTask(projectId);
        void this.basicVideos.service.runScriptTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "storyboard") {
        const task = this.basicVideos.service.createStoryboardTask(projectId);
        void this.basicVideos.service.runStoryboardTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "cover") {
        const task = this.basicVideos.service.createCoverTask(projectId);
        void this.basicVideos.service.runCoverTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "voiceover") {
        const task = this.basicVideos.service.createVoiceoverTask(projectId);
        void this.basicVideos.service.runVoiceoverTask(task.id).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "composition") {
        const task = this.basicVideos.service.createCompositionTask(projectId);
        void this.basicVideos.service.runCompositionTask(task.id, this.contentFactoryContext(context)).catch((error: Error) => {
          this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      const body = await readJsonBody(req);
      const task = this.basicVideos.service.createVideoGenerationTask(projectId, body);
      void this.basicVideos.service.runVideoGenerationTask(task.id, body).catch((error: Error) => {
        this.basicVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const basicVideoTaskRefreshMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/video-generation-tasks/([^/]+)/refresh$`),
    );
    if (basicVideoTaskRefreshMatch && method === "POST") {
      const [, projectId, taskId] = basicVideoTaskRefreshMatch;
      return this.basicVideos.service.refreshVideoGenerationTask(projectId, taskId);
    }
    const basicVideoShotMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/basic-videos/projects/([^/]+)/shots/([^/]+)$`),
    );
    if (basicVideoShotMatch && method === "PATCH") {
      return this.basicVideos.service.updateShot(basicVideoShotMatch[1], basicVideoShotMatch[2], await readJsonBody(req));
    }

    if (path === `${API_PREFIX}/content-factory/advanced-videos/projects` && method === "POST") {
      return this.advancedVideos.service.createProject({
        ...(await readJsonBody(req)),
        tenantId: context.tenantId,
        createdBy: context.userId,
      });
    }
    if (path === `${API_PREFIX}/content-factory/advanced-videos/projects` && method === "GET") {
      return this.advancedVideos.service.listProjects({
        page: Number(context.query.page || 1),
        pageSize: Number(context.query.pageSize || 20),
      });
    }
    const advancedVideoProjectMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)$`),
    );
    if (advancedVideoProjectMatch && method === "GET") {
      return this.advancedVideos.service.getProjectDetail(advancedVideoProjectMatch[1]);
    }
    const advancedVideoTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/(reference-analysis|hotspot-analysis|series-plan)-tasks$`),
    );
    if (advancedVideoTaskMatch && method === "POST") {
      const [, projectId, taskKind] = advancedVideoTaskMatch;
      if (taskKind === "reference-analysis") {
        const task = this.advancedVideos.service.createReferenceAnalysisTask(projectId);
        void this.advancedVideos.service.runReferenceAnalysisTask(task.id).catch((error: Error) => {
          this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      if (taskKind === "hotspot-analysis") {
        const task = this.advancedVideos.service.createHotspotAnalysisTask(projectId);
        void this.advancedVideos.service.runHotspotAnalysisTask(task.id).catch((error: Error) => {
          this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
        });
        return task;
      }
      const task = this.advancedVideos.service.createSeriesPlanTask(projectId);
      void this.advancedVideos.service.runSeriesPlanTask(task.id).catch((error: Error) => {
        this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const advancedVideoEpisodeScriptMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/episodes/([^/]+)/script-tasks$`),
    );
    if (advancedVideoEpisodeScriptMatch && method === "POST") {
      const [, projectId, episodeId] = advancedVideoEpisodeScriptMatch;
      const task = this.advancedVideos.service.createEpisodeScriptTask(projectId, episodeId);
      void this.advancedVideos.service.runEpisodeScriptTask(task.id).catch((error: Error) => {
        this.advancedVideos.repository.updateTask(task.id, { status: "failed", errorMessage: error.message });
      });
      return task;
    }
    const advancedVideoSendMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/advanced-videos/projects/([^/]+)/episodes/([^/]+)/send-to-basic-video$`),
    );
    if (advancedVideoSendMatch && method === "POST") {
      const [, projectId, episodeId] = advancedVideoSendMatch;
      const detail = this.advancedVideos.service.getProjectDetail(projectId);
      const episode = detail.episodes.find((item: Record<string, unknown>) => item.id === episodeId);
      if (!episode) throw notFound("Advanced video episode not found");
      const script = episode.script as Record<string, unknown>;
      const storyboard = episode.storyboard as Record<string, unknown>;
      const imported = this.basicVideos.service.importFromAdvancedVideo({
        tenantId: context.tenantId,
        createdBy: context.userId,
        productName: detail.project.productName,
        sellingPoints: detail.project.sellingPoints,
        episodeTitle: String(episode.title || ""),
        script,
        storyboard,
        assetRequirements: episode.assetRequirements,
        sourceFileIds: detail.project.referenceFileIds,
        advancedVideoProjectId: projectId,
        advancedVideoEpisodeId: episodeId,
        targetRatio: "9:16",
        targetDurationSeconds: 15,
        targetPlatform: "内容工厂",
        videoType: "product_showcase",
      });
      const updatedEpisode = this.advancedVideos.service.markEpisodeSentToBasicVideo(projectId, episodeId, imported.project.id);
      return {
        episode: updatedEpisode,
        basicVideoProject: imported.project,
        script: imported.script,
        shots: imported.shots,
      };
    }

    if (path === `${API_PREFIX}/content-factory/detail-pages/files` && method === "POST") {
      return this.detailPageCall(() => this.createDetailPageFile(req, context));
    }

    if (path === `${API_PREFIX}/content-factory/detail-pages/product-input/parse` && method === "POST") {
      const body = await readJsonBody<Record<string, unknown>>(req);
      return this.detailPageCall(() => this.parseDetailPageProductInput(String(body.text || ""), context));
    }

    if (path === `${API_PREFIX}/content-factory/detail-pages/projects` && method === "POST") {
      return this.detailPageCall(async () =>
        this.detailPages.service.createProject(
          {
            ...(await readJsonBody(req)),
            tenantId: context.tenantId,
            createdBy: context.userId,
          },
          this.detailPageContext(context),
        ),
      );
    }

    const detailProjectMatch = path.match(new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)$`));
    if (detailProjectMatch && method === "GET") {
      return this.detailPageCall(() => this.detailPages.service.getProjectDetail(detailProjectMatch[1]));
    }

    const detailStructureTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/structure-tasks$`),
    );
    if (detailStructureTaskMatch && method === "POST") {
      const projectId = detailStructureTaskMatch[1];
      const task = await this.detailPageCall(() =>
        this.detailPages.service.createStructureTask(projectId, this.detailPageContext(context)),
      );
      void executeStructureJob({
        repository: this.detailPages.repository,
        modelGateway: this.detailPageModelGateway,
        taskId: task.id,
        projectId,
      }).catch((error: Error) => {
        this.detailPages.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }

    const detailCopyMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/screens/([^/]+)/copy$`),
    );
    if (detailCopyMatch && method === "PATCH") {
      return this.detailPageCall(async () =>
        this.detailPages.service.updateScreenCopy(
          detailCopyMatch[1],
          detailCopyMatch[2],
          await readJsonBody(req),
          this.detailPageContext(context),
        ),
      );
    }

    const detailImageTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/screens/([^/]+)/image-tasks$`),
    );
    if (detailImageTaskMatch && method === "POST") {
      const [, projectId, screenId] = detailImageTaskMatch;
      const body = await readJsonBody<Record<string, unknown>>(req);
      const task = await this.detailPageCall(() =>
        this.detailPages.service.createScreenImageTask(projectId, screenId, this.detailPageContext(context), body),
      );
      void executeScreenImageJob({
        repository: this.detailPages.repository,
        modelGateway: this.detailPageModelGateway,
        fileCenter: this.detailPageFileCenter,
        taskId: task.id,
        projectId,
        screenId,
      }).catch((error: Error) => {
        this.detailPages.repository.updateTask(task.id, {
          status: "failed",
          errorMessage: error.message,
        });
      });
      return task;
    }

    const detailExportTaskMatch = path.match(
      new RegExp(`^${API_PREFIX}/content-factory/detail-pages/projects/([^/]+)/export-tasks$`),
    );
    if (detailExportTaskMatch && method === "POST") {
      return this.detailPageCall(() =>
        this.detailPages.service.createExportTask(detailExportTaskMatch[1], this.detailPageContext(context)),
      );
    }

    throw notFound(`No route for ${method} ${path}`);
  }

  private async createDetailPageFile(req: IncomingMessage, context: RequestContext) {
    const body = await readJsonBody<Record<string, unknown>>(req);
    const originalName = String(body.originalName || "").trim();
    const dataUrl = String(body.dataUrl || "").trim();
    const purpose = String(body.purpose || "product_material").trim();
    if (!originalName) throw badRequest("originalName is required");
    if (!dataUrl) throw badRequest("dataUrl is required");
    const file = await writeDetailPageFile({
      dataUrl,
      originalName,
      module: "content-factory/detail-page",
      purpose,
      tenantId: context.tenantId,
      createdBy: context.userId,
      metadataJson: {
        source: "ai-003-upload",
        declaredMimeType: body.mimeType,
        declaredSizeBytes: body.sizeBytes,
      },
    });
    this.detailPages.repository.addFile(file);
    return { asset: file };
  }

  private async parseDetailPageProductInput(text: string, context: RequestContext) {
    const fallback = fallbackDetailProductInput(text);
    if (!text.trim()) {
      throw badRequest("请先粘贴商品资料。");
    }
    try {
      const result = await this.modelGateway.chat({
        module: "content-factory/detail-page",
        purpose: "product_input_parse",
        tenantId: context.tenantId,
        systemPrompt: [
          "你是电商商品资料整理助手。",
          "请从用户粘贴的资料中识别商品名称、类目、卖点、真实参数和设计要求。",
          "真实参数包括容量、功率、尺寸、重量、材质、颜色、接口/充电方式、档位、模式、适用规格等；如果原文出现 USB-C、三档调节、5L、1000W、大容量等信息，要整理成 parameters。",
          "只返回 JSON，格式为 {\"productName\":\"\",\"category\":\"\",\"sellingPoints\":[],\"parameters\":[{\"name\":\"\",\"value\":\"\"}],\"designRequirement\":\"\"}。",
          "不要编造没有出现的参数、功效、认证和承诺。",
        ].join("\n"),
        userText: text,
      });
      const parsed = parseDetailProductInputJson(result.text);
      const parameters = mergeDetailParameters(parsed?.parameters || [], fallback.parameters, text);
      return {
        productName: parsed?.productName || fallback.productName,
        category: parsed?.category || fallback.category,
        sellingPoints: parsed?.sellingPoints?.length ? parsed.sellingPoints : fallback.sellingPoints,
        parameters,
        designRequirement: parsed?.designRequirement || fallback.designRequirement,
        modelName: result.modelName,
        modelConfigId: result.modelConfigId,
      };
    } catch {
      return {
        ...fallback,
        modelName: "local-detail-page-parser",
      };
    }
  }

  private resolveDetailPageSourceFiles(fileIds: string[]) {
    return [...new Set(fileIds)]
      .map((fileId) => this.detailPages.repository.findFile(fileId))
      .filter((file: any) => file?.storagePath && file?.mimeType?.startsWith("image/") && existsSync(file.storagePath))
      .map((file: any) => ({
        storagePath: file.storagePath,
        originalName: file.originalName,
        mimeType: file.mimeType,
      }));
  }

  private detailPageContext(context: RequestContext) {
    return this.contentFactoryContext(context);
  }

  private async detailPageCall<T>(handler: () => Promise<T> | T): Promise<T> {
    try {
      return await handler();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  }

  private async imageTranslationCall<T>(handler: () => Promise<T> | T): Promise<T> {
    try {
      return await handler();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error) throw badRequest(error.message);
      throw error;
    }
  }

  private contentFactoryContext(context: RequestContext) {
    return {
      user: {
        id: context.userId,
        roles: ["operator"],
      },
    };
  }

  private async findGeneratedFile(fileId: string) {
    return (
      await this.mainImages.repository.findFile(fileId) ||
      this.detailPages.repository.findFile(fileId) ||
      this.imageTranslations.repository.findFile(fileId) ||
      this.basicVideos.repository.findFile(fileId)
    );
  }

  private isFileStreamResponse(value: unknown): value is FileStreamResponse {
    return Boolean(value && typeof value === "object" && (value as FileStreamResponse).kind === "file-stream");
  }

  private sendFileStream(res: ServerResponse, file: FileStreamResponse) {
    res.statusCode = 200;
    res.setHeader("content-type", file.mimeType);
    res.setHeader("content-disposition", `${file.disposition}; filename="${encodeURIComponent(file.filename)}"`);
    createReadStream(file.path).pipe(res);
  }

  private applyCorsHeaders(res: ServerResponse) {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type,x-request-id,x-tenant-id,x-user-id");
  }
}
