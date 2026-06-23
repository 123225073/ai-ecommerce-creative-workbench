import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const API_BASE = process.env.QA_API_BASE || "http://127.0.0.1:3100/api/v1";
const workspaceRoot = process.cwd();
const canonicalSettingsPath = path.join(workspaceRoot, "storage", "model-gateway", "settings.json");
const legacySettingsPath = path.join(workspaceRoot, "apps", "api", "storage", "model-gateway", "settings.json");

function readJsonFile(filePath) {
  return fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, "utf8")) : null;
}

function getEffectiveSettings() {
  const candidates = [canonicalSettingsPath, legacySettingsPath]
    .filter((filePath) => fs.existsSync(filePath))
    .map((filePath) => ({ filePath, mtime: fs.statSync(filePath).mtimeMs }))
    .sort((left, right) => right.mtime - left.mtime);
  return candidates[0] ? readJsonFile(candidates[0].filePath) : null;
}

async function requestJson(pathname, init = {}) {
  const response = await fetch(`${API_BASE}${pathname}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw new Error(`${init.method || "GET"} ${pathname} failed: ${JSON.stringify(payload)}`);
  }
  return payload.data;
}

function post(pathname, body = {}) {
  return requestJson(pathname, { method: "POST", body: JSON.stringify(body) });
}

function patch(pathname, body = {}) {
  return requestJson(pathname, { method: "PATCH", body: JSON.stringify(body) });
}

async function waitFor(label, fn, timeoutMs = 20_000) {
  const startedAt = Date.now();
  let lastValue = null;
  while (Date.now() - startedAt < timeoutMs) {
    lastValue = await fn();
    if (lastValue) return lastValue;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`Timeout waiting for ${label}. Last value: ${JSON.stringify(lastValue)}`);
}

function assertOk(condition, message) {
  if (!condition) throw new Error(message);
}

function dataUrlFromBuffer(buffer, mimeType = "image/png") {
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function chinese(...codes) {
  return String.fromCodePoint(...codes);
}

function mockChatContent() {
  return JSON.stringify({
    screens: [
      {
        role: "hero",
        title: "Hero benefit",
        bodyCopy: "Clear product benefit from supplied facts.",
        visualPrompt: "Clean ecommerce detail hero with product focus.",
      },
      {
        role: "selling_point",
        title: "Core feature",
        bodyCopy: "Show one feature with simple proof.",
        visualPrompt: "Close product detail and concise caption.",
      },
    ],
    hook: "Show the product benefit in the first three seconds.",
    body: "Demonstrate the product in a real ecommerce usage scene with honest wording.",
    cta: "Check the detail page before purchase.",
    subtitles: ["Real scene", "Clear feature", "Check details"],
    voiceoverText: "Real scene. Clear feature. Check details.",
    riskNotes: [],
    shots: [
      { durationSeconds: 3, visualPrompt: "Opening product shot on warm light workbench.", subtitleText: "Real scene", riskNotes: [] },
      { durationSeconds: 5, visualPrompt: "Feature close-up with clean background.", subtitleText: "Clear feature", riskNotes: [] },
      { durationSeconds: 7, visualPrompt: "Final product and selling points.", subtitleText: "Check details", riskNotes: [] },
    ],
    structure: ["Pain point", "Product demo", "CTA"],
    inspirationPoints: ["Use rhythm only, do not copy materials."],
    keywordScores: [{ keyword: "home gadget", score: 82, reason: "Matches product scenario." }],
    contentAngles: ["Scene demonstration"],
    rejectedKeywords: [],
    seriesPlans: [
      {
        title: "Scene selling series",
        strategy: "Use real scenes and honest claims.",
        targetAudience: "ecommerce shoppers",
        riskLevel: "low",
        riskNotes: [],
        schedule: [{ title: "Episode one", assetRequirements: ["product image", "scene image"] }],
      },
    ],
    script: { hook: "Start from a real use case.", body: "Explain the benefit without exaggerated claims.", cta: "Check details." },
    storyboard: { shots: [{ durationSeconds: 3, subtitleText: "Use case", visualPrompt: "Product in use." }] },
    assetRequirements: ["product image"],
  });
}

async function createMockCpaServer() {
  const png = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: 22, g: 86, b: 73, alpha: 1 },
    },
  }).png().toBuffer();
  const imageBase64 = png.toString("base64");

  const server = http.createServer((req, res) => {
    const sendJson = (status, payload) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(payload));
    };

    if (req.method === "GET" && req.url === "/v1/models") {
      sendJson(200, { data: [{ id: "mock-chat" }, { id: "mock-image" }, { id: "mock-video" }, { id: "mock-speech" }, { id: "mock-ocr" }] });
      return;
    }
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      sendJson(200, { choices: [{ message: { content: mockChatContent() } }] });
      return;
    }
    if (req.method === "POST" && (req.url === "/v1/images/generations" || req.url === "/v1/images/edits")) {
      sendJson(200, { data: [{ b64_json: imageBase64 }] });
      return;
    }
    if (req.method === "POST" && req.url === "/v1/audio/speech") {
      sendJson(200, { audio: Buffer.from("mock-audio").toString("base64"), mimeType: "audio/mpeg" });
      return;
    }
    if (req.method === "POST" && req.url === "/v1/videos/generations") {
      sendJson(200, { video: Buffer.from("mock-video").toString("base64"), mimeType: "video/mp4", status: "succeeded" });
      return;
    }
    sendJson(404, { error: { message: `mock route not found: ${req.method} ${req.url}` } });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { server, baseUrl: `http://127.0.0.1:${address.port}/v1` };
}

async function installMockSettings(baseUrl) {
  const safeSettings = await requestJson("/model-gateway/settings");
  const modelNames = {
    chat: "mock-chat",
    image: "mock-image",
    video: "mock-video",
    ocr: "mock-ocr",
    speech: "mock-speech",
    embedding: "mock-embedding",
  };
  return post("/model-gateway/settings", {
    ...safeSettings,
    configs: safeSettings.configs.map((config) => ({
      ...config,
      baseUrl,
      apiKey: "mock-key",
      enabled: true,
      modelName: modelNames[config.modelType] || `mock-${config.modelType}`,
    })),
  });
}

async function runCustomerServiceFlow(results) {
  const normalQuestion = chinese(0x7535, 0x996d, 0x7172, 0x5185, 0x80c6, 0x53ef, 0x4ee5, 0x653e, 0x6d17, 0x7897, 0x673a, 0x5417, 0xff1f);
  const riskQuestion = chinese(0x6211, 0x8981, 0x9000, 0x6b3e, 0x5e76, 0x6295, 0x8bc9, 0xff0c, 0x8981, 0x6c42, 0x8d54, 0x4ed8, 0x3002);
  const knowledge = chinese(
    0x7535, 0x996d, 0x7172, 0x5185, 0x80c6, 0x4e0d, 0x5efa, 0x8bae, 0x653e, 0x6d17, 0x7897, 0x673a, 0x6e05, 0x6d17, 0x3002,
    0x82e5, 0x987e, 0x5ba2, 0x8981, 0x6c42, 0x9000, 0x6b3e, 0x3001, 0x8d54, 0x4ed8, 0x3001, 0x6295, 0x8bc9, 0xff0c, 0x5fc5, 0x987b, 0x8f6c, 0x4eba, 0x5de5, 0x3002,
  );

  await post("/customer-service/knowledge-sources", { originalName: "qa-customer-service.txt", sourceType: "manual", contentText: knowledge });
  const normal = await post("/customer-service/answer-suggestions", { question: normalQuestion });
  const risk = await post("/customer-service/answer-suggestions", { question: riskQuestion });
  assertOk(normal.shouldHandoff === false, "AI-001 normal question should not force handoff");
  assertOk(risk.shouldHandoff === true && risk.riskFlags.length >= 3, "AI-001 risk question should handoff with risk flags");
  results.push(["AI-001 customer-service", "normal answer and risk handoff passed"]);
}

async function runMainImageFlow(results, samplePng, sampleDataUrl) {
  const uploaded = await post("/content-factory/main-images/files", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    originalName: "product.png",
    mimeType: "image/png",
    sizeBytes: samplePng.length,
    purpose: "main_image_product_original",
    dataUrl: sampleDataUrl,
  });
  const multiview = await post("/content-factory/main-images/multiview-references", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productFileIds: [uploaded.asset.fileId],
    prompt: "mock multiview reference",
  });
  const multiviewDone = await waitFor("AI-002 multiview", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${multiview.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  const generation = await post("/content-factory/main-images/generations", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA product",
    sellingPoints: ["portable", "easy clean"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "clean AI ecommerce main image",
    outputRatios: ["1:1", "3:4"],
    referenceFileIds: [multiviewDone.asset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
  });
  const generationDone = await waitFor("AI-002 generation", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${generation.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  assertOk(generationDone.result.generatedAssets.length === 2, "AI-002 should generate 2 ratio assets");
  results.push(["AI-002 main-image", "multiview and 1:1 / 3:4 generation passed"]);
  return uploaded.asset.fileId;
}

async function runDetailPageFlow(results, samplePng) {
  const file = await post("/files", {
    originalName: "detail-source.png",
    storagePath: "memory://qa/detail-source.png",
    mimeType: "image/png",
    sizeBytes: samplePng.length,
    module: "content-factory/detail-page",
    purpose: "product_material",
  });
  const project = await post("/content-factory/detail-pages/projects", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productName: "QA detail product",
    category: "home",
    sellingPoints: ["compact body", "easy clean"],
    parameters: [{ name: "size", value: "small" }],
    designRequirement: "premium ecommerce detail page",
    referenceFileIds: [],
    productMaterialFileIds: [file.id],
    targetScreenCount: 5,
  });
  await post(`/content-factory/detail-pages/projects/${project.id}/structure-tasks`);
  const withScreens = await waitFor("AI-003 screens", async () => {
    const detail = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
    return detail.screens.length === 5 ? detail : null;
  });
  const firstScreen = withScreens.screens[0];
  await patch(`/content-factory/detail-pages/projects/${project.id}/screens/${firstScreen.id}/copy`, {
    title: firstScreen.title || "Hero",
    bodyCopy: firstScreen.bodyCopy || "Body",
    visualPrompt: firstScreen.visualPrompt || "Visual",
  });
  await post(`/content-factory/detail-pages/projects/${project.id}/screens/${firstScreen.id}/image-tasks`);
  await waitFor("AI-003 screen image", async () => {
    const detail = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
    const screen = detail.screens.find((item) => item.id === firstScreen.id);
    return screen?.imageFileId ? detail : null;
  });
  const exportResult = await post(`/content-factory/detail-pages/projects/${project.id}/export-tasks`);
  assertOk(exportResult.task.status === "succeeded" && exportResult.export.status === "succeeded" && exportResult.export.fileId, "AI-003 export should succeed");
  results.push(["AI-003 detail-page", "5 screens, screen image, and export passed"]);
}

async function runImageTranslationFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/image-translations/files", {
    originalName: "translate.png",
    dataUrl: sampleDataUrl,
    mimeType: "image/png",
    sizeBytes: samplePng.length,
  });
  const project = await post("/content-factory/image-translations/projects", {
    sourceFileId: file.fileId || file.id,
    sourceLanguage: "auto",
    targetLanguage: "en",
    preserveLayout: true,
  });
  await post(`/content-factory/image-translations/projects/${project.id}/ocr-tasks`);
  const ocr = await waitFor("AI-007 OCR", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    return detail.regions.length > 0 ? detail : null;
  });
  await post(`/content-factory/image-translations/projects/${project.id}/translation-tasks`);
  await waitFor("AI-007 translation", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    return detail.regions.some((item) => item.translatedText) ? detail : null;
  });
  await post(`/content-factory/image-translations/projects/${project.id}/render-tasks`);
  const rendered = await waitFor("AI-007 render", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    return detail.outputs.length > 0 ? detail : null;
  });
  assertOk(rendered.outputs[0].downloadUrl, "AI-007 rendered output should have download URL");
  results.push(["AI-007 image-translation", `${ocr.regions.length} OCR regions and render output passed`]);
}

async function runBasicVideoFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/basic-videos/files", {
    originalName: "basic-source.png",
    mimeType: "image/png",
    sizeBytes: samplePng.length,
    dataBase64: sampleDataUrl,
  });
  const project = await post("/content-factory/basic-videos/projects", {
    productName: "QA video product",
    sellingPoints: ["fast setup", "clean look"],
    designRequirement: "short ecommerce video",
    sourceFileIds: [file.fileId],
    targetRatio: "9:16",
    targetDurationSeconds: 15,
    targetPlatform: "TikTok",
    videoType: "product_showcase",
  });
  await post(`/content-factory/basic-videos/projects/${project.id}/script-tasks`);
  await waitFor("AI-004 script", async () => (await requestJson(`/content-factory/basic-videos/projects/${project.id}`)).script);
  await post(`/content-factory/basic-videos/projects/${project.id}/storyboard-tasks`);
  await waitFor("AI-004 storyboard", async () => {
    const detail = await requestJson(`/content-factory/basic-videos/projects/${project.id}`);
    return detail.shots.length > 0 ? detail : null;
  });
  await post(`/content-factory/basic-videos/projects/${project.id}/cover-tasks`);
  await waitFor("AI-004 cover", async () => {
    const detail = await requestJson(`/content-factory/basic-videos/projects/${project.id}`);
    return detail.assets.some((item) => item.purpose === "basic_video_cover") ? detail : null;
  });
  await post(`/content-factory/basic-videos/projects/${project.id}/voiceover-tasks`);
  await waitFor("AI-004 voiceover", async () => {
    const detail = await requestJson(`/content-factory/basic-videos/projects/${project.id}`);
    return detail.assets.some((item) => item.purpose === "basic_video_voiceover") ? detail : null;
  });
  await post(`/content-factory/basic-videos/projects/${project.id}/composition-tasks`);
  await waitFor("AI-004 composition", async () => {
    const detail = await requestJson(`/content-factory/basic-videos/projects/${project.id}`);
    return detail.assets.some((item) => item.purpose === "basic_video_output" && /json/.test(item.mimeType)) ? detail : null;
  });
  await post(`/content-factory/basic-videos/projects/${project.id}/video-generation-tasks`, { mode: "image_to_video" });
  const generated = await waitFor("AI-004 video", async () => {
    const detail = await requestJson(`/content-factory/basic-videos/projects/${project.id}`);
    return detail.assets.some((item) => item.purpose === "basic_video_output" && /video/.test(item.mimeType)) ? detail : null;
  });
  assertOk(generated.project.status === "succeeded", "AI-004 project should succeed after mock video generation");
  results.push(["AI-004 basic-video", "script, storyboard, cover, voiceover, package, and video passed"]);
}

async function runAdvancedVideoFlow(results) {
  const project = await post("/content-factory/advanced-videos/projects", {
    productName: "QA matrix product",
    sellingPoints: ["modular", "durable"],
    targetAudience: "online shoppers",
    forbiddenClaims: ["100%"],
    referenceFileIds: [],
    referenceNotes: "Only analyze rhythm.",
    hotspotKeywords: ["home gadget", "clean desk"],
    seriesGoal: "conversion content matrix",
  });
  await post(`/content-factory/advanced-videos/projects/${project.id}/reference-analysis-tasks`);
  await waitFor("AI-005 reference analysis", async () => {
    const detail = await requestJson(`/content-factory/advanced-videos/projects/${project.id}`);
    return detail.referenceAnalysis ? detail : null;
  });
  await post(`/content-factory/advanced-videos/projects/${project.id}/hotspot-analysis-tasks`);
  await waitFor("AI-005 hotspot analysis", async () => {
    const detail = await requestJson(`/content-factory/advanced-videos/projects/${project.id}`);
    return detail.hotspotAnalysis ? detail : null;
  });
  await post(`/content-factory/advanced-videos/projects/${project.id}/series-plan-tasks`);
  const planned = await waitFor("AI-005 series plan", async () => {
    const detail = await requestJson(`/content-factory/advanced-videos/projects/${project.id}`);
    return detail.episodes.length > 0 ? detail : null;
  });
  const episode = planned.episodes[0];
  await post(`/content-factory/advanced-videos/projects/${project.id}/episodes/${episode.id}/script-tasks`);
  await waitFor("AI-005 episode script", async () => {
    const detail = await requestJson(`/content-factory/advanced-videos/projects/${project.id}`);
    const row = detail.episodes.find((item) => item.id === episode.id);
    return row?.status === "ready" ? detail : null;
  });
  const sent = await post(`/content-factory/advanced-videos/projects/${project.id}/episodes/${episode.id}/send-to-basic-video`);
  assertOk(sent.basicVideoProject && sent.episode.status === "sent_to_basic_video", "AI-005 send to AI-004 should succeed");
  results.push(["AI-005 advanced-video", "reference, hotspot, series, episode, and send-to-basic passed"]);
}

async function main() {
  const originalSettings = getEffectiveSettings();
  const { server, baseUrl } = await createMockCpaServer();
  const results = [];
  const samplePng = await sharp({
    create: {
      width: 96,
      height: 96,
      channels: 4,
      background: { r: 244, g: 239, b: 228, alpha: 1 },
    },
  }).png().toBuffer();
  const sampleDataUrl = dataUrlFromBuffer(samplePng);

  try {
    await installMockSettings(baseUrl);

    const health = await requestJson("/health");
    assertOk(health.modules.mainImages === "ready" && health.modules.basicVideos === "ready", "health modules are not ready");
    results.push(["health", "passed"]);

    const settings = await requestJson("/model-gateway/settings");
    const settingsText = JSON.stringify(settings);
    assertOk(settings.configs.length >= 5 && settings.routes.length >= 16, "model settings are incomplete");
    assertOk(!settingsText.includes("\"apiKey\""), "model settings leaked apiKey");
    assertOk(settings.configs.every((item) => typeof item.hasApiKey === "boolean"), "model settings missing hasApiKey flags");
    results.push(["settings", `${settings.configs.length} configs / ${settings.routes.length} routes / no apiKey leak`]);

    await runCustomerServiceFlow(results);
    await runMainImageFlow(results, samplePng, sampleDataUrl);
    await runDetailPageFlow(results, samplePng);
    await runImageTranslationFlow(results, samplePng, sampleDataUrl);
    await runBasicVideoFlow(results, samplePng, sampleDataUrl);
    await runAdvancedVideoFlow(results);

    console.log(JSON.stringify({ ok: true, apiBase: API_BASE, mockBaseUrl: baseUrl, results }, null, 2));
  } finally {
    if (originalSettings) {
      await post("/model-gateway/settings", originalSettings).catch((error) => {
        console.error(`Failed to restore model settings: ${error.message}`);
      });
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
