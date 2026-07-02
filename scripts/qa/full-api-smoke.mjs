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

function del(pathname, body) {
  return requestJson(pathname, {
    method: "DELETE",
    body: body ? JSON.stringify(body) : undefined,
  });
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

async function expectFailure(label, fn, expectedText) {
  try {
    await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assertOk(message.includes(expectedText), `${label} failed with unexpected message: ${message}`);
    return message;
  }
  throw new Error(`${label} should have failed`);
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
  const imageRequestBodies = [];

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
      let rawBody = "";
      req.on("data", (chunk) => {
        rawBody += chunk;
      });
      req.on("end", () => {
        let content = mockChatContent();
        if (rawBody.includes("PROMPT_CHAT_FAIL_QA") && rawBody.includes("请基于以下资料生成一条最终中文生图提示词")) {
          sendJson(500, { error: { message: "PROMPT_CHAT_FAIL_QA upstream failure" } });
          return;
        }
        if (rawBody.includes("TIMEOUT_AGENT_PLAN_QA")) {
          sendJson(524, { error: { message: "Cloudflare gateway timeout 524" } });
          return;
        }
        if (rawBody.includes("MALFORMED_AGENT_PLAN_QA")) {
          content = "not a valid agent plan";
        } else if (rawBody.includes("EMPTY_AGENT_PLAN_QA")) {
          content = JSON.stringify({
            productSummary: "Mock planner returned no variants.",
            constraints: ["No variants should fail"],
            variants: [],
          });
        } else if (rawBody.includes("BAD_SHAPE_AGENT_PLAN_QA")) {
          content = JSON.stringify({
            productSummary: "Mock planner returned unusable variants.",
            constraints: ["Bad variant shape should fail"],
            variants: [{}],
          });
        } else if (rawBody.includes("PROMPT_RULE_ECHO_QA") && rawBody.includes("请基于以下资料生成一条最终中文生图提示词")) {
          content = [
            "# Role: 电商产品图提示词生成专家",
            "## Profile",
            "- language: 中文",
            "## Rules",
            "- 只输出最终生图提示词正文",
            "## Workflows",
            "- 分析输入信息后生成提示词",
          ].join("\n");
        } else if (rawBody.includes("请基于以下资料生成一条最终中文生图提示词")) {
          content = [
            "MOCK_FINAL_MAIN_IMAGE_PROMPT：参考上传产品图生成高质量电商主图，保持产品主体外观、颜色、材质、比例、结构和关键细节与参考图一致。",
            "画面为干净高级的商业摄影构图，商品居中突出，背景简洁，光线柔和真实，材质细节清楚。",
            "素材优先级：商品图/抠图图为主体依据，参考图只学习构图、背景、光感和排版节奏。",
            "缺省信息约束：用户未填写或未补充标题、卖点、价格、参数、认证、功效、销量时，不要编造这些信息。",
            "文字结构：只使用用户提供的短卖点和价格信息，文字少、清楚、可读，不生成乱码或随机符号。",
            "负面限制：不要平台 Logo、虚假认证、夸大功效、无来源销量、商品变形、重复商品、低清晰度或脏污背景。",
            "最终自检：商品真实一致、主体完整、裁切安全、价格参数真实、画面像可上线的电商主图。",
          ].join("\n");
        } else if (rawBody.includes("电商主图多 Agent 策划器")) {
          content = JSON.stringify({
            productSummary: "Mock product understood from supplied product image and optional inputs.",
            constraints: ["商品主体以产品图为准", "不得编造参数", "文字少且清楚"],
            variants: [
              {
                name: "搜索首图清爽款",
                angle: "Clean search hero with product as first visual focus.",
                requirements: "主体居中偏大，浅色背景，短文案克制，价格参数仅使用用户输入。",
                score: 91,
                recommendation: "适合搜索和首页推荐。",
                qualityChecks: ["主体完整", "文字可读", "不编造参数"],
              },
              {
                name: "高端棚拍质感款",
                angle: "Premium studio lighting and material detail.",
                requirements: "柔和棚拍光感，保留商品边缘和材质，避免大面积促销贴纸。",
                score: 88,
                recommendation: "适合提升质感。",
                qualityChecks: ["商品不变形", "边缘清晰", "背景干净"],
              },
              {
                name: "卖点标签解释款",
                angle: "Use a few clear labels around the product.",
                requirements: "2-3 个短标签沿商品外侧排布，不遮挡主体，不添加无来源认证或功效。",
                score: 84,
                recommendation: "适合解释购买理由。",
                qualityChecks: ["标签不遮挡", "参数真实", "层级清楚"],
              },
            ],
          });
        } else if (rawBody.includes("VISUAL_MERGE_QA") && rawBody.includes("Read the attached poster image")) {
          const visualMergeTitle = chinese(0x62db, 0x52df, 0x4ee4);
          const visualMergeGrab = chinese(0x62a2);
          content = JSON.stringify({
            textBlocks: [
              {
                role: "title",
                sourceText: visualMergeTitle,
                approximateBoxPercent: { x: 10, y: 10, width: 38, height: 18 },
                style: "large brush title",
                translate: true,
              },
              {
                role: "decorative",
                sourceText: visualMergeGrab,
                approximateBoxPercent: { x: 72, y: 56, width: 16, height: 20 },
                style: "oversized gold promotional character",
                translate: true,
              },
            ],
          });
        } else if (rawBody.includes("PARTIAL_TRANSLATION_QA") && rawBody.includes("请翻译以下 JSON 数组")) {
          content = JSON.stringify({
            translations: [{ id: 1, translatedText: "Partial translated text" }],
          });
        } else if (rawBody.includes("请翻译以下 JSON 数组")) {
          const count = Math.max(1, (rawBody.match(/\\?"id\\?":/g) || []).length);
          content = JSON.stringify({
            translations: Array.from({ length: count }, (_, index) => `Translated poster text ${index + 1}`),
          });
        } else if (rawBody.includes("结构化设计说明") || rawBody.includes("反推")) {
          const visualMergeTitle = chinese(0x62db, 0x52df, 0x4ee4);
          content = JSON.stringify({
            visualStyle: "Clean commercial poster style that preserves source composition.",
            layout: "Keep the original poster hierarchy and text placement.",
            typography: "Use bold, compact poster typography.",
            reversePrompt: "A high-fidelity translated commercial poster preserving the source layout.",
            layoutAdaptationAdvice: "Use compact line breaks and preserve the original hierarchy.",
            textBlocks: rawBody.includes("VISUAL_MERGE_QA")
              ? [
                {
                  role: "title",
                  sourceText: visualMergeTitle,
                  approximateBoxPercent: { x: 10, y: 10, width: 38, height: 18 },
                  style: "large brush title",
                  translate: true,
                },
              ]
              : [],
            riskNotes: [],
          });
        }
        sendJson(200, { choices: [{ message: { content } }] });
      });
      return;
    }
    if (req.method === "POST" && (req.url === "/v1/images/generations" || req.url === "/v1/images/edits")) {
      let rawBody = "";
      req.on("data", (chunk) => {
        rawBody += chunk;
      });
      req.on("end", () => {
        imageRequestBodies.push(rawBody);
        if (rawBody.includes("IMAGE_ULTRA_RETRY_QA") && !rawBody.includes("Core readable text to include")) {
          sendJson(524, { error: { message: "Cloudflare gateway timeout 524" } });
          return;
        }
        if (rawBody.includes("IMAGE_TIMEOUT_QA")) {
          sendJson(524, { error: { message: "Cloudflare gateway timeout 524" } });
          return;
        }
        sendJson(200, { data: [{ b64_json: imageBase64 }] });
      });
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
  return { server, baseUrl: `http://127.0.0.1:${address.port}/v1`, imageRequestBodies };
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

async function runMainImageFlow(results, samplePng, sampleDataUrl, mockCpa) {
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
  assertOk(generationDone.result.prompt.includes("MOCK_FINAL_MAIN_IMAGE_PROMPT"), "AI-002 should store the final generated image prompt");
  assertOk(!generationDone.result.prompt.includes("# Role") && !generationDone.result.prompt.includes("## Profile"), "AI-002 stored prompt should not expose system prompt instructions");
  assertOk(!JSON.stringify(generationDone.result).includes("promptSystemPrompt"), "AI-002 task result should not expose promptSystemPrompt");
  const recordsAfterGeneration = await requestJson("/content-factory/main-images/records?page=1&pageSize=100");
  assertOk(!JSON.stringify(recordsAfterGeneration.items).includes("promptSystemPrompt"), "AI-002 records list should not expose promptSystemPrompt");
  const baseAsset = generationDone.result.generatedAssets.find((asset) => asset.ratio === "3:4") || generationDone.result.generatedAssets[0];
  const refinement = await post("/content-factory/main-images/generations", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA product refinement",
    sellingPoints: ["portable", "easy clean"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "refine from selected generated image without changing other ratios",
    outputRatios: ["3:4"],
    referenceFileIds: [baseAsset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
  });
  const refinementDone = await waitFor("AI-002 generated-image reference refinement", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${refinement.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  assertOk(
    refinementDone.result.generatedAssets.length === 1 && refinementDone.result.generatedAssets[0].ratio === "3:4",
    "AI-002 should refine a single ratio from a generated-image reference",
  );

  const unsafeSystemPrompt = "你是资深电商主图设计策划，请把用户的设计要求改写成图片模型容易理解的主图生成指令，并生成画面描述。";
  const guarded = await post("/content-factory/main-images/generations", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA product guarded prompt",
    sellingPoints: ["portable"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "guard bad system prompt",
    outputRatios: ["1:1"],
    referenceFileIds: [multiviewDone.asset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
    systemPrompt: unsafeSystemPrompt,
  });
  const guardedDone = await waitFor("AI-002 guarded prompt generation", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${guarded.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  assertOk(!guardedDone.result.prompt.includes("改写成图片模型"), "AI-002 final prompt should not keep optimizer system prompt");
  assertOk(!guardedDone.result.prompt.includes("生成画面描述"), "AI-002 final prompt should not keep scene-description system prompt");
  assertOk(guardedDone.result.prompt.includes("MOCK_FINAL_MAIN_IMAGE_PROMPT"), "AI-002 guarded prompt should still use generated final prompt text");
  assertOk(guardedDone.result.prompt.includes("素材优先级"), "AI-002 final prompt should include source-priority guidance");
  assertOk(guardedDone.result.prompt.includes("文字结构"), "AI-002 final prompt should include readable text guidance");
  assertOk(guardedDone.result.prompt.includes("最终自检"), "AI-002 final prompt should include quality self-check guidance");

  const promptFailFallback = await post("/content-factory/main-images/generations", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA prompt fail fallback",
    sellingPoints: ["portable"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "PROMPT_CHAT_FAIL_QA",
    outputRatios: ["1:1"],
    referenceFileIds: [multiviewDone.asset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
  });
  const promptFailFallbackDone = await waitFor("AI-002 prompt chat failure fallback", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${promptFailFallback.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  assertOk(promptFailFallbackDone.result.generatedAssets.length === 1, "AI-002 prompt model failure should still generate image");
  assertOk(promptFailFallbackDone.result.prompt.includes("参考上传产品图生成"), "AI-002 prompt model failure should use built-in final prompt");
  assertOk(!JSON.stringify(promptFailFallbackDone.result).includes("PROMPT_CHAT_FAIL_QA upstream failure"), "AI-002 prompt fallback reason should not leak raw upstream error");
  assertOk(!JSON.stringify(promptFailFallbackDone.result).includes("promptSystemPrompt"), "AI-002 prompt fallback result should not expose promptSystemPrompt");

  const ruleEcho = await post("/content-factory/main-images/generations", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA prompt rule echo fallback",
    sellingPoints: ["portable"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "PROMPT_RULE_ECHO_QA",
    outputRatios: ["1:1"],
    referenceFileIds: [multiviewDone.asset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
    systemPrompt: "# Role: 电商产品图提示词生成专家\n## Profile\n## Rules\n只输出最终生图提示词正文",
  });
  const ruleEchoDone = await waitFor("AI-002 prompt rule echo fallback", async () => {
    const snapshot = await requestJson(`/content-factory/main-images/tasks/${ruleEcho.taskId}`);
    return snapshot.status === "succeeded" ? snapshot : null;
  });
  assertOk(ruleEchoDone.result.generatedAssets.length === 1, "AI-002 rule echo fallback should still generate image");
  assertOk(!ruleEchoDone.result.prompt.includes("# Role") && !ruleEchoDone.result.prompt.includes("## Rules"), "AI-002 should not store echoed system rules as final prompt");
  assertOk(ruleEchoDone.result.prompt.includes("参考上传产品图生成"), "AI-002 rule echo should fall back to built-in final prompt");
  assertOk(
    !mockCpa.imageRequestBodies.some((body) => body.includes("# Role") || body.includes("## Profile") || body.includes("## Rules") || body.includes("## Workflows")),
    "AI-002 image model request should not receive system rule prompt text",
  );

  const agentCampaign = await post("/content-factory/main-images/agent-campaigns", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productTitle: "QA product agent",
    sellingPoints: ["portable", "easy clean"],
    priceText: "$99",
    stylePreset: "premium ecommerce",
    requirements: "create multiple ecommerce main image options",
    outputRatios: ["1:1"],
    referenceFileIds: [multiviewDone.asset.fileId],
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
    brief: "Generate high-conversion ecommerce hero images.",
    targetPlatform: "Amazon",
    variantCount: 2,
  });
  assertOk(agentCampaign.variants.length === 2 && agentCampaign.tasks.length === 2, "AI-002 agent campaign should create 2 variants and tasks");
  assertOk(agentCampaign.variants.every((variant) => Array.isArray(variant.qualityChecks) && variant.qualityChecks.length >= 3), "AI-002 agent variants should include quality checks");
  assertOk(agentCampaign.variants.some((variant) => /搜索|棚拍|卖点|活动|场景|细节/.test(variant.name)), "AI-002 agent variants should use ecommerce prompt strategies");
  const agentDone = [];
  for (const task of agentCampaign.tasks) {
    const snapshot = await waitFor(`AI-002 agent task ${task.taskId}`, async () => {
      const current = await requestJson(`/content-factory/main-images/tasks/${task.taskId}`);
      return current.status === "succeeded" ? current : null;
    });
    assertOk(snapshot.result.generatedAssets.length === 1, "AI-002 agent task should generate one candidate asset");
    agentDone.push(snapshot);
  }

  const minimalAgentCampaign = await post("/content-factory/main-images/agent-campaigns", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
    referenceFileIds: [],
    outputRatios: ["1:1"],
    variantCount: 2,
  });
  assertOk(minimalAgentCampaign.variants.length === 2 && minimalAgentCampaign.tasks.length === 2, "AI-002 minimal agent campaign should create candidates without manual fields");
  assertOk(minimalAgentCampaign.productSummary.includes("用户未补充具体卖点") || minimalAgentCampaign.constraints.length > 0, "AI-002 minimal agent campaign should use safe auto defaults");
  const minimalAgentDone = [];
  for (const task of minimalAgentCampaign.tasks) {
    const snapshot = await waitFor(`AI-002 minimal agent task ${task.taskId}`, async () => {
      const current = await requestJson(`/content-factory/main-images/tasks/${task.taskId}`);
      return current.status === "succeeded" ? current : null;
    });
    assertOk(snapshot.result.generatedAssets.length === 1, "AI-002 minimal agent task should generate one candidate asset");
    assertOk(snapshot.result.prompt.includes("用户未填写") || snapshot.result.prompt.includes("用户未补充"), "AI-002 minimal agent prompt should preserve missing-field guardrails");
    minimalAgentDone.push(snapshot);
  }

  const timeoutAgentCampaign = await post("/content-factory/main-images/agent-campaigns", {
    tenantId: "tenant_demo",
    createdBy: "qa-smoke",
    productFileIds: [uploaded.asset.fileId],
    cutoutFileIds: [],
    referenceFileIds: [],
    outputRatios: ["1:1"],
    variantCount: 2,
    brief: "TIMEOUT_AGENT_PLAN_QA",
  });
  assertOk(timeoutAgentCampaign.variants.length === 2 && timeoutAgentCampaign.tasks.length === 2, "AI-002 planner timeout should fall back to queued candidate generation");
  assertOk(
    timeoutAgentCampaign.steps.some((step) => step.summary.includes("规划模型超时") && step.evidence.some((item) => item.includes("队列式"))),
    "AI-002 planner timeout fallback should be explicit in agent steps",
  );
  const timeoutAgentDone = [];
  for (const task of timeoutAgentCampaign.tasks) {
    const snapshot = await waitFor(`AI-002 timeout fallback agent task ${task.taskId}`, async () => {
      const current = await requestJson(`/content-factory/main-images/tasks/${task.taskId}`);
      return current.status === "succeeded" ? current : null;
    });
    assertOk(snapshot.result.generatedAssets.length === 1, "AI-002 timeout fallback agent task should still generate one queued candidate asset");
    timeoutAgentDone.push(snapshot);
  }

  const recordsBeforeBadPlan = await requestJson("/content-factory/main-images/records?page=1&pageSize=100");
  await expectFailure(
    "AI-002 malformed planner output",
    () => post("/content-factory/main-images/agent-campaigns", {
      tenantId: "tenant_demo",
      createdBy: "qa-smoke",
      productFileIds: [uploaded.asset.fileId],
      cutoutFileIds: [],
      referenceFileIds: [],
      outputRatios: ["1:1"],
      variantCount: 2,
      brief: "MALFORMED_AGENT_PLAN_QA",
    }),
    "MAIN_IMAGE_AGENT_PLANNING_FAILED",
  );
  const recordsAfterBadPlan = await requestJson("/content-factory/main-images/records?page=1&pageSize=100");
  assertOk(
    recordsAfterBadPlan.pagination.total === recordsBeforeBadPlan.pagination.total,
    "AI-002 malformed planner output should not create generation records",
  );
  await expectFailure(
    "AI-002 empty planner variants",
    () => post("/content-factory/main-images/agent-campaigns", {
      tenantId: "tenant_demo",
      createdBy: "qa-smoke",
      productFileIds: [uploaded.asset.fileId],
      cutoutFileIds: [],
      referenceFileIds: [],
      outputRatios: ["1:1"],
      variantCount: 2,
      brief: "EMPTY_AGENT_PLAN_QA",
    }),
    "MAIN_IMAGE_AGENT_PLANNING_FAILED",
  );
  await expectFailure(
    "AI-002 bad-shape planner variants",
    () => post("/content-factory/main-images/agent-campaigns", {
      tenantId: "tenant_demo",
      createdBy: "qa-smoke",
      productFileIds: [uploaded.asset.fileId],
      cutoutFileIds: [],
      referenceFileIds: [],
      outputRatios: ["1:1"],
      variantCount: 2,
      brief: "BAD_SHAPE_AGENT_PLAN_QA",
    }),
    "MAIN_IMAGE_AGENT_PLANNING_FAILED",
  );
  const recordsAfterBadShapePlan = await requestJson("/content-factory/main-images/records?page=1&pageSize=100");
  assertOk(
    recordsAfterBadShapePlan.pagination.total === recordsBeforeBadPlan.pagination.total,
    "AI-002 invalid planner JSON shape should not create generation records",
  );

  const deletedAsset = baseAsset;
  await del(`/content-factory/main-images/records/${generationDone.result.id}/assets/${deletedAsset.id}`);
  const recordsAfterDelete = await requestJson("/content-factory/main-images/records?page=1&pageSize=50");
  const deletedStillVisible = recordsAfterDelete.items
    .flatMap((record) => record.generatedAssets || [])
    .some((asset) => asset.id === deletedAsset.id);
  assertOk(!deletedStillVisible, "AI-002 deleted history asset should not appear in records list");

  const remainingQaAssets = [
    ...generationDone.result.generatedAssets.map((asset) => ({ recordId: generationDone.result.id, assetId: asset.id })),
    ...refinementDone.result.generatedAssets.map((asset) => ({ recordId: refinementDone.result.id, assetId: asset.id })),
    ...guardedDone.result.generatedAssets.map((asset) => ({ recordId: guardedDone.result.id, assetId: asset.id })),
    ...promptFailFallbackDone.result.generatedAssets.map((asset) => ({ recordId: promptFailFallbackDone.result.id, assetId: asset.id })),
    ...ruleEchoDone.result.generatedAssets.map((asset) => ({ recordId: ruleEchoDone.result.id, assetId: asset.id })),
    ...agentDone.flatMap((snapshot) => snapshot.result.generatedAssets.map((asset) => ({ recordId: snapshot.result.id, assetId: asset.id }))),
    ...minimalAgentDone.flatMap((snapshot) => snapshot.result.generatedAssets.map((asset) => ({ recordId: snapshot.result.id, assetId: asset.id }))),
    ...timeoutAgentDone.flatMap((snapshot) => snapshot.result.generatedAssets.map((asset) => ({ recordId: snapshot.result.id, assetId: asset.id }))),
  ].filter((asset) => asset.assetId !== deletedAsset.id);
  const cleanup = await del("/content-factory/main-images/records/assets", { assets: remainingQaAssets });
  assertOk(cleanup.deletedCount === remainingQaAssets.length, "AI-002 batch cleanup should delete all remaining QA assets");
  const recordsAfterBatchDelete = await requestJson("/content-factory/main-images/records?page=1&pageSize=50");
  const qaAssetStillVisible = recordsAfterBatchDelete.items
    .flatMap((record) => (record.generatedAssets || []).map((asset) => asset.id));
  assertOk(
    remainingQaAssets.every((asset) => !qaAssetStillVisible.includes(asset.assetId)),
    "AI-002 batch-deleted QA assets should not appear in records list",
  );

  results.push(["AI-002 main-image", "multiview, manual generation, agent campaign, refinement, prompt guard, delete, and cleanup passed"]);
  return uploaded.asset.fileId;
}

async function runDetailPageFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/detail-pages/files", {
    originalName: "detail-source.png",
    mimeType: "image/png",
    sizeBytes: samplePng.length,
    purpose: "product_material",
    dataUrl: sampleDataUrl,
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
    productMaterialFileIds: [file.asset.id],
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
  const translationSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="900" height="520">
      <rect width="100%" height="100%" fill="#f9fafb"/>
      <rect x="40" y="40" width="820" height="440" rx="24" fill="#b91c1c"/>
      <text x="90" y="170" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" fill="#ffffff">SALE 30% OFF</text>
      <text x="90" y="280" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="700" fill="#ffffff">Product Warranty</text>
      <text x="90" y="365" font-family="Arial, Helvetica, sans-serif" font-size="36" fill="#ffffff">Limited time offer</text>
    </svg>
  `;
  const sourcePng = await sharp(Buffer.from(translationSvg)).png().toBuffer();
  const sourceDataUrl = dataUrlFromBuffer(sourcePng);
  const file = await post("/content-factory/image-translations/files", {
    originalName: "translate.png",
    dataUrl: sourceDataUrl,
    mimeType: "image/png",
    sizeBytes: sourcePng.length,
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
  }, 120_000);
  assertOk(ocr.regions.some((item) => /SALE|Product|Warranty/i.test(item.sourceText)), "AI-007 real OCR should read text from the uploaded image");
  const ocrRiskText = JSON.stringify(ocr.regions.flatMap((region) => region.riskNotes || []));
  assertOk(!ocrRiskText.includes("不参与导出"), "AI-007 OCR risk notes should not use confusing export terminology");
  if (ocr.regions.some((region) => region.enabled === false)) {
    assertOk(
      ocrRiskText.includes("仅作识别参考") || ocrRiskText.includes("不强制替换"),
      "AI-007 disabled OCR regions should explain that they are reference-only redraw constraints",
    );
  }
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
  assertOk(rendered.outputs[0].renderSettings?.mode === "ai_redraw", "AI-007 should default to high-fidelity redraw output");
  results.push(["AI-007 image-translation", `${ocr.regions.length} text regions and high-fidelity redraw output passed`]);
}

async function runImageTranslationVisualMergeFlow(results, samplePng, sampleDataUrl) {
  const visualMergeTitle = chinese(0x62db, 0x52df, 0x4ee4);
  const visualMergeGrab = chinese(0x62a2);
  const file = await post("/content-factory/image-translations/files", {
    originalName: "visual-merge.png",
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
  await post(`/content-factory/image-translations/projects/${project.id}/regions`, {
    sourceText: "VISUAL_MERGE_QA small OCR text",
    x: 52,
    y: 52,
    width: 24,
    height: 10,
    fontSize: 24,
  });
  const translationTask = await post(`/content-factory/image-translations/projects/${project.id}/translation-tasks`);
  const detail = await waitFor("AI-007 visual text merge before translation", async () => {
    const next = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = next.tasks.find((item) => item.id === translationTask.id);
    return task?.status === "succeeded" ? next : null;
  }, 90_000);
  const mergedTitle = detail.regions.find((region) => region.sourceText === visualMergeTitle);
  const mergedGrab = detail.regions.find((region) => region.sourceText === visualMergeGrab);
  const task = detail.tasks.find((item) => item.id === translationTask.id);
  assertOk(mergedTitle, "AI-007 should merge multimodal visual text blocks into translation regions");
  assertOk(mergedGrab, "AI-007 should merge large promotional single-character visual text into translation regions");
  assertOk(mergedTitle.translatedText, "AI-007 merged visual title should be translated");
  assertOk(mergedGrab.translatedText, "AI-007 merged promotional character should be translated");
  assertOk(task?.metadata?.visualAddedCount >= 2, "AI-007 translation task should record visual added region count");
  results.push(["AI-007 visual merge", "multimodal text blocks merged and translated passed"]);
}

async function runImageTranslationPartialRecoveryFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/image-translations/files", {
    originalName: "partial-translation.png",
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
  const firstRegion = await post(`/content-factory/image-translations/projects/${project.id}/regions`, {
    sourceText: `PARTIAL_TRANSLATION_QA ${chinese(0x62db, 0x52df, 0x4ee4)}`,
    x: 8,
    y: 8,
    width: 42,
    height: 14,
    fontSize: 44,
  });
  const secondRegion = await post(`/content-factory/image-translations/projects/${project.id}/regions`, {
    sourceText: chinese(0x7f3a, 0x5931, 0x526f, 0x6807, 0x9898),
    x: 8,
    y: 28,
    width: 42,
    height: 14,
    fontSize: 32,
  });

  const translationTask = await post(`/content-factory/image-translations/projects/${project.id}/translation-tasks`);
  const partialDetail = await waitFor("AI-007 partial translation recovery gate", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = detail.tasks.find((item) => item.id === translationTask.id);
    return task?.status === "failed" ? detail : null;
  });
  const translatedRegion = partialDetail.regions.find((region) => region.id === firstRegion.id);
  const missingRegion = partialDetail.regions.find((region) => region.id === secondRegion.id);
  const failedTranslationTask = partialDetail.tasks.find((item) => item.id === translationTask.id);
  assertOk(translatedRegion?.translatedText === "Partial translated text", "AI-007 should keep available partial translations");
  assertOk(!missingRegion?.translatedText, "AI-007 should leave missing translations empty for manual review");
  assertOk(failedTranslationTask?.metadata?.missingCount === 1, "AI-007 partial translation task should report missing count");
  assertOk(partialDetail.project.status !== "translation_running", "AI-007 project should not stay stuck in translation_running");

  const blockedRedrawTask = await post(`/content-factory/image-translations/projects/${project.id}/ai-redraw-tasks`);
  const blockedRedrawDetail = await waitFor("AI-007 missing-translation redraw guard", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = detail.tasks.find((item) => item.id === blockedRedrawTask.id);
    return task?.status === "failed" ? detail : null;
  });
  const blockedRedraw = blockedRedrawDetail.tasks.find((item) => item.id === blockedRedrawTask.id);
  assertOk(blockedRedraw?.errorMessage, "AI-007 redraw should explain missing translations before generation");
  assertOk(blockedRedrawDetail.outputs.length === 0, "AI-007 should not create an output when translations are missing");

  await patch(`/content-factory/image-translations/projects/${project.id}/regions/${secondRegion.id}`, {
    translatedText: "Recovered subtitle",
  });
  const recoveredRedrawTask = await post(`/content-factory/image-translations/projects/${project.id}/ai-redraw-tasks`);
  const recoveredDetail = await waitFor("AI-007 recovered redraw", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = detail.tasks.find((item) => item.id === recoveredRedrawTask.id);
    return task?.status === "succeeded" && detail.outputs.length > 0 ? detail : null;
  });
  assertOk(recoveredDetail.outputs.at(-1)?.renderSettings?.mode === "ai_redraw", "AI-007 should redraw after manual translation recovery");
  results.push(["AI-007 partial recovery", "partial translation, redraw guard, manual recovery, and final redraw passed"]);
}

async function runImageTranslationTimeoutFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/image-translations/files", {
    originalName: "image-timeout.png",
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
  await post(`/content-factory/image-translations/projects/${project.id}/regions`, {
    sourceText: "IMAGE_TIMEOUT_QA",
    translatedText: "IMAGE_TIMEOUT_QA translated poster copy",
    x: 8,
    y: 8,
    width: 52,
    height: 14,
    fontSize: 36,
  });
  const redrawTask = await post(`/content-factory/image-translations/projects/${project.id}/ai-redraw-tasks`);
  const fallbackDetail = await waitFor("AI-007 image timeout fallback output", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = detail.tasks.find((item) => item.id === redrawTask.id);
    return task?.status === "succeeded" && detail.outputs.length > 0 ? detail : null;
  });
  const fallbackTask = fallbackDetail.tasks.find((item) => item.id === redrawTask.id);
  const fallbackOutput = fallbackDetail.outputs.at(-1);
  assertOk(fallbackTask?.metadata?.fallbackMode === "local_timeout_preview", "AI-007 image timeout should create a local fallback preview");
  assertOk(/超时|timeout/i.test(fallbackTask?.metadata?.fallbackReason || fallbackTask?.outputSummary || ""), "AI-007 timeout fallback should preserve readable timeout reason");
  assertOk(String(fallbackTask?.metadata?.originalPrompt || "").includes("IMAGE_TIMEOUT_QA"), "AI-007 timeout fallback should preserve original generation prompt");
  assertOk(fallbackOutput?.downloadUrl, "AI-007 timeout fallback output should have download URL");
  assertOk(fallbackOutput?.renderSettings?.fallbackMode === "local_timeout_preview", "AI-007 timeout fallback output should record fallback mode");
  results.push(["AI-007 image-timeout", "timeout fallback output and prompt preservation passed"]);
}

async function runImageTranslationUltraCompactRetryFlow(results, samplePng, sampleDataUrl) {
  const file = await post("/content-factory/image-translations/files", {
    originalName: "image-ultra-retry.png",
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
  await post(`/content-factory/image-translations/projects/${project.id}/regions`, {
    sourceText: "IMAGE_ULTRA_RETRY_QA",
    translatedText: "IMAGE_ULTRA_RETRY_QA Recruitment Sale",
    x: 8,
    y: 8,
    width: 52,
    height: 14,
    fontSize: 36,
  });
  const redrawTask = await post(`/content-factory/image-translations/projects/${project.id}/ai-redraw-tasks`);
  const retryDetail = await waitFor("AI-007 ultra compact retry output", async () => {
    const detail = await requestJson(`/content-factory/image-translations/projects/${project.id}`);
    const task = detail.tasks.find((item) => item.id === redrawTask.id);
    return task?.status === "succeeded" && detail.outputs.length > 0 ? detail : null;
  });
  const retryTask = retryDetail.tasks.find((item) => item.id === redrawTask.id);
  const retryOutput = retryDetail.outputs.at(-1);
  assertOk(retryTask?.metadata?.fallbackMode === "ultra_compact_prompt_redraw_retry", "AI-007 should retry with ultra compact prompt before local fallback");
  assertOk(retryOutput?.renderSettings?.fallbackMode === "ultra_compact_prompt_redraw_retry", "AI-007 output should record ultra compact retry mode");
  assertOk(retryOutput?.renderSettings?.modelName === "mock-image", "AI-007 ultra compact retry should still use the image model");
  results.push(["AI-007 ultra-compact-retry", "complex prompt timeout recovers through image-model ultra compact retry passed"]);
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
  const mockCpa = await createMockCpaServer();
  const { server, baseUrl } = mockCpa;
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

    await runMainImageFlow(results, samplePng, sampleDataUrl, mockCpa);
    await runDetailPageFlow(results, samplePng, sampleDataUrl);
    await runImageTranslationFlow(results, samplePng, sampleDataUrl);
    await runImageTranslationVisualMergeFlow(results, samplePng, sampleDataUrl);
    await runImageTranslationPartialRecoveryFlow(results, samplePng, sampleDataUrl);
    await runImageTranslationTimeoutFlow(results, samplePng, sampleDataUrl);
    await runImageTranslationUltraCompactRetryFlow(results, samplePng, sampleDataUrl);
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
