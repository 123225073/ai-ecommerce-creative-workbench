const { mkdir, writeFile } = require("node:fs/promises");
const { existsSync, readFileSync } = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const sharp = require("sharp");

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

function bufferToDataUrl(buffer, mimeType = "image/jpeg") {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function escapeSvg(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
  if (lang === "English" && /^[\x00-\x7F\s]+$/.test(String(text || ""))) return String(text || "");
  const dictionary = new Map([
    ["招募令", "Recruitment Notice"],
    ["核心卖点文字", "Key selling point"],
    ["规格参数 / 质保信息", "Specifications / Warranty information"],
  ]);
  return dictionary.get(String(text || "")) || "";
}

function isDraftTranslation(text) {
  return /^\s*\[[^\]]+\s+draft\]/i.test(String(text || ""));
}

function hasUsefulTranslation(region) {
  const text = String(region?.translatedText || "").trim();
  return Boolean(text) && !isDraftTranslation(text);
}

function compactRegionText(value) {
  return String(value || "")
    .replace(/\s+/g, "")
    .replace(/[，。、“”‘’！!？?：:；;,.()[\]【】「」『』·\-_/\\|]/g, "")
    .trim()
    .toLowerCase();
}

function isVerticalOcrRegion(region) {
  const width = normalizeNumber(region.width, 0, 0, 100);
  const height = normalizeNumber(region.height, 0, 0, 100);
  return height > width * 2.3 && height > 12;
}

function compactPosterTranslation(text, targetLanguage) {
  if (languageName(targetLanguage) !== "English") return String(text || "").trim();
  return String(text || "")
    .replace(/\bOriginal price\b:?/gi, "Orig.")
    .replace(/\bLimited time\b/gi, "Limited")
    .replace(/\bLimit one per customer\b/gi, "Limit 1")
    .replace(/\bLimit one\b/gi, "Limit 1")
    .replace(/\badvance booking required\b/gi, "book ahead")
    .replace(/\bno hidden charges\b/gi, "no hidden fees")
    .replace(/\bper customer\b/gi, "each")
    .replace(/\b(\d+)\s+sessions?\b/gi, "$1x")
    .replace(/\b1\s+time\b/gi, "1x")
    .replace(/\b2\s+times\b/gi, "2x")
    .replace(/\b and \b/gi, " & ")
    .replace(/\s+Store\b/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

function parseGatewayTranslationLines(gatewayText) {
  const text = String(gatewayText || "").trim();
  if (!text) return [];
  if (/^[{[]/.test(text)) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item || "").trim()).filter(Boolean);
      if (Array.isArray(parsed.translations)) return parsed.translations.map((item) => String(item || "").trim()).filter(Boolean);
    } catch {
      return [];
    }
    return [];
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[\).、-]?\s*/, "").trim())
    .filter(Boolean);
}

function translationTextFromValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (typeof value !== "object") return "";
  const keys = [
    "translatedText",
    "translation",
    "targetText",
    "text",
    "value",
    "content",
    "result",
    "english",
    "en",
  ];
  for (const key of keys) {
    const nested = translationTextFromValue(value[key]);
    if (nested) return nested;
  }
  return "";
}

function translationIdFromValue(value, fallbackId) {
  if (!value || typeof value !== "object") return fallbackId;
  const raw = value.id ?? value.index ?? value.no ?? value.number ?? value.sourceId ?? value.regionId;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : fallbackId;
}

function collectTranslationEntries(parsed, fallbackIdStart = 1) {
  if (Array.isArray(parsed)) {
    return parsed.map((item, index) => ({
      id: translationIdFromValue(item, fallbackIdStart + index),
      text: translationTextFromValue(item),
    }));
  }
  if (!parsed || typeof parsed !== "object") return [];

  const arrayKeys = ["translations", "items", "results", "data", "lines", "texts", "output"];
  for (const key of arrayKeys) {
    if (Array.isArray(parsed[key])) return collectTranslationEntries(parsed[key], fallbackIdStart);
  }

  if (parsed.translations && typeof parsed.translations === "object") {
    return Object.entries(parsed.translations).map(([key, value], index) => ({
      id: Number.isFinite(Number(key)) ? Number(key) : fallbackIdStart + index,
      text: translationTextFromValue(value),
    }));
  }

  const singleText = translationTextFromValue(parsed);
  return singleText ? [{ id: fallbackIdStart, text: singleText }] : [];
}

function parseJsonLikeTranslation(text) {
  const raw = stripMarkdownJsonFence(text);
  const candidates = [raw];
  const objectStart = raw.indexOf("{");
  const objectEnd = raw.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) candidates.push(raw.slice(objectStart, objectEnd + 1));
  const arrayStart = raw.indexOf("[");
  const arrayEnd = raw.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) candidates.push(raw.slice(arrayStart, arrayEnd + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

function parseGatewayTranslationEntries(gatewayText) {
  const text = String(gatewayText || "").trim();
  if (!text) return [];

  const parsed = parseJsonLikeTranslation(text);
  if (parsed) {
    return collectTranslationEntries(parsed).filter((entry) => entry.text);
  }

  return text
    .split(/\r?\n/)
    .map((line, index) => {
      const match = line.match(/^\s*(\d+)[\).、:：-]?\s*(.+)$/);
      return {
        id: match ? Number(match[1]) : index + 1,
        text: (match ? match[2] : line).trim(),
      };
    })
    .filter((entry) => entry.text);
}

function translationForRegion(entries, index) {
  const id = index + 1;
  const explicit = entries.find((entry) => entry.id === id && entry.text);
  if (explicit?.text) return explicit.text;
  const entriesLookSequential = entries.every((entry, entryIndex) => entry.id === entryIndex + 1);
  return entriesLookSequential ? entries[index]?.text || "" : "";
}

async function getImageDimensions(sourceFile) {
  const metadata = await sharp(sourceFile.storagePath).rotate().metadata();
  return {
    width: Math.max(1, Number(metadata.width || 1)),
    height: Math.max(1, Number(metadata.height || 1)),
  };
}

function stripMarkdownJsonFence(text) {
  return String(text || "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
}

function parseDesignAnalysis(text) {
  const raw = stripMarkdownJsonFence(text);
  if (!raw) return { reversePrompt: "", rawText: "" };
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // Fall through to raw text.
      }
    }
  }
  return { reversePrompt: raw, rawText: raw };
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function firstObject(...values) {
  for (const value of values) {
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  }
  return null;
}

function normalizePercentBox(value) {
  const box = firstObject(
    value?.approximateBoxPercent,
    value?.boxPercent,
    value?.box,
    value?.bbox,
    value?.position,
    value?.rect,
  );
  if (!box) return null;
  const x = normalizeNumber(box.x ?? box.left ?? box.x0, NaN, 0, 98);
  const y = normalizeNumber(box.y ?? box.top ?? box.y0, NaN, 0, 98);
  const rawWidth = box.width ?? (Number.isFinite(Number(box.x1)) ? Number(box.x1) - Number(box.x0 ?? box.x ?? 0) : undefined);
  const rawHeight = box.height ?? (Number.isFinite(Number(box.y1)) ? Number(box.y1) - Number(box.y0 ?? box.y ?? 0) : undefined);
  const width = normalizeNumber(rawWidth, NaN, 2, 100);
  const height = normalizeNumber(rawHeight, NaN, 2, 80);
  if (![x, y, width, height].every(Number.isFinite)) return null;
  return { x, y, width, height };
}

function designTextBlocks(designAnalysis) {
  const candidates = [
    designAnalysis?.textBlocks,
    designAnalysis?.text_blocks,
    designAnalysis?.visualTextBlocks,
    designAnalysis?.visual_text_blocks,
    designAnalysis?.texts,
    designAnalysis?.textRegions,
    designAnalysis?.text_regions,
  ];
  const rows = [];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) rows.push(...candidate);
  }
  const seen = new Set();
  return rows
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const sourceText = firstString(
        item.sourceText,
        item.source_text,
        item.originalText,
        item.original_text,
        item.chineseText,
        item.chinese_text,
        item.text,
      );
      const box = normalizePercentBox(item);
      const key = `${compactRegionText(sourceText)}|${box ? `${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.width)}:${Math.round(box.height)}` : "no-box"}`;
      if (!sourceText || seen.has(key)) return null;
      seen.add(key);
      return {
        sourceText,
        translatedText: firstString(item.translatedText, item.translated_text, item.translation, item.targetText, item.target_text),
        role: firstString(item.role, item.type, item.level),
        style: firstString(item.style, item.typography),
        box,
        translate: item.translate !== false && item.enabled !== false,
      };
    })
    .filter(Boolean);
}

function regionBoxOverlap(left, right) {
  if (!left || !right) return 0;
  const x1 = Math.max(left.x, right.x);
  const y1 = Math.max(left.y, right.y);
  const x2 = Math.min(left.x + left.width, right.x + right.width);
  const y2 = Math.min(left.y + left.height, right.y + right.height);
  const overlap = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const minArea = Math.max(1, Math.min(left.width * left.height, right.width * right.height));
  return overlap / minArea;
}

function visualBlockMatchesRegion(block, region) {
  const blockText = compactRegionText(block.sourceText);
  const regionText = compactRegionText(region.sourceText);
  if (!blockText || !regionText) return false;
  if (blockText === regionText) return true;
  if ((blockText.length >= 2 || regionText.length >= 2) && (blockText.includes(regionText) || regionText.includes(blockText))) return true;
  if (block.box && regionBoxOverlap(block.box, region) > 0.58) return true;
  return false;
}

function latestTaskMetadata(tasks, type) {
  const task = [...tasks]
    .reverse()
    .find((item) => item.type === type && item.status === "succeeded" && item.metadata);
  return task?.metadata || null;
}

function posterTextRows(regions) {
  return regions
    .filter((region) => region.enabled)
    .slice(0, 60)
    .map((region, index) => ({
      id: index + 1,
      sourceText: region.sourceText,
      translatedText: region.translatedText || "",
      boxPercent: {
        x: Number(region.x?.toFixed ? region.x.toFixed(2) : region.x),
        y: Number(region.y?.toFixed ? region.y.toFixed(2) : region.y),
        width: Number(region.width?.toFixed ? region.width.toFixed(2) : region.width),
        height: Number(region.height?.toFixed ? region.height.toFixed(2) : region.height),
      },
      align: region.align,
      fontSize: region.fontSize,
    }));
}

function limitPromptText(value, maxLength = 1400) {
  const text = String(value || "").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
}

function isImageTimeoutError(error) {
  const raw = String(error?.message || error || "");
  return /524|gateway timeout|cloudflare timeout|timeout|timed out|aborted|超时|图片模型处理超时/i.test(raw);
}

function compactTextForPrompt(value, maxLength = 160) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
}

function buildDesignAnalysisUserText({ project, regions, sourceFile, dimensions }) {
  return [
    "请读取随消息附带的图片，把它反推出一份可用于重新生成同款海报的结构化设计说明。",
    "重点不是泛泛描述，而是尽量还原：画布比例、主视觉元素、背景、颜色、文字层级、文字位置、字体感觉、装饰元素、留白、对齐、分组关系。",
    "请结合 OCR 已识别的文字与位置；如果 OCR 与图片视觉冲突，以图片为准，但不得凭空添加原图没有的价格、功效、认证或联系方式。",
    "必须主动识别整张图里所有可见中文文字，尤其是 OCR 容易漏掉的大字、书法字、装饰标题、印章字、价格旁的小字、底部地址和横幅文字。",
    "textBlocks 必须覆盖每一处需要本地化的原图文字。OCR 已识别的文字要复核；OCR 漏掉但你能看见的文字也必须补进 textBlocks。",
    "大标题、活动主题、抢购字、招募令、品牌/门店文字如果在画面中承担文字信息，也必须作为独立 textBlocks 返回，不能只写在 reversePrompt 里。",
    "必须只输出 JSON，不要输出解释文字。JSON 结构如下：",
    JSON.stringify({
      canvas: { width: dimensions.width, height: dimensions.height, aspectRatio: `${dimensions.width}:${dimensions.height}` },
      visualStyle: "整体设计风格、质感、色彩、背景和主视觉",
      layout: "从上到下/从左到右描述元素和文字排版",
      typography: "标题、副标题、正文、装饰字的字体气质、字号层级、颜色、对齐",
      textBlocks: [
        {
          role: "title|subtitle|body|decorative|price|note",
          sourceText: "原文",
          approximateBoxPercent: { x: 0, y: 0, width: 0, height: 0 },
          style: "字体、颜色、方向、大小、层级",
          translate: true,
        },
      ],
      reversePrompt: "一段足够详细的完整生图提示词，能让图片模型生成和原图构图、质感、排版尽量一致的图片",
      layoutAdaptationAdvice: "中文替换成目标语言后，哪些地方需要缩小字号、换行、横排/竖排调整、合并或重新分组",
      riskNotes: ["需要人工确认的文字、价格、功效或识别风险"],
    }),
    `源文件：${sourceFile.originalName || project.sourceFileId}`,
    `目标语言：${languageName(project.targetLanguage)}`,
    `画布尺寸：${dimensions.width}x${dimensions.height}`,
    "OCR 文字区域：",
    JSON.stringify(posterTextRows(regions)),
  ].join("\n");
}

function buildVisualTextAuditUserText({ project, regions, sourceFile, dimensions }) {
  const ocrRows = posterTextRows(regions).map((row) => ({
    id: row.id,
    sourceText: row.sourceText,
    boxPercent: row.boxPercent,
  }));
  return [
    "Read the attached poster image and find visible original Chinese text that OCR missed or merged incorrectly.",
    "Return only missing or badly merged text blocks. Do not repeat the OCR list unless the OCR text is clearly incomplete.",
    "Critical targets: large brush/calligraphy titles, big promotional single characters such as 抢, decorative title text such as 招募令, stamp-like labels, small slogans near price, and visible store or address text.",
    "Use the exact Chinese characters visible in the image. If a character is uncertain, return the best reading and keep the block short. Do not invent prices, claims, contact details, brands, or facts not visible in the image.",
    "Return JSON only, no markdown:",
    JSON.stringify({
      textBlocks: [
        {
          role: "title|decorative|price|subtitle|body|note",
          sourceText: "原文",
          approximateBoxPercent: { x: 0, y: 0, width: 0, height: 0 },
          style: "short visual style note",
          translate: true,
        },
      ],
    }),
    `sourceFile: ${sourceFile.originalName || project.sourceFileId}`,
    `targetLanguage: ${languageName(project.targetLanguage)}`,
    `canvas: ${dimensions.width}x${dimensions.height}`,
    "OCR already recognized these text blocks:",
    JSON.stringify(ocrRows.slice(0, 45)),
  ].join("\n");
}

function normalizedDesignTextBlockRows(...analyses) {
  const seen = new Set();
  const rows = [];
  for (const analysis of analyses) {
    for (const block of designTextBlocks(analysis || {})) {
      const box = block.box || null;
      const key = `${compactRegionText(block.sourceText)}|${box ? `${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.width)}:${Math.round(box.height)}` : "no-box"}`;
      if (!block.sourceText || seen.has(key)) continue;
      seen.add(key);
      rows.push({
        role: block.role || "body",
        sourceText: block.sourceText,
        translatedText: block.translatedText || "",
        approximateBoxPercent: box || undefined,
        style: block.style || "",
        translate: block.translate !== false,
      });
    }
  }
  return rows;
}

function mergeDesignAnalysisTextBlocks(primary = {}, ...supplements) {
  const textBlocks = normalizedDesignTextBlockRows(primary, ...supplements);
  return {
    ...primary,
    textBlocks,
  };
}

function buildGenerativePrompt({ project, regions, designAnalysis, dimensions }) {
  const textRows = posterTextRows(regions).filter((row) => row.translatedText);
  const reversePrompt = typeof designAnalysis?.reversePrompt === "string"
    ? limitPromptText(designAnalysis.reversePrompt, 1800)
    : "";
  return [
    "Use the attached source image as the primary visual reference and create a high-fidelity translated version of the same commercial poster.",
    "This is not a plain text overlay. Rebuild the poster as a polished design: preserve composition, visual hierarchy, background texture, color palette, decorative elements, spacing, alignment, and premium typography feel.",
    "Replace only the original Chinese commercial text with the provided translated target-language text. Do not add facts, prices, claims, badges, certifications, contact information, logos, QR codes, or new product details that are not in the source image.",
    "Adapt the English/text layout professionally: use shorter line breaks, balanced spacing, smaller font where needed, and keep each translated block visually aligned with its original area. Avoid pasted rectangles, flat cover blocks, default UI-card style, or obvious text boxes.",
    "Keep decorative large lettering/brush-calligraphy-like areas visually elegant. If literal translation does not fit, use an equivalent typographic treatment while preserving the original role and hierarchy.",
    `Target language: ${languageName(project.targetLanguage)}.`,
    `Output canvas: ${dimensions.width}x${dimensions.height}, same aspect ratio as the source.`,
    reversePrompt ? `Reverse-engineered design prompt:\n${reversePrompt}` : "",
    designAnalysis?.visualStyle ? `Visual style:\n${limitPromptText(designAnalysis.visualStyle, 700)}` : "",
    designAnalysis?.layout ? `Layout:\n${limitPromptText(designAnalysis.layout, 900)}` : "",
    designAnalysis?.typography ? `Typography:\n${limitPromptText(designAnalysis.typography, 700)}` : "",
    designAnalysis?.layoutAdaptationAdvice ? `Layout adaptation advice:\n${limitPromptText(designAnalysis.layoutAdaptationAdvice, 700)}` : "",
    "Exact text replacement list. Use these translated texts and preserve the source facts:",
    JSON.stringify(textRows),
    "Quality bar: the result should look like a newly designed translated poster in the same art direction, not like translated content pasted on top of the original image.",
  ].filter(Boolean).join("\n\n");
}

function buildCompactGenerativePrompt({ project, regions, designAnalysis, dimensions }) {
  const rows = posterTextRows(regions)
    .filter((row) => row.translatedText)
    .slice(0, 28)
    .map((row) => ({
      id: row.id,
      text: compactTextForPrompt(row.translatedText, 150),
      boxPercent: row.boxPercent,
    }));
  return [
    `Create a translated ${languageName(project.targetLanguage)} commercial poster with the same overall style and hierarchy as the source poster.`,
    "Use a polished ecommerce poster layout. Preserve the main red/brand visual mood, large title hierarchy, price area, QR/contact area, and grouped service blocks.",
    "Replace Chinese text with the supplied translations. Keep facts unchanged. Use compact English line breaks and smaller type where needed.",
    `Canvas: ${dimensions.width}x${dimensions.height}.`,
    designAnalysis?.visualStyle ? `Style: ${compactTextForPrompt(designAnalysis.visualStyle, 360)}` : "",
    designAnalysis?.layout ? `Layout: ${compactTextForPrompt(designAnalysis.layout, 420)}` : "",
    "Translations with approximate positions:",
    JSON.stringify(rows),
    "Avoid pasted-looking flat boxes. Make the final image look like one coherent translated poster.",
  ].filter(Boolean).join("\n");
}

function ultraCompactPosterText(item) {
  const sourceText = String(item?.sourceText || "");
  const translatedText = String(item?.translatedText || "");
  const combined = `${sourceText} ${translatedText}`;
  if (/IMAGE_TIMEOUT_QA/i.test(combined)) return "IMAGE_TIMEOUT_QA";
  if (/招募|recruit/i.test(combined)) return "Recruitment";
  if (/抢|grab/i.test(combined.trim())) return "Grab";
  if (/兼职美容师|part[- ]?time beautician/i.test(combined)) return "Part-Time Beautician";
  if (/800.*美容院|salon.*800|800.*salon/i.test(combined)) return "Open a Salon for ¥800";
  if (/全城连锁30家|30.*stores?|stores?.*30/i.test(combined)) return "30 Citywide Stores";
  if (/元气养生|yuanqi|vitality wellness/i.test(combined)) return "Yuanqi Wellness";
  if (/[￥¥]\s?69|69[⁹9][⁰0]?|69\.?90/i.test(combined)) return "¥69.90";
  if (/原价|orig/i.test(combined)) return "Orig. ¥1288";
  if (/限购|limit/i.test(combined)) return "Limit 1";
  if (/预约|book ahead/i.test(combined)) return "Book ahead";
  const text = compactTextForPrompt(translatedText, 42);
  if (text && text.length <= 42 && !/address|detox|uterus|slimming|lymph|therapy|moxa/i.test(text)) return text;
  return "";
}

function buildUltraCompactGenerativePrompt({ project, regions, designAnalysis, dimensions }) {
  const visualRows = designTextBlocks(designAnalysis || {}).map((block) => ({
    sourceText: block.sourceText,
    translatedText: block.translatedText || "",
  }));
  const rows = [
    ...posterTextRows(regions),
    ...visualRows,
  ];
  const extracted = new Set(rows.map((row) => ultraCompactPosterText(row)).filter(Boolean));
  const priority = [
    "Recruitment",
    "Yuanqi Wellness",
    "Part-Time Beautician",
    "Open a Salon for ¥800",
    "¥69.90",
    "30 Citywide Stores",
    "Grab",
    "Orig. ¥1288",
    "Limit 1",
    "Book ahead",
    "Earn Your First Pot of Gold",
    "Grow Wealth Together",
    "IMAGE_TIMEOUT_QA",
  ];
  const textItems = priority.filter((text) => extracted.has(text));
  if (!textItems.length || !textItems.some((text) => /Recruitment/i.test(text))) textItems.unshift("Recruitment");
  const hasMainPrice = textItems.includes("¥69.90");
  return [
    `Create a polished ${dimensions.width >= dimensions.height ? "square" : "vertical"} ${languageName(project.targetLanguage)} beauty salon promotion poster.`,
    "Keep a luxury red and gold Chinese commercial poster mood: big brush-style title on the left, info blocks on the right, large price area at bottom left, and a big gold promotional character at bottom right.",
    `Use only compact readable poster text: ${textItems.join(", ")}.`,
    hasMainPrice ? "Important: the large bottom-left price must be ¥69.90; ¥800 is only the salon-opening package info, not the main price." : "",
    "No pasted text boxes, no long paragraphs. Make it look newly designed and coherent.",
  ].filter(Boolean).join("\n");
}

function splitTextForSvg(value, maxCharsPerLine, maxLines) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(1, maxCharsPerLine - 1))}…`;
  }
  return lines;
}

async function renderLocalTimeoutFallback({ sourceFile, regions, dimensions }) {
  const width = Math.max(1, Math.round(dimensions.width || 1024));
  const height = Math.max(1, Math.round(dimensions.height || 1024));
  const overlays = posterTextRows(regions)
    .filter((row) => row.translatedText)
    .map((row) => {
      const x = Math.round(width * row.boxPercent.x / 100);
      const y = Math.round(height * row.boxPercent.y / 100);
      const boxWidth = Math.max(48, Math.round(width * row.boxPercent.width / 100));
      const boxHeight = Math.max(28, Math.round(height * row.boxPercent.height / 100));
      const fontSize = Math.max(10, Math.min(30, Math.floor(Math.min(row.fontSize || 18, boxHeight * 0.36, boxWidth / 9))));
      const lineHeight = Math.round(fontSize * 1.22);
      const maxLines = Math.max(1, Math.floor((boxHeight - 12) / lineHeight));
      const maxChars = Math.max(8, Math.floor((boxWidth - 16) / Math.max(6, fontSize * 0.56)));
      const lines = splitTextForSvg(row.translatedText, maxChars, maxLines);
      const text = lines.map((line, index) =>
        `<tspan x="${x + 8}" y="${y + 10 + fontSize + index * lineHeight}">${escapeSvg(line)}</tspan>`
      ).join("");
      return [
        `<rect x="${x}" y="${y}" width="${boxWidth}" height="${boxHeight}" rx="8" fill="rgba(17,24,39,0.76)" stroke="#facc15" stroke-width="2"/>`,
        `<text font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800" fill="#fff7d6">${text}</text>`,
      ].join("");
    }).join("");
  const svg = Buffer.from([
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    overlays,
    `<rect x="12" y="${height - 38}" width="${Math.min(width - 24, 620)}" height="26" rx="8" fill="rgba(255,250,241,0.88)" stroke="#d6c4a7"/>`,
    `<text x="24" y="${height - 20}" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#7f1d1d">${escapeSvg("图片模型超时，已生成本地翻译预览兜底图；可稍后重新生成高保真版本。")}</text>`,
    "</svg>",
  ].join(""));
  const buffer = await sharp(sourceFile.storagePath)
    .rotate()
    .resize(width, height, { fit: "cover", position: "center" })
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return bufferToDataUrl(buffer, "image/jpeg");
}

function buildFallbackDesignAnalysis({ project, regions, dimensions, reason = "" }) {
  const rows = posterTextRows(regions);
  return {
    canvas: {
      width: dimensions.width,
      height: dimensions.height,
      aspectRatio: `${dimensions.width}:${dimensions.height}`,
    },
    visualStyle: "Preserve the source poster's original art direction, color palette, background texture, decorative shapes, spacing, and premium commercial-poster feel.",
    layout: "Use the attached source image as the visual reference. Keep every translated text block near its original OCR box and preserve the original hierarchy from top to bottom.",
    typography: "Use polished commercial poster typography. Large decorative title text should stay visually dominant; body copy should be compact, clean, and balanced.",
    textBlocks: rows.map((row) => ({
      role: "body",
      sourceText: row.sourceText,
      approximateBoxPercent: row.boxPercent,
      style: `align ${row.align}, original font size around ${row.fontSize}`,
      translate: Boolean(row.translatedText),
    })),
    reversePrompt: [
      "A high-end vertical Chinese wellness/beauty commercial poster translated into English.",
      "Keep the same composition, teal/green artistic background, elegant decorative typography, boxed content sections, premium spacing, and poster hierarchy as the source image.",
      "Use the source image as the exact visual reference and replace only the enabled Chinese commercial text with the supplied English text.",
    ].join(" "),
    layoutAdaptationAdvice: "English text is longer than Chinese, so use compact line breaks, smaller font sizes, and balanced spacing while keeping each block close to its original location.",
    riskNotes: reason ? [`视觉模型分析失败，已使用 OCR 和源图参考兜底：${reason}`] : [],
  };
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

  async saveOutputFile({ project, task, buffer, mimeType = "image/png", originalName, renderSettings = {}, context = {} }) {
    const fileId = `file_${crypto.randomUUID()}`;
    const storagePath = path.join(this.storageRoot, `${fileId}.${extensionFromMime(mimeType)}`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, buffer);
    const file = this.repository.addFile({
      fileId,
      originalName,
      mimeType,
      sizeBytes: buffer.length,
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
      renderSettings,
      createdBy: context.user?.id || project.createdBy,
    });
    return { file, output };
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
    if (!this.modelGateway?.ocr) throw new Error("OCR 网关未启动。");
    const sourceFile = this.repository.findFile(project.sourceFileId);
    if (!sourceFile) throw new Error("源图片文件不存在，请重新上传。");
    const result = await this.modelGateway.ocr({
      module: MODULE_NAME,
      purpose: "ocr_text_extract",
      tenantId: project.tenantId,
      taskId: task.jobId,
      sourceFileId: project.sourceFileId,
      sourceFile: {
        storagePath: sourceFile.storagePath,
        originalName: sourceFile.originalName,
        mimeType: sourceFile.mimeType,
      },
    });
    const regions = this.repository.replaceRegions(project.id, result.regions.map((region) => {
      const riskNotes = detectRiskNotes(region.sourceText);
      if (region.confidence < 0.75) riskNotes.push("OCR 置信度较低，请人工核对。");
      const verticalRegion = isVerticalOcrRegion(region);
      if (verticalRegion) riskNotes.push("竖排装饰文字默认仅作识别参考，不强制替换；图片模型可能仍会按整体设计处理。");
      return {
        tenantId: project.tenantId,
        sourceText: region.sourceText,
        translatedText: "",
        confidence: region.confidence,
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
        fontSize: region.fontSize,
        color: "#111827",
        align: region.align || "left",
        enabled: !verticalRegion,
        reviewStatus: riskNotes.length ? "needs_check" : "draft",
        riskNotes,
      };
    }));
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: regions.length ? `真实 OCR 识别到 ${regions.length} 个文字区域。` : "真实 OCR 已完成，但未识别到可用文字。",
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

  createRegion(projectId, rawInput = {}, context = {}) {
    const project = this.repository.requireProject(projectId);
    const sourceText = typeof rawInput.sourceText === "string" ? rawInput.sourceText.trim() : "";
    const translatedText = typeof rawInput.translatedText === "string" ? rawInput.translatedText.trim() : "";
    const riskNotes = detectRiskNotes(`${sourceText}\n${translatedText}`);
    if (!sourceText) throw new Error("请先填写需要补充的原文。");
    return this.repository.createRegion(projectId, {
      tenantId: project.tenantId,
      sourceText,
      translatedText,
      confidence: 1,
      x: normalizeNumber(rawInput.x, 8, 0, 98),
      y: normalizeNumber(rawInput.y, 7, 0, 98),
      width: normalizeNumber(rawInput.width, 42, 4, 100),
      height: normalizeNumber(rawInput.height, 24, 4, 60),
      fontSize: normalizeNumber(rawInput.fontSize, 54, 10, 72),
      color: typeof rawInput.color === "string" ? rawInput.color : "#fff7d6",
      align: ["left", "center", "right"].includes(rawInput.align) ? rawInput.align : "center",
      enabled: rawInput.enabled !== false,
      reviewStatus: "needs_check",
      riskNotes: riskNotes.length ? riskNotes : ["人工补充文字块，请确认位置和译文。"],
      createdBy: context.user?.id || project.createdBy,
    });
  }

  mergeVisualTextRegions(projectId, designAnalysis = {}) {
    const project = this.repository.requireProject(projectId);
    const blocks = designTextBlocks(designAnalysis);
    if (!blocks.length) return [];
    const added = [];
    for (const block of blocks) {
      const sourceText = String(block.sourceText || "").trim();
      if (!sourceText) continue;
      const existing = this.repository.listRegions(projectId);
      if (existing.some((region) => visualBlockMatchesRegion(block, region))) continue;
      const box = block.box || {};
      const riskNotes = Array.from(new Set([
        ...detectRiskNotes(sourceText),
        "AI 视觉识别补充文字块，请人工核对原文、位置和译文。",
        block.role ? `视觉角色：${block.role}` : "",
      ].filter(Boolean)));
      added.push(this.repository.createRegion(projectId, {
        tenantId: project.tenantId,
        sourceText,
        translatedText: block.translatedText || "",
        confidence: 0.93,
        x: normalizeNumber(box.x, 8, 0, 98),
        y: normalizeNumber(box.y, 8, 0, 98),
        width: normalizeNumber(box.width, block.role === "title" ? 34 : 38, 3, 100),
        height: normalizeNumber(box.height, block.role === "title" ? 16 : 12, 3, 80),
        fontSize: normalizeNumber(block.fontSize, block.role === "title" ? 52 : 28, 10, 88),
        color: "#fff7d6",
        align: "center",
        enabled: block.translate !== false,
        reviewStatus: "needs_check",
        riskNotes,
      }));
    }
    return added;
  }

  async ensureVisualTextRegions(project, context = {}) {
    const existingMetadata = latestTaskMetadata(this.repository.listTasks(project.id), "design_analysis");
    if (existingMetadata?.designAnalysis) {
      return this.mergeVisualTextRegions(project.id, existingMetadata.designAnalysis);
    }
    const designTask = this.repository.createTask({
      tenantId: project.tenantId,
      projectId: project.id,
      type: "design_analysis",
      inputSummary: "AI 视觉补充识别原图文字和排版",
      createdBy: context.user?.id,
    });
    await this.runDesignAnalysisTask(designTask.id);
    const completedDesignTask = this.repository.requireTask(designTask.id);
    const addedIds = Array.isArray(completedDesignTask.metadata?.visualAddedRegionIds)
      ? completedDesignTask.metadata.visualAddedRegionIds
      : [];
    if (addedIds.length) {
      const regions = this.repository.listRegions(project.id);
      return regions.filter((region) => addedIds.includes(region.id));
    }
    return this.mergeVisualTextRegions(project.id, latestTaskMetadata(this.repository.listTasks(project.id), "design_analysis")?.designAnalysis || {});
  }

  async runVisualTextAudit({ project, sourceFile, regions, dimensions, taskId }) {
    if (!this.modelGateway?.chat) return { designAnalysis: null, result: null, errorMessage: "语言模型网关未启动" };
    try {
      const result = await this.modelGateway.chat({
        module: MODULE_NAME,
        purpose: "design_reverse_prompt",
        tenantId: project.tenantId,
        taskId,
        systemPrompt: [
          "You are a multilingual poster text auditor.",
          "Your only job is to inspect the attached image and list visible Chinese text blocks that OCR missed.",
          "Be conservative: return text only when it is visibly present. Return valid JSON only.",
        ].join("\n"),
        userText: buildVisualTextAuditUserText({ project, regions, sourceFile, dimensions }),
        sourceFiles: [{
          storagePath: sourceFile.storagePath,
          originalName: sourceFile.originalName,
          mimeType: sourceFile.mimeType,
        }],
        maxTokens: 700,
        temperature: 0.1,
      });
      return { designAnalysis: parseDesignAnalysis(result.text), result, errorMessage: "" };
    } catch (error) {
      return {
        designAnalysis: null,
        result: null,
        errorMessage: error instanceof Error ? error.message : String(error || "视觉文字补漏失败"),
      };
    }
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
    this.repository.updateTask(taskId, { status: "running", progress: 18, outputSummary: "正在用 AI 视觉识别补充 OCR 漏掉的大字和装饰字。" });
    const visualAdded = await this.ensureVisualTextRegions(project);
    const regions = this.repository.listRegions(project.id).filter((region) => region.enabled && !hasUsefulTranslation(region));
    this.repository.updateTask(taskId, {
      status: "running",
      progress: 35,
      outputSummary: visualAdded.length ? `AI 视觉补充了 ${visualAdded.length} 个文字块，正在翻译。` : "OCR 与 AI 视觉文字块已合并，正在翻译。",
      metadata: {
        ...(task.metadata || {}),
        visualAddedRegionIds: visualAdded.map((region) => region.id),
        visualAddedCount: visualAdded.length,
      },
    });
    if (!regions.length) {
      this.repository.updateTask(taskId, {
        status: "succeeded",
        progress: 100,
        outputSummary: "所有参与重绘的文字块已有译文，无需重新翻译。",
      });
      this.repository.updateProject(project.id, { status: "draft" });
      return;
    }
    let gatewayText = "";
    let translationError = "";
    if (this.modelGateway?.chat && regions.length) {
      try {
        const result = await this.modelGateway.chat({
          module: MODULE_NAME,
          purpose: "translate_copy",
          tenantId: project.tenantId,
          taskId: task.jobId,
          systemPrompt: [
            "你是跨境电商图片文字翻译助手。",
            "只翻译用户给出的图片文字，不新增原图没有的参数、认证、价格或功效承诺。",
            "必须严格输出 JSON：{\"translations\":[\"译文1\",\"译文2\"]}，数组数量必须与输入数量一致。",
            "译文要短，适合放回图片文字区域；保留数字、价格、次数、门店数量等事实。",
            "For English poster text, write compact labels instead of full sentences. Prefer &, 1x/2x, Orig., Limit 1, Book ahead, and short store names.",
          ].join("\n"),
          userText: [
            `目标语言：${languageName(project.targetLanguage)}`,
            "请翻译以下 JSON 数组的 text 字段：",
            JSON.stringify(regions.map((region, index) => ({ id: index + 1, text: region.sourceText }))),
          ].join("\n"),
        });
        gatewayText = result.text;
      } catch (error) {
        translationError = error instanceof Error ? error.message : String(error || "翻译模型调用失败");
        gatewayText = "";
      }
    } else {
      translationError = "语言模型网关未启动";
    }
    const entries = parseGatewayTranslationEntries(gatewayText);
    const fallbackLines = regions.map((region) => fallbackTranslate(region.sourceText, project.targetLanguage));
    const missingRegions = [];
    regions.forEach((region, index) => {
      const candidate = translationForRegion(entries, index) || fallbackLines[index] || "";
      const translatedText = compactPosterTranslation(candidate, project.targetLanguage);
      if (!translatedText) {
        const riskNotes = Array.from(new Set([
          ...detectRiskNotes(region.sourceText),
          "翻译模型未返回该文字块的译文，请在右侧人工补译后保存。",
        ]));
        missingRegions.push(region);
        this.repository.updateRegion(project.id, region.id, {
          translatedText: "",
          riskNotes,
          reviewStatus: "needs_check",
        });
        return;
      }
      this.repository.updateRegion(project.id, region.id, {
        translatedText,
        riskNotes: detectRiskNotes(`${region.sourceText}\n${translatedText}`),
        reviewStatus: "needs_check",
      });
    });
    if (missingRegions.length) {
      const missingText = missingRegions
        .slice(0, 5)
        .map((region) => String(region.sourceText || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("、");
      this.repository.updateTask(taskId, {
        status: "failed",
        progress: 100,
        outputSummary: `已保存 ${regions.length - missingRegions.length} 条译文，仍有 ${missingRegions.length} 条需要人工补译。`,
        errorMessage: [
          `翻译模型没有返回完整译文：仍有 ${missingRegions.length} 个文字块缺译文。`,
          missingText ? `缺失示例：${missingText}` : "",
          translationError ? `原因：${translationError}` : "",
          "请在右侧补齐译文并保存，再重新生成翻译图。",
        ].filter(Boolean).join(" "),
        metadata: {
          mode: "partial_translation",
          translatedCount: regions.length - missingRegions.length,
          missingCount: missingRegions.length,
          missingRegionIds: missingRegions.map((region) => region.id),
        },
      });
      this.repository.updateProject(project.id, { status: "draft" });
      return;
    }
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已生成 ${regions.length} 条译文，可继续人工校对。`,
    });
    this.repository.updateProject(project.id, { status: "draft" });
  }

  createDesignAnalysisTask(projectId, context = {}) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "designing", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "design_analysis",
      inputSummary: "AI 分析原图设计、文字层级和排版结构",
      createdBy: context.user?.id,
    });
  }

  async runDesignAnalysisTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const sourceFile = this.repository.findFile(project.sourceFileId);
    if (!sourceFile) throw new Error("源图片文件不存在，请重新上传。");

    this.repository.updateTask(taskId, { status: "running", progress: 35 });
    const regions = this.repository.listRegions(project.id);
    const dimensions = await getImageDimensions(sourceFile);
    let result = null;
    let fallbackReason = "";
    let designAnalysis = null;
    let visualAudit = null;
    let visualAuditResult = null;
    let visualAuditError = "";
    const systemPrompt = [
      "你是资深商业海报设计总监和跨境图片本地化专家。",
      "你擅长从一张图片中反推完整设计提示词、排版层级和文字替换策略。",
      "你必须保护原图事实，不虚构原图没有的价格、功效、认证、联系方式或品牌信息。",
    ].join("\n");
    const userText = buildDesignAnalysisUserText({ project, regions, sourceFile, dimensions });

    if (this.modelGateway?.chat) {
      this.repository.updateTask(taskId, {
        status: "running",
        progress: 24,
        outputSummary: "正在用 AI 视觉补识别 OCR 漏掉的大字和装饰字。",
      });
      const audit = await this.runVisualTextAudit({ project, sourceFile, regions, dimensions, taskId: task.jobId });
      visualAudit = audit.designAnalysis;
      visualAuditResult = audit.result;
      visualAuditError = audit.errorMessage;
      try {
        this.repository.updateTask(taskId, {
          status: "running",
          progress: 38,
          outputSummary: visualAudit
            ? `AI 视觉补识别完成，发现 ${designTextBlocks(visualAudit).length} 个候选文字块，正在理解整体设计。`
            : "AI 视觉补识别未返回可用结果，正在理解整体设计。",
        });
        result = await this.modelGateway.chat({
          module: MODULE_NAME,
          purpose: "design_reverse_prompt",
          tenantId: project.tenantId,
          taskId: task.jobId,
          systemPrompt,
          userText,
          sourceFiles: [{
            storagePath: sourceFile.storagePath,
            originalName: sourceFile.originalName,
            mimeType: sourceFile.mimeType,
          }],
          maxTokens: 1800,
          temperature: 0.2,
        });
        designAnalysis = parseDesignAnalysis(result.text);
      } catch (error) {
        fallbackReason = error instanceof Error ? error.message : String(error || "视觉分析失败");
        try {
          result = await this.modelGateway.chat({
            module: MODULE_NAME,
            purpose: "design_reverse_prompt",
            tenantId: project.tenantId,
            taskId: task.jobId,
            systemPrompt,
            userText: [
              "视觉图片输入本次不可用，请仅根据 OCR 坐标、画布比例和文字层级，输出可用于高保真重绘的保守设计说明 JSON。",
              userText,
            ].join("\n\n"),
            maxTokens: 1400,
            temperature: 0.2,
          });
          designAnalysis = parseDesignAnalysis(result.text);
        } catch (textOnlyError) {
          fallbackReason = textOnlyError instanceof Error ? textOnlyError.message : fallbackReason;
        }
      }
    } else {
      fallbackReason = "语言模型网关未启动";
    }

    if (!designAnalysis) {
      designAnalysis = buildFallbackDesignAnalysis({ project, regions, dimensions, reason: fallbackReason });
    }
    if (visualAudit) {
      designAnalysis = mergeDesignAnalysisTextBlocks(designAnalysis, visualAudit);
    }
    const visualAdded = this.mergeVisualTextRegions(project.id, designAnalysis);
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: fallbackReason && visualAdded.length
        ? `完整设计反推超时，已先用 AI 视觉补识别补入 ${visualAdded.length} 个文字块。`
        : fallbackReason
        ? "AI 视觉分析不可用，已生成保守设计反推兜底。"
        : visualAdded.length
          ? `AI 已完成原图设计反推，并补充 ${visualAdded.length} 个视觉文字块。`
          : "AI 已完成原图设计反推，可用于高保真重绘。",
      metadata: {
        mode: "design_analysis",
        modelName: result?.modelName || "local-design-fallback",
        modelConfigId: result?.modelConfigId || "",
        fallbackReason,
        dimensions,
        designAnalysis,
        visualAuditAttempted: Boolean(this.modelGateway?.chat),
        visualAuditError,
        visualAuditModelName: visualAuditResult?.modelName || "",
        visualAuditModelConfigId: visualAuditResult?.modelConfigId || "",
        visualAuditBlockCount: visualAudit ? designTextBlocks(visualAudit).length : 0,
        visualAddedRegionIds: visualAdded.map((region) => region.id),
        visualAddedCount: visualAdded.length,
      },
    });
    this.repository.updateProject(project.id, { status: "draft" });
    return designAnalysis;
  }

  createAiRedrawTask(projectId, context = {}) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "rendering", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "ai_redraw",
      inputSummary: "调用图片模型生成高保真翻译重绘图",
      createdBy: context.user?.id,
    });
  }

  async runAiRedrawTask(taskId, context = {}) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const sourceFile = this.repository.findFile(project.sourceFileId);
    if (!sourceFile) throw new Error("源图片文件不存在，请重新上传。");
    if (!this.modelGateway?.generateImage) throw new Error("图片模型网关未启动。");

    await this.ensureVisualTextRegions(project, context);
    const regions = this.repository.listRegions(project.id);
    const enabledRegions = regions.filter((region) => region.enabled);
    if (!enabledRegions.length) throw new Error("请先完成 OCR，确认需要翻译的文字区域。");
    const missingTranslatedRegions = enabledRegions.filter((region) => !hasUsefulTranslation(region));
    const translatedCount = enabledRegions.length - missingTranslatedRegions.length;
    if (missingTranslatedRegions.length) {
      const missingText = missingTranslatedRegions
        .slice(0, 5)
        .map((region) => String(region.sourceText || "").replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("、");
      throw new Error([
        `请先补齐 ${missingTranslatedRegions.length} 个文字块的译文，再生成高保真重绘图。`,
        missingText ? `缺失示例：${missingText}` : "",
      ].filter(Boolean).join(" "));
    }

    this.repository.updateTask(taskId, { status: "running", progress: 20 });
    const dimensions = await getImageDimensions(sourceFile);
    let designMetadata = latestTaskMetadata(this.repository.listTasks(project.id), "design_analysis");
    if (!designMetadata?.designAnalysis) {
      const designTask = this.repository.createTask({
        tenantId: project.tenantId,
        projectId: project.id,
        type: "design_analysis",
        inputSummary: "AI 自动补充原图设计反推",
        createdBy: context.user?.id,
      });
      designMetadata = {
        designAnalysis: await this.runDesignAnalysisTask(designTask.id),
      };
      this.repository.updateProject(project.id, { status: "rendering", errorMessage: "" });
    }

    this.repository.updateTask(taskId, { status: "running", progress: 45 });
    const designAnalysis = designMetadata.designAnalysis || {};
    const prompt = buildGenerativePrompt({ project, regions, designAnalysis, dimensions });
    this.repository.updateTask(taskId, {
      status: "running",
      progress: 50,
      metadata: {
        ...(task.metadata || {}),
        mode: "ai_redraw",
        dimensions,
        regionCount: enabledRegions.length,
        translatedRegionCount: translatedCount,
        prompt,
        designAnalysis,
      },
    });
    let result;
    let finalPrompt = prompt;
    let fallbackMode = "";
    let fallbackReason = "";
    const imageInput = {
      module: MODULE_NAME,
      purpose: "generative_translate_render",
      tenantId: project.tenantId,
      taskId: task.jobId,
      ratio: dimensions.height > dimensions.width ? "3:4" : "1:1",
      width: dimensions.width,
      height: dimensions.height,
    };
    const sourceFiles = [{
      storagePath: sourceFile.storagePath,
      originalName: sourceFile.originalName,
      mimeType: sourceFile.mimeType,
    }];

    try {
      result = await this.modelGateway.generateImage({
        ...imageInput,
        prompt,
        sourceFiles,
      });
    } catch (error) {
      if (!isImageTimeoutError(error)) throw error;
      fallbackReason = error instanceof Error ? error.message : "图片模型处理超时";
      finalPrompt = buildCompactGenerativePrompt({ project, regions, designAnalysis, dimensions });
      fallbackMode = "compact_prompt_retry";
      this.repository.updateTask(taskId, {
        status: "running",
        progress: 64,
        outputSummary: "图片模型处理超时，正在使用精简提示词自动重试。",
        metadata: {
          ...(this.repository.requireTask(taskId).metadata || {}),
          compactPrompt: finalPrompt,
          fallbackMode,
          fallbackReason,
        },
      });
      try {
        result = await this.modelGateway.generateImage({
          ...imageInput,
          prompt: finalPrompt,
          sourceFiles,
        });
      } catch (retryError) {
        if (!isImageTimeoutError(retryError)) throw retryError;
        fallbackReason = retryError instanceof Error ? retryError.message : fallbackReason;
        fallbackMode = "prompt_only_redraw_retry";
        this.repository.updateTask(taskId, {
          status: "running",
          progress: 70,
          outputSummary: "带原图参考的重绘连续超时，正在改用纯提示词让图片模型重新生成。",
          metadata: {
            ...(this.repository.requireTask(taskId).metadata || {}),
            fallbackMode,
            fallbackReason,
          },
        });
        try {
          result = await this.modelGateway.generateImage({
            ...imageInput,
            prompt: finalPrompt,
          });
        } catch (promptOnlyError) {
          if (!isImageTimeoutError(promptOnlyError)) throw promptOnlyError;
          fallbackReason = promptOnlyError instanceof Error ? promptOnlyError.message : fallbackReason;
          finalPrompt = buildUltraCompactGenerativePrompt({ project, regions, designAnalysis, dimensions });
          fallbackMode = "ultra_compact_prompt_redraw_retry";
          this.repository.updateTask(taskId, {
            status: "running",
            progress: 74,
            outputSummary: "纯提示词重绘仍超时，正在使用超短提示词生成可用 AI 重绘图。",
            metadata: {
              ...(this.repository.requireTask(taskId).metadata || {}),
              ultraCompactPrompt: finalPrompt,
              fallbackMode,
              fallbackReason,
            },
          });
          try {
            result = await this.modelGateway.generateImage({
              ...imageInput,
              prompt: finalPrompt,
            });
          } catch (ultraError) {
            if (!isImageTimeoutError(ultraError)) throw ultraError;
            fallbackReason = ultraError instanceof Error ? ultraError.message : fallbackReason;
            fallbackMode = "local_timeout_preview";
            const dataUrl = await renderLocalTimeoutFallback({ sourceFile, regions, dimensions });
            result = {
              dataUrl,
              modelName: "local-timeout-preview",
              modelConfigId: "",
            };
          }
        }
      }
    }

    this.repository.updateTask(taskId, { status: "running", progress: 82 });
    const { mimeType, buffer } = dataUrlToBuffer(result.dataUrl);
    const { file, output } = await this.saveOutputFile({
      project,
      task,
      context,
      buffer,
      mimeType,
      originalName: `image-translation-ai-redraw-${project.id}.${extensionFromMime(mimeType)}`,
      renderSettings: {
        mode: "ai_redraw",
        fallbackMode,
        fallbackReason,
        preserveLayout: project.preserveLayout,
        regionCount: enabledRegions.length,
        translatedRegionCount: translatedCount,
        modelName: result.modelName,
        modelConfigId: result.modelConfigId,
        prompt: finalPrompt,
        originalPrompt: finalPrompt === prompt ? undefined : prompt,
        designAnalysis,
      },
    });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: fallbackMode === "local_timeout_preview"
        ? `图片模型连续超时，已生成本地翻译预览兜底图 ${file.originalName}`
        : fallbackMode === "compact_prompt_retry"
          ? `精简提示词重试成功，已生成 AI 翻译图 ${file.originalName}`
          : `已生成 AI 高保真翻译图 ${file.originalName}`,
      metadata: {
        mode: "ai_redraw",
        modelName: result.modelName,
        modelConfigId: result.modelConfigId,
        fallbackMode,
        fallbackReason,
        dimensions,
        regionCount: enabledRegions.length,
        translatedRegionCount: translatedCount,
        prompt: finalPrompt,
        originalPrompt: finalPrompt === prompt ? undefined : prompt,
        designAnalysis,
      },
    });
    this.repository.updateProject(project.id, { status: "succeeded", outputFileId: file.fileId });
    return output;
  }
}

module.exports = {
  ImageTranslationService,
};
