import http from "node:http";
import fs from "node:fs";
import sharp from "sharp";

const API_BASE = process.env.QA_API_BASE || "http://127.0.0.1:3100/api/v1";
const workspaceRoot = process.cwd();
const settingsPath = `${workspaceRoot}/storage/model-gateway/settings.json`;

function readOriginalSettings() {
  return fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, "utf8") : "";
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function createMockCpaServer() {
  const pngBuffer = await sharp({
    create: {
      width: 96,
      height: 128,
      channels: 4,
      background: "#0e735f",
    },
  }).png().toBuffer();
  const imageStats = {
    active: 0,
    maxActive: 0,
    editCalls: 0,
    generationCalls: 0,
    lastEditBody: "",
  };

  const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        if (rawBody.includes("最终生图提示词") || rawBody.includes("<当前分屏>")) {
          const failureMarker = rawBody.includes("IMAGE_EDITS_FAIL_QA") ? " IMAGE_EDITS_FAIL_QA" : "";
          sendJson(res, 200, {
            choices: [{
              message: {
                content: `独立电商商品素材图，目标比例：1:1，商品主体完整清晰，单一高级厨房场景，不能生成长页面、分栏页面、拼贴图、九宫格、多张小图或明显分割线。${failureMarker}`,
              },
            }],
          });
          return;
        }
        if (rawBody.includes("商品资料整理助手")) {
          const isRiceCooker = rawBody.includes("高端电饭煲") || rawBody.includes("5L") || rawBody.includes("1000W");
          sendJson(res, 200, {
            choices: [{
              message: {
                content: JSON.stringify(isRiceCooker ? {
                  productName: "高端电饭煲",
                  category: "厨房电器",
                  sellingPoints: ["大容量", "高功率", "三档调节"],
                  parameters: [
                    { name: "容量", value: "5L" },
                    { name: "功率", value: "1000W" },
                    { name: "颜色", value: "白色" },
                  ],
                  designRequirement: "高端家用场景",
                } : {
                  productName: "Portable Blender",
                  category: "Kitchen",
                  sellingPoints: ["Portable", "Easy clean", "USB-C"],
                  parameters: [
                    { name: "Capacity", value: "300ml" },
                    { name: "Charging", value: "USB-C" },
                  ],
                  designRequirement: "Clean premium layout",
                }),
              },
            }],
          });
          return;
        }
        const screens = Array.from({ length: 5 }).map((_, index) => ({
          role: ["hero", "problem", "selling_point", "parameter", "scene"][index],
          title: `Mock screen ${index + 1}`,
          bodyCopy: `Mock body ${index + 1}`,
          visualPrompt: `Mock visual ${index + 1}`,
        }));
        sendJson(res, 200, {
          choices: [{
            message: {
              content: JSON.stringify({
                productName: "Portable Blender",
                category: "Kitchen",
                sellingPoints: ["Portable", "Easy clean", "USB-C"],
                parameters: [
                  { name: "Capacity", value: "300ml" },
                  { name: "Charging", value: "USB-C" },
                ],
                designRequirement: "Clean premium layout",
                screens,
              }),
            },
          }],
        });
      });
      return;
    }

    if (req.method === "POST" && (req.url === "/v1/images/generations" || req.url === "/v1/images/edits")) {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        const bodyBuffer = Buffer.concat(chunks);
        const rawBody = bodyBuffer.toString("utf8");
        imageStats.active += 1;
        imageStats.maxActive = Math.max(imageStats.maxActive, imageStats.active);
        if (req.url === "/v1/images/edits") {
          imageStats.editCalls += 1;
          imageStats.lastEditBody = rawBody;
        } else {
          imageStats.generationCalls += 1;
        }
        setTimeout(() => {
          imageStats.active = Math.max(0, imageStats.active - 1);
          if (req.url === "/v1/images/edits" && rawBody.includes("IMAGE_EDITS_FAIL_QA")) {
            sendJson(res, 502, { error: { message: "mock image edit failed" } });
            return;
          }
          sendJson(res, 200, { data: [{ b64_json: pngBuffer.toString("base64") }] });
        }, 2500);
      });
      return;
    }

    sendJson(res, 404, { error: { message: `mock route not found: ${req.method} ${req.url}` } });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
    samplePng: pngBuffer,
    sampleDataUrl: `data:image/png;base64,${pngBuffer.toString("base64")}`,
    imageStats,
  };
}

async function requestJson(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw new Error(`${path}: ${payload.error?.message || response.status}`);
  }
  return payload.data;
}

async function expectFailure(label, fn) {
  let failed = false;
  try {
    await fn();
  } catch {
    failed = true;
  }
  if (!failed) throw new Error(`${label} should fail`);
}

async function waitFor(label, fn, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`${label} timed out`);
}

async function assertFilePreview(path) {
  const response = await fetch(`${API_BASE.replace("/api/v1", "")}${path}`);
  if (!response.ok) throw new Error(`${path}: preview ${response.status}`);
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.startsWith("image/")) throw new Error(`${path}: expected image content-type, got ${contentType}`);
  return contentType;
}

async function assertImagePreviewDimensions(path, expectedWidth, expectedHeight) {
  const response = await fetch(`${API_BASE.replace("/api/v1", "")}${path}`);
  if (!response.ok) throw new Error(`${path}: preview ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const metadata = await sharp(buffer).metadata();
  if (metadata.width !== expectedWidth || metadata.height !== expectedHeight) {
    throw new Error(`${path}: expected ${expectedWidth}x${expectedHeight}, got ${metadata.width}x${metadata.height}`);
  }
}

async function installMockSettings(baseUrl) {
  const safeSettings = await requestJson("/model-gateway/settings");
  return requestJson("/model-gateway/settings", {
    method: "POST",
    body: JSON.stringify({
      ...safeSettings,
      imageMaxConcurrency: 3,
      configs: safeSettings.configs.map((config) => ({
        ...config,
        baseUrl,
        apiKey: "mock-key",
        enabled: true,
        modelName: config.modelType === "image"
          ? "mock-image"
          : config.modelType === "chat"
            ? "mock-chat"
            : `mock-${config.modelType}`,
      })),
    }),
  });
}

async function main() {
  const originalSettingsText = readOriginalSettings();
  const { server, baseUrl, samplePng, sampleDataUrl, imageStats } = await createMockCpaServer();
  const results = [];

  try {
    await installMockSettings(baseUrl);

    const health = await requestJson("/health");
    if (health.modules.detailPages !== "ready") throw new Error("detailPages module is not ready");
    results.push(["01 health detailPages ready", "passed"]);

    const parsed = await requestJson("/content-factory/detail-pages/product-input/parse", {
      method: "POST",
      body: JSON.stringify({
        text: "Product: Portable Blender\nCategory: Kitchen\nSelling points: Portable; Easy clean; USB-C\nCapacity: 300ml",
      }),
    });
    if (!parsed.productName || parsed.sellingPoints.length < 1) throw new Error("AI parse returned empty result");
    if (!parsed.parameters.some((item) => /300ml/i.test(`${item.name}${item.value}`))) throw new Error("AI parse should extract Capacity 300ml");
    if (!parsed.parameters.some((item) => /USB-C|Type-C/i.test(`${item.name}${item.value}`))) throw new Error("AI parse should extract USB-C as a parameter");
    results.push(["02 AI parse fills product fields", "passed"]);

    const parsedRiceCooker = await requestJson("/content-factory/detail-pages/product-input/parse", {
      method: "POST",
      body: JSON.stringify({
        text: "商品名称：高端电饭煲\n容量5L，功率1000W，白色，三档调节，家用",
      }),
    });
    const riceParamText = JSON.stringify(parsedRiceCooker.parameters);
    if (!/5L/i.test(riceParamText) || !/1000W/i.test(riceParamText) || !/白色/.test(riceParamText)) {
      throw new Error(`AI parse should extract parameters from changed user input: ${riceParamText}`);
    }
    results.push(["02b AI parse parameters change with user input", "passed"]);

    await expectFailure("empty AI parse", () => requestJson("/content-factory/detail-pages/product-input/parse", {
      method: "POST",
      body: JSON.stringify({ text: "" }),
    }));
    results.push(["03 empty AI parse is rejected", "passed"]);

    const product = await requestJson("/content-factory/detail-pages/files", {
      method: "POST",
      body: JSON.stringify({
        originalName: "product.png",
        mimeType: "image/png",
        sizeBytes: samplePng.length,
        purpose: "product_material",
        dataUrl: sampleDataUrl,
      }),
    });
    await assertFilePreview(product.asset.previewUrl);
    results.push(["04 product material upload preview", "passed"]);

    const reference = await requestJson("/content-factory/detail-pages/files", {
      method: "POST",
      body: JSON.stringify({
        originalName: "reference.png",
        mimeType: "image/png",
        sizeBytes: samplePng.length,
        purpose: "reference_detail",
        dataUrl: sampleDataUrl,
      }),
    });
    await assertFilePreview(reference.asset.previewUrl);
    results.push(["05 reference upload preview", "passed"]);

    await expectFailure("missing product material", () => requestJson("/content-factory/detail-pages/projects", {
      method: "POST",
      body: JSON.stringify({
        productName: "No material",
        sellingPoints: ["A"],
        parameters: [],
        referenceFileIds: [],
        productMaterialFileIds: [],
        targetScreenCount: 5,
      }),
    }));
    results.push(["06 missing product material blocked", "passed"]);

    const clampedProject = await requestJson("/content-factory/detail-pages/projects", {
      method: "POST",
      body: JSON.stringify({
        productName: "Clamped product",
        sellingPoints: ["A"],
        parameters: [],
        referenceFileIds: [],
        productMaterialFileIds: [product.asset.id],
        targetScreenCount: 1,
      }),
    });
    if (clampedProject.targetScreenCount !== 3) throw new Error("targetScreenCount lower bound was not clamped");
    if (clampedProject.targetImageRatio !== "3:4") throw new Error("targetImageRatio should default to 3:4");
    results.push(["07 screen count lower bound and default ratio", "passed"]);

    const project = await requestJson("/content-factory/detail-pages/projects", {
      method: "POST",
      body: JSON.stringify({
        productName: "Portable Blender",
        category: "Kitchen",
        sellingPoints: ["Portable", "Easy clean", "USB-C"],
        parameters: [{ name: "Capacity", value: "300ml" }],
        designRequirement: "Clean premium",
        referenceFileIds: [reference.asset.id],
        productMaterialFileIds: [product.asset.id],
        targetScreenCount: 5,
        targetImageRatio: "1:1",
      }),
    });
    results.push(["08 project created with uploaded assets", "passed"]);

    await Promise.all([
      requestJson(`/content-factory/detail-pages/projects/${project.id}/structure-tasks`, { method: "POST", body: "{}" }),
      requestJson(`/content-factory/detail-pages/projects/${project.id}/structure-tasks`, { method: "POST", body: "{}" }),
    ]);
    let detail = await waitFor("AI-003 structure screens", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
      return row.screens.length === 5 ? row : null;
    });
    const structureTasks = detail.tasks.filter((task) => task.type === "detail_page_structure");
    if (structureTasks.length !== 1) throw new Error(`expected 1 active/deduped structure task, got ${structureTasks.length}`);
    results.push(["09 structure generation returns 5 screens and dedupes", "passed"]);

    await expectFailure("empty copy", () => requestJson(`/content-factory/detail-pages/projects/${project.id}/screens/${detail.screens[0].id}/copy`, {
      method: "PATCH",
      body: JSON.stringify({ title: "", bodyCopy: "", visualPrompt: "" }),
    }));
    results.push(["10 empty screen copy is rejected", "passed"]);

    const risky = await requestJson(`/content-factory/detail-pages/projects/${project.id}/screens/${detail.screens[0].id}/copy`, {
      method: "PATCH",
      body: JSON.stringify({
        title: "100%有效",
        bodyCopy: "100%有效",
        visualPrompt: detail.screens[0].visualPrompt,
      }),
    });
    if (!risky.riskNotes.length) throw new Error("risk note was not generated");
    results.push(["11 risky copy gets warning", "passed"]);

    const duplicateImageTasks = await Promise.all([
      requestJson(`/content-factory/detail-pages/projects/${project.id}/screens/${detail.screens[0].id}/image-tasks`, { method: "POST", body: "{}" }),
      requestJson(`/content-factory/detail-pages/projects/${project.id}/screens/${detail.screens[0].id}/image-tasks`, { method: "POST", body: "{}" }),
    ]);
    if (duplicateImageTasks[0].id !== duplicateImageTasks[1].id) throw new Error("same-screen concurrent image task was not deduped");
    results.push(["12 same-screen concurrent image task deduped", "passed"]);

    const remainingScreens = detail.screens.slice(1);
    await Promise.all(remainingScreens.map((screen) => requestJson(
      `/content-factory/detail-pages/projects/${project.id}/screens/${screen.id}/image-tasks`,
      { method: "POST", body: "{}" },
    )));
    const queuedSnapshot = await waitFor("AI-003 queued image tasks", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
      const imageTasks = row.tasks.filter((task) => task.type === "detail_page_screen_image");
      return imageTasks.length >= 5
        && imageTasks.some((task) => task.status === "pending")
        && imageTasks.some((task) => task.status === "running")
        ? row
        : null;
    }, 8000);
    if (!queuedSnapshot.tasks.some((task) => task.outputSummary?.includes("等待") || task.outputSummary?.includes("队列"))) {
      throw new Error("queued image tasks should expose a queue/progress summary");
    }
    results.push(["12b image tasks expose pending queue and running states", "passed"]);
    detail = await waitFor("AI-003 batch images", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
      return row.screens.every((screen) => screen.imageFileId) ? row : null;
    }, 45000);
    if (!Array.isArray(detail.generatedImageHistory) || detail.generatedImageHistory.length < 5) {
      throw new Error(`expected generated image history for 5 screens, got ${detail.generatedImageHistory?.length || 0}`);
    }
    if (!detail.generatedImageHistory.some((item) => item.prompt?.includes("独立电商商品素材图"))) {
      throw new Error("generated image history should expose the final image prompt");
    }
    await Promise.all(detail.screens.map((screen) => assertFilePreview(`/api/v1/files/${screen.imageFileId}/preview`)));
    await Promise.all(detail.screens.map((screen) => assertImagePreviewDimensions(`/api/v1/files/${screen.imageFileId}/preview`, 1200, 1200)));
    if (imageStats.maxActive !== 3) throw new Error(`expected image concurrency cap 3, maxActive=${imageStats.maxActive}`);
    if (imageStats.editCalls < 5) throw new Error(`expected reference image generation to use edits, editCalls=${imageStats.editCalls}`);
    if (imageStats.generationCalls !== 0) throw new Error(`detail page with references should not fall back to generations, generationCalls=${imageStats.generationCalls}`);
    if (!imageStats.lastEditBody.includes("目标比例：1:1")) throw new Error("image prompt should include selected 1:1 ratio");
    if (!imageStats.lastEditBody.includes("不能生成长页面、分栏页面、拼贴图、九宫格")) {
      throw new Error("image prompt should forbid collage/split detail-page layouts");
    }
    results.push(["13 concurrent batch image generation previews", `passed; maxActive=${imageStats.maxActive}, edits=${imageStats.editCalls}, ratio=1:1`]);

    const firstGeneratedScreen = detail.screens[0];
    const oldImageFileId = firstGeneratedScreen.imageFileId;
    const regenerateTask = await requestJson(`/content-factory/detail-pages/projects/${project.id}/screens/${firstGeneratedScreen.id}/image-tasks`, {
      method: "POST",
      body: JSON.stringify({ targetImageRatio: "1:1" }),
    });
    const afterRegenerateStart = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
    const clearedScreen = afterRegenerateStart.screens.find((screen) => screen.id === firstGeneratedScreen.id);
    if (clearedScreen?.imageFileId === oldImageFileId) {
      throw new Error("regeneration should clear old imageFileId immediately instead of showing stale image");
    }
    detail = await waitFor("AI-003 single image regenerate", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
      const task = row.tasks.find((item) => item.id === regenerateTask.id);
      const screen = row.screens.find((item) => item.id === firstGeneratedScreen.id);
      return task?.status === "succeeded" && screen?.imageFileId && screen.imageFileId !== oldImageFileId ? row : null;
    }, 45000);
    const firstScreenHistory = detail.generatedImageHistory.filter((item) => item.screenId === firstGeneratedScreen.id);
    if (firstScreenHistory.length < 2) {
      throw new Error("regenerated screen should keep old and new images in generated history");
    }
    if (!firstScreenHistory.some((item) => item.fileId === oldImageFileId && !item.isCurrent)) {
      throw new Error("old regenerated image should remain visible as non-current history");
    }
    results.push(["13b image regeneration clears stale preview and creates a new file", "passed"]);

    const exportResult = await requestJson(`/content-factory/detail-pages/projects/${project.id}/export-tasks`, {
      method: "POST",
      body: "{}",
    });
    if (exportResult.task.status !== "succeeded") throw new Error("export task did not succeed");
    results.push(["14 export task succeeds", "passed"]);

    const hydrated = await requestJson(`/content-factory/detail-pages/projects/${project.id}`);
    if (hydrated.screens.length !== 5 || hydrated.screens.filter((screen) => screen.imageFileId).length !== 5) {
      throw new Error("hydrated project is incomplete");
    }
    results.push(["15 cache query before restart complete", "passed"]);

    const generationCallsBeforeFailure = imageStats.generationCalls;
    const failureProject = await requestJson("/content-factory/detail-pages/projects", {
      method: "POST",
      body: JSON.stringify({
        productName: "Failure case",
        category: "Kitchen",
        sellingPoints: ["Portable"],
        parameters: [{ name: "Capacity", value: "300ml" }],
        designRequirement: "Clean premium",
        referenceFileIds: [reference.asset.id],
        productMaterialFileIds: [product.asset.id],
        targetScreenCount: 3,
      }),
    });
    await requestJson(`/content-factory/detail-pages/projects/${failureProject.id}/structure-tasks`, { method: "POST", body: "{}" });
    const failureDetail = await waitFor("AI-003 failure screens", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${failureProject.id}`);
      return row.screens.length === 3 ? row : null;
    });
    const failureScreen = failureDetail.screens[0];
    await requestJson(`/content-factory/detail-pages/projects/${failureProject.id}/screens/${failureScreen.id}/copy`, {
      method: "PATCH",
      body: JSON.stringify({
        title: failureScreen.title,
        bodyCopy: failureScreen.bodyCopy,
        visualPrompt: `${failureScreen.visualPrompt} IMAGE_EDITS_FAIL_QA`,
      }),
    });
    const failureTask = await requestJson(`/content-factory/detail-pages/projects/${failureProject.id}/screens/${failureScreen.id}/image-tasks`, {
      method: "POST",
      body: "{}",
    });
    const failedDetail = await waitFor("AI-003 image edit failure", async () => {
      const row = await requestJson(`/content-factory/detail-pages/projects/${failureProject.id}`);
      const task = row.tasks.find((item) => item.id === failureTask.id);
      return task?.status === "failed" ? row : null;
    }, 45000);
    const failedScreen = failedDetail.screens.find((item) => item.id === failureScreen.id);
    if (failedScreen?.imageFileId) throw new Error("failed image edit should not save a placeholder image");
    if (imageStats.generationCalls !== generationCallsBeforeFailure) {
      throw new Error("failed image edit should not fall back to /v1/images/generations");
    }
    results.push(["16 image edit failure is reported without placeholder fallback", "passed"]);

    console.log(JSON.stringify({
      ok: true,
      apiBase: API_BASE,
      mockBaseUrl: baseUrl,
      projectId: project.id,
      productFileId: product.asset.id,
      imageFileId: hydrated.screens[0].imageFileId,
      results,
    }, null, 2));
  } finally {
    if (originalSettingsText) {
      fs.writeFileSync(settingsPath, originalSettingsText, "utf8");
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
