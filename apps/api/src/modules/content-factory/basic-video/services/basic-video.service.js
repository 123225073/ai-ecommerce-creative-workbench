const { mkdir, writeFile } = require("node:fs/promises");
const { existsSync, readFileSync } = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");

const MODULE_NAME = "content-factory/basic-video";
const RATIOS = ["1:1", "3:4", "9:16", "16:9"];
const VIDEO_TYPES = ["product_showcase", "explainer", "scenario", "talking_head"];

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

function normalizeDuration(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 15;
  return Math.min(30, Math.max(15, Math.round(number)));
}

function normalizeShotDuration(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 3;
  return Math.min(8, Math.max(3, Math.round(number)));
}

function normalizeStringArray(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12);
  return String(value || "")
    .split(/[,\n，；;]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function sanitizeFileName(value, fallback = "asset") {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, 120);
}

function extensionFromMime(mimeType) {
  if (/png/i.test(mimeType)) return ".png";
  if (/jpe?g/i.test(mimeType)) return ".jpg";
  if (/webp/i.test(mimeType)) return ".webp";
  if (/svg/i.test(mimeType)) return ".svg";
  if (/mp4/i.test(mimeType)) return ".mp4";
  if (/webm/i.test(mimeType)) return ".webm";
  if (/mpeg|mp3/i.test(mimeType)) return ".mp3";
  if (/wav/i.test(mimeType)) return ".wav";
  if (/json/i.test(mimeType)) return ".json";
  if (/plain|srt/i.test(mimeType)) return ".txt";
  return ".bin";
}

function decodeBase64File(rawInput) {
  const raw = String(rawInput?.dataBase64 || rawInput?.contentBase64 || rawInput?.dataUrl || "");
  const base64 = raw.includes(",") ? raw.split(",").pop() : raw;
  if (!base64) throw new Error("请提供文件内容。");
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length) throw new Error("文件内容为空。");
  const maxBytes = 25 * 1024 * 1024;
  if (buffer.length > maxBytes) throw new Error("单个短视频素材暂不超过 25MB，请压缩后再上传。");
  return buffer;
}

function dataUrlToFile(dataUrl, fallbackMimeType = "application/octet-stream") {
  const text = String(dataUrl || "");
  const match = /^data:([^;]+);base64,(.+)$/i.exec(text);
  if (match) {
    return {
      mimeType: match[1],
      buffer: Buffer.from(match[2], "base64"),
    };
  }
  const clean = text.replace(/\s+/g, "");
  if (clean && /^[A-Za-z0-9+/=]+$/.test(clean)) {
    return {
      mimeType: fallbackMimeType,
      buffer: Buffer.from(clean, "base64"),
    };
  }
  throw new Error("模型返回的媒体数据格式不正确，无法保存成文件。");
}

function validateProjectInput(rawInput) {
  const productName = String(rawInput?.productName || "").trim();
  if (!productName) throw new Error("请填写商品名称。");
  const sellingPoints = normalizeStringArray(rawInput?.sellingPoints);
  if (!sellingPoints.length) throw new Error("请至少填写 1 个商品卖点。");
  const targetRatio = RATIOS.includes(rawInput?.targetRatio) ? rawInput.targetRatio : "9:16";
  const videoType = VIDEO_TYPES.includes(rawInput?.videoType) ? rawInput.videoType : "product_showcase";
  return {
    tenantId: rawInput.tenantId,
    productName,
    sellingPoints,
    designRequirement: String(rawInput?.designRequirement || "真实展示商品卖点，节奏清楚。").trim(),
    sourceFileIds: normalizeStringArray(rawInput?.sourceFileIds),
    targetRatio,
    targetDurationSeconds: normalizeDuration(rawInput?.targetDurationSeconds),
    targetPlatform: String(rawInput?.targetPlatform || "").trim(),
    videoType,
    createdBy: rawInput.createdBy,
  };
}

function detectRiskNotes(text) {
  const value = String(text || "");
  const notes = [];
  if (/100%|绝对|第一|最|永久|根治|无副作用/i.test(value)) notes.push("含绝对化或功效类表达，发布前必须人工修改。");
  if (/官方|授权|认证|FDA|CE|RoHS|质保|保修/i.test(value)) notes.push("认证、授权或质保信息需核对来源。");
  if (/同款|复刻|搬运|照抄|一比一/i.test(value)) notes.push("疑似复刻或搬运表达，需改为原创结构。");
  return notes;
}

function parseJsonObject(text) {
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
      return JSON.parse(candidate);
    } catch {
      // Fall back below.
    }
  }
  return null;
}

async function chatWithShortTimeout(modelGateway, input) {
  if (!modelGateway?.chat) return null;
  const chatPromise = modelGateway.chat(input).catch(() => null);
  const timeoutPromise = new Promise((resolve) => {
    setTimeout(() => resolve(null), 6000);
  });
  return Promise.race([chatPromise, timeoutPromise]);
}

function fallbackScript(project) {
  const pointText = project.sellingPoints.join("、");
  const hook = `${project.productName}，把${project.sellingPoints[0]}讲清楚。`;
  const body = [
    `开场 3 秒展示商品整体和使用场景。`,
    `中段围绕 ${pointText} 做真实卖点演示。`,
    `结尾提醒用户按实际需求选择，不做夸大承诺。`,
  ].join("\n");
  const cta = "查看商品详情，按需选择适合自己的版本。";
  return {
    tenantId: project.tenantId,
    hook,
    body,
    cta,
    subtitles: [hook, ...project.sellingPoints.map((point) => `${point}，真实可见。`), cta],
    voiceoverText: [hook, body, cta].join("\n"),
    riskNotes: detectRiskNotes(`${hook}\n${body}\n${cta}`),
  };
}

function fallbackShots(project, script) {
  const total = project.targetDurationSeconds;
  const points = project.sellingPoints.slice(0, 4);
  const rows = [
    {
      subtitleText: script.hook,
      visualPrompt: `竖版短视频开场，${project.productName} 清晰出镜，背景干净，文字少。`,
    },
    ...points.map((point) => ({
      subtitleText: `${point}，真实展示。`,
      visualPrompt: `用近景或使用场景展示 ${point}，商品主体不变形，不添加无来源认证。`,
    })),
    {
      subtitleText: script.cta,
      visualPrompt: `结尾展示商品和关键卖点汇总，保留行动引导，不夸大效果。`,
    },
  ];
  const duration = Math.max(3, Math.floor(total / rows.length));
  let remaining = total;
  return rows.map((row, index) => {
    const isLast = index === rows.length - 1;
    const current = isLast ? Math.max(3, remaining) : Math.min(duration, Math.max(3, remaining - (rows.length - index - 1) * 3));
    remaining -= current;
    return {
      tenantId: project.tenantId,
      durationSeconds: current,
      visualPrompt: row.visualPrompt,
      subtitleText: row.subtitleText,
      sourceFileIds: project.sourceFileIds,
      status: "pending",
      enabled: true,
      riskNotes: detectRiskNotes(`${row.visualPrompt}\n${row.subtitleText}`),
    };
  });
}

function stringValue(value) {
  return String(value || "").trim();
}

function estimateStoryboardDuration(storyboard) {
  const rows = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const total = rows.reduce((sum, shot) => sum + (Number(shot?.durationSeconds) || 0), 0);
  return total > 0 ? normalizeDuration(total) : 15;
}

function normalizeImportedScript(project, rawScript = {}, episodeTitle = "") {
  const fallback = fallbackScript(project);
  const hook = stringValue(rawScript.hook) || (episodeTitle ? `${episodeTitle}，先讲真实使用场景。` : fallback.hook);
  const body = stringValue(rawScript.body) || fallback.body;
  const cta = stringValue(rawScript.cta) || fallback.cta;
  const subtitles = Array.isArray(rawScript.subtitles)
    ? rawScript.subtitles.map(stringValue).filter(Boolean)
    : [hook, ...project.sellingPoints.map((point) => `${point}，真实展示。`), cta];
  const voiceoverText = stringValue(rawScript.voiceoverText) || [hook, body, cta].filter(Boolean).join("\n");
  const riskNotes = [
    ...(Array.isArray(rawScript.riskNotes) ? rawScript.riskNotes.map(stringValue).filter(Boolean) : []),
    ...detectRiskNotes(`${hook}\n${body}\n${cta}`),
  ];
  return {
    tenantId: project.tenantId,
    hook,
    body,
    cta,
    subtitles,
    voiceoverText,
    riskNotes: [...new Set(riskNotes)],
  };
}

function normalizeImportedShots(project, storyboard = {}, script) {
  const rows = Array.isArray(storyboard?.shots) ? storyboard.shots : [];
  const shots = rows.slice(0, 10).map((shot) => {
    const visualPrompt = stringValue(shot?.visualPrompt || shot?.visual || shot?.prompt);
    const subtitleText = stringValue(shot?.subtitleText || shot?.subtitle || shot?.copy);
    const sourceFileIds = normalizeStringArray(shot?.sourceFileIds || shot?.fileIds);
    const riskNotes = Array.isArray(shot?.riskNotes)
      ? shot.riskNotes.map(stringValue).filter(Boolean)
      : detectRiskNotes(`${visualPrompt}\n${subtitleText}`);
    return {
      tenantId: project.tenantId,
      durationSeconds: normalizeShotDuration(shot?.durationSeconds),
      visualPrompt,
      subtitleText,
      sourceFileIds: sourceFileIds.length ? sourceFileIds : project.sourceFileIds,
      status: "pending",
      enabled: shot?.enabled !== false,
      riskNotes,
    };
  }).filter((shot) => shot.visualPrompt || shot.subtitleText);
  return shots.length ? shots : fallbackShots(project, script);
}

function buildImportDesignRequirement(rawInput, episodeTitle) {
  return [
    episodeTitle ? `来自 AI-005 进阶短视频主题：${episodeTitle}` : "来自 AI-005 进阶短视频。",
    stringValue(rawInput?.designRequirement),
    Array.isArray(rawInput?.assetRequirements) && rawInput.assetRequirements.length
      ? `素材需求：${rawInput.assetRequirements.map(stringValue).filter(Boolean).join("；")}`
      : "",
    "请在 AI-004 中继续做封面、配音和视频生成，不复制无授权参考内容。",
  ].filter(Boolean).join("\n");
}

function renderCoverSvg(project, script) {
  const title = escapeXml(project.productName);
  const point = escapeXml(project.sellingPoints[0] || "核心卖点");
  const hook = escapeXml(script?.hook || "短视频封面草稿");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
  <rect width="900" height="1200" fill="#f8f3ea"/>
  <rect x="70" y="80" width="760" height="1040" rx="22" fill="#ffffff" stroke="#d8c7a4"/>
  <rect x="150" y="250" width="600" height="430" rx="32" fill="#e6f0ec" stroke="#abc7bd"/>
  <text x="450" y="455" text-anchor="middle" font-family="Arial, sans-serif" font-size="40" font-weight="700" fill="#173b33">${title}</text>
  <text x="450" y="560" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" fill="#31544b">${point}</text>
  <text x="450" y="780" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" font-weight="700" fill="#173b33">${hook}</text>
  <text x="450" y="1020" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" fill="#8a785f">AI-004 cover draft · ${escapeXml(project.targetRatio)}</text>
</svg>`;
}

function formatSrtTime(seconds) {
  const totalMs = Math.max(0, Math.round(Number(seconds || 0) * 1000));
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);
  const pad = (value, size = 2) => String(value).padStart(size, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

function renderSubtitleSrt(shots) {
  let cursor = 0;
  return shots
    .filter((shot) => shot.enabled !== false)
    .map((shot, index) => {
      const start = cursor;
      const end = cursor + Number(shot.durationSeconds || 3);
      cursor = end;
      return [
        String(index + 1),
        `${formatSrtTime(start)} --> ${formatSrtTime(end)}`,
        String(shot.subtitleText || "").trim() || `镜头 ${shot.shotNo}`,
      ].join("\n");
    })
    .join("\n\n");
}

function buildCompositionPackage(project, script, shots, assets) {
  const enabledShots = shots.filter((shot) => shot.enabled !== false);
  return {
    packageType: "basic_video_production_package",
    compositionStatus: "package_only_no_mp4",
    note: "本文件是基础合成生产包，包含脚本、分镜、字幕和素材引用；未生成 MP4。",
    project: {
      id: project.id,
      productName: project.productName,
      targetRatio: project.targetRatio,
      targetDurationSeconds: project.targetDurationSeconds,
      targetPlatform: project.targetPlatform,
      videoType: project.videoType,
    },
    script,
    shots: enabledShots,
    subtitleSrt: renderSubtitleSrt(enabledShots),
    sourceAssets: assets.filter((asset) => asset.purpose === "basic_video_source").map((asset) => ({
      fileId: asset.fileId,
      originalName: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      previewUrl: asset.previewUrl,
      downloadUrl: asset.downloadUrl,
    })),
    nextStep: "接入 ffmpeg 合成服务或 CPA 视频模型后，可基于该生产包生成真实 MP4。",
    createdAt: new Date().toISOString(),
  };
}

function normalizeModelStatus(status) {
  const value = String(status || "").trim().toLowerCase();
  if (!value) return "";
  if (["success", "succeeded", "completed", "complete", "finished", "done"].includes(value)) return "succeeded";
  if (["fail", "failed", "error", "errored", "cancelled", "canceled", "rejected"].includes(value)) return "failed";
  if (["queued", "queue", "pending", "submitted", "created"].includes(value)) return "queued";
  if (["running", "processing", "in_progress", "generating", "working"].includes(value)) return "running";
  return value;
}

function isTerminalSuccess(status) {
  return normalizeModelStatus(status) === "succeeded";
}

function isTerminalFailure(status) {
  return normalizeModelStatus(status) === "failed";
}

function modelProgress(status) {
  const normalized = normalizeModelStatus(status);
  if (normalized === "queued") return 45;
  if (normalized === "running") return 70;
  if (normalized === "succeeded") return 100;
  if (normalized === "failed") return 100;
  return 60;
}

class BasicVideoService {
  constructor({ repository, modelGateway, storageRoot } = {}) {
    this.repository = repository;
    this.modelGateway = modelGateway;
    this.storageRoot = storageRoot || path.join(findWorkspaceRoot(), "storage", "file-center", "content-factory", "basic-video");
  }

  createProject(rawInput) {
    const project = this.repository.createProject(validateProjectInput(rawInput));
    this.repository.attachAssetsToProject(project.id, project.sourceFileIds);
    return project;
  }

  async saveSourceFile(rawInput = {}, context = {}) {
    const originalName = sanitizeFileName(rawInput.originalName, "basic-video-source");
    const mimeType = String(rawInput.mimeType || "application/octet-stream").trim();
    const buffer = decodeBase64File(rawInput);
    const fileId = `file_${crypto.randomUUID()}`;
    const ext = path.extname(originalName) || extensionFromMime(mimeType);
    const storagePath = path.join(this.storageRoot, "sources", `${fileId}${ext}`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, buffer);
    return this.repository.addAsset({
      id: fileId,
      fileId,
      tenantId: rawInput.tenantId,
      projectId: String(rawInput.projectId || ""),
      originalName,
      mimeType,
      sizeBytes: buffer.length,
      purpose: "basic_video_source",
      module: MODULE_NAME,
      createdBy: context.user?.id || rawInput.createdBy,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });
  }

  async saveModelDataAsset({ project, task, dataUrl, mimeType, purpose, originalName, createdBy }) {
    const file = dataUrlToFile(dataUrl, mimeType);
    const fileId = `file_${crypto.randomUUID()}`;
    const ext = extensionFromMime(file.mimeType);
    const storagePath = path.join(this.storageRoot, "outputs", `${fileId}${ext}`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, file.buffer);
    return this.repository.addAsset({
      id: fileId,
      fileId,
      tenantId: project.tenantId,
      projectId: project.id,
      originalName: sanitizeFileName(originalName, `${purpose}${ext}`),
      mimeType: file.mimeType,
      sizeBytes: file.buffer.length,
      purpose,
      module: MODULE_NAME,
      createdBy: createdBy || project.createdBy,
      taskId: task.jobId,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });
  }

  saveExternalModelAsset({ project, task, url, mimeType, purpose, originalName, createdBy, modelTaskId, status }) {
    const fileId = `external_${crypto.randomUUID()}`;
    return this.repository.addAsset({
      id: fileId,
      fileId,
      tenantId: project.tenantId,
      projectId: project.id,
      originalName: sanitizeFileName(originalName, purpose),
      mimeType: mimeType || "application/octet-stream",
      sizeBytes: 0,
      purpose,
      module: MODULE_NAME,
      createdBy: createdBy || project.createdBy,
      taskId: task.jobId,
      externalUrl: url,
      modelTaskId,
      status,
      previewUrl: url,
      downloadUrl: url,
      createdAt: new Date().toISOString(),
    });
  }

  async saveVideoModelResult({ project, task, result }) {
    const existing = this.repository
      .listAssets(project.id)
      .find((asset) => asset.purpose === "basic_video_output" && asset.taskId === task.jobId);
    if (existing) return existing;
    if (result?.videoDataUrl) {
      return this.saveModelDataAsset({
        project,
        task,
        dataUrl: result.videoDataUrl,
        mimeType: result.mimeType || "video/mp4",
        purpose: "basic_video_output",
        originalName: `basic-video-output-${project.id}${extensionFromMime(result.mimeType || "video/mp4")}`,
      });
    }
    if (result?.videoUrl) {
      return this.saveExternalModelAsset({
        project,
        task,
        url: result.videoUrl,
        mimeType: result.mimeType || "video/mp4",
        purpose: "basic_video_output",
        originalName: `basic-video-output-${project.id}`,
        modelTaskId: result.taskId,
        status: result.status,
      });
    }
    return null;
  }

  importFromAdvancedVideo(rawInput = {}) {
    const episodeTitle = stringValue(rawInput.episodeTitle || rawInput.title);
    const project = this.repository.createProject(validateProjectInput({
      ...rawInput,
      designRequirement: buildImportDesignRequirement(rawInput, episodeTitle),
      sourceFileIds: normalizeStringArray([
        ...normalizeStringArray(rawInput.sourceFileIds),
        ...normalizeStringArray(rawInput.referenceFileIds),
      ]),
      targetRatio: rawInput.targetRatio || "9:16",
      targetDurationSeconds: rawInput.targetDurationSeconds || estimateStoryboardDuration(rawInput.storyboard),
      targetPlatform: rawInput.targetPlatform || "内容工厂",
      videoType: rawInput.videoType || "product_showcase",
    }));
    this.repository.attachAssetsToProject(project.id, project.sourceFileIds);
    this.repository.updateProject(project.id, {
      sourceModule: "content-factory/advanced-video",
      sourceProjectId: stringValue(rawInput.advancedVideoProjectId),
      sourceEpisodeId: stringValue(rawInput.advancedVideoEpisodeId),
    });
    const script = this.repository.upsertScript(
      project.id,
      normalizeImportedScript(project, rawInput.script || {}, episodeTitle),
    );
    const shots = this.repository.replaceShots(
      project.id,
      normalizeImportedShots(project, rawInput.storyboard || {}, script),
    );
    const task = this.repository.createTask({
      tenantId: project.tenantId,
      projectId: project.id,
      type: "storyboard",
      inputSummary: "从 AI-005 导入单条脚本和分镜",
    });
    this.repository.updateTask(task.id, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已导入脚本和 ${shots.length} 个镜头，可继续生成封面、配音和视频。`,
    });
    this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: "" });
    return this.getProjectDetail(project.id);
  }

  listProjects(query = {}) {
    return this.repository.listProjects(query);
  }

  getProjectDetail(projectId) {
    const project = this.repository.requireProject(projectId);
    return {
      project,
      script: this.repository.getScript(projectId),
      shots: this.repository.listShots(projectId),
      tasks: this.repository.listTasks(projectId),
      assets: this.repository.listAssets(projectId),
    };
  }

  createScriptTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "script_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "script",
      inputSummary: `生成 ${project.targetDurationSeconds} 秒短视频脚本`,
    });
  }

  async runScriptTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    this.repository.updateTask(taskId, { status: "running", progress: 25 });
    let script = null;
    if (this.modelGateway?.chat) {
      try {
        const result = await chatWithShortTimeout(this.modelGateway, {
          module: MODULE_NAME,
          purpose: "script_generation",
          tenantId: project.tenantId,
          taskId: task.jobId,
          systemPrompt: [
            "你是电商短视频脚本策划，只能基于用户提供的商品信息生成。",
            "请只返回 JSON，格式：{\"hook\":\"\",\"body\":\"\",\"cta\":\"\",\"subtitles\":[\"\"],\"voiceoverText\":\"\",\"riskNotes\":[\"\"]}。",
            "禁止编造参数、认证、医疗功效、绝对化承诺和无授权品牌背书。",
          ].join("\n"),
          userText: [
            `商品：${project.productName}`,
            `卖点：${project.sellingPoints.join("；")}`,
            `要求：${project.designRequirement}`,
            `比例：${project.targetRatio}`,
            `时长：${project.targetDurationSeconds} 秒`,
            project.targetPlatform ? `平台：${project.targetPlatform}` : "",
          ].filter(Boolean).join("\n"),
        });
        const parsed = parseJsonObject(result?.text);
        if (parsed?.hook || parsed?.body) {
          script = {
            tenantId: project.tenantId,
            hook: String(parsed.hook || "").trim(),
            body: String(parsed.body || "").trim(),
            cta: String(parsed.cta || "").trim(),
            subtitles: Array.isArray(parsed.subtitles) ? parsed.subtitles.map(String).filter(Boolean) : [],
            voiceoverText: String(parsed.voiceoverText || "").trim(),
            riskNotes: Array.isArray(parsed.riskNotes) ? parsed.riskNotes.map(String).filter(Boolean) : [],
          };
        }
      } catch {
        script = null;
      }
    }
    const saved = this.repository.upsertScript(project.id, script || fallbackScript(project));
    this.repository.updateProject(project.id, { status: "script_ready" });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: "已生成短视频脚本，可继续拆分镜。",
    });
    return saved;
  }

  createStoryboardTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "storyboard_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "storyboard",
      inputSummary: "根据脚本拆分镜头、字幕和时长",
    });
  }

  async runStoryboardTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const script = this.repository.getScript(project.id) || fallbackScript(project);
    this.repository.updateTask(taskId, { status: "running", progress: 25 });
    let shots = null;
    if (this.modelGateway?.chat) {
      try {
        const result = await chatWithShortTimeout(this.modelGateway, {
          module: MODULE_NAME,
          purpose: "storyboard_generation",
          tenantId: project.tenantId,
          taskId: task.jobId,
          systemPrompt: [
            "你是电商短视频分镜师。请只返回 JSON，格式：{\"shots\":[{\"durationSeconds\":3,\"visualPrompt\":\"\",\"subtitleText\":\"\",\"riskNotes\":[\"\"]}]}。",
            "总时长必须在用户指定时长附近，每个镜头 3 到 8 秒。",
          ].join("\n"),
          userText: [
            `商品：${project.productName}`,
            `卖点：${project.sellingPoints.join("；")}`,
            `脚本：${script.hook}\n${script.body}\n${script.cta}`,
            `比例：${project.targetRatio}`,
            `目标时长：${project.targetDurationSeconds} 秒`,
          ].join("\n"),
        });
        const parsed = parseJsonObject(result?.text);
        if (Array.isArray(parsed?.shots) && parsed.shots.length) {
          shots = parsed.shots.slice(0, 8).map((shot) => ({
            tenantId: project.tenantId,
            durationSeconds: normalizeShotDuration(shot.durationSeconds),
            visualPrompt: String(shot.visualPrompt || "").trim(),
            subtitleText: String(shot.subtitleText || "").trim(),
            sourceFileIds: project.sourceFileIds,
            status: "pending",
            enabled: true,
            riskNotes: Array.isArray(shot.riskNotes) ? shot.riskNotes.map(String).filter(Boolean) : detectRiskNotes(`${shot.visualPrompt}\n${shot.subtitleText}`),
          })).filter((shot) => shot.visualPrompt || shot.subtitleText);
        }
      } catch {
        shots = null;
      }
    }
    const savedShots = this.repository.replaceShots(project.id, shots?.length ? shots : fallbackShots(project, script));
    this.repository.updateProject(project.id, { status: "storyboard_ready" });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: `已生成 ${savedShots.length} 个镜头。`,
    });
    return savedShots;
  }

  updateShot(projectId, shotId, rawInput) {
    const patch = {
      durationSeconds: rawInput.durationSeconds === undefined ? undefined : normalizeShotDuration(rawInput.durationSeconds),
      visualPrompt: typeof rawInput.visualPrompt === "string" ? rawInput.visualPrompt : undefined,
      subtitleText: typeof rawInput.subtitleText === "string" ? rawInput.subtitleText : undefined,
      sourceFileIds: Array.isArray(rawInput.sourceFileIds) ? rawInput.sourceFileIds.map(String).filter(Boolean) : undefined,
      enabled: typeof rawInput.enabled === "boolean" ? rawInput.enabled : undefined,
    };
    Object.keys(patch).forEach((key) => patch[key] === undefined && delete patch[key]);
    return this.repository.updateShot(projectId, shotId, {
      ...patch,
      riskNotes: detectRiskNotes(`${patch.visualPrompt || ""}\n${patch.subtitleText || ""}`),
    });
  }

  createCoverTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "cover_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "cover",
      inputSummary: "生成短视频封面草稿",
    });
  }

  async runCoverTask(taskId, context = {}) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const script = this.repository.getScript(project.id) || fallbackScript(project);
    this.repository.updateTask(taskId, { status: "running", progress: 50 });
    const fileId = `file_${crypto.randomUUID()}`;
    const storagePath = path.join(this.storageRoot, `${fileId}.svg`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, renderCoverSvg(project, script), "utf8");
    const file = this.repository.addAsset({
      fileId,
      tenantId: project.tenantId,
      projectId: project.id,
      originalName: `basic-video-cover-${project.id}.svg`,
      mimeType: "image/svg+xml",
      sizeBytes: Buffer.byteLength(readFileSync(storagePath)),
      purpose: "basic_video_cover",
      module: MODULE_NAME,
      createdBy: context.user?.id || project.createdBy,
      taskId: task.jobId,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });
    this.repository.updateProject(project.id, { status: "cover_ready" });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: "已生成封面草稿，可预览下载。",
    });
    return file;
  }

  createVoiceoverTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "voiceover_running", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "voiceover",
      inputSummary: "生成配音文案，语音模型后续接入",
    });
  }

  async runVoiceoverTask(taskId) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const script = this.repository.getScript(project.id) || this.repository.upsertScript(project.id, fallbackScript(project));
    this.repository.updateTask(taskId, { status: "running", progress: 50 });
    let outputSummary = "已生成配音文案。语音模型启用后可继续生成音频。";
    if (this.modelGateway?.speech) {
      try {
        const result = await this.modelGateway.speech({
          module: MODULE_NAME,
          purpose: "voiceover_generation",
          tenantId: project.tenantId,
          taskId: task.jobId,
          inputSummary: script.voiceoverText || script.body,
        });
        if (result?.audioDataUrl) {
          await this.saveModelDataAsset({
            project,
            task,
            dataUrl: result.audioDataUrl,
            mimeType: result.mimeType || "audio/mpeg",
            purpose: "basic_video_voiceover",
            originalName: `basic-video-voiceover-${project.id}${extensionFromMime(result.mimeType || "audio/mpeg")}`,
          });
          outputSummary = "已生成配音音频，可预览下载。";
        } else if (result?.audioUrl) {
          this.saveExternalModelAsset({
            project,
            task,
            url: result.audioUrl,
            mimeType: result.mimeType || "audio/mpeg",
            purpose: "basic_video_voiceover",
            originalName: `basic-video-voiceover-${project.id}`,
          });
          outputSummary = "已生成配音音频链接，可打开或下载。";
        }
      } catch (error) {
        outputSummary = `${outputSummary} 当前语音模型未生成音频：${error?.message || "未配置"}`;
      }
    }
    this.repository.updateProject(project.id, { status: "voiceover_ready" });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary,
    });
    return script;
  }

  createVideoGenerationTask(projectId, rawInput = {}) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "video_waiting", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "video_generation",
      inputSummary: rawInput.mode ? `调用视频模型：${rawInput.mode}` : "调用 CPA 视频模型生成短视频",
    });
  }

  async runVideoGenerationTask(taskId, rawInput = {}) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const script = this.repository.getScript(project.id);
    const shots = this.repository.listShots(project.id);
    this.repository.updateTask(taskId, { status: "running", progress: 10 });
    try {
      if (!this.modelGateway?.generateVideo) throw new Error("视频模型未接入模型网关。");
      const prompt = [
        `商品：${project.productName}`,
        `比例：${project.targetRatio}`,
        `时长：${project.targetDurationSeconds} 秒`,
        project.targetPlatform ? `平台：${project.targetPlatform}` : "",
        script ? `脚本：${script.voiceoverText || `${script.hook}\n${script.body}\n${script.cta}`}` : "",
        shots.length ? `分镜：${shots.filter((shot) => shot.enabled !== false).map((shot) => `镜头${shot.shotNo} ${shot.durationSeconds}s：${shot.visualPrompt} / 字幕：${shot.subtitleText}`).join("\n")}` : "",
      ].filter(Boolean).join("\n");
      const result = await this.modelGateway.generateVideo({
        module: MODULE_NAME,
        purpose: "video_generation",
        tenantId: project.tenantId,
        taskId: task.jobId,
        modelConfigId: rawInput.modelConfigId,
        prompt,
        inputSummary: `${project.productName} / ${project.targetRatio} / ${project.targetDurationSeconds}s`,
        targetRatio: project.targetRatio,
        targetDurationSeconds: project.targetDurationSeconds,
        sourceFileIds: project.sourceFileIds,
      });
      const outputAsset = await this.saveVideoModelResult({ project, task, result });
      if (outputAsset) {
        this.repository.updateTask(taskId, {
          status: "succeeded",
          progress: 100,
          modelTaskId: result.taskId || task.modelTaskId,
          modelStatus: normalizeModelStatus(result.status) || "succeeded",
          modelConfigId: result.modelConfigId || rawInput.modelConfigId,
          lastModelPollAt: new Date().toISOString(),
          outputSummary: outputAsset.storagePath
            ? "CPA 视频模型已返回视频文件，可预览下载。"
            : "CPA 视频模型已返回视频链接，可打开或下载。",
        });
        this.repository.updateProject(project.id, { status: "succeeded", errorMessage: "" });
        return task;
      }
      if (result?.taskId || result?.status) {
        const modelStatus = normalizeModelStatus(result.status) || "queued";
        this.repository.updateTask(taskId, {
          status: "running",
          progress: modelProgress(modelStatus),
          modelTaskId: result.taskId || task.modelTaskId,
          modelStatus,
          modelConfigId: result.modelConfigId || rawInput.modelConfigId,
          lastModelPollAt: new Date().toISOString(),
          outputSummary: `CPA 视频模型已提交异步任务：${result.taskId || task.modelTaskId || "未返回任务号"}，当前状态：${modelStatus}。可继续刷新结果，拿到视频后会自动保存。`,
        });
        this.repository.updateProject(project.id, { status: "video_waiting", errorMessage: "" });
        return task;
      }
      if (result?.videoDataUrl) {
        await this.saveModelDataAsset({
          project,
          task,
          dataUrl: result.videoDataUrl,
          mimeType: result.mimeType || "video/mp4",
          purpose: "basic_video_output",
          originalName: `basic-video-output-${project.id}${extensionFromMime(result.mimeType || "video/mp4")}`,
        });
        this.repository.updateTask(taskId, {
          status: "succeeded",
          progress: 100,
          outputSummary: "CPA 视频模型已返回视频文件，可预览下载。",
        });
        this.repository.updateProject(project.id, { status: "succeeded", errorMessage: "" });
        return task;
      }
      if (result?.videoUrl) {
        this.saveExternalModelAsset({
          project,
          task,
          url: result.videoUrl,
          mimeType: result.mimeType || "video/mp4",
          purpose: "basic_video_output",
          originalName: `basic-video-output-${project.id}`,
          modelTaskId: result.taskId,
          status: result.status,
        });
        this.repository.updateTask(taskId, {
          status: "succeeded",
          progress: 100,
          outputSummary: "CPA 视频模型已返回视频链接，可打开或下载。",
        });
        this.repository.updateProject(project.id, { status: "succeeded", errorMessage: "" });
        return task;
      }
      if (result?.taskId || result?.status) {
        this.repository.updateTask(taskId, {
          status: "succeeded",
          progress: 100,
          outputSummary: `CPA 视频模型已提交异步任务：${result.taskId || "未返回任务号"}${result.status ? `，状态：${result.status}` : ""}。后续需要接轮询或回调后再落地 MP4。`,
        });
        this.repository.updateProject(project.id, { status: "video_waiting", errorMessage: "" });
        return task;
      }
    } catch (error) {
      const message = error?.message || "视频模型未配置，无法生成真实 MP4。";
      this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: message });
      this.repository.updateTask(taskId, {
        status: "failed",
        progress: 100,
        errorMessage: message,
      });
      return null;
    }
    const message = "视频模型已返回结果，但没有可保存的视频文件、视频链接或异步任务号。";
    this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: message });
    this.repository.updateTask(taskId, {
      status: "failed",
      progress: 100,
      errorMessage: message,
    });
    return task;
  }

  async refreshVideoGenerationTask(projectId, taskId) {
    const task = this.repository.requireTask(taskId);
    if (task.projectId !== projectId || task.type !== "video_generation") {
      throw new Error("视频生成任务不存在或不属于当前项目。");
    }
    const project = this.repository.requireProject(projectId);
    if (!task.modelTaskId) {
      throw new Error("当前视频任务没有模型异步任务号，无法刷新。");
    }
    if (!this.modelGateway?.pollVideo) {
      throw new Error("视频模型状态查询尚未接入模型网关。");
    }
    this.repository.updateTask(taskId, {
      status: "running",
      progress: Math.max(Number(task.progress) || 0, 60),
      lastModelPollAt: new Date().toISOString(),
    });
    try {
      const result = await this.modelGateway.pollVideo({
        module: MODULE_NAME,
        purpose: "video_generation",
        tenantId: project.tenantId,
        taskId: task.jobId,
        modelConfigId: task.modelConfigId,
        providerTaskId: task.modelTaskId,
        inputSummary: `${project.productName} / ${project.targetRatio} / ${project.targetDurationSeconds}s`,
      });
      const outputAsset = await this.saveVideoModelResult({ project, task, result });
      const modelStatus = normalizeModelStatus(result?.status) || normalizeModelStatus(task.modelStatus) || "running";
      if (outputAsset) {
        this.repository.updateTask(taskId, {
          status: "succeeded",
          progress: 100,
          modelStatus: "succeeded",
          lastModelPollAt: new Date().toISOString(),
          outputSummary: outputAsset.storagePath
            ? "CPA 视频异步任务已返回视频文件，可预览下载。"
            : "CPA 视频异步任务已返回视频链接，可打开或下载。",
        });
        this.repository.updateProject(project.id, { status: "succeeded", errorMessage: "" });
        return this.repository.requireTask(taskId);
      }
      if (isTerminalFailure(modelStatus)) {
        const message = "CPA 视频异步任务失败，请检查模型平台返回原因或重新生成。";
        this.repository.updateTask(taskId, {
          status: "failed",
          progress: 100,
          modelStatus,
          lastModelPollAt: new Date().toISOString(),
          errorMessage: message,
        });
        this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: message });
        return this.repository.requireTask(taskId);
      }
      if (isTerminalSuccess(modelStatus)) {
        const message = "CPA 视频异步任务已完成，但没有返回可保存的视频文件或视频链接。";
        this.repository.updateTask(taskId, {
          status: "failed",
          progress: 100,
          modelStatus,
          lastModelPollAt: new Date().toISOString(),
          errorMessage: message,
        });
        this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: message });
        return this.repository.requireTask(taskId);
      }
      this.repository.updateTask(taskId, {
        status: "running",
        progress: Math.max(Number(task.progress) || 0, modelProgress(modelStatus)),
        modelTaskId: result?.taskId || task.modelTaskId,
        modelStatus,
        modelConfigId: result?.modelConfigId || task.modelConfigId,
        lastModelPollAt: new Date().toISOString(),
        outputSummary: `CPA 视频任务仍在处理中，当前状态：${modelStatus}。`,
      });
      this.repository.updateProject(project.id, { status: "video_waiting", errorMessage: "" });
      return this.repository.requireTask(taskId);
    } catch (error) {
      const message = error?.message || "刷新 CPA 视频任务失败。";
      this.repository.updateTask(taskId, {
        status: "running",
        progress: Math.max(Number(task.progress) || 0, 60),
        lastModelPollAt: new Date().toISOString(),
        outputSummary: `暂未拿到视频结果：${message}`,
      });
      this.repository.updateProject(project.id, { status: "video_waiting", errorMessage: message });
      return this.repository.requireTask(taskId);
    }
  }

  createCompositionTask(projectId) {
    const project = this.repository.requireProject(projectId);
    this.repository.updateProject(projectId, { status: "rendering", errorMessage: "" });
    return this.repository.createTask({
      tenantId: project.tenantId,
      projectId,
      type: "composition",
      inputSummary: "导出基础视频合成生产包",
    });
  }

  async runCompositionTask(taskId, context = {}) {
    const task = this.repository.requireTask(taskId);
    const project = this.repository.requireProject(task.projectId);
    const script = this.repository.getScript(project.id);
    const shots = this.repository.listShots(project.id);
    this.repository.updateTask(taskId, { status: "running", progress: 40 });
    if (!script) {
      const message = "请先生成或导入脚本，再导出合成包。";
      this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: message });
      this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      return null;
    }
    if (!shots.length) {
      const message = "请先生成或导入分镜，再导出合成包。";
      this.repository.updateProject(project.id, { status: "script_ready", errorMessage: message });
      this.repository.updateTask(taskId, { status: "failed", progress: 100, errorMessage: message });
      return null;
    }
    const packageJson = buildCompositionPackage(project, script, shots, this.repository.listAssets(project.id));
    const fileId = `file_${crypto.randomUUID()}`;
    const storagePath = path.join(this.storageRoot, "exports", `${fileId}.json`);
    await mkdir(path.dirname(storagePath), { recursive: true });
    await writeFile(storagePath, JSON.stringify(packageJson, null, 2), "utf8");
    const asset = this.repository.addAsset({
      id: fileId,
      fileId,
      tenantId: project.tenantId,
      projectId: project.id,
      originalName: `basic-video-package-${project.id}.json`,
      mimeType: "application/json",
      sizeBytes: Buffer.byteLength(readFileSync(storagePath)),
      purpose: "basic_video_output",
      module: MODULE_NAME,
      createdBy: context.user?.id || project.createdBy,
      taskId: task.jobId,
      storagePath,
      previewUrl: `/api/v1/files/${fileId}/preview`,
      downloadUrl: `/api/v1/files/${fileId}/download`,
      createdAt: new Date().toISOString(),
    });
    this.repository.updateProject(project.id, { status: "storyboard_ready", errorMessage: "" });
    this.repository.updateTask(taskId, {
      status: "succeeded",
      progress: 100,
      outputSummary: "已导出基础视频合成生产包；真实 MP4 仍需接入 ffmpeg 或 CPA 视频模型。",
    });
    return asset;
  }
}

module.exports = {
  BasicVideoService,
};
